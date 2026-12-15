/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PlacesPageLanguage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/places/PlacesPageLanguage.sys.mjs"
);

const PREF = "places.pageLanguage.featureGate";
const TELEMETRY_PREF = "places.pageLanguage.telemetry.enabled";
const DAY_MS = 24 * 60 * 60 * 1000;

async function getPageLanguage(url) {
  const pageInfo = await PlacesUtils.history.fetch(url, {
    includeAnnotations: true,
  });
  return pageInfo?.annotations.get(PlacesPageLanguage.ANNOTATION_NAME);
}

async function addPages(pages, now = Date.now()) {
  await PlacesTestUtils.addVisits(
    pages.map(({ url, daysAgo }) => ({
      uri: url,
      visitDate: new Date(now - daysAgo * DAY_MS),
    }))
  );
  for (const { url, lang } of pages) {
    await PlacesPageLanguage.setPageLanguage(url, lang);
  }
}

/**
 * @returns {object}
 *   The recorded labels, without the ones set to 0 to clear them.
 */
function getTelemetry() {
  const value = Glean.pageLanguage.languages.testGetValue();
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v));
}

async function withAppLocale(locale, callback) {
  const { availableLocales, requestedLocales } = Services.locale;
  Services.locale.availableLocales = [locale, "en-US"];
  Services.locale.requestedLocales = [locale];
  try {
    await callback();
  } finally {
    Services.locale.requestedLocales = requestedLocales;
    Services.locale.availableLocales = availableLocales;
  }
}

add_setup(async function () {
  do_get_profile();
  Services.fog.initializeFOG();
  Services.prefs.setBoolPref(PREF, true);
  Services.prefs.setBoolPref(TELEMETRY_PREF, false);
  const defaults = {
    MIN_PAGES: PlacesPageLanguage.MIN_PAGES,
    MAX_PAGES: PlacesPageLanguage.MAX_PAGES,
    MIN_SHARE: PlacesPageLanguage.MIN_SHARE,
    RECOMPUTE_DELAY_MS: PlacesPageLanguage.RECOMPUTE_DELAY_MS,
  };
  PlacesPageLanguage.RECOMPUTE_DELAY_MS = 0;
  PlacesPageLanguage.MIN_PAGES = 1;
  registerCleanupFunction(async () => {
    Object.assign(PlacesPageLanguage, defaults);
    Services.prefs.clearUserPref(PREF);
    Services.prefs.clearUserPref(TELEMETRY_PREF);
    await PlacesUtils.history.clear();
  });
});

add_task(function test_normalizeLangTag() {
  const cases = [
    ["en", "en"],
    ["en-US", "en"],
    ["pt-BR", "pt"],
    ["zh", "zh"],
    ["zh-CN", "zh"],
    ["zh-Hans", "zh"],
    ["zh-TW", "zh-Hant"],
    ["zh-Hant", "zh-Hant"],
    ["sr-Latn", "sr-Latn"],
    ["und", null],
    ["not a tag", null],
  ];
  for (const [input, expected] of cases) {
    Assert.equal(
      PlacesPageLanguage.normalizeLangTag(input),
      expected,
      `Normalized ${input}`
    );
  }
});

add_task(async function test_setPageLanguage() {
  const url = "https://example.com/page";
  await PlacesTestUtils.addVisits(url);

  Services.prefs.setBoolPref(PREF, false);
  await PlacesPageLanguage.setPageLanguage(url, "fr");
  Assert.equal(await getPageLanguage(url), undefined, "Not stored when off");
  Services.prefs.setBoolPref(PREF, true);

  await PlacesPageLanguage.setPageLanguage(url, "fr-FR");
  Assert.equal(await getPageLanguage(url), "fr", "Stored the language");

  await PlacesPageLanguage.setPageLanguage(url, "de");
  Assert.equal(await getPageLanguage(url), "de", "Overwrote the language");

  await PlacesPageLanguage.setPageLanguage(Services.io.newURI(url), "zh-TW");
  Assert.equal(await getPageLanguage(url), "zh-Hant", "Accepted an nsIURI");

  await PlacesPageLanguage.setPageLanguage(url, "und");
  Assert.equal(await getPageLanguage(url), "zh-Hant", "Ignored invalid tag");

  const missing = "https://example.com/missing";
  await PlacesPageLanguage.setPageLanguage(missing, "fr");
  Assert.equal(
    await PlacesUtils.history.fetch(missing),
    null,
    "Didn't create a page"
  );

  const fileUrl = "file:///tmp/page.html";
  await PlacesTestUtils.addVisits(fileUrl);
  await PlacesPageLanguage.setPageLanguage(fileUrl, "fr");
  Assert.equal(await getPageLanguage(fileUrl), undefined, "Ignored file URL");

  Services.prefs.setBoolPref(PREF, false);
  Assert.equal(
    await getPageLanguage(url),
    "zh-Hant",
    "Kept the language after disabling"
  );
  Services.prefs.setBoolPref(PREF, true);

  await PlacesUtils.history.remove(url);
  await PlacesTestUtils.addVisits(url);
  Assert.equal(
    await getPageLanguage(url),
    undefined,
    "Removed the language with the page"
  );

  await PlacesUtils.history.clear();
});

