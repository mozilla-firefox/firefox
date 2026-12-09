/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PREF_LAST_USAGE_TIME = "browser.smartwindow.lastSmartWindowUsageTime";

describe("Smart Window last usage time", () => {
  let restoreSignIn;

  beforeEach(() => {
    Services.prefs.clearUserPref(PREF_LAST_USAGE_TIME);
    restoreSignIn = skipSignIn();
  });

  afterEach(async () => {
    await closeTestWindows();
    restoreSignIn?.();
    restoreSignIn = null;
  });

  it("is recorded when a Smart Window switches to Classic", async () => {
    const win = closeAfterTest(await openAIWindow());
    Assert.ok(AIWindow.isAIWindowActive(win), "Window should start in AI mode");
    const before = Math.floor(Date.now() / 1000);

    AIWindow.toggleAIWindow(win, false);

    Assert.ok(
      !AIWindow.isAIWindowActive(win),
      "Window should be in classic mode"
    );
    assertUsageTimeSince(before);
  });

  it("is recorded while another Smart Window stays open", async () => {
    const win1 = closeAfterTest(await openAIWindow());
    closeAfterTest(await openAIWindow());

    AIWindow.toggleAIWindow(win1, false);

    Assert.ok(
      Services.prefs.prefHasUserValue(PREF_LAST_USAGE_TIME),
      "Usage should be recorded even while another AI window is open"
    );
    Assert.ok(
      AIWindow.hasActiveAIWindows(),
      "A Smart Window is still active while win2 remains"
    );
  });

  it("is recorded when a Smart Window closes", async () => {
    const win = closeAfterTest(await openAIWindow());
    Assert.ok(AIWindow.isAIWindowActive(win), "Window should be in AI mode");
    const before = Math.floor(Date.now() / 1000);

    await BrowserTestUtils.closeWindow(win);

    assertUsageTimeSince(before);
  });
});

/**
 * Asserts that the recorded last usage time, in seconds, lies between `before`
 * and now.
 *
 * @param {number} before - Seconds since the epoch, read before the action
 */
function assertUsageTimeSince(before) {
  const stored = Services.prefs.getIntPref(PREF_LAST_USAGE_TIME, 0);
  const after = Math.floor(Date.now() / 1000);
  Assert.ok(
    stored >= before && stored <= after,
    `Stored timestamp (${stored}) should be around now (${before}-${after})`
  );
}
