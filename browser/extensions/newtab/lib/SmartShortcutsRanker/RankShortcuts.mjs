/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/*
Smart Shortcuts uses experimental prefs on newtabTrainhopConfig.
These prefs can be accessed at prefValues.trainhopConfig.smartShortcuts

* enabled: do smart shortcuts (TopSitesFeed)
* over_sample_multiplier: number of rows of shortcuts to consider for smart shortcuts
*          a user has n rows, we then query for n*over_sample_multiplier items to rank
*          (TopSitesFeed)
* force_log: log shortcuts interactions regardless of enabled (SmartShortcutsFeed)
* features: arry of feature name strings
* eta: learning rate for feature weights
* click_bonus: multiplier applied to clicks
* positive_prior: thompson sampling alpha
* negative_prior: thompson sampling beta
* min_exp_clicks: minimum recent clicks before exploration is enabled
* min_exp_impressions: minimum recent impressions before exploration is enabled
* rerank_interval_ms: minimum interval between organic rerankings triggered by
*          SYSTEM_TICK or sponsored tile updates, in milliseconds; defaults to
*          0, which reranks every time like before the interval existed. Other
*          refresh triggers bypass the interval.
* tau: seasonality smoothing strength
* thom_weight: weight of thompson sampling. divided by 100
* frec_weight: weight of frecency. divided by 100
* hour_weight: weight of hourly seasonality. divided by 100
* daily_weight: weight of daily seasonality. divided by 100
* bmark_weight: weight of is_bookmark. divided by 100
* rece_weight: weight of recency. divided by 100
* freq_weight: weight of frequency. divided by 100
* refre_weight: weight of re-done frecency. divided by 100
* open_weight: weight of is_open. divided by 100
* unid_weight: weight of unique days visited. divided by 100
* freq2_weight: weight of frequency with redirects scored by their source's
*          visit type. divided by 100
* ptyped_weight, plink_weight, pbmark_weight, pother_weight: weights of the
*          smoothed share of typed, link, bookmark and other visits. divided
*          by 100
* visit_prop_prior: pseudo-visits shrinking the visit type shares toward the
*          candidates' pooled shares
* follow_on_rate_weight: weight of follow_on_rate, the fraction of the 10 most
*          recent visits, excluding downloads, framed links, reloads, and
*          visits that redirect onward, with a link, typed, or bookmark
*          follow-on to a different URL. divided by 100
* redirect_dead_end_rate_weight: weight of redirect_dead_end_rate, the fraction
*          of the 10 most recent visits, excluding downloads, framed links,
*          reloads, and visits that redirect onward, that arrived by redirect
*          and had no follow-on. divided by 100
* url_dwell_per_view_weight: weight of url_dwell_per_view, the mean view time
*          of the URL without its #fragment over its URL_DWELL_RECENT_VIEWS
*          most recent moz_places_metadata rows in the last
*          DWELL_LOOKBACK_DAYS, 0 with no views. divided by 100
* domain_dwell_per_view_weight: weight of domain_dwell_per_view, the mean view
*          time over the DOMAIN_DWELL_RECENT_VIEWS most recent views in the
*          last DWELL_LOOKBACK_DAYS across every URL on the host minus "www.",
*          cached for the candidates' domains and recomputed once a day, 0 with
*          no views. divided by 100
* dwell_half_life_days: half-life in days weighting each view in both dwell
*          means by its age; 0 weights every view equally
* ctr_weight: weight of ctr. divided by 100
* ctr2_weight: weight of ctr2. divided by 100
* ctr2_decay: ctr2 per-day exponential decay rate for clicks and impressions
* ctr2_positive_prior: ctr2 alpha
* ctr2_negative_prior: ctr2 beta
* ctr2_empirical_priors: derive ctr2 alpha/beta from the median decayed ctr
*          and impressions of the current shortcut candidates with at least
*          one click
* ctr2_prior_full_clicks: decayed clicks at which the ctr2 prior is fully
*          empirical; below this it blends linearly from the default prior
* bias_weight: weight of bias. divided by 100
* pos_0_weight … pos_8_weight, pos_gt8_weight: initial weight for each
*          position bucket ("pos_gt8" is tile_position > 8). divided by 100.
*          Enable by adding "pos_0" … "pos_gt8" to training_features; keep
*          them out of ranking_features (training-only).

*/

const SHORTCUT_TABLE = "moz_newtab_shortcuts_interaction";
const PLACES_TABLE = "moz_places";
const VISITS_TABLE = "moz_historyvisits";
const BOOKMARK_TABLE = "moz_bookmarks";
const METADATA_TABLE = "moz_places_metadata";
const BASE_SEASONALITY_CACHE_EXPIRATION = 1e3 * 60 * 60 * 24 * 7; // 7 day in miliseconds
const DOMAIN_DWELL_CACHE_EXPIRATION = 1e3 * 60 * 60 * 24; // 1 day in milliseconds
const ETA = 10;
const CLICK_BONUS = 20;
const PREF_SYSTEM_SHORTCUTS_PERSONALIZATION =
  "discoverystream.shortcuts.personalization.enabled";

// Tile slots 0..MAX_POSITION_BUCKET each get their own bucket; anything beyond
// is collapsed into a single "gt" bucket.
const MAX_POSITION_BUCKET = 8;

/**
 * Map a raw tile_position to its position bucket key.
 *
 * @param {number} pos Raw tile_position (absolute grid index)
 * @returns {string} "pos_0" … "pos_8", or "pos_gt8"
 */
function posKey(pos) {
  return pos > MAX_POSITION_BUCKET
    ? `pos_gt${MAX_POSITION_BUCKET}`
    : `pos_${pos}`;
}

// All position bucket keys: "pos_0" … "pos_8", "pos_gt8".
const POSITION_FEATURES = Array.from(
  { length: MAX_POSITION_BUCKET + 2 },
  (_, i) => posKey(i)
);

// Position features are training-only: their value (1 for the bucket an event
// happened in) comes from the interaction log, not from score_map.
function isPositionFeature(f) {
  return POSITION_FEATURES.includes(f);
}

const FEATURE_META = {
  // Position weights, one per bucket, set in trainhop config as
  // pos_0_weight … pos_8_weight, pos_gt8_weight (percent, divided by 100).
  ...Object.fromEntries(
    POSITION_FEATURES.map(f => [f, { pref: `${f}_weight`, def: 0 }])
  ),
  thom: { pref: "thom_weight", def: 181 },
  frec: { pref: "frec_weight", def: 0 },
  hour: { pref: "hour_weight", def: 0 },
  daily: { pref: "daily_weight", def: 0 },
  bmark: { pref: "bmark_weight", def: 0 },
  rece: { pref: "rece_weight", def: 466 },
  freq: { pref: "freq_weight", def: 200 },
  refre: { pref: "refre_weight", def: 0 },
  open: { pref: "open_weight", def: 0 },
  unid: { pref: "unid_weight", def: 0 },
  freq2: { pref: "freq2_weight", def: 0 },
  ptyped: { pref: "ptyped_weight", def: 0 },
  plink: { pref: "plink_weight", def: 0 },
  pbmark: { pref: "pbmark_weight", def: 0 },
  pother: { pref: "pother_weight", def: 0 },
  follow_on_rate: { pref: "follow_on_rate_weight", def: 0 },
  redirect_dead_end_rate: { pref: "redirect_dead_end_rate_weight", def: 0 },
  url_dwell_per_view: { pref: "url_dwell_per_view_weight", def: 0 },
  domain_dwell_per_view: { pref: "domain_dwell_per_view_weight", def: 0 },
  ctr: { pref: "ctr_weight", def: 954 },
  ctr2: { pref: "ctr2_weight", def: 954 },
  bias: { pref: "bias_weight", def: 0 },
};