add_task(async function test_setPageLanguage_historyDisabled() {
  const url = "https://example.com/bookmarked";
  const bookmark = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.unfiledGuid,
    url,
  });

  Services.prefs.setBoolPref("places.history.enabled", false);
  await PlacesPageLanguage.setPageLanguage(url, "fr");
  Assert.equal(
    await getPageLanguage(url),
    undefined,
    "Not stored with history disabled"
  );
  Services.prefs.clearUserPref("places.history.enabled");

  await PlacesPageLanguage.setPageLanguage(url, "fr");
  Assert.equal(
    await getPageLanguage(url),
    "fr",
    "Stored for a bookmarked page with history enabled"
  );

  await PlacesUtils.bookmarks.remove(bookmark);
  await PlacesUtils.history.clear();
});

add_task(async function test_computeSummary() {
  const now = Date.now();
  await addPages(
    [
      { url: "https://example.com/en1", lang: "en", daysAgo: 1 },
      { url: "https://example.com/en2", lang: "en", daysAgo: 10 },
      { url: "https://example.com/fr", lang: "fr", daysAgo: 30 },
      { url: "https://example.com/de1", lang: "de", daysAgo: 100 },
      { url: "https://example.com/de2", lang: "de", daysAgo: 200 },
      { url: "https://example.com/de3", lang: "de", daysAgo: 300 },
      { url: "https://example.com/ja", lang: "ja", daysAgo: 1000 },
    ],
    now
  );
  await PlacesTestUtils.addVisits("https://example.com/unknown");

  let summary = await PlacesPageLanguage.computeSummary(now);
  Assert.equal(summary.version, 2);
  Assert.equal(summary.computedAt, now);
  Assert.equal(summary.pageCount, 7, "Pages without a language are skipped");
  Assert.less(
    Math.abs(summary.windowStart - (now - 1000 * DAY_MS)),
    1000,
    "The window starts at the oldest included page"
  );
  Assert.deepEqual(summary.languages, [
    { lang: "de", share: 0.4286 },
    { lang: "en", share: 0.2857 },
    { lang: "fr", share: 0.1429 },
    { lang: "ja", share: 0.1429 },
  ]);
  Assert.deepEqual(
    await PlacesPageLanguage.getLanguageProfile(),
    summary,
    "The summary was stored"
  );

  info("Only the most recent pages are scanned, with a language or not.");
  PlacesPageLanguage.MAX_PAGES = 3;
  summary = await PlacesPageLanguage.computeSummary(now);
  Assert.equal(summary.pageCount, 2, "The page without a language is scanned");
  Assert.less(
    Math.abs(summary.windowStart - (now - 10 * DAY_MS)),
    1000,
    "The window starts at the oldest kept page"
  );
  Assert.deepEqual(summary.languages, [{ lang: "en", share: 1 }]);
  PlacesPageLanguage.MAX_PAGES = 10000;

  info("Languages aren't reported with fewer than the minimum pages.");
  PlacesPageLanguage.MIN_PAGES = 8;
  summary = await PlacesPageLanguage.computeSummary(now);
  Assert.equal(summary.pageCount, 7, "The page count is still stored");
  Assert.deepEqual(summary.languages, []);
  PlacesPageLanguage.MIN_PAGES = 1;

  info("Languages under the minimum share are excluded.");
  PlacesPageLanguage.MIN_SHARE = 0.4;
  summary = await PlacesPageLanguage.computeSummary(now);
  Assert.equal(summary.pageCount, 7);
  Assert.deepEqual(summary.languages, [{ lang: "de", share: 0.4286 }]);

  PlacesPageLanguage.MIN_SHARE = 0.05;
  await PlacesUtils.history.clear();
  await PlacesUtils.metadata.delete(PlacesPageLanguage.SUMMARY_KEY);
});

