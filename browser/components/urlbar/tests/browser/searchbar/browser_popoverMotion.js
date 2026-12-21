/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The search bar's view reveals and collapses the way the address bar's does.
// urlbar.css gives that motion to every input whose view is a popover, so the
// guard here is that the collapse runs at all: without a transition to wait
// on, UrlbarInputBase hands the top layer back in the same task and never
// takes `popover-closing`.

add_setup(async function setup() {
  await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 0]] });
  SearchbarTestUtils.registerZeroPrefixProvider("searchbar");
});

add_task(async function theCollapseRuns() {
  let searchbar = document.getElementById("searchbar-new");

  await SearchbarTestUtils.promiseAutocompleteResultPopup({
    value: "",
    window,
  });
  Assert.ok(
    searchbar.panel.matches(":popover-open"),
    "The view is in the top layer"
  );

  // Not awaited: the collapse has to still be running when we look.
  searchbar.view.close();
  Assert.ok(
    searchbar.hasAttribute("popover-closing"),
    "The view collapses rather than vanishing"
  );
  Assert.ok(
    searchbar.panel.matches(":popover-open"),
    "It keeps the top layer to collapse in"
  );

  await SearchbarTestUtils.promiseViewSettled(window);
  Assert.ok(
    !searchbar.panel.matches(":popover-open"),
    "The view gives the top layer back once it has collapsed"
  );
});
