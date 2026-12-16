/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// Tests sap, serp telemetry on private and regular newtab searchbars
// as well as newtab.search.issued and newtabSearchAd.impression on
// only the regular newtab searchbar. Searches are recorded against the newtab
// visit the bar sits in.

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AboutNewTab: "resource:///modules/AboutNewTab.sys.mjs",
  SearchSERPTelemetry:
    "moz-src:///browser/components/search/SearchSERPTelemetry.sys.mjs",
  SearchSERPTelemetryUtils:
    "moz-src:///browser/components/search/SearchSERPTelemetry.sys.mjs",
});

ChromeUtils.defineLazyGetter(this, "SearchUITestUtils", () => {
  let { SearchUITestUtils: module } = ChromeUtils.importESModule(
    "resource://testing-common/SearchUITestUtils.sys.mjs"
  );
  module.init(this);
  return module;
});

const SUGGEST_URL =
  "https://example.com/browser/browser/components/urlbar/tests/browser-newtab-telemetry/richSuggestionEngine.sjs";

// A page the SERP telemetry below recognizes, carrying two ad links.
const SERP_URL =
  "https://example.org/browser/browser/components/urlbar/tests/browser-newtab-telemetry/searchTelemetryAd.html";

const SWITCHER_ENGINE_NAME = "Switcher";

const TEST_PROVIDER_INFO = [
  {
    telemetryId: "example",
    searchPageRegexp: new RegExp(`^${SERP_URL}`),
    queryParamNames: ["s"],
    codeParamName: "abc",
    taggedCodes: ["ff"],
    extraAdServersRegexps: [/^https:\/\/example\.com\/ad/],
    components: [
      {
        type: SearchSERPTelemetryUtils.COMPONENTS.AD_LINK,
        default: true,
      },
    ],
  },
];

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.newtabpage.activity-stream.telemetry", true],
      ["browser.search.suggest.enabled.private", true],
    ],
  });
  await SearchTestUtils.installSearchExtension(
    {
      search_url: SERP_URL,
      search_url_get_params: "s={searchTerms}&abc=ff",
      suggest_url: SUGGEST_URL,
      suggest_url_get_params: "query={searchTerms}",
    },
    { setAsDefault: true }
  );
  await SearchTestUtils.installSearchExtension({
    name: SWITCHER_ENGINE_NAME,
    search_url: SERP_URL,
    search_url_get_params: "s={searchTerms}&abc=ff",
  });

  SearchSERPTelemetry.overrideSearchTelemetryForTests(TEST_PROVIDER_INFO);
  registerCleanupFunction(() => {
    SearchSERPTelemetry.overrideSearchTelemetryForTests();
    TelemetryTestUtils.getAndClearKeyedHistogram("SEARCH_COUNTS");
    Services.fog.testResetFOG();
  });
});

add_telemetry_task(async function searchIssued(browser) {
  let visitId = await promiseVisitId(browser);

  let pingSubmitted = promiseSearchIssued({
    newtab_visit_id: visitId,
    search_access_point: "newtab_searchbar",
    telemetry_id: "other-Example",
  });

  await doSearch(browser);
  await doEnter(browser);

  await pingSubmitted;
}, SKIP_PRIVATE_NEWTAB);

add_telemetry_task(async function plainQuery(browser, privateMode) {
  await doSearch(browser);
  await doEnter(browser);

  await assertSAPTelemetry("search_enter", privateMode);
});

add_telemetry_task(async function pickedSuggestion(browser, privateMode) {
  await doSearch(browser, "kitten");
  let index = await NewtabSearchbarTestUtils.promiseSuggestionsPresent(browser);
  await NewtabSearchbarTestUtils.setSelectedRowIndex(browser, index);
  await doEnter(browser);

  await assertSAPTelemetry("search_suggestion", privateMode);
});

add_telemetry_task(async function switcherSearch(browser, privateMode) {
  let visitId, pingSubmitted;
  if (!privateMode) {
    visitId = await promiseVisitId(browser);
    pingSubmitted = promiseSearchIssued({
      newtab_visit_id: visitId,
      search_access_point: "newtab_searchbar",
      telemetry_id: `other-${SWITCHER_ENGINE_NAME}`,
    });
  }

  let adImpression = promiseAdImpression();
  await enterSwitcherSearchMode(browser);
  await doSearch(browser);
  await doEnter(browser);
  await adImpression;

  await assertSAPTelemetry("search_enter", privateMode, SWITCHER_ENGINE_NAME);
  await assertSerpTelemetry(browser, privateMode, visitId);
  if (!privateMode) {
    await pingSubmitted;
  }
});

// The SERP a search from the bar loads reports the bar as its source, and its
// ads report the newtab visit the search came from, impressions and clicks
// alike.
add_telemetry_task(async function serpTelemetry(browser, privateMode) {
  let visitId = await promiseVisitId(browser);

  let adImpression = promiseAdImpression();
  await doSearch(browser);
  await doEnter(browser);
  await adImpression;

  await assertSerpTelemetry(browser, privateMode, visitId);
});

