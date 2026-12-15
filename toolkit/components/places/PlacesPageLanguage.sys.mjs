/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Stores the detected language of visited pages as a Places annotation, and
 * periodically summarizes them into a profile of the languages the user
 * browses in.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  DeferredTask: "resource://gre/modules/DeferredTask.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "enabled",
  "places.pageLanguage.featureGate",
  false,
  () => {
    if (lazy.telemetryEnabled) {
      updateTelemetryAfterPrefChange();
    }
  }
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "telemetryEnabled",
  "places.pageLanguage.telemetry.enabled",
  false,
  () => updateTelemetryAfterPrefChange()
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "historyEnabled",
  "places.history.enabled",
  true
);

/**
 * Records the stored summary when both the feature and its telemetry are
 * enabled, and otherwise clears what may have already been recorded.
 */
function updateTelemetryAfterPrefChange() {
  if (!lazy.enabled || !lazy.telemetryEnabled) {
    setLanguagesMetric([]);
    return;
  }
  PlacesPageLanguage.getLanguageProfile()
    .then(summary => summary && PlacesPageLanguage.recordTelemetry(summary))
    .catch(console.error);
}

// Labels set during this session. Glean can't remove a label, so the ones
// missing from a newer summary are set to 0.
const recordedLabels = new Set();

/**
 * @param {Array<{lang: string, share: number}>} languages
 */
function setLanguagesMetric(languages) {
  const values = PlacesPageLanguage.getTelemetryLabels(languages);
  for (const label of recordedLabels) {
    if (!values.has(label)) {
      Glean.pageLanguage.languages[label].set(0);
    }
  }
  for (const [label, threshold] of values) {
    Glean.pageLanguage.languages[label].set(threshold);
    recordedLabels.add(label);
  }
}

/**
 * @returns {string|null}
 *   The language subtag of the app locale.
 */
