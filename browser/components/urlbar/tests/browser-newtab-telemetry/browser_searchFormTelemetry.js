/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

// Tests the sap.search_form_counts event on the regular and private newtab
// searchbars.

"use strict";

const CONFIG = [{ identifier: "defaultEngine" }];

add_setup(async function () {
  await SearchTestUtils.updateRemoteSettingsConfig(CONFIG);
  await SearchTestUtils.installSearchExtension({
    name: "ExtensionEngine",
    search_url: "https://example.org/search",
    search_url_get_params: "q={searchTerms}",
  });
});

/**
 * Shift-clicks an engine in the search mode switcher.
 *
 * @param {MozBrowser} browser
 * @param {string} engineName
 * @param {string} value
 */
async function shiftClickEngine(browser, engineName, value) {
  let loaded = BrowserTestUtils.browserLoaded(browser);
  await NewtabSearchbarTestUtils.spawn(
    browser,
    [engineName, value],
    async (name, searchString) => {
      let utils = NewtabSearchbarContentTestUtils;
      await utils.search(content, { value: searchString });
      let popup = await utils.openSearchModeSwitcher(content);
      EventUtils.synthesizeMouseAtCenter(
        popup.querySelector(`[data-engine-name="${name}"]`),
        { shiftKey: true },
        content
      );
    }
  );
  await loaded;
}

add_telemetry_task(async function appProvided(browser, privateMode) {
  await shiftClickEngine(browser, "defaultEngine", "");

  let events = Glean.sap.searchFormCounts.testGetValue();
  Assert.equal(events.length, 1, "Event was recorded");
  let expectedSource = getSapName(privateMode);
  Assert.equal(events[0].extra.source, expectedSource, "Source is correct");
  Assert.equal(events[0].extra.provider_id, "defaultEngine", "Id is correct");
});

add_telemetry_task(async function extension(browser, privateMode) {
  await shiftClickEngine(browser, "ExtensionEngine", "");

  let events = Glean.sap.searchFormCounts.testGetValue();
  Assert.equal(events.length, 1, "Event was recorded");
  let expectedSource = getSapName(privateMode);
  Assert.equal(events[0].extra.source, expectedSource, "Source is correct");
  Assert.equal(events[0].extra.provider_id, "other", "Id is correct");
});

add_telemetry_task(async function actualSearch(browser) {
  await shiftClickEngine(browser, "defaultEngine", "foo");

  Assert.equal(
    Glean.sap.searchFormCounts.testGetValue(),
    null,
    "No search form event was recorded"
  );
});
