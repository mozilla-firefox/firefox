/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { DigestManager } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs"
);
const { DigestStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
);
const { DIGEST_EXCLUDED_DOMAINS, DIGEST_LOOKBACK_MS, DIGEST_SCHEDULE_TYPE } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs"
  );
const { MAX_SNIPPET_LENGTH } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs"
);
const { MockSearchManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { SEARCH_QUERY_APIKEY_PREF, SEARCH_QUERY_ENDPOINT_PREF } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
  );

const SEARCH_SNIPPET = "A snippet long enough to write a digest report from.";

/**
 * Builds the fields required to create a digest, with optional overrides.
 *
 * @param {object} overrides - Optional digest attribute overrides
 * @returns {object}
 */
function makeDigestPartial(overrides = {}) {
  return {
    memory_id: "mem.0000abcd",
    title: "Tourist news in Lisbon",
    description: "Give me general tourism news from Lisbon.",
    schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 9, minute: 30 },
    ...overrides,
  };
}

/**
 * Deletes every stored digest.
 */
async function resetStore() {
  for (const { id } of await DigestStore.getDigests()) {
    await DigestStore.deleteDigest(id);
  }
}

add_setup(async function setup() {
  registerCleanupFunction(resetStore);
  await resetStore();
});

/**
 * Builds numbered URLs from a template from "first" to "last".
 *
 * @param {string} template - URL with "#" where the number goes.
 * @param {number} first
 * @param {number} last
 * @returns {string[]} The URLs numbered first to last, inclusive.
 */
function urlRange(template, first, last) {
  return Array.from({ length: last - first + 1 }, (_, index) =>
    template.replace("#", first + index)
  );
}

/**
 * Builds a search endpoint response with a result for each URL.
 *
 * @param {string[]} urls
 * @returns {object}
 */
function exaResponse(urls) {
  return {
    results: urls.map(url => ({ title: "Title", url, text: SEARCH_SNIPPET })),
  };
}

/**
 * @param {object[]} results
 * @returns {string[]} The URLs of the results, in order.
 */
function urlsOf(results) {
  return results.map(({ url }) => url);
}

/**
 * Runs a task with the search endpoint mocked, then resets the store.
 *
 * @param {Function} task - Called with the MockSearchManager.
 */
async function withDigestSearch(task) {
  await SpecialPowers.pushPrefEnv({
    set: [
      [SEARCH_QUERY_ENDPOINT_PREF, "https://search.example.test/v1/search"],
      [SEARCH_QUERY_APIKEY_PREF, "mock-search-api-key"],
    ],
  });
  const mockSearchManager = new MockSearchManager();
  try {
    await task(mockSearchManager);
    mockSearchManager.assertAllRequestsHandled();
  } finally {
    mockSearchManager.rejectAllRequests();
    mockSearchManager.cleanupMocks();
    await SpecialPowers.popPrefEnv();
    await resetStore();
  }
}

/**
 * Answers the next search requests, telling a digest's domain search from its
 * open web search by whether the body has includeDomains.
 *
 * @param {MockSearchManager} mockSearchManager
 * @param {object} responses
 * @param {object} [responses.domain] - respond() options for the domain search.
 * @param {object} [responses.open] - respond() options for the open web search.
 * @returns {Promise<{domain?: object, open?: object}>} The parsed request
 *   bodies.
 */
async function answerDigestSearches(mockSearchManager, responses) {
  const bodies = {};
  for (let i = 0; i < Object.keys(responses).length; i++) {
    const search = await mockSearchManager.captureRequest();
    const body = JSON.parse(search.request.options.body);
    const kind = body.includeDomains ? "domain" : "open";
    Assert.ok(!bodies[kind], `Only one ${kind} search is sent`);
    bodies[kind] = body;
    const { response, ...options } = responses[kind];
    search.respond(response, options);
  }
  return bodies;
}

/**
 * Tests the single search for a digest without domains, on a first run
 */
