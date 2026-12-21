/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

// The New Tab search bar fetches the heuristic result for a typed value, which
// forces keyword lookup, so a value with an unknown scheme is searched for even
// when keyword.enabled is false. A schemeless value does not get the http://
// the heuristic result added.

"use strict";

const { UrlbarParent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/urlbar/actors/UrlbarParent.sys.mjs"
);

add_setup(useEngineWithoutSuggestions);

add_task(async function typedURLFetchesHeuristic() {
  await SpecialPowers.pushPrefEnv({ set: [["keyword.enabled", false]] });

  const VALUE = "define:word";
  let tab = await NewtabSearchbarTestUtils.openNewTabPage();
  let browser = tab.linkedBrowser;

  // Set the value without querying, so the bar has no result for it.
  await NewtabSearchbarTestUtils.spawn(browser, [VALUE], async value => {
    let urlbar = NewtabSearchbarContentTestUtils.getUrlbar(content);
    urlbar.focus();
    urlbar.value = value;
  });

  let receiveMessageSpy = sinon.spy(UrlbarParent.prototype, "receiveMessage");
  registerCleanupFunction(() => receiveMessageSpy.restore());
  let engine = await SearchService.getDefault();
  let expectedURL = engine.getSubmission(VALUE).uri.spec;
  let loaded = BrowserTestUtils.browserLoaded(browser, false, expectedURL);
  await BrowserTestUtils.synthesizeKey("KEY_Enter", {}, browser);
  await loaded;

  let messageNames = receiveMessageSpy.getCalls().map(c => c.args[0].name);
  Assert.ok(
    messageNames.includes("ResolveFallbackNavigation"),
    "The heuristic result was fetched first"
  );

  receiveMessageSpy.restore();
  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function schemelessHeuristicIsNotGivenHttp() {
  let tab = await NewtabSearchbarTestUtils.openNewTabPage();
  let browser = tab.linkedBrowser;

  await NewtabSearchbarTestUtils.promiseAutocompleteResultPopup({
    browser,
    value: "example.com",
  });
  let { result } = await NewtabSearchbarTestUtils.getDetailsOfResultAt(
    browser,
    0
  );
  Assert.ok(result.heuristic, "The first result is the heuristic");
  Assert.equal(
    result.payload.url,
    // eslint-disable-next-line sdl/no-insecure-url
    "http://example.com/",
    "The heuristic result added http://"
  );

  // Open it in a new tab, so the bar keeps the value the pick set.
  let opened = BrowserTestUtils.waitForNewTab(gBrowser, null, false);
  await BrowserTestUtils.synthesizeKey("KEY_Enter", { altKey: true }, browser);
  let newTab = await opened;

  let { value } = await NewtabSearchbarTestUtils.getState(browser);
  Assert.equal(value, "example.com/", "The bar did not show http://");

  BrowserTestUtils.removeTab(newTab);
  BrowserTestUtils.removeTab(tab);
});