const DEFAULT_FEATURE_LISTS = {
  // Features in the training score and whose weights are updated.
  training_features: ["thom", "rece", "freq", "bmark", "ctr"],
  // Features in the ranking score used to sort shortcuts.
  ranking_features: ["thom", "rece", "freq", "bmark", "ctr"],
  // Features whose scores and weights are attached for telemetry.
  reporting_features: [
    "thom",
    "rece",
    "freq",
    "bmark",
    "ctr",
    "training",
    "ranking",
  ],
};
// Combined scores computed from the features; never inputs themselves.
const SCORE_KEYS = ["training", "ranking"];
const SHORTCUT_POSITIVE_PRIOR = 1;
const SHORTCUT_NEGATIVE_PRIOR = 1000;
const SHORTCUT_TAU = 100;
const CTR2_DECAY = 0.05;
const CTR2_POSITIVE_PRIOR = 1;
const CTR2_NEGATIVE_PRIOR = 1000;
const CTR2_EMPIRICAL_PRIORS = false;
const VISIT_PROP_PRIOR = 10;
const REFRE_FEATURES = [
  "rece",
  "freq",
  "refre",
  "unid",
  "freq2",
  "ptyped",
  "plink",
  "pbmark",
  "pother",
];
const CTR2_MIN_PRIOR = 1e-3;
const CTR2_PRIOR_FULL_CLICKS = 100;
const SMART_SHORTCUTS_TICK_INTERVAL = 0;
const SMART_TELEM = false;
const MIN_EXP_IMPRESSIONS = 1000;
const MIN_EXP_CLICKS = 10;
const INTERACTION_LOOKBACK_DAYS = 61;
const INTERACTION_PRUNE_MARGIN_DAYS = 1;
const SECONDS_PER_DAY = 24 * 60 * 60;
const DWELL_LOOKBACK_DAYS = 60;
const DWELL_HALF_LIFE_DAYS = 0; // 0 is off, no decay
const URL_DWELL_RECENT_VIEWS = 10;
const DOMAIN_DWELL_RECENT_VIEWS = 500;

/**
 * Start of the dwell lookback window, in milliseconds.
 *
 * @param {number} now Current time in milliseconds
 */
function dwellCutoffMs(now) {
  return now - DWELL_LOOKBACK_DAYS * SECONDS_PER_DAY * 1000;
}

/**
 * Per-millisecond decay rate for a dwell half-life.
 *
 * @param {number} halfLifeDays Half-life in days; 0 or invalid disables decay
 */
function dwellDecayPerMs(halfLifeDays) {
  return halfLifeDays > 0 && Number.isFinite(halfLifeDays)
    ? Math.LN2 / (halfLifeDays * SECONDS_PER_DAY * 1000)
    : 0;
}

// The host minus "www.", as ActivityStreamProvider.getTopFrecentSites in
// NewTabUtils.sys.mjs dedupes shortcuts with onePerDomain.
function domainOf(url) {
  return URL.parse(url)?.hostname.replace(/^www\./, "") || null;
}

// SQL weight of a moz_places_metadata row aliased m, given :decay and :now.
const DWELL_WEIGHT_SQL = "exp(-:decay * (:now - m.created_at))";

/**
 * Weighted mean view time per view.
 *
 * @param {number} viewTime Weighted total view time in milliseconds
 * @param {number} weight Total weight of the views
 * @returns {number} Mean view time, or 0 with no views
 */
function dwellPerView(viewTime, weight) {
  const value = viewTime / weight;
  return weight > 0 && Number.isFinite(value) ? value : 0;
}

/**
 * Start of the interaction lookback window, in seconds.
 *
 * @param {number} now Current time in milliseconds
 * @param {number} [extraDays] Days to extend the window by
 */
function interactionCutoffS(now, extraDays = 0) {
  return (
    Math.round(now / 1000) -
    (INTERACTION_LOOKBACK_DAYS + extraDays) * SECONDS_PER_DAY
  );
}

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BasePromiseWorker: "resource://gre/modules/PromiseWorker.sys.mjs",
  NewTabUtils: "resource://gre/modules/NewTabUtils.sys.mjs",
  PersistentCache: "resource://newtab/lib/PersistentCache.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
});

import { sortKeysValues } from "resource://newtab/lib/SmartShortcutsRanker/ThomSample.mjs";

/**
 * Refresh reasons that keep the previous organic order until the rerank
 * interval elapses. These fire on timers or for sponsored-only changes, so
 * reranking on them would reshuffle shortcuts without any user action.
 *
 * Every other refresh reranks immediately, because the visible set or the
 * user's intent changed: startup, pin/unpin, block, history cleared, pages or
 * bookmarks changed, prefs (rows, search shortcuts, sponsored toggles),
 * default sites, region or search engine changes, and developer ticks.
 */
const INTERVAL_GATED_REASONS = new Set([
  "SYSTEM_TICK",
  "SPONSORED_TILES_UPDATED",
]);

/**
 * Whether a refresh should run the full ranking, or reuse the accepted order.
 *
 * @param {object} options
 * @param {object} [options.acceptedOrder] ranked_state from the accepted cache.
 * @param {string} [options.reason] What triggered the refresh.
 * @param {number} options.now
 * @param {number} options.interval Minimum time between gated reranks, in ms.
 * @returns {boolean}
 */
export function shouldRerank({ acceptedOrder, reason, now, interval }) {
  const previousOrder = acceptedOrder?.guids;
  const lastRerank = acceptedOrder?.lastRerank;
  // Even a gated refresh reranks when there's no prior order to keep, or the
  // clock moved backwards, or the interval has elapsed.
  return (
    !INTERVAL_GATED_REASONS.has(reason) ||
    !Array.isArray(previousOrder) ||
    !lastRerank ||
    now < lastRerank ||
    now - lastRerank >= interval
  );
}

/**
 * Orders sites by the accepted GUID order without rescoring them.
 *
 * @param {Array<object>} sites Current sites with a guid, in frecency order.
 * @param {string[]} previousOrder GUIDs of the last full ranking, best first.
 * @param {number} [numItems] Visible slots available to ranked sites.
 * @returns {Array<object>}
 */
export function reorderFromAcceptedOrder(sites, previousOrder, numItems) {
  const byGuid = new Map(sites.map(site => [site.guid, site]));
  const known = new Set(previousOrder);
  // Only the prefix that can be visible is frozen. Sites that dropped out of
  // the input since the last ranking leave gaps in it.
  const frozen = previousOrder.slice(0, numItems).map(guid => byGuid.get(guid));
  // The accepted order covers every ranked candidate, not just the visible
  // ones, so gaps take the next best site from the last ranking. Sites new
  // since then have no score and queue behind it in frecency order until the
  // next full rerank.
  const candidates = previousOrder
    .slice(numItems ?? previousOrder.length)
    .map(guid => byGuid.get(guid))
    .filter(Boolean)
    .concat(sites.filter(site => !known.has(site.guid)));
  let next = 0;
  // Unfilled gaps only remain when there are fewer sites than slots.
  return frozen
    .map(site => site ?? candidates[next++])
    .filter(Boolean)
    .concat(candidates.slice(next));
}

/**
 * Gates exploration-related runtime config until local shortcut engagement
 * reaches the configured click and impression thresholds.
 *
 * @param {object} runtimeConfig
 * @param {object} prefs
 * @param {object} engagement
 * @returns {object}
 */
export function gateRuntimeConfigByEngagement(
  runtimeConfig = {},
  prefs = {},
  engagement = {}
) {
  if (!runtimeConfig?.weights && !Object.hasOwn(runtimeConfig, "eta")) {
    return runtimeConfig;
  }
  // get recent engagement totals
  const totalImpressions = (engagement.impressions ?? []).reduce(
    (sum, value) => sum + (Number.isFinite(value) ? value : 0),
    0
  );
  const totalClicks = (engagement.clicks ?? []).reduce(
    (sum, value) => sum + (Number.isFinite(value) ? value : 0),
    0
  );
  // use nimbus prefs first and fallback to local
  const minImpressions = prefs.min_exp_impressions ?? MIN_EXP_IMPRESSIONS;
  const minClicks = prefs.min_exp_clicks ?? MIN_EXP_CLICKS;

  // if adequate engagement, change nothing
  if (totalImpressions >= minImpressions && totalClicks >= minClicks) {
    return runtimeConfig;
  }
  // copy the input configs to prepare for mutation
  const gatedConfig = { ...runtimeConfig };

  // zero out thompson sampling weight
  if (gatedConfig.weights) {
    gatedConfig.weights = { ...gatedConfig.weights };
    if (gatedConfig.weights?.thom) {
      gatedConfig.weights.thom = 0;
    }
  }

  // zero out learning rate
  if (Object.hasOwn(gatedConfig, "eta")) {
    gatedConfig.eta = 0;
  }

  return gatedConfig;
}
function smartshortcutsEnabled(prefValues) {
  // first check nimbus pref, fall back to local pref
  const experimentVariable =
    prefValues?.trainhopConfig?.smartShortcuts?.enabled;
  if (typeof experimentVariable === "boolean") {
    return experimentVariable;
  }
  return !!prefValues?.[PREF_SYSTEM_SHORTCUTS_PERSONALIZATION];
}

