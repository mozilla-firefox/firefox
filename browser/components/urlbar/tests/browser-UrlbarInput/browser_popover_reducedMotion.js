/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The view is held in the top layer under `popover-closing` until its collapse
// reports finishing, so anything that disturbs the collapse part-way through
// has to leave the view able to hand itself back. Turning reduce-motion on
// mid-collapse takes --urlbar-motion-duration-exit to 0s under the view's own
// `prefers-reduced-motion` rule, which is the cheapest way to change the run
// out from under it.

add_setup(async function setup() {
  await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 0]] });
  UrlbarTestUtils.registerZeroPrefixProvider();
  await PlacesUtils.history.clear();
  await PlacesUtils.bookmarks.eraseEverything();
});

add_task(async function reduceMotionDuringCollapse() {
  await UrlbarTestUtils.promiseAutocompleteResultPopup({ value: "", window });
  Assert.ok(gURLBar.panel.matches(":popover-open"), "View is in the top layer");

  // Not awaited: the collapse has to still be running when the pref flips.
  gURLBar.view.close();
  Assert.ok(gURLBar.hasAttribute("popover-closing"), "Collapse is in flight");

  await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 1]] });

  await TestUtils.waitForCondition(
    () => !gURLBar.hasAttribute("popover-closing"),
    "Collapse finishes and gives up popover-closing"
  );
  Assert.ok(!gURLBar.panel.matches(":popover-open"), "View left the top layer");
  Assert.ok(!gURLBar.hasAttribute("popover-open"), "popover-open is cleared");

  await SpecialPowers.popPrefEnv();
});
