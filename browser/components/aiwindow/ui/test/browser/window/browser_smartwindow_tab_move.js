/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Drag a tab out of a smart window to detach it into a new window.
// The detached window should still be a smart window.
describe("Detaching a tab from a Smart Window", () => {
  afterEach(closeTestWindows);

  it("opens a Smart Window holding the tab", async () => {
    const smartWin = closeAfterTest(await openAIWindow());
    const tab1 = BrowserTestUtils.addTab(
      smartWin.gBrowser,
      "https://example.com"
    );
    await BrowserTestUtils.browserLoaded(tab1.linkedBrowser);
    const tab2 = BrowserTestUtils.addTab(smartWin.gBrowser, "about:newtab");
    await BrowserTestUtils.browserLoaded(tab2.linkedBrowser);
    await BrowserTestUtils.switchTab(smartWin.gBrowser, tab1);
    const prevBrowser = tab1.linkedBrowser;

    const delayedStartupPromise = BrowserTestUtils.waitForNewWindow();
    const detachedWin = closeAfterTest(
      smartWin.gBrowser.replaceTabsWithWindow(tab1)
    );
    await delayedStartupPromise;

    ok(
      !prevBrowser.frameLoader,
      "The swapped-from browser's frameloader has been destroyed"
    );
    Assert.ok(
      AIWindow.isAIWindowActive(detachedWin),
      "The detached window should still be a smart window"
    );
    is(
      smartWin.gBrowser.visibleTabs.length,
      2,
      "Two tabs now in the old window"
    );
    is(
      detachedWin.gBrowser.visibleTabs.length,
      1,
      "One tab in the detached window"
    );

    await TabStateFlusher.flush(
      detachedWin.gBrowser.visibleTabs[0].linkedBrowser
    );
  });
});

describe("Moving a Smart Window page to another window", () => {
  const source = useSmartWindowTabMove();

  // Move a smart tab without conversation to a classic window.
  // The tab should be redirected to the classic new tab page.
  describe("without a conversation", () => {
    it("redirects it to the classic new tab page in a Classic Window", async () => {
      const classicWin = closeAfterTest(
        await BrowserTestUtils.openNewBrowserWindow({ aiWindow: false })
      );

      const adoptedTab = await adoptTabToWindow(source.tab, classicWin);

      Assert.ok(
        !AIWindow.isAIWindowActive(classicWin),
        "Classic window should remain classic after adopting a smart tab"
      );
      const browser = adoptedTab.linkedBrowser;
      if (browser.currentURI.spec !== "about:newtab") {
        await BrowserTestUtils.browserLoaded(browser, {
          wantLoad: "about:newtab",
        });
      }
      Assert.equal(
        adoptedTab.linkedBrowser.currentURI.spec,
        "about:newtab",
        "Smart tab without conversation should redirect to classic new tab"
      );
    });
  });

  // Drag a smart tab with an active conversation to a classic window and back to a smart window.
  // The conversation should be restored in the re-adopted smart tab.
  describe("with a saved conversation", () => {
    beforeEach(async () => {
      await BrowserTestUtils.switchTab(source.page.win.gBrowser, source.tab);
    });

    it("restores the conversation once moved to a Classic Window and back", async () => {
      const { linkedBrowser: browser } = source.tab;
      await typeInSmartbar(browser, "hello");
      const { conversationId } = AIWindowUI.findAiWindow(browser);
      const saved = TestUtils.topicObserved(
        AIWINDOW_TOPIC.CONVERSATION_SAVED,
        (_, id) => id === conversationId
      );
      await submitSmartbar(browser);
      await source.page.engine.respondTo({ purpose: "chat", response: "Mock" });
      await saved;
      await waitForSmartbarIdle(browser);
      Assert.equal(
        browser.getAttribute("data-conversation-id"),
        conversationId,
        "Tab should have its conversation ID after submitting"
      );
      const persisted =
        await AIWindow.chatStore.findConversationById(conversationId);
      Assert.ok(
        persisted?.messages.some(m => m.content?.body === "hello"),
        "The conversation saved the user message before adoption"
      );
      const classicWin = closeAfterTest(
        await BrowserTestUtils.openNewBrowserWindow({ aiWindow: false })
      );
      const adoptedTab = await adoptTabToWindow(source.tab, classicWin);

      const conversationRestoredPromise = BrowserTestUtils.waitForEvent(
        source.page.win,
        AIWINDOW_EVENT.OPENED_CONVERSATION
      );
      await adoptTabToWindow(adoptedTab, source.page.win);
      const restoredEvent = await conversationRestoredPromise;

      Assert.equal(
        restoredEvent.detail.conversationId,
        conversationId,
        "Re-adopted tab should restore the original conversation"
      );
      Assert.ok(
        restoredEvent.detail.conversation.messages.some(
          m => m.content?.body === "hello"
        ),
        "Restored conversation should contain the submitted 'hello' message"
      );
    });
  });
});