add_task(async function test_fetch_digest_content_without_domains() {
  await withDigestSearch(async mockSearchManager => {
    const digest = await DigestStore.addDigest(makeDigestPartial());

    const before = Date.now();
    const contentPromise = DigestManager._fetchDigestContent(digest);
    const { open: body } = await answerDigestSearches(mockSearchManager, {
      open: {
        response: {
          results: [
            {
              title: "First",
              url: "https://first.example.com/",
              text: SEARCH_SNIPPET,
            },
            {
              title: "Script",
              // eslint-disable-next-line no-script-url
              url: "javascript:alert(1)",
              text: SEARCH_SNIPPET,
            },
            {
              title: "Stub",
              url: "https://stub.example.com/",
              text: "x".repeat(25), // MIN_SNIPPET_LENGTH, so not longer than it
            },
            {
              title: "Second",
              url: "https://second.example.com/",
              text: SEARCH_SNIPPET,
            },
            {
              title: "Long",
              url: "https://long.example.com/",
              text: `  ${"word\n\t ".repeat(600)}`,
            },
          ],
        },
      },
    });
    const content = await contentPromise;
    const after = Date.now();

    const { startPublishedDate, ...rest } = body;
    Assert.deepEqual(
      rest,
      {
        query:
          "Recent content for a report about: Tourist news in Lisbon\n" +
          "Scope of the report, which decides what content to find: Give me general tourism news from Lisbon.",
        max_results: 10,
        excludeDomains: DIGEST_EXCLUDED_DOMAINS,
      },
      "One open web search, excluding DIGEST_EXCLUDED_DOMAINS"
    );
    const start = Date.parse(startPublishedDate);
    const { max } = DIGEST_LOOKBACK_MS[DIGEST_SCHEDULE_TYPE.DAILY];
    Assert.greaterOrEqual(
      start,
      before - max,
      "A first run searches back the schedule's maximum lookback"
    );
    Assert.lessOrEqual(
      start,
      after - max,
      "A first run searches back the schedule's maximum lookback"
    );
    Assert.deepEqual(
      content,
      [
        {
          title: "First",
          url: "https://first.example.com/",
          snippet: SEARCH_SNIPPET,
        },
        {
          title: "Second",
          url: "https://second.example.com/",
          snippet: SEARCH_SNIPPET,
        },
        {
          title: "Long",
          url: "https://long.example.com/",
          snippet: `${"word ".repeat(600).slice(0, MAX_SNIPPET_LENGTH)}…`,
        },
      ],
      "Results should only include valid URLs, dropping script pages or ones that are too short."
    );
  });
});

/**
 * Tests the domain and open web searches for a digest with domains
 */
add_task(async function test_fetch_digest_content_with_domains() {
  await withDigestSearch(async mockSearchManager => {
    const lastRunTime = Date.now() - 3 * 24 * 60 * 60 * 1000;
    const digest = await DigestStore.addDigest(
      makeDigestPartial({
        title: "  Tourist news in Porto\n",
        description: "\tGive me general tourism news from Porto. ",
        domains: ["news.example.com", "blog.example.com"],
        last_run_time: lastRunTime,
      })
    );
    const startPublishedDate = new Date(lastRunTime).toISOString();

    const digestContentPromise = DigestManager._fetchDigestContent(digest);
    const bodies = await answerDigestSearches(mockSearchManager, {
      // Mock response with 10 domain results
      domain: {
        response: exaResponse([
          ...urlRange("https://news.example.com/#", 1, 5),
          ...urlRange("https://blog.example.com/#", 1, 5),
        ]),
      },
      // Mock response with 10 open results
      open: {
        response: exaResponse(urlRange("https://open.example.com/#", 1, 10)),
      },
    });

    const query =
      "Recent content for a report about: Tourist news in Porto\n" +
      "Scope of the report, which decides what content to find: Give me general tourism news from Porto.";
    Assert.deepEqual(
      bodies.domain,
      {
        query,
        max_results: 10,
        includeDomains: ["news.example.com", "blog.example.com"],
        startPublishedDate,
      },
      "The domain search is limited to the digest's domains"
    );
    Assert.deepEqual(
      bodies.open,
      {
        query,
        max_results: 10,
        excludeDomains: [
          // Digest configured domains
          "news.example.com",
          "blog.example.com",
          // All other excluded domains (search, etc.)
          ...DIGEST_EXCLUDED_DOMAINS,
        ],
        startPublishedDate,
      },
      "The open web search excludes the digest's domains"
    );
    Assert.deepEqual(
      urlsOf(await digestContentPromise),
      [
        ...urlRange("https://news.example.com/#", 1, 3),
        ...urlRange("https://blog.example.com/#", 1, 3),
        ...urlRange("https://open.example.com/#", 1, 4),
      ],
      "A full domain search keeps 6 domain results, 3 per site, and adds 4 open web results"
    );
  });
});

/**
 * Tests that the search start is the last run, clamped to the schedule
 * type's lookback range
 */
