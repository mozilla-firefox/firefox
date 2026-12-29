/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Moving a Smart Window page to another window", () => {
  const source = useSmartWindowTabMove({ activeConversation: true });

  describe("with an active conversation", () => {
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
        await SimpleTest.promiseFocus(source.page.win);
        adoptedTab = await adoptTabToWindow(source.tab, classicWin);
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

        const reAdoptedTab = await adoptTabToWindow(
          adoptedTab,
          source.page.win
        );

        Assert.ok(
          AIWindow.isAIWindowActive(source.page.win),
          "Smart window should still be a smart window after re-adopting the tab"
        );
        await assertSmartBarVisibility(reAdoptedTab);
        Assert.equal(
          reAdoptedTab.linkedBrowser.currentURI.spec,
          AIWINDOW_URL,
          "Re-adopted tab should keep its AI window content"
        );

        // waiting for focus stabilizes flaky test here
        await SimpleTest.promiseFocus(source.page.win);
        // adoptTab leaves the tab in the background, where the Smartbar can't
        // take focus.
        await BrowserTestUtils.switchTab(
          source.page.win.gBrowser,
          reAdoptedTab
        );

        // Verify the CTA button is functional after re-adoption, testing that the
        // actor connection and SmartbarInput currentPage guard are both working.
        await typeInSmartbar(reAdoptedTab.linkedBrowser, "hello");

        await waitForSmartbarAction(reAdoptedTab.linkedBrowser, "chat");
      });
    });
  });
});

/**
 * Waits for the Smartbar toggle button to show on the tab's page.
 *
 * @param {MozTabbrowserTab} tab
 */
async function assertToggleButtonVisibility(tab) {
  const root = AIWindowUI.findAiWindow(tab.linkedBrowser).shadowRoot;
  await waitForChange(
    root,
    () => {
      const btn = root.querySelector("#smartbar-toggle-button");
      return btn && !btn.hidden;
    },
    "Wait for the Smartbar toggle button to show"
  );
}

/**
 * Waits for the Smartbar to show on the tab's page.
 *
 * @param {MozTabbrowserTab} tab
 */
async function assertSmartBarVisibility(tab) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(tab.linkedBrowser);
  await waitForAttribute(
    smartbar,
    "hidden",
    () => !smartbar.hidden,
    "Smartbar should be visible"
  );
}
