/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { CustomTitlebar } = ChromeUtils.importESModule(
  "moz-src:///browser/modules/CustomTitlebar.sys.mjs"
);

const PREF = "browser.tabs.inTitlebar";

function hasCustomTitlebar(win) {
  return win.document.documentElement.hasAttribute("customtitlebar");
}

function waitForCustomTitlebar(win, expected) {
  return BrowserTestUtils.waitForMutationCondition(
    win.document.documentElement,
    { attributes: true, attributeFilter: ["customtitlebar"] },
    () => hasCustomTitlebar(win) == expected
  );
}

add_task(async function test_each_window_applies_its_own_state() {
  let win = await BrowserTestUtils.openNewBrowserWindow();

  if (!CustomTitlebar.forWindow(win).systemSupported) {
    Assert.ok(
      !hasCustomTitlebar(win) && !hasCustomTitlebar(window),
      "Without system support no window gets a custom titlebar"
    );
    await BrowserTestUtils.closeWindow(win);
    return;
  }

  await SpecialPowers.pushPrefEnv({ set: [[PREF, 1]] });
  await Promise.all([
    waitForCustomTitlebar(window, true),
    waitForCustomTitlebar(win, true),
  ]);

  CustomTitlebar.forWindow(win).allowedBy("test", false);
  Assert.ok(
    !hasCustomTitlebar(win),
    "A condition set in the new window turns off its custom titlebar"
  );
  Assert.ok(
    hasCustomTitlebar(window),
    "The condition leaves the first window's custom titlebar on"
  );

  // Setting and clearing a condition in the first window makes it recompute
  // its titlebar twice, from its own conditions only.
  let first = CustomTitlebar.forWindow(window);
  first.allowedBy("first-window-only", false);
  first.allowedBy("first-window-only", true);
  Assert.ok(
    hasCustomTitlebar(window),
    "Recomputing the first window's titlebar ignores the new window's condition"
  );

  CustomTitlebar.forWindow(win).allowedBy("test", true);
  Assert.ok(
    hasCustomTitlebar(win),
    "Clearing the condition turns the new window's custom titlebar back on"
  );

  await SpecialPowers.pushPrefEnv({ set: [[PREF, 0]] });
  await Promise.all([
    waitForCustomTitlebar(window, false),
    waitForCustomTitlebar(win, false),
  ]);

  await SpecialPowers.popPrefEnv();
  await SpecialPowers.popPrefEnv();
  await BrowserTestUtils.closeWindow(win);
});
