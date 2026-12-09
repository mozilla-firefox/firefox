/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Window as the default window", () => {
  describe("onFirstWindowReady", () => {
    afterEach(closeTestWindows);

    describe("when the default-window pref is on", () => {
      usePrefs([[PREF_IS_DEFAULT_WINDOW, true]]);

      describe("and the user is signed in", () => {
        let restoreSignIn;

        beforeEach(() => {
          restoreSignIn = skipSignIn();
        });

        afterEach(() => {
          restoreSignIn?.();
          restoreSignIn = null;
        });

        it("promotes the window to a Smart Window", async () => {
          const win = closeAfterTest(
            await BrowserTestUtils.openNewBrowserWindow()
          );

          await AIWindow.onFirstWindowReady(win);

          Assert.ok(
            win.document.documentElement.hasAttribute("ai-window"),
            "Window is promoted to Smart when default-window pref is on and user is signed in"
          );
        });

        it("leaves a private window classic", async () => {
          const win = closeAfterTest(
            await BrowserTestUtils.openNewBrowserWindow({ private: true })
          );

          await AIWindow.onFirstWindowReady(win);

          Assert.ok(
            !win.document.documentElement.hasAttribute("ai-window"),
            "Private windows are not promoted to Smart even when the default pref is on"
          );
        });
      });

      describe("and the user declines sign-in", () => {
        let authStub;

        beforeEach(() => {
          authStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(false);
        });

        afterEach(() => {
          authStub?.restore();
          authStub = null;
        });

        it("leaves the window classic", async () => {
          const win = closeAfterTest(
            await BrowserTestUtils.openNewBrowserWindow()
          );

          await AIWindow.onFirstWindowReady(win);

          Assert.ok(
            !win.document.documentElement.hasAttribute("ai-window"),
            "Window stays classic when the user declines sign-in"
          );
        });
      });
    });

    describe("when the default-window pref is off", () => {
      usePrefs([[PREF_IS_DEFAULT_WINDOW, false]]);

      it("leaves the window classic", async () => {
        const win = closeAfterTest(
          await BrowserTestUtils.openNewBrowserWindow()
        );

        await AIWindow.onFirstWindowReady(win);

        Assert.ok(
          !win.document.documentElement.hasAttribute("ai-window"),
          "Window stays classic when default-window pref is off"
        );
      });
    });
  });

  describe("getFirstWindowArgs with the home page at startup", () => {
    usePrefs([["browser.startup.page", 1]]);

    describe("when Smart Window is the default", () => {
      usePrefs([[PREF_IS_DEFAULT_WINDOW, true]]);

      describe("and the user has signed in", () => {
        usePrefs([["browser.smartwindow.tos.consentTime", 1]]);

        it("substitutes the Smart Window page for about:home", () => {
          Assert.equal(
            getFirstWindowArgs(),
            AIWINDOW_URL,
            "Substitutes about:home with AIWINDOW_URL when Smart Window is default"
          );
        });

        describe("before completing first run", () => {
          usePrefs([["browser.smartwindow.firstrun.hasCompleted", false]]);

          it("substitutes the first run page for about:home", () => {
            Assert.equal(
              getFirstWindowArgs(),
              FIRSTRUN_URL,
              "Substitutes about:home with FIRSTRUN_URL when firstrun is incomplete"
            );
          });
        });

        describe("with a custom homepage", () => {
          usePrefs([["browser.startup.homepage", "https://example.com/"]]);

          it("keeps the custom homepage", () => {
            Assert.equal(
              getFirstWindowArgs(),
              "https://example.com/",
              "Does NOT substitute when user has a custom homepage"
            );
          });
        });
      });

      describe("and the user has never signed in", () => {
        usePrefs([["browser.smartwindow.tos.consentTime", 0]]);

        it("keeps about:home", () => {
          Assert.equal(
            getFirstWindowArgs(),
            "about:home",
            "Does NOT substitute when user has never signed in"
          );
        });
      });
    });

    describe("when Smart Window is not the default", () => {
      usePrefs([
        [PREF_IS_DEFAULT_WINDOW, false],
        ["browser.smartwindow.tos.consentTime", 1],
      ]);

      it("keeps about:home", () => {
        Assert.equal(
          getFirstWindowArgs(),
          "about:home",
          "Does NOT substitute when Smart Window is not default"
        );
      });
    });
  });
});

/**
 * @returns {string} The URLs the first window of a session would open.
 */
function getFirstWindowArgs() {
  return Cc["@mozilla.org/browser/clh;1"]
    .getService(Ci.nsIBrowserHandler)
    .getFirstWindowArgs();
}
