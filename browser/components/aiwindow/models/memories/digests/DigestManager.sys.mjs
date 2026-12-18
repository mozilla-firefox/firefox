/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** @typedef {import("./DigestStore.sys.mjs").Digest} Digest */
/** @typedef {import("./DigestStore.sys.mjs").DigestSchedule} DigestSchedule */
/** @typedef {import("../../search/SearchProviders.sys.mjs").SearchResult} SearchResult */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  AITAB_PAGE_TYPES:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs",
  AITabStore:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  buildConversation:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  ChatConversation:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs",
  DEFAULT_DIGEST_SCHEDULE:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs",
  DIGEST_EXCLUDED_DOMAINS:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs",
  DIGEST_LOOKBACK_MS:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs",
  DIGEST_MEMORY_INTENTS:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs",
  DIGEST_SCHEDULE_TYPE:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs",
  DIGEST_STATUS:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs",
  DigestStore:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs",
  ExaSearchProvider:
    "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs",
  getConversationsById:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesChatSource.sys.mjs",
  getConversationSourceIdsFromMemory:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesChatSource.sys.mjs",
  getHistorySourceIdsFromMemory:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesHistorySource.sys.mjs",
  indexInferenceResultsById:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  isUsableSearchResult:
    "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs",
  isValidSchedule:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs",
  loadPrompt:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  makeJSONSchemaBlob:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  MEMORY_FILTER_COMPARATOR:
    "moz-src:///browser/components/aiwindow/models/memories/MemoryStoreConstants.sys.mjs",
  MEMORY_SENSITIVITY_CATEGORY_NOT_SENSITIVE:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  MESSAGE_LENGTH_THRESHOLD:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesChatSource.sys.mjs",
  MESSAGE_ROLE:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  normalizeAndTruncateText:
    "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs",
  openAIEngine:
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs",
  parseAndExtractJSON:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  renderPrompt: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  resolveUrlsForMemories:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesHistorySource.sys.mjs",
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  Schedule:
    "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "DigestManager",
      maxLogLevelPref: "browser.smartwindow.memories.logLevel",
    }),
});

// Max number of memories pulled per digest suggestion run.
const MAX_NUM_MEMORIES_FOR_DIGEST_SUGGESTIONS = 4;
// Max number of most recently visited pages sent per memory.
const MAX_NUM_PAGES_PER_DIGEST_MEMORY = 10;
// Max number of most recent user chat messages sent per memory.
const MAX_NUM_CHAT_MESSAGES_PER_DIGEST_MEMORY = 10;
// Max number of most recently visited domains offered to the LLM per memory.
const MAX_NUM_CANDIDATE_DOMAINS_PER_DIGEST_MEMORY = 20;
// Max number of domains saved on a digest suggestion.
const MAX_NUM_DOMAINS_PER_DIGEST_SUGGESTION = 5;
// Max number of search results requested per search, and kept, per digest report.
const MAX_NUM_SEARCH_RESULTS_PER_DIGEST = 10;
// Max number of results from a digest's domains placed before open web results.
const MAX_NUM_DOMAIN_RESULTS_PER_DIGEST = 6;
// Max number of domain results from one site placed before open web results.
const MAX_NUM_DOMAIN_RESULTS_PER_SITE = 3;
// Max number of report pages kept per digest; older pages are deleted.
const MAX_NUM_REPORTS_PER_DIGEST = 30;

// Digest failed LLM call retry params
const DIGEST_SUGGESTION_MAX_ATTEMPTS = 3;
const DIGEST_SUGGESTION_RETRY_DELAY_MS = 12_000;
// A best suggestion's pregenerated report is kept this long before it is replaced.
const PREGENERATED_REPORT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Digest fields that can be directly edited in the configuration modal.
const EDITABLE_FIELDS = new Set([
  "title",
  "description",
  "schedule",
  "domains",
  "length",
]);

// Longest slug AITab.slugify returns, so a suggested slug passes through it
// unchanged.
const MAX_DIGEST_SLUG_LENGTH = 60;

/**
 * Create an AITab slug candidate for a digest.
 *
 * A slug contains its title's slug followed by the current
 * UTC date and time, as `title-YYYYMMDD-HHMMSS`.
 *
 * The title part is shortened so the whole slug fits
 * {@link MAX_DIGEST_SLUG_LENGTH}, and only hyphens join the parts, so
 * AITab.slugify leaves the slug unchanged.
 *
 * @param {string} title - Digest title.
 * @returns {string}
 */
function digestSlugCandidate(title) {
  const time = new Date()
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, "")
    .replace("T", "-");
  const base = lazy.AITab.slugify(title)
    .slice(0, MAX_DIGEST_SLUG_LENGTH - time.length - 1)
    .replace(/-+$/, "");
  return `${base}-${time}`;
}

/**
 * Create and reserve a slug for a digest's first AI tab page, derived from
 * {@link digestSlugCandidate}.
 *
 * @param {string} title - Digest title.
 * @returns {Promise<string>} The reserved slug. The caller releases it with
 *   AITabStore.releaseSlug.
 */
function createDigestSlug(title) {
  return lazy.AITabStore.reserveSlug(digestSlugCandidate(title));
}

/**
 * Return the host of an http(s) URL or bare domain, without a leading "www.".
 *
 * @param {string} value - URL or domain.
 * @returns {string|null} The domain, or null if `value` is not an http(s) URL
 *   or domain.
 */
function normalizeDomain(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  // A bare domain has no scheme, so parse it as an https URL
  const url = URL.parse(trimmed) ?? URL.parse(`https://${trimmed}`);
  if (!["http:", "https:"].includes(url?.protocol) || !url.hostname) {
    return null;
  }
  const { hostname } = url;
  return hostname.startsWith("www.") ? hostname.slice(4) : hostname;
}

/**
 * Throw if `fields` has a field that is not in `allowedFields`.
 *
 * @param {object} fields
 * @param {Set<string>} allowedFields
 * @throws {TypeError}
 */
function assertAllowedFields(fields, allowedFields) {
  const field = Object.keys(fields).find(f => !allowedFields.has(f));
  if (field !== undefined) {
    throw new TypeError(`Digest field cannot be set: ${field}`);
  }
}

/**
 * Whether two flat schedules have the same fields and values.
 *
 * @param {DigestSchedule|null} scheduleA
 * @param {DigestSchedule|null} scheduleB
 * @returns {boolean} If the 2 schedules are exactly the same
 */
function isSameSchedule(scheduleA, scheduleB) {
  // Use a simple comparison if either schedule is null
  if (!scheduleA || !scheduleB) {
    return scheduleA === scheduleB;
  }

  // Otherwise, check each key's value in both schedules
  const keys = Object.keys(scheduleA);
  return (
    keys.length === Object.keys(scheduleB ?? {}).length &&
    keys.every(key => scheduleA[key] === scheduleB?.[key])
  );
}

/**
 * Public API for digests used by external callers.
 */
