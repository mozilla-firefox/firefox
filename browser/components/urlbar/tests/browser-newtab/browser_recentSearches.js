/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// The newtab search bar's zero-prefix view follows the address bar's Recent
// Searches setting.

"use strict";

add_setup(async function () {
  await SearchTestUtils.installSearchExtension({}, { setAsDefault: true });
  await NewtabSearchbarTestUtils.formHistory.add(["a recent search"]);
});

add_task(async function shownWhenEnabled() {
  Assert.equal(
    await countRecentSearches(),
    1,
    "The zero-prefix view lists the recent search"
  );
});

add_task(async function hiddenWhenSuggestPrefDisabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.suggest.recentsearches", false]],
  });
  Assert.equal(
    await countRecentSearches(),
    0,
    "The zero-prefix view lists no recent search"
  );
  await SpecialPowers.popPrefEnv();
});

add_task(async function hiddenWhenFeatureGateDisabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.recentsearches.featureGate", false]],
  });
  Assert.equal(
    await countRecentSearches(),
    0,
    "The zero-prefix view lists no recent search"
  );
  await SpecialPowers.popPrefEnv();
});

async function countRecentSearches() {
  let tab = await NewtabSearchbarTestUtils.openNewTabPage();
  await NewtabSearchbarTestUtils.promiseAutocompleteResultPopup({
    browser: tab.linkedBrowser,
    value: "",
  });
  let count = await NewtabSearchbarTestUtils.spawn(
    tab.linkedBrowser,
    [],
    async () => {
      let utils = NewtabSearchbarContentTestUtils;
      let n = 0;
      for (let i = 0; i < utils.getResultCount(content); i++) {
        if (
          utils.getRowAt(content, i).result.providerName ==
          "UrlbarProviderRecentSearches"
        ) {
          n++;
        }
      }
      return n;
    }
  );
  BrowserTestUtils.removeTab(tab);
  return count;
}
