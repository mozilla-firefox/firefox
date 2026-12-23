/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AddonTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/AddonTestUtils.sys.mjs"
);

const { ActionsProviderQuickActions } = ChromeUtils.importESModule(
  "moz-src:///browser/components/urlbar/ActionsProviderQuickActions.sys.mjs"
);

const { CustomizableUITestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/CustomizableUITestUtils.sys.mjs"
);

const { SearchSERPTelemetry, SearchSERPTelemetryUtils } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/search/SearchSERPTelemetry.sys.mjs"
  );

const PRINT_POSTDATA_URL =
  "http://mochi.test:8888/browser/browser/components/urlbar/tests/browser/print_postdata.sjs";

const CONFIG = [
  {
    identifier: "default-engine",
    base: {
      urls: {
        search: { base: "https://example.com", searchTermParamName: "q" },
      },
    },
  },
  {
    identifier: "non-default-engine",
    base: {
      urls: {
        search: { base: "https://example.net", searchTermParamName: "q" },
      },
    },
  },
  {
    identifier: "config-engine",
    base: {
      urls: {
        search: { base: "https://example.org", searchTermParamName: "q" },
      },
    },
    // Only enable in particular locale so it is not installed by default.
    variants: [{ environment: { locales: ["sl"] } }],
  },
  {
    identifier: "de-engine",
    base: {
      urls: {
        search: { base: "https://mochi.test/", searchTermParamName: "q" },
      },
    },
    // Only enable in particular locale so it is not installed by default.
    variants: [{ environment: { locales: ["de"] } }],
  },
];

let loadUri = async uri => {
  gBrowser.selectedBrowser.stop();
  return BrowserTestUtils.loadURIString({
    browser: gBrowser.selectedBrowser,
    uriString: uri,
    wantLoad: uri,
  });
};

add_setup(async function setup() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.scotchBonnet.enableOverride", true],
      ["browser.urlbar.quickactions.timesToShowOnboardingLabel", 0],
    ],
  });

  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref(
      "browser.urlbar.quickactions.timesShownOnboardingLabel"
    );
  });
});

add_task(async function test_no_engine() {
  await loadUri("https://example.org/");
  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "test",
  });

  Assert.greater(
    UrlbarTestUtils.getResultCount(window),
    0,
    "At least one result is shown"
  );
  await UrlbarTestUtils.promisePopupClose(window);
});

add_task(async function test_engine_match() {
  let promiseClearHistory =
    PlacesTestUtils.waitForNotification("history-cleared");
  await PlacesUtils.history.clear();
  await promiseClearHistory;
  await SearchTestUtils.updateRemoteSettingsConfig(CONFIG);
  await loadUri("https://example.org/");

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "non",
  });

  Assert.ok(
    !(await hasActions(1)),
    "Contextual result does not match because site has not been visited"
  );
  await UrlbarTestUtils.promisePopupClose(window, () => {
    gURLBar.blur();
  });

  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "https://example.net/"
  );
  BrowserTestUtils.removeTab(tab);

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "non",
  });

  Assert.ok(await hasActions(1), "Contextual search is matched after visit");

  let onLoad = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    "https://example.net/?q=test"
  );
  let btn = window.document.querySelector(".urlbarView-action-btn");
  EventUtils.synthesizeMouseAtCenter(btn, {}, window);
  EventUtils.sendString("test");
  EventUtils.synthesizeKey("KEY_Enter");

  await onLoad;
});

