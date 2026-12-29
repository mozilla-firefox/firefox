/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  // Closing the sidebar sets this at runtime.
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("browser.smartwindow.sidebar.emptyCloseCount");
  });
});

describe("Smart Window sidebar", () => {
  const page = useSidebarTestWindow({ engine: true });

  beforeEach(() => {
    ({ win } = page);
  });

  describe("for a tab with a conversation", () => {
    let chatTab;

    beforeEach(async () => {
      chatTab = win.gBrowser.selectedTab;
      await chatAndBrowseAway(win, page.engine, "https://example.com/");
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
});

/**
 * Clicks the New Chat button in the sidebar, which clears its conversation.
 *
 * @param {ChromeWindow} chromeWin
 */
async function clickNewChatButton(chromeWin) {
  const sidebarAIWindow = await waitForSidebarAIWindow(chromeWin);
  const newChatButton = await waitForChange(
    sidebarAIWindow.shadowRoot,
    () => sidebarAIWindow.shadowRoot.querySelector(".new-chat-icon-button"),
    "Wait for the sidebar New Chat button"
  );
  newChatButton.click();
  Assert.equal(
    sidebarAIWindow.conversationMessageCount,
    0,
    "New Chat clears the sidebar conversation"
  );
}