// helper for lowering precision of numbers, save space in telemetry
// longest string i can come up with out of this function:
//               -0.000009999 which is 12 characters
export const roundNum = (x, sig = 4, eps = 1e-6) => {
  if (typeof x !== "number" || !isFinite(x)) {
    return x;
  }

  // clip very small absolute values to zero
  if (Math.abs(x) < eps) {
    return 0;
  }

  const n = Number(x.toPrecision(sig));

  // normalize -0 to 0
  return Object.is(n, -0) ? 0 : n;
};

/**
 * Copies rounded scores and weights onto sites so telemetry can report them.
 *
 * @param {Array<object>} sites
 * @param {object|undefined} scoreMap guid -> feature, training and ranking
 *   scores.
 * @param {object|undefined} weights Learned feature weights.
 * @param {string[]} reportingFeatures Features whose scores and weights are
 *   reported.
 */
function attachTelemetryScores(sites, scoreMap, weights, reportingFeatures) {
  const reported = new Set(reportingFeatures);
  const roundWeights = Object.fromEntries(
    Object.entries(weights ?? {})
      .filter(([key]) => reported.has(key))
      .map(([key, v]) => [
        key,
        typeof v === "number" && isFinite(v) ? roundNum(v) : (v ?? null),
      ])
  );
  sites.forEach(s => {
    const raw = scoreMap?.[s.guid];
    // Position features (pos_*) always report a score of 0 here. That is
    // expected: their value comes from the interaction log at update time, not
    // from score_map. Only their weights are meaningful in telemetry.
    s.scores =
      raw && typeof raw === "object"
        ? Object.fromEntries(
            Object.entries(raw)
              .filter(([key]) => reported.has(key))
              .map(([k, v]) => [
                k,
                typeof v === "number" && isFinite(v)
                  ? roundNum(v)
                  : (v ?? null),
              ])
          )
        : null;
    s.weights = roundWeights;
  });
}

export async function getOpenTabURLsFromSessionLive() {
  // Ensure SessionStore is ready (important at early startup)
  if (lazy.SessionStore.promiseInitialized) {
    await lazy.SessionStore.promiseInitialized;
  }
  const stateJSON = lazy.SessionStore.getBrowserState(); // sync string
  const state = JSON.parse(stateJSON); // { windows: [...] }

  const urls = [];
  for (const win of state?.windows ?? []) {
    for (const tab of win?.tabs ?? []) {
      const i = Math.max(0, (tab.index ?? 1) - 1); // current entry is 1-based
      const entry = tab.entries?.[i] ?? tab.entries?.[tab.entries.length - 1];
      const url = entry?.url;
      if (url) {
        urls.push(url);
      }
    }
  }
  return urls;
}

export async function getOpenTabsWithPlacesFromSessionLive() {
  const urls = await getOpenTabURLsFromSessionLive();
  const out = [];
  for (const url of urls) {
    let guid = null;
    if (url.startsWith("http")) {
      try {
        guid = (await lazy.PlacesUtils.history.fetch(url))?.guid ?? null;
      } catch {}
    }
    out.push({ url, guid });
  }
  return out;
}

/**
 * For each input places GUID, report if it is currently open
 * note there is a < 30 second delay between a guid opening and this function
 * registering that change
 *
 * @param {string[]} guids Array of guid stirngs
 * @returns {Promise<object>} Map of guid -> is open
 */
export async function getIsOpen(guids, isStartup) {
  if (!isStartup?.isStartup) {
    // Grab all currently open tabs with GUIDs
    const openTabs = await getOpenTabsWithPlacesFromSessionLive();

    // Build a Set of GUIDs for fast lookup
    const openGuids = new Set(
      openTabs.map(t => t.guid).filter(Boolean) // skip nulls
    );

    // Map each input guid to 1/0
    const result = {};
    for (const g of guids) {
      result[g] = openGuids.has(g) ? 1 : 0;
    }
    return result;
  }

  // During startup: just return all 0s
  const result = {};
  for (const g of guids) {
    result[g] = 0;
  }
  return result;
}

/**
 * For each input places GUID, report the total visits
 *
 * @param {object[]} topsites Array of objects with a `guid` field (moz_places.guid)
 * @param {string} placeTable Table name for places
 * @returns {Promise<object>} Map of guid -> visit total
 */
export async function fetchVisitCountsByGuid(topsites, placeTable) {
  if (!topsites?.length) {
    return {};
  }

  const guidList = topsites.map(site => site.guid);

  // Safely quote each guid for VALUES(), escaping single quotes
  const values = guidList
    .map(guid => `('${String(guid).replace(/'/g, "''")}')`)
    .join(", ");

  const sql = `
    WITH input(guid) AS (VALUES ${values})
    SELECT i.guid, COALESCE(p.visit_count, 0) AS visit_count
    FROM input i
    LEFT JOIN ${placeTable} p ON p.guid = i.guid
    ORDER BY i.guid;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql);
  const out = Object.create(null);
  for (const [guid, visit_count] of rows) {
    out[guid] = visit_count;
  }
  return out; // { guid: visit_count }
}

/**
 * For each input places GUID, return the time and type of the last 10 visits
 * this is a replication of what is done during frecency calculation
 *
 * @param {object[]} topsites Array of objects with a `guid` field (moz_places.guid)
 * @param {string} [table='moz_historyvisits'] Table name for history
 * @param {string} [placeTable='moz_places'] Table name for places
 * @returns {Promise<object>} Map of guid -> {visit_time, visit_type, resolved_type}
 */
export async function fetchLast10VisitsByGuid(topsites, table, placeTable) {
  if (!topsites?.length) {
    return {};
  }

  const guids = topsites.map(s => String(s.guid));
  const valuesClause = guids
    .map(g => `('${g.replace(/'/g, "''")}')`)
    .join(", ");

  // Mirrors Firefox's pattern:
  // SELECT ... FROM moz_historyvisits WHERE place_id = h.id ORDER BY visit_date DESC LIMIT 10
  const sql = `
    WITH input(guid) AS (VALUES ${valuesClause})
    SELECT
      i.guid,
      v.visit_date AS visit_date_us,
      v.visit_type,
      IFNULL(s.visit_type, v.visit_type) AS resolved_type
    FROM input i
    JOIN ${placeTable} h ON h.guid = i.guid
    JOIN ${table} v ON v.id IN (
      SELECT vv.id
      FROM ${table} vv
      WHERE vv.place_id = h.id
      ORDER BY vv.visit_date DESC
      LIMIT 10  /* limit to the last 10 visits */
    )
    /* as in frecency, a redirect target takes its source's visit type */
    LEFT JOIN ${table} s ON s.id = v.from_visit AND v.visit_type IN (5, 6)
    ORDER BY i.guid, v.visit_date DESC;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql);
  // `guids` is the array you queried with
  // `rows` is the result from runQuery(sql) -> Array<[guid, visit_date_us, visit_type, resolved_type]>

  const out = Object.fromEntries(guids.map(g => [g, []]));

  for (const [guid, visit_date_us, visit_type, resolved_type] of rows) {
    // rows are already ordered by guid, visit_date DESC per your SQL
    out[guid].push({ visit_date_us, visit_type, resolved_type });
  }

  // `out` is: { [guid]: [ { visit_date_us, visit_type, resolved_type }, ... ] }
  return out;
}

/**
 * Fetch raw visit rates from the 10 most recent eligible visits per Places
 * GUID. Eligible visits exclude downloads, framed links, reloads, and visits
 * that redirect onward. Places links each recorded follow-on to its source
 * visit through from_visit.
 *
 * @param {object[]} topsites Array of objects with a Places GUID
 * @returns {Promise<object>} A GUID-keyed score map for each rate, with missing
 *   or non-finite rates set to zero before normalization.
 */
export async function fetchVisitRatesByGuid(topsites) {
  const scores = {
    follow_on_rate: Object.create(null),
    redirect_dead_end_rate: Object.create(null),
  };
  if (!topsites.length) {
    return scores;
  }

  const guids = topsites.map(site => site.guid);
  const sql = `
    WITH eligible_visits AS (
      SELECT
        p.guid,
        v.visit_type,
        EXISTS (
          SELECT 1 FROM ${VISITS_TABLE} AS follow
          WHERE follow.from_visit = v.id
            AND follow.place_id <> v.place_id
            AND follow.visit_type IN (1, 2, 3)
        ) AS has_follow_on
      FROM json_each(:guids) AS input
      JOIN ${PLACES_TABLE} AS p ON p.guid = input.value
      JOIN ${VISITS_TABLE} AS v ON v.id IN (
        SELECT recent.id
        FROM ${VISITS_TABLE} AS recent
        WHERE recent.place_id = p.id
          AND recent.visit_type NOT IN (7, 8, 9)
          AND NOT EXISTS (
            SELECT 1 FROM ${VISITS_TABLE} AS redirect
            WHERE redirect.from_visit = recent.id AND redirect.visit_type IN (5, 6)
          )
        ORDER BY recent.visit_date DESC, recent.id DESC
        LIMIT 10
      )
    )
    SELECT guid, AVG(has_follow_on),
      AVG(visit_type IN (5, 6) AND NOT has_follow_on)
    FROM eligible_visits
    GROUP BY guid;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql, {
    params: { guids: JSON.stringify(guids) },
  });
  const ratesByGuid = new Map(rows.map(([guid, ...rates]) => [guid, rates]));
  for (const guid of guids) {
    // With no eligible visits, both rates default to 0.
    const [followOnRate, redirectDeadEndRate] = ratesByGuid.get(guid) ?? [];
    scores.follow_on_rate[guid] = Number.isFinite(followOnRate)
      ? followOnRate
      : 0;
    scores.redirect_dead_end_rate[guid] = Number.isFinite(redirectDeadEndRate)
      ? redirectDeadEndRate
      : 0;
  }
  return scores;
}