add_task(async function test_engine_match_stored_history() {
  // Without stored history there is no visit to check for, so a short query
  // matches the engine anyway. Otherwise it needs a visit to the engine's site.
  for (let { prefs, matched } of [
    { prefs: [["places.history.enabled", false]], matched: true },
    {
      prefs: [
        ["privacy.sanitize.sanitizeOnShutdown", true],
        ["privacy.clearOnShutdown_v2.browsingHistoryAndDownloads", true],
      ],
      matched: true,
    },
    {
      prefs: [
        ["privacy.sanitize.sanitizeOnShutdown", false],
        ["privacy.clearOnShutdown_v2.browsingHistoryAndDownloads", false],
      ],
      matched: false,
    },
  ]) {
    let promiseClearHistory =
      PlacesTestUtils.waitForNotification("history-cleared");
    await PlacesUtils.history.clear();
    await promiseClearHistory;
    await SpecialPowers.pushPrefEnv({ set: prefs });
    // Not the engine's site, so the engine isn't offered for the current host.
    await loadUri("https://example.org/");

    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value: "non",
    });
    Assert.equal(
      await hasMatchedEngineAction("non-default-engine"),
      matched,
      `Contextual search without a visit with ${JSON.stringify(prefs)}`
    );
    await UrlbarTestUtils.promisePopupClose(window, () => {
      gURLBar.blur();
    });
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_private_visit_not_recorded() {
  let promiseClearHistory =
    PlacesTestUtils.waitForNotification("history-cleared");
  await PlacesUtils.history.clear();
  await promiseClearHistory;
  await loadUri("https://example.org/");

  // Caches that the engine's site has not been visited.
  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "non",
  });
  Assert.ok(
    !(await hasMatchedEngineAction("non-default-engine")),
    "Contextual search is not matched before any visit"
  );
  await UrlbarTestUtils.promisePopupClose(window, () => {
    gURLBar.blur();
  });

  let privateWin = await BrowserTestUtils.openNewBrowserWindow({
    private: true,
  });
  let loaded = BrowserTestUtils.browserLoaded(
    privateWin.gBrowser.selectedBrowser,
    false,
    "https://example.net/"
  );
  BrowserTestUtils.startLoadingURIString(
    privateWin.gBrowser.selectedBrowser,
    "https://example.net/"
  );
  await loaded;
  await BrowserTestUtils.closeWindow(privateWin);

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "non",
  });
  Assert.ok(
    !(await hasMatchedEngineAction("non-default-engine")),
    "A private visit does not match contextual search in a normal window"
  );
  await UrlbarTestUtils.promisePopupClose(window, () => {
    gURLBar.blur();
  });
});

add_task(async function test_alias_match() {
  let newConfig = [CONFIG[0]].concat([
    {
      identifier: "alias-engine",
      base: {
        urls: {
          search: { base: "https://example.net", searchTermParamName: "q" },
        },
        aliases: ["test"],
      },
    },
  ]);
  await SearchTestUtils.updateRemoteSettingsConfig(newConfig);

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "test",
  });

  let onLoad = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    "https://example.net/?q=test"
  );

  EventUtils.synthesizeKey("KEY_Tab");
  await UrlbarTestUtils.assertSearchMode(window, {
    engineName: "alias-engine",
    entry: "keywordoffer",
    isPreview: true,
    source: 3,
  });

  await UrlbarTestUtils.promisePopupClose(window, () => {
    EventUtils.sendString("test");
    EventUtils.synthesizeKey("KEY_Enter");
  });

  await onLoad;
});

add_task(async function test_actions() {
  let testActionCalled = 0;
  await loadUri("https://example.net/");

  ActionsProviderQuickActions.addAction("testaction", {
    commands: ["example"],
    label: "quickactions-downloads2",
    onPick: () => testActionCalled++,
  });

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "example.net",
  });

  let engaged = UrlbarTestUtils.promiseProviderEngagement(window);
  EventUtils.synthesizeKey("KEY_Tab");
  EventUtils.synthesizeKey("KEY_Tab");
  EventUtils.synthesizeKey("KEY_Enter");
  await UrlbarTestUtils.promisePopupClose(window);
  await engaged;

  Assert.equal(testActionCalled, 1, "Test action was called");

  info("Check whether the URI on the original tab is not changed");
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(r => setTimeout(r, 100));
  Assert.equal(
    gBrowser.selectedBrowser.currentURI.spec,
    "https://example.net/"
  );

  ActionsProviderQuickActions.removeAction("testaction");
});

add_task(async function test_selectContextualSearchResult_already_installed() {
  let ext = await SearchTestUtils.installSearchExtension({
    name: "Contextual",
    search_url: "https://example.com/browser",
  });
  await AddonTestUtils.waitForSearchProviderStartup(ext);

  await loadUri("https://example.com/");

  const query = "search";
  let engine = SearchService.getEngineByName("Contextual");
  const [expectedUrl] = UrlbarUtils.getSearchQueryUrl(engine, query);

  Assert.ok(
    expectedUrl.includes(`?q=${query}`),
    "Expected URL should be a search URL"
  );

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "contextual",
  });

  let result = (await UrlbarTestUtils.waitForAutocompleteResultAt(window, 1))
    .result;
  Assert.equal(
    result.providerName,
    "UrlbarProviderGlobalActions",
    "We are shown contextual search action"
  );
  info("Focus and select the contextual search result");
  EventUtils.synthesizeKey("KEY_Tab");
  EventUtils.synthesizeKey("KEY_Enter");
  await UrlbarTestUtils.promisePopupClose(window);

  await UrlbarTestUtils.assertSearchMode(window, {
    engineName: "Contextual",
    entry: "keywordoffer",
  });

  let onLoad = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    expectedUrl
  );

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: query,
  });
  EventUtils.synthesizeKey("KEY_Enter");
  await onLoad;

  Assert.equal(
    gBrowser.selectedBrowser.currentURI.spec,
    expectedUrl,
    "Selecting the contextual search result opens the search URL"
  );
  Assert.ok(
    !gURLBar.view.isOpen,
    "Urlbar view should be closed after navigation"
  );
  Assert.equal(
    gURLBar.searchMode,
    null,
    "Search mode should be cleared after navigation"
  );
});

