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
  describe("with a second Smart Window and a classic window tab", () => {
    let winB;
    let tabInWinB;
    let noiseTab;

    beforeEach(async () => {
      winB = await openAIWindow();
      tabInWinB = await server.openTab({
        title: "Tab in AI window B",
        body: "<p>B</p>",
        browser: winB.gBrowser,
      });
      noiseTab = await server.openTab({
        title: "Tab in non-AI window",
        body: "<p>noise</p>",
        browser: gBrowser,
      });
    });

    afterEach(async () => {
      if (noiseTab) {
        BrowserTestUtils.removeTab(noiseTab.tab, { skipSessionStore: true });
      }
      if (winB) {
        await BrowserTestUtils.closeWindow(winB);
      }
      winB = null;
      tabInWinB = null;
      noiseTab = null;
    });

    // getOpenTabs aggregates tabs from all AI windows only; a noise tab in the
    // main non-AI window must be excluded.
    it("aggregates the tabs of every Smart Window", async () => {
      const tabAInWinA = await server.openTab({
        title: "Tab in AI window A",
        body: "<p>A</p>",
      });
      const tabBInWinA = await server.openTab({
        title: "Second tab in window A",
        body: "<p>A2</p>",
      });
      pinLastAccessed([tabAInWinA.tab, tabBInWinA.tab, tabInWinB.tab]);
      await SimpleTest.promiseFocus(win);
      const conversation = await startConversation(
        sidebarBrowser,
        mockEngineManager
      );
      assertFreshConversation(conversation);

      await typeInSmartbar(
        sidebarBrowser,
        "What do I have open across my windows?"
      );
      await submitSmartbar(sidebarBrowser);
      const toolMessage = await callTool(
        mockEngineManager,
        conversation,
        GET_OPEN_TABS
      );

      const { tabs } = toolMessage.content.body;
      Assert.equal(
        tabs.length,
        3,
        "Only the three AI-window tabs are returned; non-AI window is filtered out."
      );
      Assert.deepEqual(
        new Set(tabs.map(t => t.url)),
        new Set([tabAInWinA.url, tabBInWinA.url, tabInWinB.url]),
        "Result contains exactly the tabs from both AI windows."
      );
      Assert.ok(
        !tabs.some(t => t.url === noiseTab.url),
        "Tabs from non-AI windows are excluded."
      );
      Assert.equal(
        tabs[0].url,
        tabInWinB.url,
        "Most-recently-accessed tab (winB's, pinned newer) sorts first across windows."
      );
      const tabA = tabs.find(tab => tab.url === tabAInWinA.url);
      const tabA2 = tabs.find(tab => tab.url === tabBInWinA.url);
      const tabB = tabs.find(tab => tab.url === tabInWinB.url);
      Assert.equal(
        tabA.windowId,
        SessionStore.getWindowId(win),
        "Tab matches the SessionStore ID of the window holding it."
      );
      Assert.equal(
        tabA2.windowId,
        SessionStore.getWindowId(win),
        "Tabs in the same window have matching windowId."
      );
      Assert.equal(
        tabB.windowId,
        SessionStore.getWindowId(winB),
        "Tab in window B matches the window ID."
      );
      Assert.notEqual(
        tabA.windowId,
        tabB.windowId,
        "Tabs in different windows are distinguishable by window ID."
      );
      Assert.equal(
        conversation.securityProperties.privateData,
        true,
        "privateData is raised once tabs from the AI windows enter the conversation."
      );
      Assert.equal(
        conversation.securityProperties.untrustedInput,
        false,
        "untrustedInput stays false; tab titles are truncated and spotlighted."
      );
    });
  });

  describe("with classic, private and popup windows open", () => {
    let classicTab;
    let privateWin;
    let popupWin;

    beforeEach(async () => {
      classicTab = await BrowserTestUtils.openNewForegroundTab(
        gBrowser,
        "about:robots"
      );
      privateWin = await BrowserTestUtils.openNewBrowserWindow({
        private: true,
      });
      const popupWinPromise = BrowserTestUtils.waitForNewWindow();
      await SpecialPowers.spawn(gBrowser.selectedBrowser, [], () => {
        content.window.open("about:blank", "_blank", "popup");
      });
      popupWin = await popupWinPromise;
    });

    afterEach(async () => {
      if (classicTab) {
        BrowserTestUtils.removeTab(classicTab, { skipSessionStore: true });
      }
      if (popupWin) {
        await BrowserTestUtils.closeWindow(popupWin);
      }
      if (privateWin) {
        await BrowserTestUtils.closeWindow(privateWin);
      }
      classicTab = null;
      privateWin = null;
      popupWin = null;
    });

    // get_open_tabs counts every tab the user sees in each open window,
    // including tabs it does not list, and leaves private and popup windows
    // out.
    it("counts the tabs in every window", async () => {
      const { url: listedUrl } = await server.openTab({ title: "Listed" });
      const { tab: groupedTab } = await server.openTab({ title: "Grouped" });
      const { tab: hiddenTab } = await server.openTab({ title: "Hidden" });
      await BrowserTestUtils.openNewForegroundTab(win.gBrowser, "about:robots");
      win.gBrowser.selectedTab = win.gBrowser.tabs[0];
      win.gBrowser.addTabGroup([groupedTab]).collapsed = true;
      win.gBrowser.hideTab(hiddenTab);
      await SimpleTest.promiseFocus(win);
      const conversation = await startConversation(
        sidebarBrowser,
        mockEngineManager
      );
      assertFreshConversation(conversation);

      await typeInSmartbar(sidebarBrowser, "How many tabs do I have open?");
      await submitSmartbar(sidebarBrowser);
      const toolMessage = await callTool(
        mockEngineManager,
        conversation,
        GET_OPEN_TABS
      );

      const { tabs, windows, totalTabCount } = toolMessage.content.body;
      Assert.ok(
        tabs.some(tab => tab.url === listedUrl),
        "The http tab is still listed."
      );
      Assert.ok(
        !tabs.some(tab => tab.url.startsWith("about:")),
        "about: tabs are still not listed."
      );
      Assert.deepEqual(
        windows.find(entry => entry.windowId === SessionStore.getWindowId(win)),
        {
          windowId: SessionStore.getWindowId(win),
          isSmartWindow: true,
          tabCount: win.gBrowser.tabs.length - 1,
        },
        "The Smart Window counts unlisted and collapsed-group tabs, not hidden ones."
      );
      Assert.deepEqual(
        windows.find(
          entry => entry.windowId === SessionStore.getWindowId(window)
        ),
        {
          windowId: SessionStore.getWindowId(window),
          isSmartWindow: false,
          tabCount: gBrowser.tabs.length,
        },
        "The classic window is counted, even though none of its tabs are listed."
      );
      Assert.ok(
        !windows.some(
          entry => entry.windowId === SessionStore.getWindowId(privateWin)
        ),
        "Private windows are not reported."
      );
      Assert.ok(
        !windows.some(
          entry => entry.windowId === SessionStore.getWindowId(popupWin)
        ),
        "Popup windows are not reported."
      );
      Assert.equal(
        totalTabCount,
        windows.reduce((sum, entry) => sum + entry.tabCount, 0),
        "totalTabCount sums the per-window counts."
      );
    });
  });
});
