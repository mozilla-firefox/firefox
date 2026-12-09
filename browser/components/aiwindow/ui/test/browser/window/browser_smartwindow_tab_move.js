/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { TabStateFlusher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs"
);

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
  let mockEngineManager;
  let smartWin;
  let smartTab;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    smartWin = closeAfterTest(await openAIWindow());
    smartTab = await addSmartTab(smartWin);
  });

  afterEach(async () => {
    await closeTestWindows();
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
  });

  // Move a smart tab without conversation to a classic window.
  // The tab should be redirected to the classic new tab page.
  describe("without a conversation", () => {
    it("redirects it to the classic new tab page in a Classic Window", async () => {
      const classicWin = closeAfterTest(
        await BrowserTestUtils.openNewBrowserWindow({ aiWindow: false })
      );

      const adoptedTab = await adoptTabToWindow(smartTab, classicWin);

      Assert.ok(
        !AIWindow.isAIWindowActive(classicWin),
        "Classic window should remain classic after adopting a smart tab"
      );
      await TestUtils.waitForCondition(
        () => adoptedTab.linkedBrowser.currentURI.spec === "about:newtab",
        "Wait for the classic new tab page"
      );
      Assert.equal(
        adoptedTab.linkedBrowser.currentURI.spec,
        "about:newtab",
        "Smart tab without conversation should redirect to classic new tab"
      );
    });
  });

  describe("with an active conversation", () => {
    beforeEach(async () => {
      await BrowserTestUtils.switchTab(smartWin.gBrowser, smartTab);
      await simulateActiveConversation(smartTab);
    });

    // Move a smart tab with an active conversation to a classic window.
    // The tab should keep its content and show the toggle button.
    describe("moved to a Classic Window", () => {
      let classicWin;
      let adoptedTab;

      beforeEach(async () => {
        classicWin = closeAfterTest(
          await BrowserTestUtils.openNewBrowserWindow({ aiWindow: false })
        );
        // Keep the Smart Window focused while its tab moves, as when the
        // Classic Window opened first.
        await SimpleTest.promiseFocus(smartWin);
        adoptedTab = await adoptTabToWindow(smartTab, classicWin);
      });

      it("keeps its content and shows the Smartbar toggle button", async () => {
        Assert.ok(
          !AIWindow.isAIWindowActive(classicWin),
          "Classic window should remain classic after adopting a smart tab with conversation"
        );
        Assert.equal(
          adoptedTab.linkedBrowser.currentURI.spec,
          AIWINDOW_URL,
          "Smart tab with conversation should keep its content"
        );
        await assertToggleButtonVisibility(adoptedTab);
      });

      it("shows a working Smartbar once moved back to the Smart Window", async () => {
        await assertToggleButtonVisibility(adoptedTab);

        const reAdoptedTab = await adoptTabToWindow(adoptedTab, smartWin);

        Assert.ok(
          AIWindow.isAIWindowActive(smartWin),
          "Smart window should still be a smart window after re-adopting the tab"
        );
        await assertSmartBarVisibility(reAdoptedTab);
        Assert.equal(
          reAdoptedTab.linkedBrowser.currentURI.spec,
          AIWINDOW_URL,
          "Re-adopted tab should keep its AI window content"
        );

        // waiting for focus stabilizes flaky test here
        await SimpleTest.promiseFocus(smartWin);
        // adoptTab leaves the tab in the background, where the Smartbar can't
        // take focus.
        await BrowserTestUtils.switchTab(smartWin.gBrowser, reAdoptedTab);

        // Verify the CTA button is functional after re-adoption, testing that the
        // actor connection and SmartbarInput currentPage guard are both working.
        await typeInSmartbar(reAdoptedTab.linkedBrowser, "hello");

        await SpecialPowers.spawn(reAdoptedTab.linkedBrowser, [], async () => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          await ContentTaskUtils.waitForCondition(
            () => smartbar.smartbarAction === "chat",
            "CTA button should show 'chat' action after typing"
          );
        });
      });
    });

    // Move a smart tab with an active conversation to a smart window and then a classic window.
    // The tab should keep its content and show the toggle button in the classic window.
    describe("moved to another Smart Window", () => {
      let adoptedTab;

      beforeEach(async () => {
        const smartWin2 = closeAfterTest(await openAIWindow());
        adoptedTab = await adoptTabToWindow(smartTab, smartWin2);
      });

      it("stays a Smart Window page", () => {
        Assert.equal(
          adoptedTab.linkedBrowser.currentURI.spec,
          AIWINDOW_URL,
          "Smart tab should continue being a smart tab when adopted by a smart window"
        );
      });

      it("keeps its content when then moved to a Classic Window", async () => {
        const classicWin = closeAfterTest(
          await BrowserTestUtils.openNewBrowserWindow({ aiWindow: false })
        );

        const adoptedTab2 = await adoptTabToWindow(adoptedTab, classicWin);

        Assert.ok(
          !AIWindow.isAIWindowActive(classicWin),
          "Classic window should remain classic after adopting a smart tab with conversation"
        );
        Assert.equal(
          adoptedTab2.linkedBrowser.currentURI.spec,
          AIWINDOW_URL,
          "Smart tab with conversation should keep its content"
        );
      });
    });
  });

  // Drag a smart tab with an active conversation to a classic window and back to a smart window.
  // The conversation should be restored in the re-adopted smart tab.
  describe("with a saved conversation", () => {
    let restoreSignIn;

    beforeEach(async () => {
      restoreSignIn = skipSignIn();
      await BrowserTestUtils.switchTab(smartWin.gBrowser, smartTab);
    });

    afterEach(() => {
      restoreSignIn?.();
      restoreSignIn = null;
    });

    it("restores the conversation once moved to a Classic Window and back", async () => {
      await typeInSmartbar(smartTab.linkedBrowser, "hello");
      await submitSmartbar(smartTab.linkedBrowser);
      await mockEngineManager.respondTo({ purpose: "chat", response: "Mock" });
      const conversationId = smartTab.linkedBrowser.getAttribute(
        "data-conversation-id"
      );
      Assert.ok(
        conversationId,
        "Tab should have a conversation ID after submitting"
      );
      await waitForSavedUserMessage(conversationId, "hello");
      const classicWin = closeAfterTest(
        await BrowserTestUtils.openNewBrowserWindow({ aiWindow: false })
      );
      const adoptedTab = await adoptTabToWindow(smartTab, classicWin);

      const conversationRestoredPromise = BrowserTestUtils.waitForEvent(
        smartWin,
        "ai-window:opened-conversation"
      );
      await adoptTabToWindow(adoptedTab, smartWin);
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

/**
 * @param {ChromeWindow} win
 * @returns {Promise<MozTabbrowserTab>} A loaded background tab showing the
 *   Smart Window page.
 */
async function addSmartTab(win) {
  const tab = BrowserTestUtils.addTab(win.gBrowser, AIWINDOW_URL);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  return tab;
}

/**
 * Marks the tab's Smart Window page as showing a chat, without one.
 *
 * @param {MozTabbrowserTab} tab
 */
async function simulateActiveConversation(tab) {
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    aiWindowElement.classList.add("chat-active");
  });
}

/**
 * Moves a tab to another window.
 *
 * @param {MozTabbrowserTab} tab
 * @param {ChromeWindow} targetWin
 * @returns {Promise<MozTabbrowserTab>} The tab in `targetWin`.
 */
async function adoptTabToWindow(tab, targetWin) {
  const tabOpenPromise = BrowserTestUtils.waitForEvent(
    targetWin.gBrowser.tabContainer,
    "TabOpen"
  );
  targetWin.gBrowser.adoptTab(tab);
  const { target: adoptedTab } = await tabOpenPromise;
  return adoptedTab;
}

/**
 * Waits for the Smartbar toggle button to show on the tab's page.
 *
 * @param {MozTabbrowserTab} tab
 */
async function assertToggleButtonVisibility(tab) {
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    await ContentTaskUtils.waitForCondition(() => {
      const el = content.document.querySelector("ai-window");
      const btn = el?.shadowRoot?.querySelector("#smartbar-toggle-button");
      return btn && !btn.hidden;
    }, "Toggle button should be visible");
  });
}

/**
 * Waits for the Smartbar to show on the tab's page.
 *
 * @param {MozTabbrowserTab} tab
 */
async function assertSmartBarVisibility(tab) {
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    await ContentTaskUtils.waitForCondition(() => {
      const el = content.document.querySelector("ai-window");
      const smartbar = el?.smartbar;
      return smartbar && !smartbar.hidden;
    }, "Smartbar should be visible");
  });
}

/**
 * Waits for the chat store to save a conversation with a user message.
 *
 * @param {string} conversationId
 * @param {string} body - The message text
 */
async function waitForSavedUserMessage(conversationId, body) {
  await TestUtils.waitForCondition(async () => {
    const saved = await AIWindow.chatStore.findConversationById(conversationId);
    return saved?.messages.some(m => m.content?.body === body);
  }, "Wait for the conversation to be saved");
}