add_task(function test_get_search_start_time() {
  const now = Date.UTC(2026, 11, 10, 12);
  const MINUTE = 60 * 1000;
  const DAY = 24 * 60 * MINUTE;
  const { DAILY, WEEKLY, ON_DEMAND } = DIGEST_SCHEDULE_TYPE;

  for (const { type, lastRunAgo, expectedAgo, message } of [
    {
      type: DAILY,
      lastRunAgo: null,
      expectedAgo: DIGEST_LOOKBACK_MS[DAILY].max,
      message: "A first daily run searches the maximum lookback",
    },
    {
      type: DAILY,
      lastRunAgo: 5 * MINUTE,
      expectedAgo: DIGEST_LOOKBACK_MS[DAILY].min,
      message: "A daily refresh searches the minimum lookback",
    },
    {
      type: DAILY,
      lastRunAgo: 3 * DAY,
      expectedAgo: 3 * DAY,
      message: "A daily run within range searches from the last run",
    },
    {
      type: DAILY,
      lastRunAgo: 60 * DAY,
      expectedAgo: DIGEST_LOOKBACK_MS[DAILY].max,
      message: "A long daily gap is capped at the maximum lookback",
    },
    {
      type: WEEKLY,
      lastRunAgo: 5 * MINUTE,
      expectedAgo: DIGEST_LOOKBACK_MS[WEEKLY].min,
      message: "A weekly refresh searches the minimum lookback",
    },
    {
      type: ON_DEMAND,
      lastRunAgo: null,
      expectedAgo: DIGEST_LOOKBACK_MS[ON_DEMAND].max,
      message: "A first on-demand run searches the maximum lookback",
    },
    {
      type: ON_DEMAND,
      lastRunAgo: 5 * MINUTE,
      expectedAgo: DIGEST_LOOKBACK_MS[ON_DEMAND].min,
      message: "An on-demand refresh searches the minimum lookback",
    },
    {
      type: ON_DEMAND,
      lastRunAgo: 3 * DAY,
      expectedAgo: 3 * DAY,
      message: "An on-demand run within range searches from the last run",
    },
    {
      type: ON_DEMAND,
      lastRunAgo: 30 * DAY,
      expectedAgo: DIGEST_LOOKBACK_MS[ON_DEMAND].max,
      message: "A long on-demand gap is capped at the maximum lookback",
    },
  ]) {
    const digest = {
      schedule: { type },
      last_run_time: lastRunAgo === null ? null : now - lastRunAgo,
    };
    Assert.equal(
      DigestManager._getSearchStartTime(digest, now),
      now - expectedAgo,
      message
    );
  }

  for (const schedule of [null, { type: "monthly" }, { type: "toString" }]) {
    Assert.throws(
      () =>
        DigestManager._getSearchStartTime(
          { schedule, last_run_time: null },
          now
        ),
      /TypeError: A digest needs a known schedule type to search/,
      `Rejects schedule ${JSON.stringify(schedule)}`
    );
  }
});

/**
 * Tests that a failed search only rejects when no other search succeeds
 */
add_task(async function test_fetch_digest_content_error() {
  await withDigestSearch(async mockSearchManager => {
    const isHttpError = status => error =>
      error.searchErrorCategory === "http_error" && error.httpStatus === status;

    // Single failed search (open)
    const withoutDomains = await DigestStore.addDigest(makeDigestPartial());
    const singlePromise = DigestManager._fetchDigestContent(withoutDomains);
    await answerDigestSearches(mockSearchManager, {
      open: { response: "Unavailable", status: 503 },
    });
    await Assert.rejects(
      singlePromise,
      isHttpError(503),
      "A failed single search rejects with its category and status"
    );

    // 2 searches (domain and open)
    // Domain fails, but open successeds and backfills
    const withDomains = await DigestStore.addDigest(
      makeDigestPartial({ domains: ["news.example.com"] })
    );

    let digestContentPromise = DigestManager._fetchDigestContent(withDomains);
    await answerDigestSearches(mockSearchManager, {
      domain: { response: "Unavailable", status: 503 },
      open: {
        response: exaResponse(urlRange("https://open.example.com/#", 1, 5)),
      },
    });
    Assert.deepEqual(
      urlsOf(await digestContentPromise),
      urlRange("https://open.example.com/#", 1, 5),
      "A failed domain search is backfilled from the open web"
    );

    // 2 searches (domain and open)
    // Domain succeeds, but open fails
    digestContentPromise = DigestManager._fetchDigestContent(withDomains);
    await answerDigestSearches(mockSearchManager, {
      domain: {
        response: exaResponse(urlRange("https://news.example.com/#", 1, 2)),
      },
      open: { response: "Unavailable", status: 503 },
    });
    Assert.deepEqual(
      urlsOf(await digestContentPromise),
      urlRange("https://news.example.com/#", 1, 2),
      "A failed open web search keeps the domain results"
    );

    // 2 searches (domain and open)
    // Both fail, and function throws
    digestContentPromise = DigestManager._fetchDigestContent(withDomains);
    await answerDigestSearches(mockSearchManager, {
      domain: { response: "Unavailable", status: 503 },
      open: { response: "Server error", status: 500 },
    });
    await Assert.rejects(
      digestContentPromise,
      isHttpError(503),
      "Both searches failing rejects with the domain search's error"
    );
  });
});