add_task(async function test_host_match_installed_engine_immediate_search() {
  await SearchTestUtils.updateRemoteSettingsConfig([CONFIG[0]]);
  let ext = await SearchTestUtils.installSearchExtension({
    name: "HostMatchEngine",
    search_url:
      "https://example.net/browser/browser/components/urlbar/tests/browser-search/dummy_page.html",
  });
  await AddonTestUtils.waitForSearchProviderStartup(ext);

  SearchSERPTelemetry.overrideSearchTelemetryForTests([
    {
      telemetryId: "example",
      searchPageRegexp:
        /^https:\/\/example\.net\/browser\/browser\/components\/urlbar\/tests\/browser-search\/dummy_page\.html/,
      queryParamNames: ["q"],
      extraAdServersRegexps: [/^https:\/\/example\.com\/ad/],
      components: [
        {
          type: SearchSERPTelemetryUtils.COMPONENTS.AD_LINK,
          default: true,
        },
      ],
    },
  ]);

  registerCleanupFunction(() => {
    SearchSERPTelemetry.overrideSearchTelemetryForTests();
  });

  const query = "testquery";
  let engine = SearchService.getEngineByName("HostMatchEngine");
  const [expectedUrl] = UrlbarUtils.getSearchQueryUrl(engine, query);

  await loadUri("https://example.net/");
  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: query,
  });

  Assert.ok(
    await hasActions(1),
    "Contextual search action is shown for host-matched installed engine"
  );

  clearSAPTelemetry();
  let onImpression = TestUtils.topicObserved("reported-page-with-impression");
  let onLoad = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    expectedUrl
  );
  let btn = window.document.querySelector(".urlbarView-action-btn");
  EventUtils.synthesizeMouseAtCenter(btn, {}, window);
  await onLoad;
  await onImpression;

  Assert.equal(
    gBrowser.selectedBrowser.currentURI.spec,
    expectedUrl,
    "Clicking contextual search for host-matched installed engine navigates immediately"
  );
  Assert.ok(!gURLBar.searchMode, "Search mode was not entered");

  await SearchUITestUtils.assertSAPTelemetry({
    engineName: "HostMatchEngine",
    source: "urlbar",
    count: 1,
  });

  let impressions = Glean.serp.impression.testGetValue();
  Assert.equal(impressions.length, 1, "Should record one SERP impression");
  Assert.equal(
    impressions[0].extra.source,
    "urlbar",
    "SERP impression should be attributed to the urlbar"
  );

  clearSAPTelemetry();
  await loadUri("https://example.net/");
  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: query,
  });

  Assert.ok(
    await hasActions(1),
    "Contextual search action is shown for host-matched installed engine"
  );

  EventUtils.synthesizeKey("KEY_Tab");
  await UrlbarTestUtils.assertSearchMode(window, {
    engineName: "HostMatchEngine",
    entry: "keywordoffer",
    isPreview: true,
  });

  onLoad = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    expectedUrl
  );
  EventUtils.synthesizeKey("KEY_Enter");
  await onLoad;

  Assert.equal(
    gBrowser.selectedBrowser.currentURI.spec,
    expectedUrl,
    "A single Enter after tabbing into the action navigates immediately"
  );
  Assert.ok(
    !gURLBar.searchMode,
    "Search mode was not entered after tab + Enter"
  );

  await SearchTestUtils.updateRemoteSettingsConfig(CONFIG);
});

add_task(async function test_tab_to_search_engine() {
  let newConfig = [CONFIG[0]].concat([
    {
      identifier: "namematch-engine",
      base: {
        urls: {
          search: { base: "https://example.net", searchTermParamName: "q" },
        },
      },
    },
  ]);
  await SearchTestUtils.updateRemoteSettingsConfig(newConfig);

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "namematch",
  });

  let onLoad = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    "https://example.net/?q=test"
  );

  EventUtils.synthesizeKey("KEY_Tab");
  await UrlbarTestUtils.assertSearchMode(window, {
    engineName: "namematch-engine",
    entry: "keywordoffer",
    isPreview: true,
    source: 3,
  });

  await UrlbarTestUtils.promisePopupClose(window, () => {
    EventUtils.sendString("test");
    EventUtils.synthesizeKey("KEY_Enter");
  });

  await onLoad;
  await SearchTestUtils.updateRemoteSettingsConfig(CONFIG);
});

