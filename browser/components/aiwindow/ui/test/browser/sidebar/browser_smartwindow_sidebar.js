/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { require: devtoolsRequire } = ChromeUtils.importESModule(
  "resource://devtools/shared/loader/Loader.sys.mjs"
);
const { gDevTools } = devtoolsRequire(
  "resource://devtools/client/framework/devtools.js"
);

let win;
let mockEngine;

add_setup(async function () {
  // Closing the sidebar and opening the devtools toolbox set prefs at runtime.
  registerCleanupFunction(() => {
    for (const pref of [
      "browser.smartwindow.sidebar.emptyCloseCount",
      "devtools.everOpened",
      "devtools.toolsidebar-width.inspector",
      "devtools.toolsidebar-height.inspector",
      "devtools.toolsidebar-width.inspector.splitsidebar",
    ]) {
      Services.prefs.clearUserPref(pref);
    }
  });

  win = await openSidebarTestWindow();
});

describe("Smart Window sidebar", () => {
  beforeEach(() => {
    mockEngine = new MockEngineManager();
  });

  afterEach(async () => {
    await mockEngine.cleanupMocks();
  });

  describe("for a tab with a conversation", () => {
    let chatTab;

    beforeEach(async () => {
      await openOnlyAIWindowTab(win);
      chatTab = win.gBrowser.selectedTab;
      await chatAndBrowseAway(win, mockEngine, "https://example.com/");
    });

    it("opens when browsing away from the chat", async () => {
      Assert.ok(AIWindowUI.isSidebarOpen(win), "The sidebar should be open");
    });

    it("closes on a new Smart Window tab", async () => {
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be opened by AIWindowUI.openSidebar()"
      );

      await openAIWindowPageTab(win);

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should not be opened after switching to a fresh AIWindow tab"
      );
    });

    it("closes when navigating back to the Smart Window page", async () => {
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be open after navigating away"
      );

      await promiseNavigateAndLoad(chatTab.linkedBrowser, AIWINDOW_URL);

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should close when navigating back to Smart Window URL"
      );
    });

    it("stays open switching back after New Chat cleared the conversation", async () => {
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be open after navigating away"
      );
      await clickNewChatButton(win);
      await openAIWindowPageTab(win);
      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should be closed when switching to new tab"
      );

      await BrowserTestUtils.switchTab(win.gBrowser, chatTab);

      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should remain open when switching back to tab with cleared conversation"
      );
    });

    it("stays closed after the tab with the conversation closes", async () => {
      Assert.ok(AIWindowUI.isSidebarOpen(win), "Sidebar should be open");
      await openAIWindowPageTab(win);
      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should close when switching to new tab"
      );

      BrowserTestUtils.removeTab(chatTab, { skipSessionStore: true });

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should be closed after tab with conversation is removed"
      );
    });

    it("stays open on a new tab without state", async () => {
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be opened by AIWindowUI.openSidebar()"
      );

      await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "https://example.com/"
      );

      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should remain open when switching to tab with no state (shouldOpenSidebar defaults to true)"
      );
    });

    it("stays closed browsing on after the Ask button closed it", async () => {
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should open after navigating away with active conversation"
      );
      AIWindowUI.toggleSidebar(win);
      await waitForSidebarClosed(win);

      await promiseNavigateAndLoad(
        chatTab.linkedBrowser,
        "https://example.org/"
      );

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should remain closed after navigating when user explicitly closed it"
      );
    });
  });

  describe("for a tab with an empty conversation", () => {
    beforeEach(async () => {
      await openOnlyAIWindowTab(win);
    });

    it("opens when browsing to a site", async () => {
      await promiseNavigateAndLoad(
        win.gBrowser.selectedBrowser,
        "https://example.com/"
      );

      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "The sidebar should be open even with an empty conversation"
      );
    });

    it("opens for a second tab that browses to a site", async () => {
      await promiseNavigateAndLoad(
        win.gBrowser.selectedBrowser,
        "https://example.com/"
      );
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should open after navigating away from the first tab"
      );

      await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "https://example.net/"
      );

      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be open for a second tab that loads a site"
      );
    });
  });

  // The window's sidebar width and docked toolbox can't be reset reliably, so
  // these tests use a window each.
  describe("splitter", () => {
    let splitterWin;

    beforeEach(async () => {
      splitterWin = await openAIWindow();
      await promiseNavigateAndLoad(
        splitterWin.gBrowser.selectedBrowser,
        "https://example.com/"
      );
      AIWindowUI.openSidebar(splitterWin, null);
      await waitForSidebarOpen(splitterWin);
    });

    afterEach(async () => {
      if (splitterWin) {
        AIWindowUI.closeSidebar(splitterWin);
        await BrowserTestUtils.closeWindow(splitterWin);
        splitterWin = null;
      }
    });

    // Attempting to overdrag the sidebar does not extend into the content area.
    it("clamps at the sidebar's max width", async () => {
      const { box } = AIWindowUI._getSidebarElements(splitterWin);
      const sidebarMaxWidth = parseInt(
        splitterWin.getComputedStyle(box).maxWidth
      );

      overdragSplitter(splitterWin);

      Assert.equal(
        box.getBoundingClientRect().width,
        sidebarMaxWidth,
        "The sidebar can’t be dragged past its max width."
      );
    });

    describe("with a side-docked devtools toolbox", () => {
      let toolbox;

      beforeEach(async () => {
        toolbox = await gDevTools.showToolboxForTab(
          splitterWin.gBrowser.selectedTab,
          { hostType: "right" }
        );
      });

      afterEach(async () => {
        await toolbox?.destroy();
        toolbox = null;
      });

      it("doesn't drag over the toolbox", async () => {
        const toolboxWidth = toolbox.win.innerWidth;
        const browserStack = splitterWin.gBrowser
          .getPanel()
          .querySelector(".browserStack");
        const contentAreaMin = parseInt(
          splitterWin.getComputedStyle(browserStack).minWidth
        );

        overdragSplitter(splitterWin);

        Assert.equal(
          browserStack.getBoundingClientRect().width,
          contentAreaMin,
          "The page content keeps its minimum width."
        );
        Assert.equal(
          Math.abs(toolbox.win.innerWidth - toolboxWidth),
          0,
          "The devtools toolbox is not covered by the sidebar."
        );
      });
    });
  });
});