add_task(async function test_summaryUsesPrimaryLanguage() {
  await addPages([
    { url: "https://example.com/zh1", lang: "zh-CN", daysAgo: 1 },
    { url: "https://example.com/zh2", lang: "zh-TW", daysAgo: 1 },
    { url: "https://example.com/pt", lang: "pt-BR", daysAgo: 1 },
    { url: "https://example.com/sr", lang: "sr-Latn", daysAgo: 1 },
  ]);
  Assert.equal(
    await getPageLanguage("https://example.com/zh2"),
    "zh-Hant",
    "The page keeps its script"
  );
  const summary = await PlacesPageLanguage.computeSummary();
  Assert.deepEqual(summary.languages, [
    { lang: "zh", share: 0.5 },
    { lang: "pt", share: 0.25 },
    { lang: "sr", share: 0.25 },
  ]);
  await PlacesUtils.history.clear();
  await PlacesUtils.metadata.delete(PlacesPageLanguage.SUMMARY_KEY);
});

add_task(async function test_emptySummary() {
  const summary = await PlacesPageLanguage.computeSummary();
  Assert.equal(summary.pageCount, 0);
  Assert.equal(summary.windowStart, null);
  Assert.deepEqual(summary.languages, []);
  await PlacesUtils.metadata.delete(PlacesPageLanguage.SUMMARY_KEY);
});

add_task(async function test_maybeUpdateSummary() {
  const now = Date.now();
  Assert.ok(
    await PlacesPageLanguage.maybeUpdateSummary(now),
    "Computed a missing summary"
  );
  Assert.ok(
    !(await PlacesPageLanguage.maybeUpdateSummary(now + DAY_MS)),
    "Kept a recent summary"
  );
  Assert.ok(
    await PlacesPageLanguage.maybeUpdateSummary(now + 8 * DAY_MS),
    "Recomputed a week old summary"
  );

  Services.prefs.setBoolPref(PREF, false);
  Assert.ok(
    !(await PlacesPageLanguage.maybeUpdateSummary(now + 30 * DAY_MS)),
    "Didn't recompute when disabled"
  );
  Services.prefs.setBoolPref(PREF, true);
  await PlacesUtils.metadata.delete(PlacesPageLanguage.SUMMARY_KEY);
});

add_task(async function test_idleDaily() {
  const service = Cc["@mozilla.org/places/page-language;1"].getService(
    Ci.nsIObserver
  ).wrappedJSObject;
  await addPages([{ url: "https://example.com/es", lang: "es", daysAgo: 1 }]);

  service.observe(null, "idle-daily", "");
  await service.updateSummaryPromise;
  const summary = await PlacesPageLanguage.getLanguageProfile();
  Assert.deepEqual(summary?.languages, [{ lang: "es", share: 1 }]);

  await PlacesUtils.history.clear();
  await PlacesUtils.metadata.delete(PlacesPageLanguage.SUMMARY_KEY);
});

add_task(async function test_getTelemetryLabels() {
  const labels = languages =>
    Object.fromEntries(PlacesPageLanguage.getTelemetryLabels(languages));

  Assert.deepEqual(
    labels([
      { lang: "en", share: 0.3 },
      { lang: "ja", share: 0.2999 },
      { lang: "pl", share: 0.1 },
      { lang: "ko", share: 0.0999 },
      { lang: "pt", share: 0.05 },
      { lang: "it", share: 0.0499 },
    ]),
    { en: 30, other_1: 10, pl: 10, other_2: 5, pt: 5 },
    "Labeled the common languages by name, and others by rank"
  );

  await withAppLocale("it", async () => {
    Assert.deepEqual(
      labels([
        { lang: "ja", share: 0.5 },
        { lang: "it", share: 0.5 },
      ]),
      { other_1: 30, app_locale: 30 },
      "Labeled the app language as app_locale"
    );
  });

  const many = Array.from({ length: 15 }, (_, i) => ({
    lang: `x${String.fromCharCode(97 + i)}`,
    share: 0.06,
  }));
  Assert.deepEqual(
    Object.keys(labels(many)),
    ["other_1", "other_2", "other_3"],
    "Capped the number of other labels"
  );
});