export const DigestManager = {
  /**
   * Reports being generated, by digest ID.
   *
   * @type {Map<string, {controller: AbortController, promise: Promise<object|null>}>}
   */
  _reportRuns: new Map(),

  /**
   * Get all digests, optionally filtered.
   *
   * This passes directly through to DigestStore.getDigests and so has the same argument options.
   *
   * @param {object} [options]
   * @param {Set<string>} [options.digestIds=new Set()]
   *   Optional set of digest IDs; returns all digests if the set is empty.
   * @param {Array<object>} [options.attributeFilters=[]]
   *   Optional filters a digest must all match, each containing:
   *    1. field: The digest field the filter applies to.
   *    2. comparator: A comparator name from MEMORY_FILTER_COMPARATOR.
   *    3. value: The value to compare the field against.
   *   Supported comparators and fields:
   *    - EQUAL_TO: status, unread, memory_id, schedule.type, last_run_time,
   *      last_read_time, next_run_time, enabled_at, created_at, and
   *      updated_at. The value
   *      must be a primitive other than undefined; use null to find an unset
   *      time or schedule.type.
   *    - IN: status, unread, memory_id, and schedule.type. The value must be
   *      an array.
   *    - GREATER_THAN, LESS_THAN, GREATER_THAN_OR_EQUAL_TO, and
   *      LESS_THAN_OR_EQUAL_TO: last_run_time, last_read_time, next_run_time,
   *      enabled_at, created_at, and updated_at. The value must be a finite
   *      number; a null time never matches.
   * @returns {Promise<Digest[]>} Independent copies of the matching digests,
   *   in stored order.
   * @throws {TypeError} Rejects a digestIds that is not a Set, an
   *   attributeFilters that is not an array, filters with an unsupported
   *   comparator, a field the comparator does not accept, or an invalid value.
   */
  async getDigests(options) {
    return lazy.DigestStore.getDigests(options);
  },

  /**
   * Return a digest for the requested ID.
   *
   * @param {string} id - Digest ID
   * @returns {Promise<Digest|null>} The digest, or null if no digest has the requested id.
   */
  async getDigestById(id) {
    const [digest] = await lazy.DigestStore.getDigests({
      digestIds: new Set([id]),
    });
    return digest ?? null;
  },

  /**
   * Return all suggested-type digests, split into the one suggestion
   * generation picked as the highest confidence and the rest.
   *
   * The best suggestion is only returned as `best` once its report is
   * pregenerated. Until then, as when pregeneration failed, it is in `other`.
   *
   * @returns {Promise<{best: Digest[], other: Digest[]}>} `best` holds at most
   *   one digest; `other` holds the rest, in stored order.
   */
  async getSuggestedDigests() {
    const best = [];
    const other = [];
    for (const digest of await this._getAllSuggestedDigests()) {
      const hasReport = digest.ai_tab_slug.some(
        ({ ran_at }) => ran_at !== null
      );
      (digest.best_suggestion && hasReport ? best : other).push(digest);
    }
    return { best, other };
  },

  /**
   * Return all suggested-type digests as a single list.
   *
   * @returns {Promise<Digest[]>} Suggested digests, in stored order.
   */
  async _getAllSuggestedDigests() {
    return lazy.DigestStore.getDigests({
      attributeFilters: [
        {
          field: "status",
          comparator: lazy.MEMORY_FILTER_COMPARATOR.EQUAL_TO,
          value: lazy.DIGEST_STATUS.SUGGESTED,
        },
      ],
    });
  },

  /**
   * Return all enabled-type digests.
   *
   * @returns {Promise<Digest[]>} Enabled digests, in stored order.
   */
  async getEnabledDigests() {
    return lazy.DigestStore.getDigests({
      attributeFilters: [
        {
          field: "status",
          comparator: lazy.MEMORY_FILTER_COMPARATOR.EQUAL_TO,
          value: lazy.DIGEST_STATUS.ENABLED,
        },
      ],
    });
  },

  /**
   * Return all enabled digests flagged as unread.
   *
   * @returns {Promise<Digest[]>} Unread enabled digests, in stored order.
   */
  async getUnreadDigests() {
    return lazy.DigestStore.getDigests({
      attributeFilters: [
        {
          field: "status",
          comparator: lazy.MEMORY_FILTER_COMPARATOR.EQUAL_TO,
          value: lazy.DIGEST_STATUS.ENABLED,
        },
        {
          field: "unread",
          comparator: lazy.MEMORY_FILTER_COMPARATOR.EQUAL_TO,
          value: true,
        },
      ],
    });
  },

  /**
   * Return all digests associated with a single memory ID.
   *
   * This may return multiple digests if their original memories merged into 1 over time.
   *
   * @param {string} memoryId - ID of the memory in MemoryStore.
   * @returns {Promise<Digest[]>} Digests of any status for that memory, in stored order.
   */
  async getDigestsByMemoryId(memoryId) {
    return lazy.DigestStore.getDigests({
      attributeFilters: [
        {
          field: "memory_id",
          comparator: lazy.MEMORY_FILTER_COMPARATOR.EQUAL_TO,
          value: memoryId,
        },
      ],
    });
  },

  /**
   * Create a suggested digest or an enabled one with enableNow.
   *
   * @param {object} fields - memory_id, title, and description, and
   *   optionally schedule, domains, and length; see {@link Digest}.
   * @param {object} [options]
   * @param {boolean} [options.enableNow=false] - Enable the digest and
   *   schedule its next run, as {@link DigestManager.enableDigest} does. The
   *   digest then requires a schedule.
   * @returns {Promise<Digest>}
   * @throws {TypeError} Rejects any other field, invalid or missing fields,
   *   and enableNow without a schedule.
   */
  async createDigest(fields, { enableNow = false } = {}) {
    const { memory_id, ...content } = fields;
    if (memory_id === undefined) {
      throw new TypeError("A digest requires a memory_id");
    }
    assertAllowedFields(content, EDITABLE_FIELDS);
    if (!enableNow) {
      return lazy.DigestStore.addDigest(fields);
    }
    return lazy.DigestStore.addDigest({
      ...fields,
      status: lazy.DIGEST_STATUS.ENABLED,
      next_run_time: this.computeNextRunTime(fields.schedule),
      enabled_at: Date.now(),
    });
  },

  /**
   * Edit a digest's content and schedule. Use the other helpers to change its
   * status or read state. Edits are validated together, so a rejected edit
   * changes nothing. A report being generated for the digest is canceled and
   * generated again from the edited digest.
   *
   * @param {string} id - Digest ID
   * @param {object} edits - Any of title, description, schedule, domains, and
   *   length.
   * @returns {Promise<Digest|null>} The edited digest, or null if no digest
   *   has that id.
   * @throws {TypeError} Rejects any other field, invalid fields, and
   *   removing an enabled digest's schedule.
   */
  async editDigest(id, edits) {
    assertAllowedFields(edits, EDITABLE_FIELDS);
    const digest = await this.getDigestById(id);
    const updates = { ...edits };

    // Recompute next_run_time only for an enabled digest whose schedule changed
    if (
      digest?.status === lazy.DIGEST_STATUS.ENABLED &&
      Object.hasOwn(edits, "schedule") &&
      !isSameSchedule(digest.schedule, edits.schedule)
    ) {
      updates.next_run_time = this.computeNextRunTime(edits.schedule);
    }
    const editPromise = lazy.DigestStore.updateDigest(id, updates);
    // Check if a run is already inflight for this digest.
    // If it is, cancel it and restart with the edits in place.
    if (this._cancelDigestReport(id)) {
      this._startDigestReportRun(id, editPromise);
    }
    return editPromise;
  },

  /**
   * Delete a digest by ID, along with its AI tab pages.
   *
   * If a generation is inflight, it's canceled first.
   * Then, the digest's pages are deleted first, so a
   * failed delete leaves the digest in place rather
   * than its pages orphaned. The digest, itself, is
   * deleted last.
   *
   * @param {string} id - Digest ID
   * @returns {Promise<boolean>} True if a digest was removed.
   */
  async deleteDigest(id) {
    this._cancelDigestReport(id);
    const digest = await this.getDigestById(id);
    if (!digest) {
      return false;
    }
    await this._deleteDigestReports(digest);
    return lazy.DigestStore.deleteDigest(id);
  },

  /**
   * Enable a digest and schedule its next run after now. enabled_at is set to
   * now unless the digest is already enabled.
   *
   * On-demand digests are left unscheduled because they do not have schedules.
   *
   * @param {string} id - Digest ID
   * @param {DigestSchedule|null} [schedule=null] - Schedule to set; null keeps the digest's existing schedule.
   * @returns {Promise<Digest|null>} The enabled digest, or null if no digest has that id.
   * @throws {TypeError} Rejects an invalid schedule, or no schedule when the
   *   digest has none.
   */
  async enableDigest(id, schedule = null) {
    const digest = await this.getDigestById(id);
    if (!digest) {
      return null;
    }
    const enabledSchedule = schedule ?? digest.schedule;
    if (!enabledSchedule) {
      throw new TypeError("A digest needs a schedule to be enabled");
    }
    return lazy.DigestStore.updateDigest(id, {
      status: lazy.DIGEST_STATUS.ENABLED,
      schedule: enabledSchedule,
      next_run_time: this.computeNextRunTime(enabledSchedule),
      enabled_at:
        digest.status === lazy.DIGEST_STATUS.ENABLED
          ? digest.enabled_at
          : Date.now(),
    });
  },

  /**
   * Disable a digest, clear its next run and enabled_at, cancel a report being
   * generated for it, and delete its AI tab pages.
   *
   * The digest record is kept so its memory isn't suggested again. The pages
   * are deleted first, so a failed delete leaves the digest unchanged rather
   * than disabled and still pointing at its pages. Pages deleted before the
   * failure are skipped when disabling again.
   *
   * @param {string} id - Digest ID
   * @returns {Promise<Digest|null>} The disabled digest, or null if no digest
   *   has that id.
   */
  async disableDigest(id) {
    this._cancelDigestReport(id);
    const digest = await this.getDigestById(id);
    if (!digest) {
      return null;
    }
    await this._deleteDigestReports(digest);
    return lazy.DigestStore.updateDigest(id, {
      status: lazy.DIGEST_STATUS.DISABLED,
      next_run_time: null,
      enabled_at: null,
      ai_tab_slug: [],
    });
  },

  /**
   * Delete the AI tab pages, and their conversations, of every report a
   * digest has generated. The digest itself is not changed, so the caller
   * clears its ai_tab_slug.
   *
   * @param {Digest} digest
   * @throws {Error} The first error from AITab.deletePage; pages before it
   *   are already deleted.
   */
  async _deleteDigestReports(digest) {
    for (const { slug, ran_at } of digest.ai_tab_slug) {
      // Suggested digests get their first slug pregenerated, but it does
      // not map to an AITabStore entry until the first report is generated
      if (ran_at !== null) {
        await lazy.AITab.deletePage(slug);
      }
    }
  },

  /**
   * Mark a digest as read.
   *
   * If it was unread, updateDigest will change last_read_time to now automatically.
   *
   * @param {string} id - Digest ID
   * @returns {Promise<Digest|null>} The read digest, or null if no digest has
   *   that id.
   */
  async markDigestRead(id) {
    return lazy.DigestStore.updateDigest(id, { unread: false });
  },

  /**
   * Return when a schedule next runs after a given time.
   *
   * @param {DigestSchedule} schedule
   * @param {number} [after] - Milliseconds since Unix epoch; defaults to now.
   * @returns {number|null} Milliseconds since Unix epoch, or null for an
   *   on-demand schedule.
   * @throws {TypeError} Rejects an invalid schedule.
   */
  computeNextRunTime(schedule, after = Date.now()) {
    if (!lazy.isValidSchedule(schedule)) {
      throw new TypeError("Invalid digest schedule");
    }
    if (schedule.type === lazy.DIGEST_SCHEDULE_TYPE.ON_DEMAND) {
      return null;
    }
    return lazy.Schedule.fromJSON(schedule).getNextRunTime(after).getTime();
  },

  /**
   * Return how far back a digest's report searches: from its last run,
   * clamped to its schedule type's {@link DIGEST_LOOKBACK_MS} range. A first
   * run searches the whole range.
   *
   * @param {Digest} digest
   * @param {number} [now=Date.now()] - Current time, in epoch milliseconds.
   * @returns {number} Earliest publication time to search, in epoch
   *   milliseconds.
   * @throws {TypeError} If the digest has no schedule or an unknown schedule
   *   type.
   */
  _getSearchStartTime(digest, now = Date.now()) {
    const type = digest.schedule?.type;
    if (!Object.hasOwn(lazy.DIGEST_LOOKBACK_MS, type)) {
      throw new TypeError(
        `A digest needs a known schedule type to search, got ${type}`
      );
    }
    const { min, max } = lazy.DIGEST_LOOKBACK_MS[type];
    return Math.min(
      Math.max(digest.last_run_time ?? -Infinity, now - max),
      now - min
    );
  },

  /**
   * Search the web for new content for a digest's report.
   *
   * A digest with configured domains is searched twice:
   * 1. On its configured domains
   * 2. On the open web, without its domains, for variety
   *
   * Results are merged by {@link DigestManager._mergeDigestContent}.
   *
   * @param {Digest} digest
   * @returns {Promise<SearchResult[]>} Search results, possibly empty.
   * @throws {Error} Search provider errors, which carry `searchErrorCategory`
   *   and `httpStatus`. With two searches, only when both fail; the domain
   *   search's error is thrown.
   * @throws {TypeError} If the digest has no schedule or an unknown schedule
   *   type.
   */
  async _fetchDigestContent(digest) {
    const provider = new lazy.ExaSearchProvider();
    const query = this._buildSearchQuery(digest);
    const startPublishedDate = this._getSearchStartTime(digest);

    // If a digest does not have configured domains, run an open search only
    if (!digest.domains.length) {
      return this._searchDigestContent(provider, query, {
        startPublishedDate,
        excludeDomains: lazy.DIGEST_EXCLUDED_DOMAINS,
      });
    }

    // Otherwise, run both a domain-specific and open search, then merge
    const [domainSearch, openSearch] = await Promise.allSettled([
      this._searchDigestContent(provider, query, {
        startPublishedDate,
        includeDomains: digest.domains,
      }),
      this._searchDigestContent(provider, query, {
        startPublishedDate,
        excludeDomains: [...digest.domains, ...lazy.DIGEST_EXCLUDED_DOMAINS],
      }),
    ]);
    const searches = [domainSearch, openSearch];
    const failed = searches.filter(({ status }) => status === "rejected");
    if (failed.length === searches.length) {
      throw domainSearch.reason;
    }
    for (const { reason } of failed) {
      lazy.console.warn("A digest content search failed", reason);
    }

    return this._mergeDigestContent(
      domainSearch.value ?? [],
      openSearch.value ?? []
    );
  },

  /**
   * Run one search for a digest's report, keeping only results that can be
   * cited, with their snippets normalized and truncated.
   *
   * @param {InstanceType<typeof lazy.ExaSearchProvider>} provider
   * @param {string} query - From {@link DigestManager._buildSearchQuery}.
   * @param {object} options - Search filters: `startPublishedDate`, and
   *   `includeDomains` or `excludeDomains`. See ExaSearchProvider.search.
   * @returns {Promise<SearchResult[]>}
   * @throws {Error} Search provider errors.
   */
  async _searchDigestContent(provider, query, options) {
    const { results } = await provider.search(query, {
      maxResults: MAX_NUM_SEARCH_RESULTS_PER_DIGEST,
      ...options,
    });

    // Remove results with URLs that aren't valid because they can't be cited.
    return results.filter(lazy.isUsableSearchResult).map(result => ({
      ...result,
      snippet: lazy.normalizeAndTruncateText(result.snippet).text,
    }));
  },

  /**
   * Merge the results of a digest's domain and open web searches, domain
   * results first.
   *
   * Up to {@link MAX_NUM_DOMAIN_RESULTS_PER_DIGEST} domain results are kept,
   * at most {@link MAX_NUM_DOMAIN_RESULTS_PER_SITE} from any one site, and the
   * rest come from the open web. Remaining domain results, then those over
   * the per-site limit, fill any gap the open web search leaves.
   *
   * @param {SearchResult[]} domainResults - Results from the digest's domains.
   * @param {SearchResult[]} openResults - Results from the open web.
   * @returns {SearchResult[]} At most
   *   {@link MAX_NUM_SEARCH_RESULTS_PER_DIGEST} results, without duplicate
   *   URLs.
   */
  _mergeDigestContent(domainResults, openResults) {
    const numResultsPerSite = new Map();
    const withinSiteLimit = [];
    const overSiteLimit = [];
    for (const result of domainResults) {
      const site = normalizeDomain(result.url);
      const numResults = numResultsPerSite.get(site) ?? 0;
      numResultsPerSite.set(site, numResults + 1);
      if (numResults < MAX_NUM_DOMAIN_RESULTS_PER_SITE) {
        withinSiteLimit.push(result);
      } else {
        overSiteLimit.push(result);
      }
    }
    const merged = [];
    const urls = new Set();

    // Result combination logic
    // 1. {@link MAX_NUM_DOMAIN_RESULTS_PER_DIGEST} from user domains
    // 2. Take results from the open search
    // 3. If space remains, take the rest of the user domain results under the per-site limit
    // 4. If there's still space, take the remainder of the user domain results over the per-site limit
    for (const result of [
      ...withinSiteLimit.slice(0, MAX_NUM_DOMAIN_RESULTS_PER_DIGEST),
      ...openResults,
      ...withinSiteLimit.slice(MAX_NUM_DOMAIN_RESULTS_PER_DIGEST),
      ...overSiteLimit,
    ]) {
      if (merged.length >= MAX_NUM_SEARCH_RESULTS_PER_DIGEST) {
        break;
      }
      if (!urls.has(result.url)) {
        urls.add(result.url);
        merged.push(result);
      }
    }
    return merged;
  },

  /**
   * Build the search query for a digest's report. The title names the topic,
   * and the description sets the scope of what to pull for it, such as a
   * general update or a deep dive into one part of the topic.
   *
   * @param {Digest} digest
   * @returns {string}
   */
  _buildSearchQuery(digest) {
    return [
      `Recent content for a report about: ${digest.title.trim()}`,
      `Scope of the report, which decides what content to find: ${digest.description.trim()}`,
    ].join("\n");
  },

  /**
   * Return the slug of a digest's latest report.
   *
   * Daily and weekly schedule reports return immediately.
   *
   * An enabled on-demand digest first generates a new report and returns that
   * slug.
   *
   * @param {string} id - Digest ID
   * @param {object} [options]
   * @param {boolean} [options.skipRefresh=false] - Return the latest existing
   *   report without refreshing, even for an on-demand digest.
   * @returns {Promise<string|null>} The latest report's slug, or null if no
   *   digest has that id or it has no report.
   */
  async getDigestReport(id, { skipRefresh = false } = {}) {
    let digest = await this.getDigestById(id);
    if (
      !skipRefresh &&
      digest?.status === lazy.DIGEST_STATUS.ENABLED &&
      digest.schedule?.type === lazy.DIGEST_SCHEDULE_TYPE.ON_DEMAND
    ) {
      try {
        await this.generateDigestReport(id);
      } catch (error) {
        lazy.console.error("Could not refresh an on-demand digest", error);
      }
      digest = await this.getDigestById(id);
    }
    return (
      digest?.ai_tab_slug.findLast(({ ran_at }) => ran_at !== null)?.slug ??
      null
    );
  },

  /**
   * Generate a new, refreshed digest report regardless of schedule, optionally
   * applying edits if provided.
   *
   * @param {string} id - Digest ID
   * @param {object} [edits] - Edits for {@link DigestManager.editDigest}.
   * @returns {Promise<string|null>} The new report's slug, or null if no
   *   digest has that id, no content was found, or the report could not be
   *   generated.
   * @throws {TypeError} Rejects edits that editDigest rejects, without
   *   generating a report.
   * @throws {Error} Errors from {@link DigestManager.generateDigestReport}.
   */
  async refreshDigestReport(id, edits) {
    if (edits) {
      await this.editDigest(id, edits);
    }
    const page = await this.generateDigestReport(id);
    return page?.slug ?? null;
  },

  /**
   * Pull new content for a digest and generate its report.
   *
   * A pull with no content still counts as a run, so the digest is not run
   * again before its next scheduled time. Each report's page is added to the
   * digest's ai_tab_slug, replacing the slug suggested for the first page if
   * there is one. ai_tab_slug keeps the {@link MAX_NUM_REPORTS_PER_DIGEST}
   * newest; older pages are deleted. Only an enabled digest is marked unread,
   * so a suggestion's pregenerated report doesn't make it unread once enabled.
   *
   * Reports for the same digest cannot run concurrently. If a generation run
   * is already in progress for the requested digest, we wait for it to finish.
   * If the digest is edited while the run is in progress, the inflight request
   * is canceled and this returns the edited report instead. If the digest is
   * disabled or deleted while the generation run is inflight, it's canceled.
   *
   * @param {string} id - Digest ID
   * @returns {Promise<object|null>} The stored page (see AITab.persistPage),
   *   or null if no digest has that id, no content was found, the report
   *   could not be generated, or it was canceled.
   * @throws {Error} Errors from {@link DigestManager._fetchDigestContent}.
   */
  async generateDigestReport(id) {
    // Retrieve an existing run promise if the digest already has one in
    // progress, or start a new one
    let run = this._reportRuns.get(id) ?? this._startDigestReportRun(id);

    // Wait for the run to finish, regardless of result
    let page = await run.promise;

    // If the run was canceled, but a new run started in its place (i.e.
    // an edit), catch and wait for it to finish
    while (run.controller.signal.aborted && this._reportRuns.has(id)) {
      run = this._reportRuns.get(id);
      page = await run.promise;
    }
    return run.controller.signal.aborted ? null : page;
  },

  /**
   * Start generating a digest's report, tracked in
   * {@link DigestManager._reportRuns} until it settles.
   *
   * @param {string} id - Digest ID
   * @param {Promise} [after] - Settles before the digest is read, such as an
   *   edit being saved.
   * @returns {{controller: AbortController, promise: Promise<object|null>}}
   *   The run. Its promise resolves to null once canceled, and rejects as
   *   {@link DigestManager._generateDigestReport} does otherwise.
   */
  _startDigestReportRun(id, after) {
    const controller = new AbortController();
    const run = { controller };
    run.promise = Promise.resolve(after)
      .catch(() => {})
      .then(() => this._generateDigestReport(id, controller.signal))
      .catch(error => {
        if (controller.signal.aborted) {
          return null;
        }
        throw error;
      })
      .finally(() => {
        if (this._reportRuns.get(id) === run) {
          this._reportRuns.delete(id);
        }
      });
    this._reportRuns.set(id, run);
    return run;
  },

  /**
   * Cancel the report being generated for a digest if there is one.
   *
   * @param {string} id - Digest ID
   * @returns {boolean} True if a report was being generated.
   */
  _cancelDigestReport(id) {
    const run = this._reportRuns.get(id);
    if (!run) {
      return false;
    }
    this._reportRuns.delete(id);
    run.controller.abort();
    return true;
  },

  /**
   * The body of {@link DigestManager.generateDigestReport}.
   *
   * @param {string} id - Digest ID
   * @param {AbortSignal} signal - Cancels the report. Nothing is written to
   *   the digest once it is aborted, and a page already stored is deleted.
   * @returns {Promise<object|null>}
   * @throws {Error} Errors from {@link DigestManager._fetchDigestContent}.
   */
  async _generateDigestReport(id, signal) {
    const digest = await this.getDigestById(id);
    if (!digest || signal.aborted) {
      return null;
    }

    // Taken before the search, so the next run's search covers anything
    // published while this one ran
    const lastRunTime = Date.now();
    const runUpdates = {
      last_run_time: lastRunTime,
      next_run_time:
        digest.status === lazy.DIGEST_STATUS.ENABLED && digest.schedule
          ? this.computeNextRunTime(digest.schedule, lastRunTime)
          : null,
    };
    const results = await this._fetchDigestContent(digest);
    // Check if something aborted the generation while waiting for the Exa
    // search to return, and stop the run
    if (signal.aborted) {
      return null;
    }
    if (!results.length) {
      lazy.console.debug(`No new content for digest report with id ${id}`);
      await lazy.DigestStore.updateDigest(id, runUpdates);
      return null;
    }

    const page = await this._createDigestReportAITab(digest, results, signal);
    if (!page) {
      return null;
    }
    // If this run was aborted during page generation, delete the page just created
    // and return null
    if (signal.aborted) {
      await this._deleteDigestReportPage(page.slug);
      return null;
    }

    // If a slug suggestion exists, the new page replaces its entry in the ai_tab_slug array.
    const aiTabSlugs = [
      ...digest.ai_tab_slug.filter(({ ran_at }) => ran_at !== null),
      { slug: page.slug, ran_at: lastRunTime },
    ];
    const keptAITabSlugs = aiTabSlugs.slice(-MAX_NUM_REPORTS_PER_DIGEST);
    await lazy.DigestStore.updateDigest(id, {
      ...runUpdates,
      ai_tab_slug: keptAITabSlugs,
      ...(digest.status === lazy.DIGEST_STATUS.ENABLED && { unread: true }),
    });

    for (const { slug } of aiTabSlugs.slice(0, -MAX_NUM_REPORTS_PER_DIGEST)) {
      await this._deleteDigestReportPage(slug);
    }
    return page;
  },

  /**
   * Delete a digest report's page, logging rather than throwing on failure.
   *
   * @param {string} slug
   */
  async _deleteDigestReportPage(slug) {
    try {
      await lazy.AITab.deletePage(slug);
    } catch (error) {
      lazy.console.error("Could not delete a digest report", error);
    }
  },

  /**
   * Generate a digest report from search results and store it as an AI tab
   * page.
   *
   * Use the suggested slug if one exists (ran_at === null), otherwise create a new one with {@link digestSlugCandidate}.
   *
   * @param {Digest} digest
   * @param {SearchResult[]} results - From
   *   {@link DigestManager._fetchDigestContent}.
   * @param {AbortSignal} [signal] - Cancels the generation.
   * @returns {Promise<object|null>} The stored page, or null if generation
   *   failed or was canceled.
   */
  async _createDigestReportAITab(digest, results, signal) {
    const conversation = new lazy.ChatConversation({});

    // Add source content URLs to the appropriate conversation ledgers
    const urls = results.map(result => result.url);
    conversation.addSeenUrls(urls);
    conversation.addSerpUrlsForAnonymousFetch(urls);

    // The digest description is derived from memories, which are private, and
    // the results are untrusted web content
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();

    // Generate the AI Tab
    // Note, the Digest page type uses the Digest system prompt instructions addendum.
    // This does not use vanilla AI Tab prompts.
    const result = await lazy.AITab.generateAITab(
      {
        rawContent: results
          .map(({ title, url, snippet }) => `${title}\n${url}\n${snippet}`)
          .join("\n\n"),
        focus: digest.description,
        pageType: lazy.AITAB_PAGE_TYPES.DIGEST,
        howInitiated: "digest",
        signal,
        slugSuggestion:
          digest.ai_tab_slug.find(({ ran_at }) => ran_at === null)?.slug ??
          digestSlugCandidate(digest.title),
      },
      conversation
    );
    if (result.error) {
      if (!signal?.aborted) {
        lazy.console.error(
          "Digest report generation failed",
          result.code,
          result.error
        );
      }
      return null;
    }

    return result.stored;
  },

  /**
   * Generate digest suggestions for the strongest candidate memories.
   *
   * Candidate memories that already back a suggested digest keep it; the
   * others go to the LLM, and each result is saved as a suggested digest.
   * Once every new candidate has a suggestion, suggestions for memories that
   * are no longer candidates are deleted. The existing suggestions are kept
   * when there are no new candidates or the LLM call fails.
   *
   * Unless the LLM call fails, the suggestion backing the strongest candidate
   * memory is then marked as the best suggestion, and its report is
   * pregenerated by {@link DigestManager._pregenerateBestDigestReport}.
   *
   * @param {object} [options]
   * @param {number} [options.maxAttempts] - Maximum LLM call attempts.
   * @param {number} [options.retryDelayMs] - Delay between retryable attempts.
   * @returns {Promise<Digest[]>} The digests saved by this run.
   * @throws {Error} The last error when every attempt fails with a retryable
   *   error, so the caller can back off.
   */
  async generateAndPersistDigestSuggestions({
    maxAttempts = DIGEST_SUGGESTION_MAX_ATTEMPTS,
    retryDelayMs = DIGEST_SUGGESTION_RETRY_DELAY_MS,
  } = {}) {
    const memories = await this._getDigestCandidateMemories();
    if (!memories.length) {
      lazy.console.debug("No candidate memories for digest suggestions");
      return [];
    }

    // When a selected memory already backs an existing suggestion, keep
    // its existing text attributes rather than regenerating
    const suggestedMemoryIds = new Set(
      (await this._getAllSuggestedDigests()).map(digest => digest.memory_id)
    );
    const newMemories = memories.filter(
      memory => !suggestedMemoryIds.has(memory.id)
    );
    if (!newMemories.length) {
      lazy.console.debug(
        "Every candidate memory already backs a digest suggestion"
      );
      await this._pregenerateBestDigestReport(
        await this._markBestDigestSuggestion(memories)
      );
      return [];
    }

    let conversation, systemPrompt, userPrompt;
    try {
      conversation = await lazy.buildConversation(
        lazy.MODEL_FEATURES.DIGEST_SUGGESTION_GENERATION,
        { flowId: null }
      );
      [{ prompt: systemPrompt }, { prompt: userPrompt }] = await Promise.all(
        ["system-instructions", "user-data"].map(module =>
          lazy.loadPrompt(lazy.MODEL_FEATURES.DIGEST_SUGGESTION_GENERATION, {
            module,
            model: conversation.engine?.model,
          })
        )
      );
    } catch (error) {
      lazy.console.error(
        "Failed to load the digest suggestion model config or prompts",
        error
      );
      return [];
    }

    // Attach page titles and user chat messages to the candidate memories
    // These are used as context to generate suggestion text attributes
    const entries = await this._attachChatsToMemories(
      await this._attachPagesToMemories(newMemories)
    );
    conversation.setSystemMessage(systemPrompt);
    conversation.addUserMessage(
      lazy.renderPrompt(userPrompt, {
        memoryInput: entries
          .map((entry, index) => this._buildMemoryInputBlock(entry, index))
          .join("\n\n"),
      })
    );

    // Memories are private, and page titles are untrusted web content
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();

    const runConversation = async () =>
      conversation.run({
        inferenceParams: {
          response_format: lazy.makeJSONSchemaBlob("DigestSuggestions", {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "title", "description", "domains"],
              properties: {
                id: { type: "integer" },
                title: { type: "string" },
                description: { type: "string" },
                domains: { type: "array", items: { type: "string" } },
              },
            },
          }),
        },
        token: await lazy.AuthProvider.getToken(),
      });
    const output = await this._runWithRetries(runConversation, {
      maxAttempts,
      retryDelayMs,
    });
    if (!output) {
      return [];
    }
    const saved = await this._persistDigestSuggestions(entries, output);

    // Replace the suggestion set only when every new candidate got a
    // suggestion, so a partly rejected output never shrinks the set
    const savedMemoryIds = new Set(saved.map(digest => digest.memory_id));
    if (newMemories.every(memory => savedMemoryIds.has(memory.id))) {
      await this._removeDigestSuggestionsExcept(
        new Set(memories.map(memory => memory.id))
      );
    }
    await this._pregenerateBestDigestReport(
      await this._markBestDigestSuggestion(memories)
    );
    if (!saved.length) {
      return saved;
    }
    // Re-read so the returned digests carry the best suggestion mark and the
    // pregenerated report
    return lazy.DigestStore.getDigests({
      digestIds: new Set(saved.map(({ id }) => id)),
    });
  },

  /**
   * Mark the single best digest suggestion and make sure no other suggestions
   * are marked.
   *
   * The suggestion backing the strongest one is the best. The best gets
   * {@link DEFAULT_DIGEST_SCHEDULE} if it has no schedule. A suggestion that
   * loses the mark goes back to having no schedule, and its pregenerated
   * report is deleted with {@link DigestManager._resetDigestSuggestionReports}.
   *
   * @param {Array<object>} memories - Candidate memories
   * @returns {Promise<Digest|null>} The best suggestion, or null if no
   *   suggestion backs a candidate memory.
   */
  async _markBestDigestSuggestion(memories) {
    const suggestions = await this._getAllSuggestedDigests();

    // Sort memories by strength, then take the top one as the best
    const strengths = new Map(
      memories.map(memory => [memory.id, memory.strength])
    );
    const best = suggestions
      .filter(digest => strengths.has(digest.memory_id))
      .reduce(
        (top, digest) =>
          !top || strengths.get(digest.memory_id) > strengths.get(top.memory_id)
            ? digest
            : top,
        null
      );

    // Flag the digest suggestion with the strongest memory as the best suggestion
    let markedBest = best;
    for (const digest of suggestions) {
      const isBest = digest === best;
      let updates = {};
      if (digest.best_suggestion !== isBest) {
        updates.best_suggestion = isBest;

        // Remove the schedule and pregenerated report from a suggestion
        // This happens if a suggestion was the best option in a prior run
        if (!isBest) {
          updates = {
            ...updates,
            ...(await this._resetDigestSuggestionReports(digest)),
            schedule: null,
          };
        }
      }
      // Make sure the best suggestion has the default schedule
      if (isBest && !digest.schedule) {
        updates.schedule = lazy.DEFAULT_DIGEST_SCHEDULE;
      }
      if (Object.keys(updates).length) {
        const updated = await lazy.DigestStore.updateDigest(digest.id, updates);
        if (isBest) {
          markedBest = updated;
        }
      }
    }
    return markedBest;
  },

  /**
   * Delete a suggestion's report pages and return the updates that take it
   * back to never having run.
   *
   * Its newest page's slug becomes its suggested slug again, with a null
   * ran_at, and its last_run_time is cleared.
   *
   * A failed page delete is logged, and the suggestion keeps its pages and
   * last_run_time so a later delete can find them.
   *
   * A report being generated for the suggestion is canceled first, so it
   * can't write its stale ai_tab_slug over the reset.
   *
   * @param {Digest} digest - A suggested digest.
   * @returns {Promise<object>} Updates for DigestStore.updateDigest; empty if
   *   there is nothing to reset.
   */
  async _resetDigestSuggestionReports(digest) {
    this._cancelDigestReport(digest.id);
    const updates = {};
    if (digest.ai_tab_slug.some(({ ran_at }) => ran_at !== null)) {
      try {
        await this._deleteDigestReports(digest);
      } catch (error) {
        lazy.console.error(
          "Could not delete a digest suggestion's reports",
          error
        );
        return updates;
      }
      updates.ai_tab_slug = [
        { slug: digest.ai_tab_slug.at(-1).slug, ran_at: null },
      ];
    }
    if (digest.last_run_time !== null) {
      updates.last_run_time = null;
    }
    return updates;
  },

  /**
   * Pregenerate the best suggestion's report, replacing any report an earlier
   * run pregenerated. The new report searches like a first run.
   *
   * The existing report is kept if it was generated less than a day ago. A
   * suggestion that just became the best has had its reports reset, so it never
   * has a report to keep.
   *
   * The earlier report's page is only deleted once the new report is saved.
   *
   * Errors are logged rather than thrown, so a failed report doesn't fail
   * suggestion generation or make its scheduler back off.
   *
   * @param {Digest|null} best - From
   *   {@link DigestManager._markBestDigestSuggestion}.
   * @returns {Promise<object|null>} The stored page, or null if there is no
   *   best suggestion or no report was generated, including when its existing
   *   report is still fresh.
   */
  async _pregenerateBestDigestReport(best) {
    if (!best) {
      return null;
    }

    // Don't pregenerate if a report was created less than a day ago
    const hasReports = best.ai_tab_slug.some(({ ran_at }) => ran_at !== null);
    if (
      hasReports &&
      best.last_run_time !== null &&
      Date.now() - best.last_run_time < PREGENERATED_REPORT_MAX_AGE_MS
    ) {
      return null;
    }

    let page = null;
    try {
      // Set last_run_time to null to force a full Exa lookback
      if (best.last_run_time !== null) {
        await lazy.DigestStore.updateDigest(best.id, { last_run_time: null });
      }
      page = await this.generateDigestReport(best.id);
      // Only delete old reports if the new one was successfully generated
      if (page && hasReports) {
        await this._deleteReplacedDigestReports(best.id, page.slug);
      }
    } catch (error) {
      lazy.console.error("Could not pregenerate a digest report", error);
    }
    if (!page && best.last_run_time !== null) {
      try {
        await lazy.DigestStore.updateDigest(best.id, {
          last_run_time: best.last_run_time,
        });
      } catch (error) {
        lazy.console.error("Could not restore a digest's last run", error);
      }
    }
    return page;
  },

  /**
   * Delete a digest's report pages other than the one just generated.
   *
   * A page that can't be deleted is logged and stays in ai_tab_slug so a
   * later delete can find it.
   *
   * @param {string} id - Digest ID
   * @param {string} keepSlug - Slug of the new report's page.
   */
  async _deleteReplacedDigestReports(id, keepSlug) {
    const digest = await this.getDigestById(id);
    if (!digest) {
      return;
    }
    const remaining = [];
    for (const entry of digest.ai_tab_slug) {
      if (entry.slug === keepSlug) {
        remaining.push(entry);
        continue;
      }
      try {
        await lazy.AITab.deletePage(entry.slug);
      } catch (error) {
        lazy.console.error("Could not delete a replaced digest report", error);
        remaining.push(entry);
      }
    }
    if (remaining.length !== digest.ai_tab_slug.length) {
      await lazy.DigestStore.updateDigest(id, { ai_tab_slug: remaining });
    }
  },

  /**
   * Delete suggested digests whose memory is not in `memoryIds`.
   *
   * A suggestion whose pages can't be deleted is logged and kept, so a failure
   * doesn't make the suggestion scheduler back off.
   *
   * @param {Set<string>} memoryIds - Memories whose suggestions are kept.
   */
  async _removeDigestSuggestionsExcept(memoryIds) {
    for (const digest of await this._getAllSuggestedDigests()) {
      if (!memoryIds.has(digest.memory_id)) {
        try {
          await this.deleteDigest(digest.id);
        } catch (error) {
          lazy.console.error("Could not delete a digest suggestion", error);
        }
      }
    }
  },

  /**
   * Call `fn`, retrying errors that openAIEngine.isRetryableError accepts.
   *
   * @param {Function} fn - Async function making the LLM call.
   * @param {object} options
   * @param {number} options.maxAttempts - Maximum attempts.
   * @param {number} options.retryDelayMs - Delay between retryable attempts.
   * @returns {Promise<object|null>} The result of `fn`, or null after a
   *   non-retryable error.
   * @throws {Error} The last error when every attempt fails with a retryable
   *   error.
   */
  async _runWithRetries(fn, { maxAttempts, retryDelayMs }) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fn();
      } catch (error) {
        if (!lazy.openAIEngine.isRetryableError(error)) {
          lazy.console.error("Digest suggestion generation failed", error);
          return null;
        }
        if (attempt >= maxAttempts) {
          throw error;
        }
        await new Promise(resolve => lazy.setTimeout(resolve, retryDelayMs));
      }
    }
  },

  /**
   * Save each valid result in the LLM output as a suggested digest for the
   * memory at its id.
   *
   * Only domains offered for that memory are kept, up to {@link MAX_NUM_DOMAINS_PER_DIGEST_SUGGESTION}.
   *
   * Each digest's ai_tab_slug starts with a slug suggested for its first page
   * by createDigestSlug, with a null ran_at.
   *
   * @param {Array<{memory: object, domains?: string[]}>} memories - Memories
   *   and their candidate domains, in prompt order.
   * @param {object} output - Output of the LLM call.
   * @returns {Promise<Digest[]>} The saved digests.
   */
  async _persistDigestSuggestions(memories, output) {
    const parsed = lazy.parseAndExtractJSON(output, []);
    if (!Array.isArray(parsed)) {
      lazy.console.warn("Digest suggestion output is not an array");
      return [];
    }

    const saved = [];
    // Slugs stay reserved until every digest is saved, so two suggestions with
    // the same title don't get the same slug.
    const reservedSlugs = [];
    try {
      for (const [index, result] of lazy.indexInferenceResultsById(parsed)) {
        const entry = memories[index];
        if (!entry) {
          continue;
        }
        const candidateDomains = new Set(entry.domains ?? []);
        const domains = [
          ...new Set(
            (Array.isArray(result.domains) ? result.domains : [])
              .map(normalizeDomain)
              .filter(domain => candidateDomains.has(domain))
          ),
        ].slice(0, MAX_NUM_DOMAINS_PER_DIGEST_SUGGESTION);
        const title = result.title?.trim();
        try {
          const slug = await createDigestSlug(title);
          reservedSlugs.push(slug);
          saved.push(
            await lazy.DigestStore.addDigest({
              memory_id: entry.memory.id,
              title,
              description: result.description?.trim(),
              domains,
              ai_tab_slug: [{ slug, ran_at: null }],
            })
          );
        } catch (error) {
          lazy.console.warn("Rejected generated digest suggestion", error);
        }
      }
    } finally {
      for (const slug of reservedSlugs) {
        lazy.AITabStore.releaseSlug(slug);
      }
    }
    return saved;
  },

  /**
   * Attach each memory's most recently visited history pages and candidate
   * domains, newest first.
   *
   * Domains come from all of the memory's pages, without "www.",
   * deduplicated, and without {@link DIGEST_EXCLUDED_DOMAINS}.
   *
   * @param {Array<object>} memories - Memory objects
   * @returns {Promise<Array<{memory: object, pages: Array<object>, domains: string[]}>>}
   *   Memories in the same order, each with at most
   *   {@link MAX_NUM_PAGES_PER_DIGEST_MEMORY} pages and
   *   {@link MAX_NUM_CANDIDATE_DOMAINS_PER_DIGEST_MEMORY} domains.
   */
  async _attachPagesToMemories(memories) {
    const pagesByHash = await lazy.resolveUrlsForMemories(memories);
    return memories.map(memory => {
      const pages = lazy
        .getHistorySourceIdsFromMemory(memory)
        .map(urlHash => pagesByHash.get(urlHash))
        .filter(Boolean)
        .toSorted((a, b) => b.lastVisitDate - a.lastVisitDate);

      // Domains are unique but sorted by the first time each appears in the original
      // pages array, meaning more recently visited domains are higher in the list.
      const domains = [
        ...new Set(
          pages
            .map(({ url }) => normalizeDomain(url))
            .filter(
              domain => domain && !lazy.DIGEST_EXCLUDED_DOMAINS.includes(domain)
            )
        ),
      ];
      return {
        memory,
        pages: pages.slice(0, MAX_NUM_PAGES_PER_DIGEST_MEMORY),
        domains: domains.slice(0, MAX_NUM_CANDIDATE_DOMAINS_PER_DIGEST_MEMORY),
      };
    });
  },

  /**
   * Attach the text of each memory's {@link MAX_NUM_CHAT_MESSAGES_PER_DIGEST_MEMORY} most recent user chat messages, newest
   * first, Messages are flattened to one line and truncated to
   * {@link MESSAGE_LENGTH_THRESHOLD}.
   *
   * @param {Array<{memory: object}>} memories - Memory objects
   * @returns {Promise<Array<{memory: object, chatMessages: string[]}>>}
   *   Memories in the same order, each with at most
   *   {@link MAX_NUM_CHAT_MESSAGES_PER_DIGEST_MEMORY} messages attached.
   */
  async _attachChatsToMemories(memories) {
    const conversationIdsPerMemory = memories.map(({ memory }) =>
      lazy.getConversationSourceIdsFromMemory(memory)
    );
    const conversationsById = new Map(
      (
        await lazy.getConversationsById([
          ...new Set(conversationIdsPerMemory.flat()),
        ])
      ).map(conversation => [conversation.id, conversation])
    );
    return memories.map((entry, index) => ({
      ...entry,
      chatMessages: conversationIdsPerMemory[index]
        .flatMap(id => conversationsById.get(id)?.messages ?? [])
        .filter(
          message =>
            message.role === lazy.MESSAGE_ROLE.USER &&
            message.isActiveBranch &&
            typeof message.content?.body === "string" &&
            message.content.body.trim()
        )
        .toSorted((a, b) => b.createdDate - a.createdDate)
        .slice(0, MAX_NUM_CHAT_MESSAGES_PER_DIGEST_MEMORY)
        .map(message =>
          message.content.body
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, lazy.MESSAGE_LENGTH_THRESHOLD)
        ),
    }));
  },

  /**
   * Build the user prompt section for one memory.
   *
   * @param {object} entry
   * @param {object} entry.memory - Single memory object
   * @param {Array<object>} [entry.pages] - From
   *   {@link DigestManager._attachPagesToMemories}.
   * @param {string[]} [entry.domains] - From
   *   {@link DigestManager._attachPagesToMemories}.
   * @param {string[]} [entry.chatMessages] - From
   *   {@link DigestManager._attachChatsToMemories}.
   * @param {number} index - Position of the memory in the prompt.
   * @returns {string}
   */
  _buildMemoryInputBlock(
    { memory, pages = [], domains = [], chatMessages = [] },
    index
  ) {
    const lines = [
      "-------------------------",
      `Memory ID: ${index}`,
      `Memory Summary: ${memory.memory_summary}`,
      `Memory Reasoning: ${memory.reasoning ?? ""}`,
    ];
    if (pages.length) {
      lines.push(
        "Web Pages:",
        ...pages.map(
          ({ title }) => `  - ${lazy.sanitizeUntrustedContent(title)}`
        )
      );
    }
    if (chatMessages.length) {
      lines.push(
        "Chat Messages:",
        ...chatMessages.map(message => `  - ${message}`)
      );
    }
    if (domains.length) {
      lines.push("Domains:", ...domains.map(domain => `  - ${domain}`));
    }
    return lines.join("\n");
  },

  /**
   * Return the strongest live, non-sensitive memories tagged with an intent in
   * {@link DIGEST_MEMORY_INTENTS} that do not back an enabled or disabled
   * digest.
   *
   * @param {object} [options]
   * @param {number} [options.limit] - Maximum memories to return.
   * @returns {Promise<Array<object>>} Memories, by descending strength.
   */
  async _getDigestCandidateMemories({
    limit = MAX_NUM_MEMORIES_FOR_DIGEST_SUGGESTIONS,
  } = {}) {
    const memories = await lazy.MemoriesManager.getMemoriesByAttribute([
      {
        field: "sensitivity_category",
        comparator: lazy.MEMORY_FILTER_COMPARATOR.EQUAL_TO,
        value: lazy.MEMORY_SENSITIVITY_CATEGORY_NOT_SENSITIVE,
      },
      {
        field: "tags",
        comparator: lazy.MEMORY_FILTER_COMPARATOR.SOME,
        value: lazy.DIGEST_MEMORY_INTENTS.map(intent => `intent:${intent}`),
      },
    ]);
    const excludedMemoryIds = new Set(
      (
        await this.getDigests({
          attributeFilters: [
            {
              field: "status",
              comparator: lazy.MEMORY_FILTER_COMPARATOR.IN,
              value: [lazy.DIGEST_STATUS.ENABLED, lazy.DIGEST_STATUS.DISABLED],
            },
          ],
        })
      ).map(digest => digest.memory_id)
    );
    return memories
      .filter(memory => !excludedMemoryIds.has(memory.id))
      .toSorted((a, b) => b.strength - a.strength)
      .slice(0, limit);
  },
};
