/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Moving a Smart Window page to another window", () => {
  const source = useSmartWindowTabMove({ activeConversation: true });

  describe("with an active conversation", () => {
    // Move a smart tab with an active conversation to a smart window and then a classic window.
    // The tab should keep its content and show the toggle button in the classic window.
    describe("moved to another Smart Window", () => {
      let adoptedTab;

      beforeEach(async () => {
        const smartWin2 = closeAfterTest(await openAIWindow());
        adoptedTab = await adoptTabToWindow(source.tab, smartWin2);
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
});
