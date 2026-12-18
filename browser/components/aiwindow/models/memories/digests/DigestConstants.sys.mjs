/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { SCHEDULE_TYPES } from "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs";
import {
  SEARCH_ENGINE_DOMAINS,
  SKIP_ONLY_DOMAINS,
} from "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs";

/**
 * Digest statuses
 */
export const DIGEST_STATUS = Object.freeze({
  ENABLED: "enabled",
  DISABLED: "disabled",
  SUGGESTED: "suggested",
});

/**
 * Digest schedule types
 */
export const DIGEST_SCHEDULE_TYPE = Object.freeze({
  DAILY: SCHEDULE_TYPES.DAILY,
  WEEKLY: SCHEDULE_TYPES.WEEKLY,
  ON_DEMAND: "on-demand",
});

/**
 * Schedule given to new digest suggestions
 */
export const DEFAULT_DIGEST_SCHEDULE = Object.freeze({
  type: DIGEST_SCHEDULE_TYPE.ON_DEMAND,
});

/**
 * Digest lengths
 */
export const DIGEST_LENGTH = Object.freeze({
  STANDARD: "standard",
  SHORT: "short",
});

/**
 * Memory intents that can back a digest suggestion
 */
export const DIGEST_MEMORY_INTENTS = Object.freeze([
  "Research / Learn",
  "Plan / Organize",
  "Communicate / Share",
  "Monitor / Track",
  "Resume / Revisit",
]);

/**
 * Domains unlikely to have useful content for digests: the ones memory
 * generation already skips, without "www." and deduplicated. Left out of
 * digest suggestion prompts and of report searches.
 */
export const DIGEST_EXCLUDED_DOMAINS = Object.freeze([
  ...new Set(
    [...SEARCH_ENGINE_DOMAINS, ...SKIP_ONLY_DOMAINS].map(domain =>
      domain.replace(/^www\./, "")
    )
  ),
]);

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * How far back a digest report searches, per schedule type. A report searches
 * from the digest's last run, but at least `min` back so a refresh or an
 * article indexed after the last run is not missed, and at most `max` back,
 * which is also how far a first run searches.
 */
export const DIGEST_LOOKBACK_MS = Object.freeze({
  [DIGEST_SCHEDULE_TYPE.DAILY]: Object.freeze({
    min: 36 * HOUR_MS,
    max: 30 * DAY_MS,
  }),
  [DIGEST_SCHEDULE_TYPE.WEEKLY]: Object.freeze({
    min: 8 * DAY_MS,
    max: 30 * DAY_MS,
  }),
  [DIGEST_SCHEDULE_TYPE.ON_DEMAND]: Object.freeze({
    min: DAY_MS,
    max: 7 * DAY_MS,
  }),
});
