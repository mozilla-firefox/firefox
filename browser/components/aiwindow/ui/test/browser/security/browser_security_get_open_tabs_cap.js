/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MAX_TABS } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
);

/**
 * @import { ChatConversation } from "../../../modules/ChatConversation.sys.mjs"
 */

// Each test opens its own window: get_open_tabs reports every open window and
// its tabs, so a window shared between tests would change what it returns.
describe("get_open_tabs security", () => {
  let mockEngineManager;
  let win;
  let sidebarBrowser;
  let server;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    ({ win, sidebarBrowser } = await openAIWindowWithSidebar());
    server = await MLTestUtils.serveSharedHTMLInTab({ browser: win.gBrowser });
  });

  afterEach(async () => {
    await mockEngineManager.cleanupMocks();
    await server?.cleanup();
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    mockEngineManager = null;
    win = null;
    sidebarBrowser = null;
    server = null;
  });

  // The model sees the sanitized url/title/lastAccessed triple, titles are
  // spotlighted and truncated, about: pages are filtered, and the security
  // flags transition.
  it("caps the tabs at MAX_TABS, dropping the least recently used", async () => {
    const openedTabs = [];
    for (let i = 0; i < MAX_TABS + 1; i++) {
      openedTabs.push(await server.openTab({ body: `<p>Tab ${i}</p>` }));
    }
    pinLastAccessed(openedTabs.map(t => t.tab));
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    assertFreshConversation(conversation);

    await typeInSmartbar(sidebarBrowser, "What do I have open?");
    await submitSmartbar(sidebarBrowser);
    const toolMessage = await callTool(
      mockEngineManager,
      conversation,
      GET_OPEN_TABS
    );

    const { tabs } = toolMessage.content.body;
    Assert.equal(
      tabs.length,
      MAX_TABS,
      "At most MAX_TABS tabs are returned even when more are open."
    );
    Assert.ok(
      !tabs.some(t => t.url === openedTabs[0].url),
      "The least-recently-accessed tab is dropped to fit the cap."
    );
    Assert.deepEqual(
      tabs.map(t => t.url),
      openedTabs
        .slice(1)
        .reverse()
        .map(t => t.url),
      "Returned tabs are sorted most-recent-first."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData was raised on the conversation by the tool."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false; tab titles are truncated and spotlighted."
    );
  });

  // getOpenTabs records surfaced http/https URLs, adds to (not clobbers) the
  // already-seen context URL, and never promotes filtered-out about: URLs.
});
