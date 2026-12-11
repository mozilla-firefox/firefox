/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// Tests `newtab_searchbar` and `private_newtab_searchbar` labels of
// urlbar.zeroprefix2. The view lives in a content process, so the counters
// travel over Glean's IPC.

"use strict";

const METRICS = ["abandonment", "engagement", "exposure"];

add_setup(async function () {
  await SearchTestUtils.installSearchExtension({}, { setAsDefault: true });
});

// A recent search, so the zero-prefix query has something to show and the
// view opens the way it does for a user who has searched before.
function addRecentSearch() {
  return NewtabSearchbarTestUtils.formHistory.add(["a recent search"]);
}

add_telemetry_task(async function abandonment(browser, privateMode) {
  await addRecentSearch();

  await showZeroPrefix(browser);
  await checkCounters(privateMode, { exposure: 1 });

  await NewtabSearchbarTestUtils.blur(browser);
  await NewtabSearchbarTestUtils.waitForViewClosed(browser);
  await checkCounters(privateMode, { abandonment: 1 });
});

add_telemetry_task(async function engagement(browser, privateMode) {
  await addRecentSearch();

  await showZeroPrefix(browser);
  await checkCounters(privateMode, { exposure: 1 });

  let loaded = BrowserTestUtils.browserLoaded(browser);
  await BrowserTestUtils.synthesizeKey("KEY_ArrowDown", {}, browser);
  await BrowserTestUtils.synthesizeKey("KEY_Enter", {}, browser);
  await loaded;
  await checkCounters(privateMode, { engagement: 1 });
});

// A search that isn't zero prefix counts into nothing.
add_telemetry_task(async function notZeroPrefix(browser, privateMode) {
  await addRecentSearch();

  await NewtabSearchbarTestUtils.promiseAutocompleteResultPopup({
    browser,
    value: "a recent",
  });
  await NewtabSearchbarTestUtils.blur(browser);
  await NewtabSearchbarTestUtils.waitForViewClosed(browser);
  await checkCounters(privateMode, {});
});

async function showZeroPrefix(browser) {
  await NewtabSearchbarTestUtils.promiseAutocompleteResultPopup({
    browser,
    value: "",
  });

  Assert.greater(
    await NewtabSearchbarTestUtils.getResultCount(browser),
    0,
    "There should be at least one row in the zero prefix view"
  );
}

/**
 * Asserts the counters recorded since the previous call and resets them.
 *
 * @param {boolean} privateMode
 *   Whether the page is about:privatebrowsing.
 * @param {object} expected
 *   Maps metric names to the value expected under the SAP's label.
 *   Metrics left out are expected not to have been recorded at all.
 */
async function checkCounters(privateMode, expected) {
  let sapName = getSapName(privateMode);
  await Services.fog.testFlushAllChildren();
  for (let metric of METRICS) {
    Assert.strictEqual(
      Glean.urlbarZeroprefix2[metric][sapName].testGetValue(),
      expected[metric] ?? null,
      `urlbar.zeroprefix2.${metric}["${sapName}"]`
    );
  }
  Services.fog.testResetFOG();
}