/**
 * Fetch each Places GUID's mean view time over the URL_DWELL_RECENT_VIEWS most
 * recent page views of its URL without the #fragment in the dwell lookback
 * window, and the domain its domain dwell is looked up by.
 *
 * @param {object[]} topsites Array of objects with a Places GUID and URL
 * @param {number} [halfLifeDays] Dwell half-life in days, 0 for no decay
 * @param {number} [now] Current time in milliseconds
 * @returns {Promise<{url_dwell_per_view: object, domains: object}>} GUID-keyed
 *   dwell per view, 0 with no views, and GUID-keyed domains, null for URLs
 *   without a host.
 */
export async function fetchUrlDwellByGuid(
  topsites,
  halfLifeDays = DWELL_HALF_LIFE_DAYS,
  now = Date.now()
) {
  const out = {
    url_dwell_per_view: Object.create(null),
    domains: Object.create(null),
  };
  if (!topsites.length) {
    return out;
  }
  // Interactions records views under the URL without its #fragment
  // (InteractionsParent uses documentURI.specIgnoringRef), so a tile such as
  // https://mail.google.com/mail/u/0/#inbox has its views on
  // https://mail.google.com/mail/u/0/.
  const tiles = topsites
    .filter(site => site.url)
    .map(({ guid, url }) => [guid, url.split("#")[0]]);
  const sql = `
    SELECT
      json_extract(input.value, '$[0]') AS guid,
      TOTAL(${DWELL_WEIGHT_SQL} * m.total_view_time) AS view_time,
      TOTAL(${DWELL_WEIGHT_SQL}) AS weight
    FROM json_each(:tiles) AS input
    LEFT JOIN ${PLACES_TABLE} AS p
      ON p.url_hash = hash(json_extract(input.value, '$[1]'))
      AND p.url = json_extract(input.value, '$[1]')
    LEFT JOIN ${METADATA_TABLE} AS m ON m.id IN (
      SELECT recent.id
      FROM ${METADATA_TABLE} AS recent
      WHERE recent.place_id = p.id AND recent.created_at >= :cutoff
      ORDER BY recent.created_at DESC
      LIMIT ${URL_DWELL_RECENT_VIEWS}
    )
    GROUP BY input.key;
  `;
  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = tiles.length
    ? await activityStreamProvider.executePlacesQuery(sql, {
        columns: ["guid", "view_time", "weight"],
        params: {
          cutoff: dwellCutoffMs(now),
          decay: dwellDecayPerMs(halfLifeDays),
          now,
          tiles: JSON.stringify(tiles),
        },
      })
    : [];
  const byGuid = new Map((rows ?? []).map(row => [row.guid, row]));
  for (const { guid, url } of topsites) {
    const row = byGuid.get(guid);
    out.url_dwell_per_view[guid] = row
      ? dwellPerView(row.view_time, row.weight)
      : 0;
    out.domains[guid] = domainOf(url);
  }
  return out;
}

/**
 * Fetch the mean view time over the DOMAIN_DWELL_RECENT_VIEWS most recent page
 * views in the dwell lookback window of each domain from fetchUrlDwellByGuid,
 * pooling the URLs on the host with and without "www.".
 *
 * @param {string[]} domains Domains
 * @param {number} [halfLifeDays] Dwell half-life in days, 0 for no decay
 * @param {number} [now] Current time in milliseconds
 * @returns {Promise<object>} Domain -> dwell per view in milliseconds, 0 with
 *   no views
 */
export async function fetchDomainDwellPerView(
  domains,
  halfLifeDays = DWELL_HALF_LIFE_DAYS,
  now = Date.now()
) {
  const out = Object.fromEntries(domains.map(domain => [domain, 0]));
  if (!domains.length) {
    return out;
  }
  const domainByRevHost = new Map(
    domains.map(domain => [`${[...domain].reverse().join("")}.`, domain])
  );
  const sql = `
    SELECT
      input.value AS rev_host,
      TOTAL(${DWELL_WEIGHT_SQL} * m.total_view_time) AS view_time,
      TOTAL(${DWELL_WEIGHT_SQL}) AS weight
    FROM json_each(:revHosts) AS input
    JOIN ${METADATA_TABLE} AS m ON m.id IN (
      SELECT recent.id
      FROM ${PLACES_TABLE} AS p
      JOIN ${METADATA_TABLE} AS recent ON recent.place_id = p.id
      WHERE p.rev_host IN (input.value, input.value || 'www.')
        AND recent.created_at >= :cutoff
      ORDER BY recent.created_at DESC
      LIMIT ${DOMAIN_DWELL_RECENT_VIEWS}
    )
    GROUP BY input.value;
  `;
  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql, {
    columns: ["rev_host", "view_time", "weight"],
    params: {
      cutoff: dwellCutoffMs(now),
      decay: dwellDecayPerMs(halfLifeDays),
      revHosts: JSON.stringify([...domainByRevHost.keys()]),
      now,
    },
  });
  for (const { rev_host, view_time, weight } of rows ?? []) {
    out[domainByRevHost.get(rev_host)] = dwellPerView(view_time, weight);
  }
  return out;
}

/**
 * For each input places GUID, report whether it is bookmarked.
 * Walks guid -> moz_places.id -> moz_bookmarks.fk (type=1).
 *
 * @param {object[]} topsites Array of objects with a `guid` field (moz_places.guid)
 * @param {string} [placesTable='moz_places'] Table name for places
 * @param {string} [bookmarksTable='moz_bookmarks'] Table name for bookmarks
 * @returns {Promise<object>} Map of guid -> boolean (true if bookmarked)
 */
