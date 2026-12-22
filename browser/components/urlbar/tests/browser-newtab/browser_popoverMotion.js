/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// The newtab address bar's view reveals and collapses the way the address
// bar's does. urlbar.css gives that motion to every input whose view is a
// popover, which in a page is what `in-page` allows, so the guard here is
// that the collapse runs at all: without a transition to wait on,
// UrlbarInputBase hands the top layer back in the same task and never takes
// `popover-closing`.

"use strict";

add_setup(async function setup() {
  await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 0]] });
  await useEngineWithoutSuggestions();
});

add_task(async function theCollapseRuns() {
  let tab = await NewtabSearchbarTestUtils.openNewTabPage();

  await NewtabSearchbarTestUtils.promiseAutocompleteResultPopup({
    browser: tab.linkedBrowser,
    value: "https://example.com/",
  });

  // One task, so the collapse is still running when we look at it.
  await NewtabSearchbarTestUtils.spawn(tab.linkedBrowser, [], async () => {
    let utils = NewtabSearchbarContentTestUtils;
    let bar = utils.getUrlbar(content);
    Assert.ok(
      bar.panel.matches(":popover-open"),
      "The view is in the top layer"
    );

    bar.view.close();
    Assert.ok(
      bar.hasAttribute("popover-closing"),
      "The view collapses rather than vanishing"
    );
    Assert.ok(
      bar.panel.matches(":popover-open"),
      "It keeps the top layer to collapse in"
    );

    await utils.promiseViewSettled(content);
    Assert.ok(
      !bar.panel.matches(":popover-open"),
      "The view gives the top layer back once it has collapsed"
    );
  });

  BrowserTestUtils.removeTab(tab);
});