add_task(async function test_telemetry() {
  const pages = [];
  for (const [lang, count] of [
    ["en", 13],
    ["fr", 4],
    ["de", 2],
    ["it", 1],
  ]) {
    for (let i = 0; i < count; i++) {
      pages.push({ url: `https://example.com/${lang}/${i}`, lang, daysAgo: 1 });
    }
  }
  await addPages(pages);

  Services.fog.testResetFOG();
  await PlacesPageLanguage.computeSummary();
  Assert.deepEqual(
    Glean.pageLanguage.languages.testGetValue(),
    {},
    "Nothing is recorded when telemetry is disabled"
  );

  Services.prefs.setBoolPref(TELEMETRY_PREF, true);
  await PlacesPageLanguage.computeSummary();
  Assert.deepEqual(
    getTelemetry(),
    { en: 30, fr: 10, de: 10, other_1: 5 },
    "Recorded the highest threshold of each language"
  );

  PlacesPageLanguage.recordTelemetry(null);
  Assert.deepEqual(
    getTelemetry(),
    {},
    "Recorded no languages without a summary"
  );

  info("Disabling telemetry clears what was recorded.");
  await PlacesPageLanguage.computeSummary();
  Assert.notDeepEqual(getTelemetry(), {}, "Recorded the summary again");
  Services.prefs.setBoolPref(TELEMETRY_PREF, false);
  Assert.deepEqual(getTelemetry(), {}, "Cleared when telemetry is disabled");

  info("Enabling telemetry records the stored summary.");
  Services.fog.testResetFOG();
  Services.prefs.setBoolPref(TELEMETRY_PREF, true);
  await TestUtils.waitForCondition(
    () => Object.keys(getTelemetry()).length,
    "Waiting for the summary to be recorded"
  );
  Assert.deepEqual(getTelemetry(), { en: 30, fr: 10, de: 10, other_1: 5 });

  info("A newer summary clears the labels it no longer has.");
  await withAppLocale("it", () => PlacesPageLanguage.computeSummary());
  Assert.deepEqual(
    Glean.pageLanguage.languages.testGetValue(),
    { en: 30, fr: 10, de: 10, app_locale: 5, other_1: 0 },
    "The app language is labeled app_locale and other_1 is cleared"
  );

  info("Disabling the feature clears what was recorded.");
  Services.prefs.setBoolPref(PREF, false);
  Assert.deepEqual(getTelemetry(), {}, "Cleared when the feature is disabled");
  PlacesPageLanguage.recordTelemetry(
    await PlacesPageLanguage.getLanguageProfile()
  );
  Assert.deepEqual(getTelemetry(), {}, "Not recorded when the feature is off");
  Services.prefs.setBoolPref(PREF, true);

  Services.prefs.setBoolPref(TELEMETRY_PREF, false);
  await PlacesUtils.history.clear();
  await PlacesUtils.metadata.delete(PlacesPageLanguage.SUMMARY_KEY);
});

add_task(async function test_historyRemoval() {
  const service = Cc["@mozilla.org/places/page-language;1"].getService(
    Ci.nsIObserver
  ).wrappedJSObject;
  await addPages([
    { url: "https://example.com/en", lang: "en", daysAgo: 1 },
    { url: "https://example.com/it", lang: "it", daysAgo: 1 },
  ]);
  let summary = await PlacesPageLanguage.computeSummary();
  Assert.equal(summary.pageCount, 2);

  info("Removing a page recomputes the summary.");
  await PlacesUtils.history.remove("https://example.com/it");
  await TestUtils.waitForCondition(async () => {
    await service.updateSummaryPromise;
    summary = await PlacesPageLanguage.getLanguageProfile();
    return summary?.pageCount == 1;
  }, "Waiting for the summary to be recomputed");
  Assert.deepEqual(summary.languages, [{ lang: "en", share: 1 }]);

  info("Clearing history deletes the summary and its telemetry.");
  Services.prefs.setBoolPref(TELEMETRY_PREF, true);
  await PlacesPageLanguage.computeSummary();
  Assert.deepEqual(getTelemetry(), { en: 30 });
  await PlacesUtils.history.clear();
  await TestUtils.waitForCondition(async () => {
    await service.updateSummaryPromise;
    return !(await PlacesPageLanguage.getLanguageProfile());
  }, "Waiting for the summary to be deleted");
  Assert.deepEqual(getTelemetry(), {});
  Services.prefs.setBoolPref(TELEMETRY_PREF, false);
});