export async function fetchBookmarkedFlags(
  topsites,
  bookmarksTable = "moz_bookmarks",
  placesTable = "moz_places"
) {
  if (!topsites.length) {
    return {};
  }

  const guidList = topsites.map(site => site.guid);

  // Safely quote each guid for VALUES(), escaping single quotes
  const valuesClause = guidList
    .map(guid => `('${String(guid).replace(/'/g, "''")}')`)
    .join(", ");

  // We LEFT JOIN so every input guid appears once, even if not found/bookmarked.
  const sql = `
    WITH input_keys(guid) AS (
      VALUES ${valuesClause}
    )
    SELECT
      ik.guid AS key,
      COALESCE(COUNT(b.id), 0) AS bookmark_count
    FROM input_keys AS ik
    LEFT JOIN ${placesTable} AS p
      ON p.guid = ik.guid
    LEFT JOIN ${bookmarksTable} AS b
      ON b.fk = p.id
      AND b.type = 1            -- only actual bookmark items
    GROUP BY ik.guid
    ORDER BY ik.guid;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql);

  // rows: [key, bookmark_count]
  const result = {};
  for (const [key, count] of rows) {
    if (key) {
      result[key] = count > 0;
    }
  }

  // Ensure every requested guid is present (defensive)
  for (const site of topsites) {
    if (!(site.guid in result)) {
      result[site.guid] = false;
    }
  }

  return result;
}

/**
 * Get histogram of all site visits over day-of-week
 *
 * @param {object[]} topsites Array of topsites objects
 * @param {string} table Table to query
 * @param {string} placeTable Table to map guid->place_id
 * @returns {Promise<object>} Dictionary of histograms of day-of-week site opens
 */
export async function fetchDailyVisitsSpecific(topsites, table, placeTable) {
  if (!topsites.length) {
    return {};
  }
  const guidList = topsites.map(site => site.guid);

  const sql = `
      WITH input_keys(guid) AS (
        SELECT value FROM json_each(:guids)
      ),
      place_ids AS (
        SELECT input_keys.guid, pTable.id AS place_id
        FROM input_keys
        LEFT JOIN ${placeTable} as pTable ON pTable.guid = input_keys.guid
      )
      SELECT
        place_ids.guid AS key,
        CAST(strftime('%w', dTable.visit_date / 1e6, 'unixepoch', 'localtime') AS INTEGER) AS day_of_week,
        COUNT(dTable.visit_date) AS visit_count
      FROM place_ids
      LEFT JOIN ${table} as dTable
        ON dTable.place_id = place_ids.place_id
        AND dTable.visit_date >= :cutoff
      GROUP BY place_ids.guid, day_of_week
      ORDER BY place_ids.guid, day_of_week;
      `;
  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql, {
    params: {
      cutoff: interactionCutoffS(Date.now()) * 1e6,
      guids: JSON.stringify(guidList),
    },
  });
  const histograms = {};
  for (const [key, day_of_week, visit_count] of rows) {
    if (!histograms[key]) {
      histograms[key] = Array(7).fill(0);
    }
    if (day_of_week !== null) {
      histograms[key][day_of_week] = visit_count;
    }
  }
  for (const site of topsites) {
    if (!histograms[site.guid]) {
      histograms[site.guid] = Array(7).fill(0);
    }
  }
  return histograms;
}

/**
 * Get histogram of all site visits over day-of-week
 *
 * @param {string} table Table to query
 * @returns {Promise<number[]>} Histogram of day-of-week site opens
 */
export async function fetchDailyVisitsAll(table) {
  const sql = `
    SELECT
      CAST(strftime('%w', ${table}.visit_date / 1e6, 'unixepoch', 'localtime') AS INTEGER) AS day_of_week,
      COUNT(*) AS visit_count
    FROM ${table}
    WHERE ${table}.visit_date >= 1e6 * strftime('%s', 'now', '-6 months')
    GROUP BY day_of_week
    ORDER BY day_of_week;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql);
  const histogram = Array(7).fill(0);
  for (const [day_of_week, visit_count] of rows) {
    if (day_of_week !== null) {
      histogram[day_of_week] = visit_count;
    }
  }
  return histogram;
}
/**
 * Get histogram of all site visits over hour-of-day
 *
 * @param {object[]} topsites Array of topsites objects
 * @param {string} table Table to query
 * @param {string} placeTable Table to map guid->place_id
 * @returns {Promise<object>} Dictionary of histograms of hour-of-day site opens
 */
export async function fetchHourlyVisitsSpecific(topsites, table, placeTable) {
  if (!topsites.length) {
    return {};
  }
  const guidList = topsites.map(site => site.guid);

  const sql = `
      WITH input_keys(guid) AS (
        SELECT value FROM json_each(:guids)
      ),
      place_ids AS (
        SELECT input_keys.guid, pTable.id AS place_id
        FROM input_keys
        LEFT JOIN ${placeTable} as pTable ON pTable.guid = input_keys.guid
      )
      SELECT
        place_ids.guid AS key,
        CAST(strftime('%H', hTable.visit_date / 1e6, 'unixepoch', 'localtime') AS INTEGER) AS hour_of_day,
        COUNT(hTable.visit_date) AS visit_count
      FROM place_ids
      LEFT JOIN ${table} as hTable
        ON hTable.place_id = place_ids.place_id
        AND hTable.visit_date >= :cutoff
      GROUP BY place_ids.guid, hour_of_day
      ORDER BY place_ids.guid, hour_of_day;
      `;
  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql, {
    params: {
      cutoff: interactionCutoffS(Date.now()) * 1e6,
      guids: JSON.stringify(guidList),
    },
  });
  const histograms = {};
  for (const [key, hour_of_day, visit_count] of rows) {
    if (!histograms[key]) {
      histograms[key] = Array(24).fill(0);
    }
    if (hour_of_day !== null) {
      histograms[key][hour_of_day] = visit_count;
    }
  }
  for (const site of topsites) {
    if (!histograms[site.guid]) {
      histograms[site.guid] = Array(24).fill(0);
    }
  }
  return histograms;
}

/**
 * Get histogram of all site visits over hour-of-day
 *
 * @param {string} table Table to query
 * @returns {Promise<number[]>} Histogram of hour-of-day site opens
 */
export async function fetchHourlyVisitsAll(table) {
  const sql = `
    SELECT
      CAST(strftime('%H', ${table}.visit_date / 1e6, 'unixepoch', 'localtime') AS INTEGER) AS hour_of_day,
      COUNT(*) AS visit_count
    FROM ${table}
    WHERE ${table}.visit_date >= 1e6 * strftime('%s', 'now', '-6 months')
    GROUP BY hour_of_day
    ORDER BY hour_of_day;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql);
  const histogram = Array(24).fill(0);
  for (const [hour_of_day, visit_count] of rows) {
    if (hour_of_day !== null) {
      histogram[hour_of_day] = visit_count;
    }
  }
  return histogram;
}

/**
 * Build weights object only for the requested features.
 *
 * @param {object} prefValues - contains trainhopConfig.smartShortcuts
 * @param {string[]} features - e.g. ["thom","frec"] (bias optional)
 */
function initShortcutWeights(prefValues, features) {
  const cfg = prefValues?.trainhopConfig?.smartShortcuts ?? {}; // remove second config
  const out = {};

  for (const f of features) {
    const meta = FEATURE_META[f];
    if (!meta) {
      continue;
    } // unknown feature: skip

    const raw = cfg[meta.pref];
    const percent = Number.isFinite(raw) ? raw : meta.def;
    out[f] = percent / 100;
  }

  return out;
}
/**
 * Check for bad numerical weights or changes in init config
 *
 * @param {object} all_weights Dictionary of weights from cache
 * @param {string[]} features List of features to have weights
 * @returns {object[]} current weights and the init weights
 */
function checkWeights(all_weights, features) {
  if (
    !all_weights.current ||
    !all_weights.old_init ||
    Object.keys(all_weights.current).length === 0
  ) {
    return [all_weights.new_init, all_weights.new_init];
  }
  for (const fkey of features) {
    if (
      Object.hasOwn(all_weights.old_init, fkey) &&
      (!Number.isFinite(all_weights.current[fkey]) ||
        all_weights.old_init[fkey] !== all_weights.new_init[fkey])
    ) {
      return [all_weights.new_init, all_weights.new_init];
    }
  }
  const weights = { ...all_weights.current };
  const initWeights = { ...all_weights.old_init };
  for (const fkey of features) {
    if (!Object.hasOwn(initWeights, fkey)) {
      weights[fkey] = all_weights.new_init[fkey];
      initWeights[fkey] = all_weights.new_init[fkey];
    }
  }
  return [weights, initWeights];
}

/**
 * Get clicks and impressions for sites in topsites array
 *
 * @param {object[]} topsites Array of topsites objects
 * @param {string} table Table for shortcuts interactions
 * @param {string} placeTable moz_places table
 * @returns {Promise<Array>} Clicks and impressions for each site in topsites
 */
export async function fetchShortcutInteractions(topsites, table, placeTable) {
  if (!topsites.length) {
    // Return empty clicks and impressions arrays
    return [[], []];
  }

  const guidList = topsites.map(site => site.guid);

  // Only get records within the lookback window!
  // Join no places table to map guid to place_id
  const sql = `
    WITH input_keys(guid) AS (
      SELECT value FROM json_each(:guids)
    ),
    place_ids AS (
      SELECT input_keys.guid, ${placeTable}.id AS place_id
      FROM input_keys
      JOIN ${placeTable} ON ${placeTable}.guid = input_keys.guid
    )
    SELECT
      place_ids.guid AS key,
      COALESCE(SUM(${table}.event_type), 0) AS total_clicks,
      COALESCE(SUM(1 - ${table}.event_type), 0) AS total_impressions
    FROM place_ids
    LEFT JOIN ${table} ON ${table}.place_id = place_ids.place_id
      AND ${table}.timestamp_s >= :cutoff
    GROUP BY place_ids.guid;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const interactions = await activityStreamProvider.executePlacesQuery(sql, {
    params: {
      cutoff: interactionCutoffS(Date.now()),
      guids: JSON.stringify(guidList),
    },
  });
  const interactionMap = new Map(
    interactions.map(row => {
      // Destructure the array into variables
      const [key, total_clicks, total_impressions] = row;
      return [key, { clicks: total_clicks, impressions: total_impressions }];
    })
  );

  // Rebuild aligned arrays in same order as input
  const clicks = guidList.map(guid =>
    interactionMap.has(guid) ? interactionMap.get(guid).clicks : 0
  );

  const impressions = guidList.map(guid =>
    interactionMap.has(guid) ? interactionMap.get(guid).impressions : 0
  );
  return [clicks, impressions];
}

