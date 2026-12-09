/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("browser.smartwindow.sidebar.emptyCloseCount");
  });

  // These tests need motion. Push it once for the file: on Windows each change
  // of this pref took about twice as long as the one before it, so flipping it
  // around every test timed the file out.
  await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 0]] });
  win = await openSidebarTestWindow();
  await TestUtils.waitForCondition(
    () => !win.matchMedia("(prefers-reduced-motion: reduce)").matches,
    "Wait for reduced motion to turn off"
  );
});

describe("Smart Window sidebar slide animation", () => {
  let box;
  let mockEngine;

  beforeEach(async () => {
    mockEngine = new MockEngineManager();
    box = win.document.getElementById(AIWindowUI.BOX_ID);
    await openOnlyAIWindowTab(win);
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      "https://example.com/"
    );
    Assert.ok(AIWindowUI.isSidebarOpen(win), "Sidebar should start open");
  });

  afterEach(async () => {
    await mockEngine.cleanupMocks();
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
    AIWindowUI.closeSidebar(win);

    AIWindowUI.toggleSidebar(win);

    Assert.greater(
      box.getAnimations().length,
      0,
      "Opening via the Ask button should animate"
    );
    await waitForSidebarOpen(win);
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
