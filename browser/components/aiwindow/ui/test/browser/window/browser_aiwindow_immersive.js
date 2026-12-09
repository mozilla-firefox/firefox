/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Window immersive view", () => {
  // handleAIWindowOptions stamps the propBag browser-init reads pre-paint. It
  // marks the immersive view; first-run hiding is driven solely by
  // updateImmersiveView on location change.
  it("is the only view a new window's arguments stamp", () => {
    const args = AIWindow.handleAIWindowOptions({ aiWindow: true });

    Assert.ok(args, "handleAIWindowOptions returns args for an AI window");
    const propBag = args.queryElementAt(1, Ci.nsIPropertyBag2);
    Assert.ok(
      propBag.hasKey("aiwindow-immersive-view"),
      "propBag carries aiwindow-immersive-view for an immersive open"
    );
    Assert.ok(
      !propBag.hasKey("aiwindow-first-run"),
      "propBag doesn't carry aiwindow-first-run"
    );
  });

  describe("in a Smart Window", () => {
    let win, chromeRoot, mockEngine;

    beforeEach(async () => {
      mockEngine = new MockEngineManager();
      win ??= await openSharedAIWindow();
      chromeRoot = win.document.documentElement;
      await openOnlyAIWindowTab(win);
    });

    afterEach(async () => {
      await mockEngine?.cleanupMocks();
      mockEngine = null;
    });

    describe("on the first run page", () => {
      beforeEach(async () => {
        await promiseNavigateAndLoad(
          win.gBrowser.selectedBrowser,
          FIRSTRUN_URL
        );
      });

      it("sets the immersive view and first run attributes", () => {
        Assert.ok(
          chromeRoot.hasAttribute("aiwindow-immersive-view"),
          "Chrome window has the aiwindow-immersive-view attribute"
        );
        Assert.ok(
          chromeRoot.hasAttribute("aiwindow-first-run"),
          "Chrome window has the aiwindow-first-run attribute"
        );
      });

      it("removes the immersive view and first run attributes after leaving it", async () => {
        await promiseNavigateAndLoad(
          win.gBrowser.selectedBrowser,
          "https://example.com/"
        );

        Assert.ok(
          !chromeRoot.hasAttribute("aiwindow-immersive-view"),
          "After firstrun tab is closed, the chrome window no longer has the aiwindow-immersive-view attribute"
        );
        Assert.ok(
          !chromeRoot.hasAttribute("aiwindow-first-run"),
          "After firstrun tab is closed, the chrome window no longer has the aiwindow-first-run attribute"
        );
      });

      it("hides the address bar", async () => {
        await BrowserTestUtils.waitForMutationCondition(
          chromeRoot,
          { attributes: true },
          () => chromeRoot.hasAttribute("aiwindow-first-run")
        );

        Assert.equal(
          getUrlbarVisibility(win),
          "hidden",
          "Address bar is hidden during first run"
        );
      });

      it("shows the address bar again after leaving it", async () => {
        await promiseNavigateAndLoad(
          win.gBrowser.selectedBrowser,
          "https://example.com/"
        );
        await BrowserTestUtils.waitForMutationCondition(
          chromeRoot,
          { attributes: true },
          () => !chromeRoot.hasAttribute("aiwindow-first-run")
        );

        Assert.equal(
          getUrlbarVisibility(win),
          "visible",
          "Address bar is visible again after leaving first run"
        );
      });

      describe("with the sidebar opened", () => {
        beforeEach(async () => {
          Assert.ok(
            chromeRoot.hasAttribute("aiwindow-immersive-view"),
            "Chrome window has the aiwindow-immersive-view attribute"
          );
          await AIWindowUI.openSidebar(win);
        });

        afterEach(() => {
          AIWindowUI.closeSidebar(win);
        });

        it("keeps the sidebar hidden", () => {
          assertSidebarHidden(win, "when openSidebar called on firstrun page");
        });

        it("shows the sidebar after leaving the first run page", async () => {
          await promiseNavigateAndLoad(
            win.gBrowser.selectedBrowser,
            "https://example.com/"
          );
          await BrowserTestUtils.waitForMutationCondition(
            chromeRoot,
            { attributes: true },
            () => !chromeRoot.hasAttribute("aiwindow-immersive-view")
          );

          assertSidebarVisible(win, "after navigating away from firstrun");
        });

        it("hides the sidebar again on the Smart Window page", async () => {
          await promiseNavigateAndLoad(
            win.gBrowser.selectedBrowser,
            "https://example.com/"
          );
          await BrowserTestUtils.waitForMutationCondition(
            chromeRoot,
            { attributes: true },
            () => !chromeRoot.hasAttribute("aiwindow-immersive-view")
          );
          assertSidebarVisible(win, "after navigating away from firstrun");

          await promiseNavigateAndLoad(
            win.gBrowser.selectedBrowser,
            AIWINDOW_URL
          );
          await BrowserTestUtils.waitForMutationCondition(
            chromeRoot,
            { attributes: true },
            () => chromeRoot.hasAttribute("aiwindow-immersive-view")
          );

          assertSidebarHidden(win, "when viewing AI Window URL");
        });
      });
    });

    describe("on the Smart Window page", () => {
      beforeEach(async () => {
        await BrowserTestUtils.waitForMutationCondition(
          chromeRoot,
          { attributes: true },
          () => chromeRoot.hasAttribute("aiwindow-immersive-view")
        );
      });

      // The immersive-but-not-first-run case.
      it("shows the address bar", () => {
        Assert.equal(
          getUrlbarVisibility(win),
          "visible",
          "Address bar is visible on the immersive Smart Window new tab"
        );
      });

      it("hides the Ask button", () => {
        Assert.ok(
          win.document.getElementById("smartwindow-ask-button").hidden,
          "Ask button is hidden in fullpage mode (aiwindow-immersive-view)"
        );
      });

      it("shows the Ask button after leaving it", async () => {
        const askButton = win.document.getElementById("smartwindow-ask-button");
        Assert.ok(askButton.hidden, "Ask button is hidden in fullpage mode");

        await promiseNavigateAndLoad(
          win.gBrowser.selectedBrowser,
          "https://example.com/"
        );

        Assert.ok(
          !askButton.hidden,
          "Ask button is visible after navigating away from fullpage mode"
        );
      });
    });
  });
});