/**
 * Deletes interactions older than the lookback window.
 *
 * @param {number} now Current time in milliseconds
 */
export async function pruneShortcutInteractions(now) {
  const cutoff = interactionCutoffS(now, INTERACTION_PRUNE_MARGIN_DAYS);
  try {
    await lazy.PlacesUtils.withConnectionWrapper(
      "newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs: pruneShortcutInteractions",
      async db => {
        await db.execute(
          `DELETE FROM ${SHORTCUT_TABLE} WHERE timestamp_s < :cutoff`,
          { cutoff }
        );
      }
    );
  } catch (ex) {
    console.error(`Error pruning shortcut interactions ${ex}`);
  }
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * CTR with clicks and impressions exponentially decayed by age in days
 *
 * @param {object[]} topsites Array of topsites objects
 * @param {string} table Table for shortcuts interactions
 * @param {string} placeTable moz_places table
 * @param {object} [cfg] trainhopConfig.smartShortcuts, for ctr2_decay,
 *   ctr2_positive_prior, ctr2_negative_prior, ctr2_empirical_priors and
 *   ctr2_prior_full_clicks
 * @returns {Promise<object>} CTR2 scores keyed by Places GUID
 */
export async function computeCtr2(topsites, table, placeTable, cfg = {}) {
  if (!topsites.length) {
    return {};
  }
  const decay = cfg.ctr2_decay ?? CTR2_DECAY;
  let alpha = Math.max(
    cfg.ctr2_positive_prior ?? CTR2_POSITIVE_PRIOR,
    CTR2_MIN_PRIOR
  );
  let beta = Math.max(
    cfg.ctr2_negative_prior ?? CTR2_NEGATIVE_PRIOR,
    CTR2_MIN_PRIOR
  );
  const guidList = topsites.map(site => site.guid);
  const now = Date.now();

  // the exponential decay is applied in the query
  const sql = `
    WITH input_keys(guid) AS (
      SELECT value FROM json_each(:guids)
    ),
    place_ids AS (
      SELECT input_keys.guid, ${placeTable}.id AS place_id
      FROM input_keys
      JOIN ${placeTable} ON ${placeTable}.guid = input_keys.guid
    ),
    decayed AS (
      SELECT place_ids.guid AS guid, ${table}.event_type AS event_type,
        exp(-:decay * (:now_s - ${table}.timestamp_s) / ${SECONDS_PER_DAY}.0) AS w
      FROM place_ids
      LEFT JOIN ${table} ON ${table}.place_id = place_ids.place_id
        AND ${table}.timestamp_s >= :cutoff
    )
    SELECT
      guid,
      COALESCE(SUM(event_type * w), 0) AS clicks,
      COALESCE(SUM((1 - event_type) * w), 0) AS impressions
    FROM decayed
    GROUP BY guid;
  `;

  const { activityStreamProvider } = lazy.NewTabUtils;
  const rows = await activityStreamProvider.executePlacesQuery(sql, {
    params: {
      decay,
      now_s: Math.round(now / 1000),
      cutoff: interactionCutoffS(now),
      guids: JSON.stringify(guidList),
    },
  });
  const counts = new Map(rows.map(([guid, c, i]) => [guid, [c, i]]));

  if (cfg.ctr2_empirical_priors ?? CTR2_EMPIRICAL_PRIORS) {
    // empirical prior from the current candidates the user has clicked on:
    // mean is their median ctr, strength is their median impressions
    const clicked = [...counts.values()].filter(([c]) => c > 0);
    const ctrs = clicked
      .filter(([, i]) => i > 0)
      .map(([c, i]) => Math.min(c / i, 1));
    const strength = clicked.length ? median(clicked.map(([, i]) => i)) : 0;
    if (ctrs.length && strength >= CTR2_MIN_PRIOR) {
      // trust the empirical prior more as decayed clicks accumulate, blending
      // mean and strength separately so the stronger prior doesn't swamp the
      // mean
      const clicks = clicked.reduce((sum, [c]) => sum + c, 0);
      // at fullClicks, we only use empirical, before that, its a blend
      const fullClicks = cfg.ctr2_prior_full_clicks ?? CTR2_PRIOR_FULL_CLICKS;
      // weight on the blend between empirical and constant prior
      const w = fullClicks > 0 ? Math.min(clicks / fullClicks, 1) : 1;
      // mean of the beta distribution, this is a blend
      const mean = w * median(ctrs) + (1 - w) * (alpha / (alpha + beta));
      // strength of the prior in the CTR calc
      const blendedStrength = w * strength + (1 - w) * (alpha + beta);
      // the final priors
      alpha = mean * blendedStrength;
      beta = (1 - mean) * blendedStrength;
    }
  }
  // guard against negatives and tiny values
  alpha = Math.max(alpha, CTR2_MIN_PRIOR);
  beta = Math.max(beta, CTR2_MIN_PRIOR);

  return Object.fromEntries(
    guidList.map(guid => {
      const [c, i] = counts.get(guid) ?? [0, 0];
      // apply prior
      const ctr = (c + alpha) / (i + alpha + beta);
      return [guid, Number.isFinite(ctr) ? ctr : 0];
    })
  );
}

export class RankShortcutsProvider {
  constructor() {
    this.sc_obj = new lazy.PersistentCache("shortcut_cache", true);
  }
  commitSnapshot(snapshot) {
    this._acceptedCache = snapshot;
    // Serialize snapshots so an older write cannot replace a newer accepted state.
    this._cacheWrite = (this._cacheWrite ?? Promise.resolve())
      .catch(() => {})
      .then(() => this.sc_obj.set("snapshot", snapshot));
    return this._cacheWrite;
  }

  get rankShortcutsWorker() {
    if (!this._rankShortcutsWorker) {
      this._rankShortcutsWorker = new lazy.BasePromiseWorker(
        "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.worker.mjs",
        { type: "module" }
      );
    }
    return this._rankShortcutsWorker;
  }

  /**
   * Get hourly seasonality priors and per-site histograms.
   *
   * @param {Array<object>} topsites
   * @param {object} shortcut_cache
   * @param {object} isStartup stores the boolean isStartup
   * @returns {Promise<{pvec: number[]|null, hists: any}>}
   */
  async getHourlySeasonalityData(topsites, shortcut_cache, isStartup) {
    const cache = (shortcut_cache && shortcut_cache.hourly_seasonality) || null;
    const startup = isStartup.isStartup;

    let hourly_prob = null;

    const expired =
      cache &&
      Date.now() - (cache.timestamp || 0) > BASE_SEASONALITY_CACHE_EXPIRATION;
    const missing = !cache || !cache.pvec;

    if (!startup && (missing || expired)) {
      const all_hourly_hist = await fetchHourlyVisitsAll(VISITS_TABLE);
      hourly_prob = await this.rankShortcutsWorker.post("sumNorm", [
        all_hourly_hist,
      ]);
      // Stage the fresh prior in this refresh's snapshot. Persisting it here,
      // even with await, could let a superseded refresh update the cache.
      // TopSitesFeed commits the snapshot only after accepting the refresh.
      shortcut_cache.hourly_seasonality = {
        pvec: hourly_prob,
        timestamp: Date.now(),
      };
    } else {
      // safe read with optional chaining + null fallback
      hourly_prob = cache?.pvec ?? null;
    }

    // Per-topsite histograms are needed regardless
    const hourly_hists = await fetchHourlyVisitsSpecific(
      topsites,
      VISITS_TABLE,
      PLACES_TABLE
    );

    return { pvec: hourly_prob, hists: hourly_hists };
  }

  /**
   * Get daily seasonality priors and per-site histograms.
   *
   * @param {Array<object>} topsites
   * @param {object} shortcut_cache
   * @param {object} isStartup stores the boolean isStartup
   * @returns {Promise<{pvec: number[]|null, hists: any}>}
   */
  async getDailySeasonalityData(topsites, shortcut_cache, isStartup) {
    const cache = shortcut_cache?.daily_seasonality ?? null;
    const startup = isStartup.isStartup;

    let daily_prob = null;

    const expired =
      cache &&
      Date.now() - (cache.timestamp || 0) > BASE_SEASONALITY_CACHE_EXPIRATION;
    const missing = !cache || !cache.pvec;

    if (!startup && (missing || expired)) {
      const all_daily_hist = await fetchDailyVisitsAll(VISITS_TABLE);
      daily_prob = await this.rankShortcutsWorker.post("sumNorm", [
        all_daily_hist,
      ]);
      // Stage the fresh prior in this refresh's snapshot. Persisting it here,
      // even with await, could let a superseded refresh update the cache.
      // TopSitesFeed commits the snapshot only after accepting the refresh.
      shortcut_cache.daily_seasonality = {
        pvec: daily_prob,
        timestamp: Date.now(),
      };
    } else {
      daily_prob = cache?.pvec ?? null;
    }

    // Per-topsite histograms are needed regardless
    const daily_hists = await fetchDailyVisitsSpecific(
      topsites,
      VISITS_TABLE,
      PLACES_TABLE
    );

    return { pvec: daily_prob, hists: daily_hists };
  }

  /**
   * Get dwell per view for the candidates' domains, recomputed once a day or
   * when the half-life changes. Domains missing from a fresh cache are not
   * fetched, so they score 0 until the next recompute. Like the seasonality
   * priors, a recomputed map is staged in this refresh's snapshot, and nothing
   * is fetched at startup.
   *
   * @param {string[]} domains Domains of the candidates
   * @param {object} shortcut_cache
   * @param {object} isStartup stores the boolean isStartup
   * @param {number} halfLifeDays Dwell half-life in days, 0 for no decay
   * @returns {Promise<object>} Domain -> dwell per view in milliseconds
   */
  async getDomainDwellData(domains, shortcut_cache, isStartup, halfLifeDays) {
    const cache = shortcut_cache?.domain_dwell ?? null;
    const fresh =
      cache?.dwell_per_view &&
      cache.half_life_days === halfLifeDays &&
      Date.now() - (cache.timestamp || 0) <= DOMAIN_DWELL_CACHE_EXPIRATION;
    if (isStartup.isStartup || fresh) {
      return cache?.dwell_per_view ?? {};
    }
    const dwell_per_view = await fetchDomainDwellPerView(domains, halfLifeDays);
    shortcut_cache.domain_dwell = {
      dwell_per_view,
      half_life_days: halfLifeDays,
      timestamp: Date.now(),
    };
    return dwell_per_view;
  }

  /**
   * Check the shortcut interaction table for new events since
   * the last time we updated the model weights
   *
   * @param {object} cache_data shortcut cache
   * @param {string} table Shortcuts interaction table
   * @param {string} placeTable moz_places table
   * @returns {Promise<object>} Map of guid -> { clicks, impressions, positions },
   *   where clicks/impressions are totals over all positions and positions maps
   *   a position bucket ("pos_0" … "pos_8", "pos_gt8") -> { clicks, impressions }
   */
  async getLatestInteractions(cache_data, table, placeTable = "moz_places") {
    const now_s = Math.floor(Date.now() / 1000);
    let tlu = Number(cache_data.time_last_update ?? 0);
    if (tlu > 1e11) {
      tlu = Math.floor(tlu / 1000);
    } // ms -> s
    const since = Math.max(tlu, now_s - 24 * 60 * 60);

    const { activityStreamProvider } = lazy.NewTabUtils;

    // Rows come back as objects keyed by the column aliases below. Passing
    // `columns` is required: without it executePlacesQuery returns positional
    // arrays, and adding or reordering a SELECT column would silently shift
    // values into the wrong fields. Read every value by name, never by index.
    const rows = await activityStreamProvider.executePlacesQuery(
      `
      SELECT
          p.guid AS guid,
          e.tile_position AS position,
          SUM(CASE WHEN e.event_type = 1 THEN 1 ELSE 0 END) AS clicks,
          SUM(CASE WHEN e.event_type = 0 THEN 1 ELSE 0 END) AS impressions
        FROM ${table} e
        JOIN ${placeTable} p ON p.id = e.place_id
        WHERE e.timestamp_s >= ${since}
        GROUP BY p.guid, e.tile_position
      `,
      { columns: ["guid", "position", "clicks", "impressions"] }
    );

    const dict = Object.create(null);

    for (const r of rows ?? []) {
      const guid = r?.guid;
      if (!guid) {
        continue;
      }
      const position = Number(r.position) || 0;
      const clicks = Number(r.clicks) || 0;
      const impressions = Number(r.impressions) || 0;

      dict[guid] ??= {
        clicks: 0,
        impressions: 0,
        positions: Object.create(null),
      };
      const entry = dict[guid];
      entry.clicks += clicks;
      entry.impressions += impressions;

      // convert integer position into position feature string
      const pkey = posKey(position);
      entry.positions[pkey] ??= { clicks: 0, impressions: 0 };
      const bucket = entry.positions[pkey];
      bucket.clicks += clicks;
      bucket.impressions += impressions;
    }

    cache_data.time_last_update = now_s;

    return dict;
  }

  /**
   * Get "frecency" features: frequency, recency, re-frecency, unique days visited
   *
   * @param {Array<object>} withGuid topsites we are building features for
   * @param {object} [config] smart shortcuts trainhop config
   * @returns {Promise<{[feature in "refre" | "rece" | "freq" | "unid" | "freq2" | "ptyped" | "plink" | "pbmark" | "pother"]: {[guid: string]: number}}>} guid -> feature value
   */
  async fetchRefreFeatures(withGuid, config) {
    const raw_frec = await fetchLast10VisitsByGuid(
      withGuid,
      VISITS_TABLE,
      PLACES_TABLE
    );
    const visit_totals = await fetchVisitCountsByGuid(withGuid, PLACES_TABLE);
    const output = await this.rankShortcutsWorker.post(
      "buildFrecencyFeatures",
      [
        raw_frec,
        visit_totals,
        {
          propPriorStrength: config?.visit_prop_prior ?? VISIT_PROP_PRIOR,
        },
      ]
    );

    return output;
  }

  /**
   * Get the selected dwell per view features.
   *
   * @param {Array<object>} withGuid topsites we are building features for
   * @param {Set<string>} allFeatures every selected feature
   * @param {object} shortcut_cache
   * @param {object} isStartup stores the boolean isStartup
   * @param {object} [config] smart shortcuts trainhop config
   * @returns {Promise<{url_dwell_per_view?: object, domain_dwell_per_view?: object}>}
   *   guid -> feature value for each selected feature
   */
  async fetchDwellFeatures(
    withGuid,
    allFeatures,
    shortcut_cache,
    isStartup,
    config
  ) {
    const wantsUrl = allFeatures.has("url_dwell_per_view");
    const wantsDomain = allFeatures.has("domain_dwell_per_view");
    const halfLifeDays = config?.dwell_half_life_days ?? DWELL_HALF_LIFE_DAYS;
    const { url_dwell_per_view, domains } = wantsUrl
      ? await fetchUrlDwellByGuid(withGuid, halfLifeDays)
      : {
          domains: Object.fromEntries(
            withGuid.map(({ guid, url }) => [guid, domainOf(url)])
          ),
        };
    const out = wantsUrl ? { url_dwell_per_view } : {};
    if (wantsDomain) {
      const candidateDomains = [...new Set(Object.values(domains))].filter(
        Boolean
      );
      const byDomain = await this.getDomainDwellData(
        candidateDomains,
        shortcut_cache,
        isStartup,
        halfLifeDays
      );
      out.domain_dwell_per_view = Object.fromEntries(
        withGuid.map(({ guid }) => [
          guid,
          Object.hasOwn(byDomain, domains[guid]) ? byDomain[domains[guid]] : 0,
        ])
      );
    }
    return out;
  }

  /**
  /**
   * Smart Shortcuts ranking main call
   *
   * @param {Array<object>} topsites
   * @param {object} prefValues
   * @param {object} options
   * @param {boolean} [options.isStartup] Whether this is the startup refresh.
   * @param {string} [options.reason] Action that triggered the refresh.
   * @param {number} [options.numItems] Visible slots available to ranked sites,
   *   i.e. the shortcut count minus pinned tiles.
   * @param {Function} [options.onRankedSnapshot] Receives the proposed cache snapshot.
   * @returns {Promise<{}>} topsites reordered
   */
  async rankTopSites(topsites, prefValues, options = {}) {
    if (!smartshortcutsEnabled(prefValues)) {
      return topsites;
    }
    // get our feature set
    const config = prefValues.trainhopConfig?.smartShortcuts;
    const featureLists = {
      training_features:
        config?.training_features ??
        config?.features ??
        DEFAULT_FEATURE_LISTS.training_features,
      ranking_features:
        config?.ranking_features ??
        config?.features ??
        DEFAULT_FEATURE_LISTS.ranking_features,
      reporting_features:
        config?.reporting_features ??
        (config?.features && [...config.features, ...SCORE_KEYS]) ??
        DEFAULT_FEATURE_LISTS.reporting_features,
    };
    const weightFeatures = [
      ...new Set([
        ...featureLists.training_features,
        ...featureLists.ranking_features,
      ]),
    ];

    // split topsites into two arrays, we only rank those with guid
    const [withGuid, withoutGuid] = topsites.reduce(
      ([withG, withoutG], site) => {
        if (site.guid && typeof site.guid === "string") {
          withG.push(site);
        } else {
          withoutG.push(site);
        }
        return [withG, withoutG];
      },
      [[], []]
    );

    // cache stores weights and the last feature values used to produce ranking
    // PersistentCache r/w cant be on promise
    const persistedCache = await this.sc_obj.get();
    const sc_cache = structuredClone(
      this._acceptedCache ?? persistedCache.snapshot ?? persistedCache
    );
    const telemEnabled =
      prefValues?.trainhopConfig?.smartShortcuts?.telem || SMART_TELEM;

    // Inside the rerank interval, skip all scoring and reuse the accepted
    // order. No snapshot is proposed, so score_map stays paired with the order
    // the user is seeing, and interactions since time_last_update are left for
    // the next full ranking to learn from.
    const now = Date.now();
    const interval =
      prefValues.trainhopConfig?.smartShortcuts?.rerank_interval_ms ??
      SMART_SHORTCUTS_TICK_INTERVAL;
    if (
      !shouldRerank({
        acceptedOrder: sc_cache.ranked_state,
        reason: options.reason,
        now,
        interval,
      })
    ) {
      const sites = reorderFromAcceptedOrder(
        withGuid,
        sc_cache.ranked_state.guids,
        options.numItems
      );
      const combined = sites.concat(withoutGuid);
      if (telemEnabled) {
        attachTelemetryScores(
          combined,
          sc_cache.score_map,
          sc_cache.weights,
          featureLists.reporting_features
        );
      }
      return combined;
    }

    // query for interactions, sql cant be on promise
    // always do this but only used for thompson and ctr
    const [clicks, impressions] = await fetchShortcutInteractions(
      withGuid,
      SHORTCUT_TABLE,
      PLACES_TABLE
    );

    // check for bad weights (numerical) or change in init configs
    let [weights, init_weights] = checkWeights(
      {
        current: sc_cache.weights,
        new_init: initShortcutWeights(prefValues, weightFeatures),
        old_init: sc_cache.init_weights,
      },
      weightFeatures
    );

    // update our weights
    const latest_interaction_data = await this.getLatestInteractions(
      sc_cache,
      SHORTCUT_TABLE
    );
    const engagement = { clicks, impressions };
    const learningConfig = gateRuntimeConfigByEngagement(
      {
        eta: (prefValues.trainhopConfig?.smartShortcuts?.eta ?? ETA) / 10000,
      },
      prefValues.trainhopConfig?.smartShortcuts,
      engagement
    );

    weights = await this.rankShortcutsWorker.post("updateWeights", [
      {
        data: latest_interaction_data,
        scores: sc_cache.score_map,
        features: featureLists.training_features,
        position_features:
          featureLists.training_features.filter(isPositionFeature),
        weights,
        eta: learningConfig.eta,
        click_bonus:
          (prefValues.trainhopConfig?.smartShortcuts?.click_bonus ??
            CLICK_BONUS) / 10,
      },
    ]);

    const scoringConfig = gateRuntimeConfigByEngagement(
      { weights },
      prefValues.trainhopConfig?.smartShortcuts,
      engagement
    );
    const scoringWeights = scoringConfig.weights;

    // write the weights and init... sometimes redundant
    sc_cache.weights = weights;
    sc_cache.init_weights = init_weights;

    // feature data
    const allFeatures = new Set(
      Object.values(featureLists)
        .flat()
        .filter(f => !SCORE_KEYS.includes(f))
    );
    const hourly_seasonality = allFeatures.has("hour")
      ? await this.getHourlySeasonalityData(withGuid, sc_cache, options)
      : null;
    const daily_seasonality = allFeatures.has("daily")
      ? await this.getDailySeasonalityData(withGuid, sc_cache, options)
      : null;
    const ctr2_scores = allFeatures.has("ctr2")
      ? await computeCtr2(withGuid, SHORTCUT_TABLE, PLACES_TABLE, config)
      : null;
    const bmark_scores = allFeatures.has("bmark")
      ? await fetchBookmarkedFlags(withGuid, BOOKMARK_TABLE, PLACES_TABLE)
      : null;
    const refrec_scores = REFRE_FEATURES.some(f => allFeatures.has(f))
      ? await this.fetchRefreFeatures(withGuid, config)
      : {};
    const visit_rates =
      allFeatures.has("follow_on_rate") ||
      allFeatures.has("redirect_dead_end_rate")
        ? await fetchVisitRatesByGuid(withGuid)
        : {};
    const dwell_scores =
      allFeatures.has("url_dwell_per_view") ||
      allFeatures.has("domain_dwell_per_view")
        ? await this.fetchDwellFeatures(
            withGuid,
            allFeatures,
            sc_cache,
            options,
            config
          )
        : {};
    const open_scores = allFeatures.has("open")
      ? await getIsOpen(
          withGuid.map(t => t.guid),
          options
        )
      : null;
    // call to the promise worker to do the ranking
    const frecency_scores = withGuid.map(t => t.frecency);
    const output = await this.rankShortcutsWorker.post(
      "weightedSampleTopSites",
      [
        {
          features: [...allFeatures],
          training_features: featureLists.training_features,
          ranking_features: featureLists.ranking_features,
          training_weights: scoringWeights,
          alpha:
            prefValues.trainhopConfig?.smartShortcuts?.positive_prior ??
            SHORTCUT_POSITIVE_PRIOR,
          beta:
            prefValues.trainhopConfig?.smartShortcuts?.negative_prior ??
            SHORTCUT_NEGATIVE_PRIOR,
          tau: prefValues.trainhopConfig?.smartShortcuts?.tau ?? SHORTCUT_TAU,
          guid: withGuid.map(t => t.guid),
          clicks,
          impressions,
          norms:
            sc_cache.norms ??
            Object.fromEntries([...allFeatures].map(key => [key, null])),
          weights: scoringWeights,
          frecency: frecency_scores,
          hourly_seasonality,
          daily_seasonality,
          bmark_scores,
          open_scores,
          rece_scores: refrec_scores.rece,
          freq_scores: refrec_scores.freq,
          refre_scores: refrec_scores.refre,
          unid_scores: refrec_scores.unid,
          freq2_scores: refrec_scores.freq2,
          ptyped_scores: refrec_scores.ptyped,
          plink_scores: refrec_scores.plink,
          pbmark_scores: refrec_scores.pbmark,
          pother_scores: refrec_scores.pother,
          follow_on_rate_scores: visit_rates.follow_on_rate,
          redirect_dead_end_rate_scores: visit_rates.redirect_dead_end_rate,
          url_dwell_per_view_scores: dwell_scores.url_dwell_per_view,
          domain_dwell_per_view_scores: dwell_scores.domain_dwell_per_view,
          ctr2_scores,
        },
      ]
    );
    // update the cache
    sc_cache.norms = output.norms;
    sc_cache.score_map = output.score_map;

    // final score for ranking as an array
    let rankingScores = withGuid.map(g => output.score_map[g.guid].ranking);
    //catch nan errors
    if (rankingScores.some(x => Number.isNaN(x))) {
      rankingScores = frecency_scores;
    }

    const [sortedSites] = sortKeysValues(rankingScores, withGuid);
    // grab topsites without guid
    const combined = sortedSites.concat(withoutGuid);

    // tack weights and scores so they can pass through to telemetry
    if (telemEnabled) {
      attachTelemetryScores(
        combined,
        output.score_map,
        weights,
        featureLists.reporting_features
      );
    }
    sc_cache.ranked_state = {
      guids: sortedSites.map(site => site.guid),
      lastRerank: now,
    };
    options.onRankedSnapshot?.(sc_cache);
    return combined;
  }
}