add_task(async function test_clearDuringRecompute() {
  const service = Cc["@mozilla.org/places/page-language;1"].getService(
    Ci.nsIObserver
  ).wrappedJSObject;
  await addPages([{ url: "https://example.com/en", lang: "en", daysAgo: 1 }]);

  info("Clear history while idle-daily computes the summary.");
  const { promise: computing, resolve: finishComputing } =
    Promise.withResolvers();
  const { promise: started, resolve: startComputing } = Promise.withResolvers();
  const promiseDBConnection = PlacesUtils.promiseDBConnection;
  PlacesUtils.promiseDBConnection = async function (...args) {
    PlacesUtils.promiseDBConnection = promiseDBConnection;
    startComputing();
    await computing;
    return promiseDBConnection.apply(this, args);
  };
  try {
    service.observe(null, "idle-daily", "");
    await started;
    const cleared = PlacesTestUtils.waitForNotification("history-cleared");
    await PlacesUtils.history.clear();
    await cleared;
    finishComputing();
    await service.updateSummaryPromise;
  } finally {
    PlacesUtils.promiseDBConnection = promiseDBConnection;
  }
  Assert.equal(
    await PlacesPageLanguage.getLanguageProfile(),
    null,
    "The summary computed before the clear wasn't stored after it"
  );
});

add_task(async function test_expirationDoesNotRecompute() {
  const service = Cc["@mozilla.org/places/page-language;1"].getService(
    Ci.nsIObserver
  ).wrappedJSObject;
  await addPages([{ url: "https://example.com/en", lang: "en", daysAgo: 1 }]);
  const computedAt = Date.now() - DAY_MS;
  await PlacesPageLanguage.computeSummary(computedAt);

  const waitForIdle = () =>
    new Promise(resolve => ChromeUtils.idleDispatch(resolve));
  const removedEvent = reason => ({
    type: "page-removed",
    url: "https://example.com/en",
    reason,
  });

  info("Expiration doesn't recompute the summary.");
  service.handlePlacesEvents([removedEvent(PlacesVisitRemoved.REASON_EXPIRED)]);
  await waitForIdle();
  await waitForIdle();
  await service.updateSummaryPromise;
  Assert.equal(
    (await PlacesPageLanguage.getLanguageProfile()).computedAt,
    computedAt,
    "The summary wasn't recomputed"
  );

  info("A user removal in the same batch recomputes the summary.");
  service.handlePlacesEvents([
    removedEvent(PlacesVisitRemoved.REASON_EXPIRED),
    removedEvent(PlacesVisitRemoved.REASON_DELETED),
  ]);
  await TestUtils.waitForCondition(async () => {
    await service.updateSummaryPromise;
    const summary = await PlacesPageLanguage.getLanguageProfile();
    return summary.computedAt != computedAt;
  }, "Waiting for the summary to be recomputed");

  info("Removals don't recompute the summary when the feature is disabled.");
  const recomputedAt = (await PlacesPageLanguage.getLanguageProfile())
    .computedAt;
  Services.prefs.setBoolPref(PREF, false);
  service.handlePlacesEvents([removedEvent(PlacesVisitRemoved.REASON_DELETED)]);
  await waitForIdle();
  await waitForIdle();
  await service.updateSummaryPromise;
  Assert.equal(
    (await PlacesPageLanguage.getLanguageProfile()).computedAt,
    recomputedAt,
    "The summary wasn't recomputed"
  );
  Services.prefs.setBoolPref(PREF, true);

  await PlacesUtils.history.clear();
  await PlacesUtils.metadata.delete(PlacesPageLanguage.SUMMARY_KEY);
});
