/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useSidebarStarters();

let win;

describe("Sidebar conversation starters across tab switches", () => {
  const page = useSidebarTestWindow({ engine: true });
  let chatTab, conversationId;

  beforeEach(async () => {
    ({ win } = page);
    chatTab = win.gBrowser.selectedTab;
    ({ conversationId } = await AIWindowUI.waitForAiWindowReady(page.browser));
    const restored = promiseSidebarConversationRestored(
      win,
      chatTab,
      conversationId
    );
    await chatAndBrowseAway(win, page.engine, "https://example.com/");
    await restored;
  });

  it("show for an empty conversation and hide for one with messages", async () => {
    const sidebarAIWindow = await waitForSidebarAIWindow(win);
    Assert.greater(
      sidebarAIWindow.conversationMessageCount,
      0,
      "Sidebar loads the conversation with messages"
    );
    const emptyTab = await page.openTab("https://example.com/", {
      background: true,
    });
    const settled = promiseSidebarStarters(
      win,
      ({ tab, outcome }) => tab === emptyTab && outcome === "published"
    );
    await BrowserTestUtils.switchTab(win.gBrowser, emptyTab);
    await page.engine.respondTo({
      purpose: "convo-starters-sidebar",
      response: "Prompt one\nPrompt two",
    });
    await settled;

    await switchToTabWithStarterVisibility(win, chatTab, false);
    Assert.ok(!sidebarAIWindow.showStarters, "An existing chat hides starters");

    await switchToTabWithStarterVisibility(win, emptyTab, true);
    Assert.ok(
      sidebarAIWindow.showStarters,
      "The empty chat restores its starters"
    );

    await switchToTabWithStarterVisibility(win, chatTab, false);
    Assert.ok(
      !sidebarAIWindow.showStarters,
      "Returning to the chat hides starters"
    );
  });

  it("are not shown again for a conversation with messages", async () => {
    await openAIWindowPageTab(win);
    Assert.ok(
      !AIWindowUI.isSidebarOpen(win),
      "Sidebar closes on a new Smart Window tab"
    );

    const restored = promiseSidebarConversationRestored(
      win,
      chatTab,
      conversationId
    );
    await BrowserTestUtils.switchTab(win.gBrowser, chatTab);
    await restored;

    const sidebarAIWindow = await waitForSidebarAIWindow(win);
    Assert.greater(
      sidebarAIWindow.conversationMessageCount,
      0,
      "Sidebar is back on the conversation with messages"
    );
    Assert.ok(
      !sidebarAIWindow.showStarters,
      "Starter prompts are not shown for an existing conversation"
    );
  });
});

/**
 * Switches tabs and waits for the sidebar to change its starter visibility.
 *
 * @param {ChromeWindow} chromeWindow
 * @param {MozTabbrowserTab} tab - The tab to select.
 * @param {boolean} visible - Whether this tab should show starters.
 */
async function switchToTabWithStarterVisibility(chromeWindow, tab, visible) {
  const changed = BrowserTestUtils.waitForEvent(
    chromeWindow,
    AIWINDOW_EVENT.STARTERS_VISIBILITY_CHANGED,
    false,
    ({ detail }) =>
      detail.mode === "sidebar" &&
      detail.tab === tab &&
      detail.visible === visible
  );
  await BrowserTestUtils.switchTab(chromeWindow.gBrowser, tab);
  await changed;
}