/**
 * Merges domain and open web results given by URL.
 *
 * @param {string[]} domainUrls
 * @param {string[]} openUrls
 * @returns {string[]} The URLs of the merged results, in order.
 */
function mergeUrls(domainUrls, openUrls) {
  return urlsOf(
    DigestManager._mergeDigestContent(
      domainUrls.map(url => ({ url })),
      openUrls.map(url => ({ url }))
    )
  );
}

/**
 * Tests how domain and open web results are merged
 */
add_task(function test_merge_digest_content() {
  // No domain results, only open web over the 10 limit
  Assert.deepEqual(
    mergeUrls([], urlRange("https://open.example/#", 1, 11)),
    urlRange("https://open.example/#", 1, 10),
    "Without domain results, the first 10 open web results are kept"
  );

  // Both domain and open results
  // Domain is well under the limit, but open is over
  // Open backfills up to the max
  Assert.deepEqual(
    mergeUrls(
      urlRange("https://site#.example/", 1, 2),
      urlRange("https://open.example/#", 1, 10)
    ),
    [
      ...urlRange("https://site#.example/", 1, 2),
      ...urlRange("https://open.example/#", 1, 8),
    ],
    "A few domain results are all kept first, then open web results"
  );

  // Both domain and open results
  // Both over the individual limit and are sampled
  Assert.deepEqual(
    mergeUrls(
      urlRange("https://site#.example/", 1, 8),
      urlRange("https://open.example/#", 1, 10)
    ),
    [
      ...urlRange("https://site#.example/", 1, 6),
      ...urlRange("https://open.example/#", 1, 4),
    ],
    "At most 6 domain results come before open web results"
  );

  // Both domain and open results
  // Domain is over its individual limit, but open is well under
  // Should first take domain up to its limit, then open, then fill the rest with domain
  Assert.deepEqual(
    mergeUrls(urlRange("https://site#.example/", 1, 8), [
      "https://open.example/1",
    ]),
    [
      ...urlRange("https://site#.example/", 1, 6),
      "https://open.example/1",
      ...urlRange("https://site#.example/", 7, 8),
    ],
    "Remaining domain results fill a gap the open web search leaves"
  );

  // Both domain and open results
  // Domain comes from 2 sites, 1 over the site limit
  // Take domain results first, up to the per-site limit, then open
  // Leaving out the last 2 domain results from the identical site
  Assert.deepEqual(
    mergeUrls(
      [...urlRange("https://news.example/#", 1, 5), "https://blog.example/1"],
      urlRange("https://open.example/#", 1, 10)
    ),
    [
      ...urlRange("https://news.example/#", 1, 3),
      "https://blog.example/1",
      ...urlRange("https://open.example/#", 1, 6),
    ],
    "Domain results over the per-site limit of 3 give way to open web results"
  );

  // Both domain and open results
  // Domain comes from 2 sites, 1 over the site limit
  // Open is well under the individual limit
  // Take domain results first, up to the per-site limit, then the single open result
  // Backfill the remaining domain results up to the max
  Assert.deepEqual(
    mergeUrls(
      [...urlRange("https://news.example/#", 1, 5), "https://blog.example/1"],
      ["https://open.example/1"]
    ),
    [
      ...urlRange("https://news.example/#", 1, 3),
      "https://blog.example/1",
      "https://open.example/1",
      ...urlRange("https://news.example/#", 4, 5),
    ],
    "Domain results over the per-site limit fill a gap after open web results"
  );

  // Both domain and open results
  // Both well under all limits and share a common URL
  // Take all, but each URL only once
  Assert.deepEqual(
    mergeUrls(
      ["https://site1.example/", "https://site2.example/"],
      [
        "https://site1.example/",
        "https://open.example/1",
        "https://open.example/2",
      ]
    ),
    [
      "https://site1.example/",
      "https://site2.example/",
      "https://open.example/1",
      "https://open.example/2",
    ],
    "A URL in both searches is kept once"
  );

  // No results; should be empty
  Assert.deepEqual(
    mergeUrls([], []),
    [],
    "No results from either search give none"
  );
});