/**
 * Clicks the New Chat button in the sidebar, which clears its conversation.
 *
 * @param {ChromeWindow} chromeWin
 */
async function clickNewChatButton(chromeWin) {
  const sidebarAIWindow = await waitForSidebarAIWindow(chromeWin);
  const newChatButton = await TestUtils.waitForCondition(
    () => sidebarAIWindow.shadowRoot?.querySelector(".new-chat-icon-button"),
    "Wait for the sidebar New Chat button"
  );
  newChatButton.click();
  Assert.equal(
    sidebarAIWindow.conversationMessageCount,
    0,
    "New Chat clears the sidebar conversation"
  );
}

/**
 * Drags the sidebar splitter 1px further than the window is wide.
 *
 * @param {ChromeWindow} chromeWin
 */
function overdragSplitter(chromeWin) {
  const { splitter } = AIWindowUI._getSidebarElements(chromeWin);
  const maxDragDistance = -1 * chromeWin.innerWidth;
  AccessibilityUtils.setEnv({ mustHaveAccessibleRule: false });
  EventUtils.synthesizeMouseAtCenter(
    splitter,
    { type: "mousedown" },
    chromeWin
  );
  EventUtils.synthesizeMouse(
    splitter,
    maxDragDistance - 1,
    0,
    { type: "mousemove" },
    chromeWin
  );
  EventUtils.synthesizeMouse(splitter, 0, 0, { type: "mouseup" }, chromeWin);
  AccessibilityUtils.resetEnv();
}
