/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

// These tests need motion. Push it once for the file: on Windows each change
// of this pref took about twice as long as the one before it, so flipping it
// around every test timed the file out.
useFilePrefs([["ui.prefersReducedMotion", 0]]);

add_setup(async function () {
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("browser.smartwindow.sidebar.emptyCloseCount");
  });
});

describe("Smart Window sidebar slide animation", () => {
  const page = useSidebarTestWindow({ engine: true });
  let box;

  add_setup(async () => {
    const reducedMotion = page.win.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );
    if (reducedMotion.matches) {
      await BrowserTestUtils.waitForEvent(
        reducedMotion,
        "change",
        false,
        event => !event.matches
      );
    }
  });

  beforeEach(async () => {
    ({ win } = page);
    box = win.document.getElementById(AIWindowUI.BOX_ID);
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      "https://example.com/"
    );
    Assert.ok(AIWindowUI.isSidebarOpen(win), "Sidebar should start open");
  });

  it("slides closed from the Close button", async () => {
    AIWindowUI.closeSidebar(win, "toggle");

    Assert.greater(
      box.getAnimations().length,
      0,
      "Closing via the Close button should animate"
    );
    await waitForSidebarClosed(win);
  });

  it("slides open from the Ask button", async () => {
    const { smartbar } = await waitForSidebarAIWindow(win);
    AIWindowUI.closeSidebar(win);
    await SimpleTest.promiseFocus(win.gBrowser.selectedBrowser);
    const events = [];
    const shown = BrowserTestUtils.waitForEvent(
      win,
      AIWINDOW_EVENT.SIDEBAR_SHOWN
    ).then(() => events.push("shown"));
    const focused = BrowserTestUtils.waitForEvent(
      smartbar.inputField,
      "focusin"
    ).then(() => events.push("focused"));

    AIWindowUI.toggleSidebar(win);

    Assert.greater(
      box.getAnimations().length,
      0,
      "Opening via the Ask button should animate"
    );
    await Promise.all([shown, focused]);
    Assert.deepEqual(events, ["shown", "focused"], "Focus follows the slide");
    Assert.ok(smartbar.matches(":focus-within"), "The Smartbar has focus");
  });

  it("closes instantly on a sourceless close", async () => {
    AIWindowUI.closeSidebar(win);

    Assert.equal(
      box.getAnimations().length,
      0,
      "A sourceless close should commit instantly without animating"
    );
    Assert.ok(!AIWindowUI.isSidebarOpen(win), "Sidebar should be closed");
  });

  it("opens instantly from openSidebar", async () => {
    AIWindowUI.closeSidebar(win);

    const openPromise = AIWindowUI.openSidebar(win);

    Assert.equal(
      box.getAnimations().length,
      0,
      "openSidebar should commit instantly without animating"
    );
    Assert.ok(AIWindowUI.isSidebarOpen(win), "Sidebar should be open");
    await openPromise;
  });
});