add_task(async function test_opensearch_post_engine() {
  // Only the default engine's host is configured, so it does not shadow the
  // page-advertised OpenSearch engine matched below.
  await SearchTestUtils.updateRemoteSettingsConfig([CONFIG[0]]);

  let pageUrl = (
    getRootDirectory(gTestPath) + "post_search_engine.html"
  ).replace("chrome://mochitests/content", "https://example.com");
  await loadUri(pageUrl);

  await TestUtils.waitForCondition(
    () => OpenSearchManager.getEngines(gBrowser.selectedBrowser).length,
    "Waiting for the page's OpenSearch engine to be registered"
  );

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "kitten pics",
  });

  Assert.ok(
    await hasActions(1),
    "Contextual search action is shown for the page's OpenSearch engine"
  );

  let onLoad = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    PRINT_POSTDATA_URL
  );
  EventUtils.synthesizeKey("KEY_Tab");
  EventUtils.synthesizeKey("KEY_Enter");
  await onLoad;

  let textContent = await SpecialPowers.spawn(
    gBrowser.selectedBrowser,
    [],
    () => content.document.body.textContent
  );
  Assert.equal(
    textContent,
    "searchterms=kitten+pics",
    "The search was performed with the query in the POST data"
  );

  await SearchTestUtils.updateRemoteSettingsConfig(CONFIG);
});

add_task(async function test_dont_suggest_default_engine() {
  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "default",
  });

  Assert.ok(
    await hasActions(1),
    "Default engine is suggested when it matches the query"
  );

  // Load a URI from the host of the default engine.
  await loadUri("https://example.com/");

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "something",
  });

  Assert.ok(
    !(await hasActions(1)),
    "Default engine is not suggested based on current host"
  );

  await UrlbarTestUtils.promisePopupClose(window, () => {
    EventUtils.synthesizeKey("KEY_Escape");
  });
});

add_task(async function test_onboarding() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.quickactions.timesToShowOnboardingLabel", 3]],
  });

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "non-default",
  });

  Assert.ok(
    BrowserTestUtils.isVisible(
      window.document.querySelector(".urlbarView-press-tab-label")
    ),
    "Tip for user to press TAB to select action is visible"
  );

  await UrlbarTestUtils.promisePopupClose(window, () => {
    EventUtils.synthesizeKey("KEY_Escape");
  });
});

add_task(async function keep_search_query_searchbar() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.search.widget.new", true]],
  });

  let gCUITestUtils = new CustomizableUITestUtils(window);
  registerCleanupFunction(() => gCUITestUtils.removeSearchBar());
  let searchbar = await gCUITestUtils.addSearchBar();

  // Visit page where de-engine will be suggested.
  await BrowserTestUtils.loadURIString({
    browser: gBrowser.selectedBrowser,
    uriString: "https://mochi.test/",
  });

  await SearchbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "kitten",
  });

  EventUtils.synthesizeKey("KEY_Tab");
  EventUtils.synthesizeKey("KEY_Enter"); // Select "Seach with de-engine"
  await BrowserTestUtils.browserLoaded(gBrowser.selectedBrowser, {
    wantLoad: "https://mochi.test/?q=kitten",
  });

  Assert.equal(
    searchbar.value,
    "kitten",
    "Search query should stay after contextual search was executed"
  );

  gCUITestUtils.removeSearchBar();
  await SpecialPowers.popPrefEnv();
});

/**
 * Whether the results offer to search with an engine matching the typed text.
 *
 * @param {string} engineName
 */
async function hasMatchedEngineAction(engineName) {
  if (!(await hasActions(1))) {
    return false;
  }
  let { result } = await UrlbarTestUtils.getDetailsOfResultAt(window, 1);
  return result.payload.actionsResults.some(
    action =>
      action.key == "matched-contextual-search" && action.engine == engineName
  );
}

async function hasActions(index) {
  if (UrlbarTestUtils.getResultCount(window) <= index) {
    return false;
  }
  let result = (await UrlbarTestUtils.waitForAutocompleteResultAt(window, 1))
    .result;
  return result.providerName == "UrlbarProviderGlobalActions";
}