/**
 * @param {ChromeWindow} win
 * @returns {string} The address bar container's computed visibility.
 */
function getUrlbarVisibility(win) {
  return win.getComputedStyle(win.document.getElementById("urlbar-container"))
    .visibility;
}

/**
 * Asserts that the sidebar box and splitter are hidden.
 *
 * @param {ChromeWindow} win
 * @param {string} context - When, appended to the assertion messages
 */
function assertSidebarHidden(win, context) {
  const box = win.document.getElementById(AIWindowUI.BOX_ID);
  const splitter = win.document.getElementById(AIWindowUI.SPLITTER_ID);
  const isHidden = el =>
    el.collapsed || win.getComputedStyle(el).display === "none";

  Assert.ok(isHidden(box), `Box should be hidden ${context}`);
  Assert.ok(isHidden(splitter), `Splitter should be hidden ${context}`);
}

/**
 * Asserts that the sidebar box and splitter are shown and the sidebar open.
 *
 * @param {ChromeWindow} win
 * @param {string} context - When, appended to the assertion messages
 */
function assertSidebarVisible(win, context) {
  const box = win.document.getElementById(AIWindowUI.BOX_ID);
  const splitter = win.document.getElementById(AIWindowUI.SPLITTER_ID);

  Assert.ok(!box.collapsed, `Box should be visible ${context}`);
  Assert.ok(!splitter.collapsed, `Splitter should be visible ${context}`);
  Assert.equal(
    AIWindowUI.isSidebarOpen(win),
    true,
    `Sidebar should be open ${context}`
  );
}
