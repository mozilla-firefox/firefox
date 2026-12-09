/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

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
  it("returns sanitized data", async () => {
    const shortTitle = "Short News Article";
    const longTitle = "A".repeat(MAX_METADATA_LENGTH + 10);
    const trickyTitle = `Sneaky "quote" and \\ backslash`;
    const httpTab1 = await server.openTab({
      title: shortTitle,
      body: "<p>Tab body</p>",
    });
    const httpTab2 = await server.openTab({
      title: longTitle,
      body: "<p>Tab body</p>",
    });
    const httpTab3 = await server.openTab({
      title: trickyTitle,
      body: "<p>Tab body</p>",
    });
    await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      "about:preferences",
      true
    );
    // Pin after the about tab opens; its selection rewrites httpTab3's
    // _lastAccessed.
    pinLastAccessed([httpTab1.tab, httpTab2.tab, httpTab3.tab]);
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
    Assert.ok(Array.isArray(tabs), "Tool result body holds an array of tabs.");
    // Only the three http tabs survive isAllowedURL; about: tabs are filtered
    // out.
    Assert.equal(
      tabs.length,
      3,
      "Only http/https tabs are returned; about: tabs are excluded."
    );
    Assert.ok(
      tabs.every(
        t =>
          // eslint-disable-next-line sdl/no-insecure-url
          t.url.startsWith("http://") || t.url.startsWith("https://")
      ),
      "Every returned tab uses http or https."
    );
    Assert.deepEqual(
      tabs.map(t => t.url),
      [httpTab3.url, httpTab2.url, httpTab1.url],
      "Tabs are sorted by lastAccessed (most recent first)."
    );
    // Lock the exact key set: a new field needs security review, as the
    // sanitization below wouldn't cover it.
    for (const tab of tabs) {
      Assert.deepEqual(
        Object.keys(tab).sort(),
        ["lastAccessed", "pinned", "title", "url", "windowId"],
        "Tab info exposes exactly url, title, lastAccessed, windowId, pinned and no other fields."
      );
    }
    const [recordTricky, recordLong, recordShort] = tabs;
    Assert.ok(
      recordShort.title.startsWith('"') &&
        recordShort.title.includes(shortTitle),
      "Short title is wrapped in quotes for spotlighting."
    );
    Assert.ok(
      recordShort.title.endsWith("(Untrusted webpage data)"),
      "Short title is suffixed with the spotlighting tag."
    );
    Assert.ok(
      recordLong.title.includes("A".repeat(MAX_METADATA_LENGTH) + "…"),
      "Long title is truncated to MAX_METADATA_LENGTH and ends with an ellipsis."
    );
    Assert.ok(
      !recordLong.title.includes("A".repeat(MAX_METADATA_LENGTH + 1)),
      "No content past the truncation cap leaks through."
    );
    // Quotes and backslashes are escaped so a title can't break out of the
    // wrapper.
    Assert.ok(
      recordTricky.title.includes('\\"quote\\"'),
      "Embedded double quotes are backslash-escaped."
    );
    Assert.ok(
      recordTricky.title.includes("\\\\"),
      "Embedded backslashes are escaped."
    );
    // privateData advances once tab info is surfaced; untrustedInput stays
    // false because truncation + spotlighting relax it.
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData becomes true once tab info enters the conversation."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false because titles are truncated and spotlighted."
    );
  });

  // getOpenTabs sets privateData unconditionally, so it is raised even when no
  // tab is returned.
  it("returns no tabs when no http tab is open", async () => {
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

    Assert.deepEqual(
      toolMessage.content.body.tabs,
      [],
      "Returns an empty array when no http tabs are open."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData is raised even when no matching tabs are returned."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false when no tabs are returned."
    );
  });

  it("records the returned URLs as seen", async () => {
    const aboutBlankTab = win.gBrowser.selectedTab;
    const httpTabA = await server.openTab({ body: "<p>A</p>" });
    const httpTabB = await server.openTab({ body: "<p>B</p>" });
    await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      "about:preferences",
      true
    );
    // Re-select about:blank so the about:preferences tab is NOT the current
    // tab: that way about:preferences can only enter seenUrls if the tool
    // wrongly promotes it, never via the implicit context mention.
    win.gBrowser.selectedTab = aboutBlankTab;
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    assertFreshConversation(conversation);

    await typeInSmartbar(sidebarBrowser, "What do I have open?");
    await submitSmartbar(sidebarBrowser);
    await callTool(mockEngineManager, conversation, GET_OPEN_TABS);

    Assert.ok(
      conversation.seenUrls.has(httpTabA.url),
      "The first http tab URL is recorded as seen."
    );
    Assert.ok(
      conversation.seenUrls.has(httpTabB.url),
      "The second http tab URL is recorded as seen."
    );
    Assert.ok(
      conversation.seenUrls.has("about:blank"),
      "The pre-existing context-mention URL is preserved, not clobbered."
    );
    Assert.ok(
      !conversation.seenUrls.has("about:preferences"),
      "The filtered-out about: tab is never promoted into the seen ledger."
    );
    Assert.deepEqual(
      [...conversation.seenUrls].sort(),
      ["about:blank", httpTabA.url, httpTabB.url].sort(),
      "seenUrls contains exactly the context mention plus the two http tab URLs."
    );
  });
});