function getAppLanguage() {
  try {
    return new Intl.Locale(Services.locale.appLocale).language;
  } catch {
    return null;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Incremented by clearSummary(), so that computations started before it don't
// store their result.
let clearCount = 0;

/**
 * @typedef {object} LanguageProfile
 * @property {number} version
 *   The version of the summary format.
 * @property {number} computedAt
 *   When the summary was computed, in milliseconds since the epoch.
 * @property {number|null} windowStart
 *   The last visit date of the oldest page included, in milliseconds since the
 *   epoch, or null if no page was included.
 * @property {number} pageCount
 *   The number of pages included in the summary.
 * @property {Array<{lang: string, share: number}>} languages
 *   The languages, as primary language subtags like "en" or "zh", whose share
 *   of the pages is at least `MIN_SHARE`, sorted by descending share. Empty
 *   when fewer than `MIN_PAGES` pages are included.
 */

export const PlacesPageLanguage = {
  ANNOTATION_NAME: "places/pageLanguage",
  SUMMARY_KEY: "page_language_summary",
  SUMMARY_VERSION: 2,

  MIN_PAGES: 50,
  MAX_PAGES: 10000,
  MIN_SHARE: 0.05,
  UPDATE_INTERVAL_DAYS: 7,
  TELEMETRY_THRESHOLDS: [5, 10, 30],
  // Common languages, sent as themselves in telemetry.
  // The language of the app locale, already known from every ping, is sent
  // as "app_locale", and others as "other_1", "other_2"... These must match
  // the labels of page_language.languages in metrics.yaml.
  TELEMETRY_LANGUAGES: ["en", "zh", "hi", "es", "fr", "de", "pl", "pt"],
  MAX_OTHER_LABELS: 3,

  RECOMPUTE_DELAY_MS: 10000,
  RECOMPUTE_MAX_IDLE_WAIT_MS: 60000,

  get enabled() {
    return lazy.enabled;
  },

  get telemetryEnabled() {
    return lazy.telemetryEnabled;
  },

  /**
   * Maps the languages of a summary to telemetry labels, each with the highest
   * of `TELEMETRY_THRESHOLDS` its share in percent reaches. For example
   * `{ en: 30, de: 10, app_locale: 10, other_1: 5 }`.
   *
   * @param {Array<{lang: string, share: number}>} languages
   *   Sorted by descending share.
   * @returns {Map<string, number>}
   */
  getTelemetryLabels(languages) {
    const appLanguage = getAppLanguage();
    const thresholds = this.TELEMETRY_THRESHOLDS.toSorted((a, b) => b - a);
    const labels = new Map();
    let otherCount = 0;
    for (const { lang, share } of languages) {
      const threshold = thresholds.find(t => share * 100 >= t);
      if (threshold === undefined) {
        continue;
      }
      if (this.TELEMETRY_LANGUAGES.includes(lang)) {
        labels.set(lang, threshold);
      } else if (lang == appLanguage) {
        labels.set("app_locale", threshold);
      } else if (otherCount < this.MAX_OTHER_LABELS) {
        labels.set(`other_${++otherCount}`, threshold);
      }
    }
    return labels;
  },

  /**
   * Records the labels from `getTelemetryLabels()` for the languages of a
   * summary. Does nothing if the feature or its telemetry is disabled.
   *
   * @param {LanguageProfile|null} summary
   *   The summary to record, or null to record no languages.
   */
  recordTelemetry(summary) {
    if (!this.enabled || !this.telemetryEnabled) {
      return;
    }
    setLanguagesMetric(summary?.languages ?? []);
  },

  /**
   * Reduces a language tag to its language subtag, plus its script subtag
   * when the script differs from the language's default one. For example
   * "en-US" becomes "en", and "zh-TW" becomes "zh-Hant".
   *
   * @param {string} langTag
   * @returns {string|null}
   *   The normalized tag, or null if the tag is invalid or undetermined.
   */
  normalizeLangTag(langTag) {
    let locale;
    try {
      locale = new Intl.Locale(langTag);
    } catch {
      return null;
    }
    const { language } = locale;
    if (language == "und") {
      return null;
    }
    const script = locale.maximize().script;
    const defaultScript = new Intl.Locale(language).maximize().script;
    return script && script != defaultScript
      ? `${language}-${script}`
      : language;
  },

  /**
   * Stores the language of a page already in history. Does nothing if the
   * feature or history is disabled, the URL isn't http(s), or the page isn't
   * in history.
   *
   * @param {string|URL|nsIURI} url
   * @param {string} langTag
   *   A BCP-47 language tag the caller is confident about.
   * @returns {Promise<void>}
   */
  async setPageLanguage(url, langTag) {
    if (!this.enabled || !lazy.historyEnabled) {
      return;
    }
    url = URL.parse(url instanceof Ci.nsIURI ? url.spec : String(url));
    if (!url || (url.protocol != "http:" && url.protocol != "https:")) {
      return;
    }
    const lang = this.normalizeLangTag(langTag);
    if (!lang) {
      return;
    }
    await lazy.PlacesUtils.history.update({
      url,
      annotations: new Map([[this.ANNOTATION_NAME, lang]]),
    });
  },

  /**
   * @returns {Promise<LanguageProfile|null>}
   *   The stored summary, or null if none was computed yet.
   */
  getLanguageProfile() {
    return lazy.PlacesUtils.metadata.get(this.SUMMARY_KEY, null);
  },

  /**
   * Deletes the stored summary and its telemetry. Computations already running
   * won't store their result.
   *
   * @returns {Promise<void>}
   */
  async clearSummary() {
    clearCount++;
    await lazy.PlacesUtils.metadata.delete(this.SUMMARY_KEY);
    this.recordTelemetry(null);
  },

  /**
   * Computes and stores the summary of page languages, from the pages with a
   * language among the `MAX_PAGES` most recently visited pages.
   *
   * @param {number} [now]
   *   The current time in milliseconds since the epoch.
   * @returns {Promise<LanguageProfile|null>}
   *   The summary, or null if `clearSummary()` was called during the
   *   computation, in which case nothing is stored.
   */
  async computeSummary(now = Date.now()) {
    const startTime = ChromeUtils.now();
    const startClearCount = clearCount;
    const db = await lazy.PlacesUtils.promiseDBConnection();
    // Bound the scan to the most recent pages, whether they have a language
    // or not, so its cost doesn't depend on how many pages have one.
    const rows = await db.executeCached(
      `SELECT a.content AS lang, count(*) AS count,
              min(h.last_visit_date) AS window_start
       FROM (SELECT id, last_visit_date FROM moz_places
             WHERE last_visit_date NOTNULL
             ORDER BY last_visit_date DESC
             LIMIT :max_pages) h
       JOIN moz_annos a ON a.place_id = h.id
         AND a.anno_attribute_id = (SELECT id FROM moz_anno_attributes
                                    WHERE name = :anno_name)
       GROUP BY lang`,
      {
        anno_name: this.ANNOTATION_NAME,
        max_pages: this.MAX_PAGES,
      }
    );

    let pageCount = 0;
    let windowStart = null;
    const counts = new Map();
    for (const row of rows) {
      const count = row.getResultByName("count");
      const start = row.getResultByName("window_start");
      const lang = row.getResultByName("lang").split("-")[0];
      pageCount += count;
      windowStart = windowStart === null ? start : Math.min(windowStart, start);
      counts.set(lang, (counts.get(lang) ?? 0) + count);
    }

    const languages =
      pageCount < this.MIN_PAGES
        ? []
        : Array.from(counts, ([lang, count]) => ({
            lang,
            share: count / pageCount,
          }))
            .filter(({ share }) => share >= this.MIN_SHARE)
            .sort((a, b) => b.share - a.share)
            .map(({ lang, share }) => ({
              lang,
              share: Math.round(share * 10000) / 10000,
            }));

    const summary = {
      version: this.SUMMARY_VERSION,
      computedAt: now,
      windowStart:
        windowStart === null
          ? null
          : lazy.PlacesUtils.toDate(windowStart).getTime(),
      pageCount,
      languages,
    };
    if (clearCount != startClearCount) {
      return null;
    }
    await lazy.PlacesUtils.metadata.set(this.SUMMARY_KEY, summary);
    this.recordTelemetry(summary);
    ChromeUtils.addProfilerMarker(
      "PlacesPageLanguage.computeSummary",
      startTime,
      `${pageCount} pages`
    );
    return summary;
  },

  /**
   * Recomputes the summary if the feature is enabled and the stored summary is
   * missing or older than `UPDATE_INTERVAL_DAYS`.
   *
   * @param {number} [now]
   *   The current time in milliseconds since the epoch.
   * @returns {Promise<boolean>}
   *   Whether the summary was recomputed.
   */
  async maybeUpdateSummary(now = Date.now()) {
    if (!this.enabled) {
      return false;
    }
    const summary = await this.getLanguageProfile();
    if (
      summary &&
      summary.version == this.SUMMARY_VERSION &&
      now - summary.computedAt < this.UPDATE_INTERVAL_DAYS * DAY_MS &&
      summary.computedAt <= now
    ) {
      return false;
    }
    await this.computeSummary(now);
    return true;
  },
};

/**
 * Service started with Places and on idle-daily. It keeps the summary up to
 * date when history is removed, recomputes it weekly, and records it in
 * telemetry at startup.
 */
export class PlacesPageLanguageService {
  classID = Components.ID("202d5c21-5e53-4f37-bcea-e7bcaed0a1b7");
  QueryInterface = ChromeUtils.generateQI([
    "nsIObserver",
    "nsISupportsWeakReference",
  ]);

  #recomputeTask = null;
  #finalized = false;

  constructor() {
    if (
      Services.startup.isInOrBeyondShutdownPhase(
        Ci.nsIAppStartup.SHUTDOWN_PHASE_APPSHUTDOWNCONFIRMED
      )
    ) {
      this.#finalized = true;
      return;
    }

    this.wrappedJSObject = this;
    this.updateSummaryPromise = Promise.resolve();

    this.handlePlacesEvents = this.handlePlacesEvents.bind(this);
    PlacesObservers.addListener(
      ["history-cleared", "page-removed"],
      this.handlePlacesEvents
    );

    // Finalize only once Places closes its connection, after the history
    // clear done by "Clear history when Firefox closes", so that the summary
    // is deleted with it.
    lazy.PlacesUtils.history.connectionShutdownClient.jsclient.addBlocker(
      "PlacesPageLanguageService: shutdown",
      () => this.#finalize()
    );

    if (PlacesPageLanguage.telemetryEnabled) {
      this.#track(
        PlacesPageLanguage.getLanguageProfile().then(summary => {
          if (summary) {
            PlacesPageLanguage.recordTelemetry(summary);
          }
        })
      );
    }
  }

  #finalize() {
    this.#finalized = true;
    PlacesObservers.removeListener(
      ["history-cleared", "page-removed"],
      this.handlePlacesEvents
    );
    if (this.#recomputeTask) {
      this.#recomputeTask.disarm();
      this.#recomputeTask.finalize().catch(console.error);
      this.#recomputeTask = null;
    }
  }

  #track(promise) {
    this.updateSummaryPromise = Promise.all([
      this.updateSummaryPromise,
      promise.catch(console.error),
    ]);
    return this.updateSummaryPromise;
  }

  #canCompute() {
    return (
      !this.#finalized &&
      !Services.startup.isInOrBeyondShutdownPhase(
        Ci.nsIAppStartup.SHUTDOWN_PHASE_APPSHUTDOWNCONFIRMED
      )
    );
  }

  observe(subject, topic) {
    if (topic == "idle-daily" && this.#canCompute()) {
      this.#track(PlacesPageLanguage.maybeUpdateSummary());
    }
  }

  /**
   * @param {PlacesEvent[]} events
   */
  handlePlacesEvents(events) {
    if (this.#finalized) {
      return;
    }
    if (events.some(e => e.type == "history-cleared")) {
      this.#recomputeTask?.disarm();
      this.#track(PlacesPageLanguage.clearSummary());
      return;
    }
    // Expiration is covered by the weekly recompute.
    if (
      !events.some(
        e =>
          e.type == "page-removed" &&
          /** @type {PlacesVisitRemoved} */ (e).reason !=
            PlacesVisitRemoved.REASON_EXPIRED
      )
    ) {
      return;
    }
    if (!this.#recomputeTask) {
      this.#recomputeTask = new lazy.DeferredTask(
        () => this.#track(this.#recomputeIfPresent()),
        PlacesPageLanguage.RECOMPUTE_DELAY_MS,
        PlacesPageLanguage.RECOMPUTE_MAX_IDLE_WAIT_MS
      );
    }
    this.#recomputeTask.arm();
  }

  async #recomputeIfPresent() {
    if (
      !this.#canCompute() ||
      !PlacesPageLanguage.enabled ||
      !(await PlacesPageLanguage.getLanguageProfile())
    ) {
      return;
    }
    await PlacesPageLanguage.computeSummary();
  }
}