add_telemetry_task(async function serpTelemetryInNewTab(browser, privateMode) {
  let initialURL = browser.currentURI.spec;
  let visitId = await promiseVisitId(browser);

  let adImpression = promiseAdImpression();
  await doSearch(browser);
  let serpTab = await doAltEnter(browser);
  await adImpression;

  Assert.equal(
    browser.currentURI.spec,
    initialURL,
    "The newtab page the search came from stayed where it was"
  );
  await assertSAPTelemetry("search_enter", privateMode);
  if (!privateMode) {
    assertSearchIssued({
      newtab_visit_id: visitId,
      search_access_point: "newtab_searchbar",
      telemetry_id: "other-Example",
    });
  }
  await assertSerpTelemetry(serpTab.linkedBrowser, privateMode, visitId);

  BrowserTestUtils.removeTab(serpTab);
});

/**
 * Enter search mode for the tests engine.
 *
 * @param {MozBrowser} browser
 *   The browser showing the newtab page.
 */
function enterSwitcherSearchMode(browser) {
  return NewtabSearchbarTestUtils.spawn(
    browser,
    [SWITCHER_ENGINE_NAME],
    async engineName => {
      let utils = NewtabSearchbarContentTestUtils;
      await utils.activateSearchModeSwitcherItem(
        content,
        `panel-item[data-engine-name="${engineName}"]`
      );
      await utils.assertSearchMode(content, {
        engineName,
        entry: "searchbutton",
        isGeneralPurposeEngine: false,
      });
    }
  );
}

/**
 * Asserts the search access point telemetry of one search.
 *
 * @param {string} action
 *   The navigation metric's label for how the search was made.
 * @param {boolean} privateMode
 *   Whether the browser is on about:privatebrowsing.
 * @param {string} [engineName]
 *   The engine the search was made with.
 */
async function assertSAPTelemetry(action, privateMode, engineName = "Example") {
  await SearchUITestUtils.assertSAPTelemetry({
    engineName,
    source: getSapName(privateMode),
    count: 1,
  });
  let sap = privateMode ? "privateNewtabSearchbar" : "newtabSearchbar";
  Assert.equal(
    Glean.browserEngagementNavigation[sap][action].testGetValue(),
    1,
    `The search was counted as ${action} under the ${sap} navigation metric`
  );
}

/**
 * Asserts the `newtab.search.issued` record of one search. The newtab ping is
 * only submitted once the visit ends, so this reads the record while the page
 * the search came from is still open.
 *
 * @param {object} expected
 *   The extras the record is expected to carry.
 */
function assertSearchIssued(expected) {
  let records = Glean.newtabSearch.issued.testGetValue("newtab") ?? [];
  Assert.equal(records.length, 1, "One search was issued");
  Assert.deepEqual(
    records[0].extra,
    expected,
    "The search was recorded against the newtab visit"
  );
}

/**
 * As {@link assertSearchIssued}, for a search that ends the newtab visit and so
 * has to be read off the ping the visit submits.
 *
 * @param {object} expected
 *   The extras the record is expected to carry.
 * @returns {Promise<void>}
 *   Resolved once the ping carrying the search has been submitted.
 */
function promiseSearchIssued(expected) {
  return new Promise(resolve => {
    GleanPings.newtab.testBeforeNextSubmit(() => {
      assertSearchIssued(expected);
      resolve();
    });
  });
}

/**
 * @returns {Promise<any>}
 *   Resolved once a SERP has reported the ads it shows.
 */
function promiseAdImpression() {
  return TestUtils.topicObserved("reported-page-with-ad-impressions");
}

/**
 * Asserts that a loaded SERP reports the bar as its source, and that its ads
 * report the newtab visit the search came from, impressions and clicks alike.
 *
 * @param {MozBrowser} browser
 *   The browser showing the SERP.
 * @param {boolean} privateMode
 *   Whether the browser is on about:privatebrowsing.
 * @param {string|null} visitId
 *   The newtab visit the search was made from or null iff privateMode is true.
 */
async function assertSerpTelemetry(browser, privateMode, visitId) {
  let impressions = Glean.serp.impression.testGetValue() ?? [];
  Assert.equal(impressions.length, 1, "The SERP reported one impression");
  Assert.equal(
    impressions[0].extra.source,
    getSapName(privateMode),
    "The impression carries the bar as its source"
  );

  let expectedAdExtra = {
    newtab_visit_id: visitId,
    search_access_point: "newtab_searchbar",
    is_follow_on: "false",
    is_tagged: "true",
    telemetry_id: "example",
  };

  if (!privateMode) {
    let adImpressions = Glean.newtabSearchAd.impression.testGetValue() ?? [];
    Assert.equal(adImpressions.length, 1, "The ads reported one impression");
    Assert.deepEqual(
      adImpressions[0].extra,
      expectedAdExtra,
      "The ad impression was recorded against the newtab visit"
    );
  }

  let loaded = BrowserTestUtils.waitForLocationChange(
    browser.documentGlobal.gBrowser
  );
  BrowserTestUtils.synthesizeMouseAtCenter("#ad1", {}, browser);
  await loaded;

  // browser.search.adclicks is deprecated and both newtab searchbars are
  // recorded as unknown.
  let adClickCount = await TestUtils.waitForCondition(
    () => Glean.browserSearchAdclicks.unknown["example:tagged"].testGetValue(),
    "Waiting for the ad click to be recorded"
  );
  Assert.equal(adClickCount, 1, "The ad click was counted as unknown");

  if (!privateMode) {
    let adClicks = Glean.newtabSearchAd.click.testGetValue() ?? [];
    Assert.equal(adClicks.length, 1, "The ad reported one click");
    Assert.deepEqual(
      adClicks[0].extra,
      expectedAdExtra,
      "The ad click was recorded against the newtab visit"
    );
  }
}
