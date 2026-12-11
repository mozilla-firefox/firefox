/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/*
 * Tests the categorization done after DOMContentLoaded, which is recorded
 * separately from the impression and ad impressions recorded after load.
 */

"use strict";

const TEST_PROVIDER_INFO = [
  {
    telemetryId: "example",
    searchPageRegexp:
      /^https:\/\/example.org\/browser\/browser\/components\/search\/test\/browser\/telemetry\/slow_loading_page_with_ads(_on_load_event)?.html/,
    queryParamNames: ["s"],
    codeParamName: "abc",
    taggedCodes: ["ff"],
    extraAdServersRegexps: [/^https:\/\/example\.com\/ad2?/],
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
      ["browser.search.serpEventTelemetry.dclCategorization.enabled", true],
    ],
  });
  SearchSERPTelemetry.overrideSearchTelemetryForTests(TEST_PROVIDER_INFO);
  await waitForIdle();

  registerCleanupFunction(async () => {
    SearchSERPTelemetry.overrideSearchTelemetryForTests();
    resetTelemetry();
  });
});

async function openSERPAndWaitForBothCategorizations(page) {
  let dclCategorization = TestUtils.topicObserved(
    "reported-page-with-dcl-categorization"
  );
  let impression = waitForPageWithImpression();
  let adImpressions = waitForPageWithAdImpressions();
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    getSERPUrl(page)
  );
  await Promise.all([dclCategorization, impression, adImpressions]);
  return tab;
}

add_task(async function test_ads_present_at_dcl() {
  resetTelemetry();

  let tab = await openSERPAndWaitForBothCategorizations(
    "slow_loading_page_with_ads.html"
  );

  let impressions = Glean.serp.impression.testGetValue() ?? [];
  Assert.equal(impressions.length, 1, "One impression was recorded.");
  let impressionId = impressions[0].extra.impression_id;

  let dclImpressions = Glean.serp.dclImpression.testGetValue() ?? [];
  Assert.equal(dclImpressions.length, 1, "One DCL impression was recorded.");
  Assert.equal(
    dclImpressions[0].extra.impression_id,
    impressionId,
    "The DCL impression shares the impression id."
  );
  Assert.equal(dclImpressions[0].extra.scan, "complete", "Scan completed.");
  Assert.equal(
    dclImpressions[0].extra.ready_state,
    "interactive",
    "The DCL scan ran before the load event."
  );

  let dclAdImpressions = Glean.serp.dclAdImpression.testGetValue() ?? [];
  Assert.equal(dclAdImpressions.length, 1, "One DCL ad impression.");
  Assert.deepEqual(
    {
      impression_id: dclAdImpressions[0].extra.impression_id,
      component: dclAdImpressions[0].extra.component,
      ads_loaded: dclAdImpressions[0].extra.ads_loaded,
    },
    {
      impression_id: impressionId,
      component: SearchSERPTelemetryUtils.COMPONENTS.AD_LINK,
      ads_loaded: "2",
    },
    "The DCL scan found both ads."
  );

  let adImpressions = Glean.serp.adImpression.testGetValue() ?? [];
  Assert.equal(adImpressions.length, 1, "One load ad impression.");
  Assert.equal(
    adImpressions[0].extra.ads_loaded,
    "2",
    "The load scan also found both ads."
  );

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_ads_injected_after_dcl() {
  resetTelemetry();

  let tab = await openSERPAndWaitForBothCategorizations(
    "slow_loading_page_with_ads_on_load_event.html"
  );

  let impressionId =
    Glean.serp.impression.testGetValue()[0].extra.impression_id;

  let dclImpressions = Glean.serp.dclImpression.testGetValue() ?? [];
  Assert.equal(dclImpressions.length, 1, "One DCL impression was recorded.");
  Assert.equal(
    dclImpressions[0].extra.impression_id,
    impressionId,
    "The DCL impression shares the impression id."
  );
  Assert.equal(
    (Glean.serp.dclAdImpression.testGetValue() ?? []).length,
    0,
    "The DCL scan ran before the ads were injected."
  );

  let adImpressions = Glean.serp.adImpression.testGetValue() ?? [];
  Assert.equal(adImpressions.length, 1, "One load ad impression.");
  Assert.equal(
    adImpressions[0].extra.ads_loaded,
    "2",
    "The load scan found the injected ads."
  );

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_disabled_by_pref() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.serpEventTelemetry.dclCategorization.enabled", false],
    ],
  });
  resetTelemetry();

  let impression = waitForPageWithImpression();
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    getSERPUrl("slow_loading_page_with_ads.html")
  );
  await impression;

  Assert.equal(
    (Glean.serp.impression.testGetValue() ?? []).length,
    1,
    "The impression is still recorded."
  );
  Assert.equal(
    Glean.serp.dclImpression.testGetValue(),
    null,
    "No DCL impression is recorded."
  );
  Assert.equal(
    Glean.serp.dclAdImpression.testGetValue(),
    null,
    "No DCL ad impression is recorded."
  );

  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});
