/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { DigestManager } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs"
);
const { DigestStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
);
const {
  DIGEST_EXCLUDED_DOMAINS,
  DIGEST_LOOKBACK_MS,
  DIGEST_SCHEDULE_TYPE,
  DIGEST_STATUS,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs"
);
const { MAX_SNIPPET_LENGTH } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs"
);
const { MODEL_FEATURES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { MockEngineManager, MockSearchManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { SEARCH_QUERY_APIKEY_PREF, SEARCH_QUERY_ENDPOINT_PREF } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs"
  );
const { AITab } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs"
);
const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
);
const { AITAB_PAGE_TYPES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs"
);
const { ConversationStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ConversationStore.sys.mjs"
);
const { UrlTokenizer } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/UrlTokenizer.sys.mjs"
);

const SEARCH_SNIPPET = "A snippet long enough to write a digest report from.";
// The slug suggested for a digest's first page, before the page exists
const SUGGESTED_SLUG = { slug: "lisbon-news-20261215-093000", ran_at: null };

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

const REPORT_RESULTS = Object.freeze([
  {
    title: "Lisbon trams return to the Alfama",
    url: "https://news.example.com/trams",
    snippet: "Tram 28 runs through the Alfama again after a year of repairs.",
  },
  {
    title: "A new ferry to Cacilhas",
    url: "https://boats.example.com/ferry",
    snippet: "A faster ferry now crosses the Tagus to Cacilhas every hour.",
  },
]);

/**
 * Builds a surface the AI tab catalog accepts: a RankedTable with a row per
 * href, as the digest report prompt asks for.
 *
 * @param {string[]} hrefs - Row links, as the model writes them.
 * @returns {object}
 */
function makeReportSurface(hrefs) {
  return {
    components: [
      { id: "root", component: "Page", header: "hdr", children: ["digest"] },
      { id: "hdr", component: "Header", title: "Lisbon Tourism Digest" },
      {
        id: "digest",
        component: "RankedTable",
        columns: [
          { key: "headline", type: "text", role: "title" },
          { key: "summary", type: "text", role: "subtitle" },
        ],
        rows: { path: "/digest" },
      },
    ],
    dataModel: {
      digest: hrefs.map((href, index) => ({
        headline: `Headline ${index}`,
        summary: `Summary ${index}.`,
        href,
      })),
    },
  };
}

/**
 * The token the AI tab prompt gives `url`.
 *
 * @param {string} url
 * @returns {string}
 */
function urlToken(url) {
  return new UrlTokenizer().formatToken(url);
}

/**
 * Runs a task with the AI tab model mocked, then clears stored pages and
 * digests.
 *
 * @param {Function} task - Called with the MockEngineManager.
 */
async function withDigestReportModel(task) {
  const mockEngineManager = new MockEngineManager();
  try {
    await task(mockEngineManager);
    mockEngineManager.assertAllRequestsHandled();
  } finally {
    await mockEngineManager.cleanupMocks();
    await AIWindowTestUtils.clearAITabStore();
    await resetStore();
  }
}

/**
 * Tests that a report is generated from the results and stored with its
 * citations
 */
add_task(async function test_create_digest_report_aitab() {
  await withDigestReportModel(async mockEngineManager => {
    const digest = await DigestStore.addDigest(makeDigestPartial());
    const urls = REPORT_RESULTS.map(({ url }) => url);
    const generateSpy = sinon.spy(AITab, "generateAITab");

    const pagePromise = DigestManager._createDigestReportAITab(
      digest,
      REPORT_RESULTS
    );
    const { request, respond } = await mockEngineManager.captureRequest({
      purpose: MODEL_FEATURES.AITAB,
    });
    generateSpy.restore();
    const { securityProperties } = generateSpy.firstCall.args[1];
    Assert.ok(
      securityProperties.privateData,
      "The report conversation is flagged as holding private data"
    );
    Assert.ok(
      securityProperties.untrustedInput,
      "The report conversation is flagged as holding untrusted input"
    );
    const prompt = JSON.stringify(request.args);
    for (const { title, snippet } of REPORT_RESULTS) {
      Assert.ok(prompt.includes(title), `The prompt includes "${title}"`);
      Assert.ok(prompt.includes(snippet), `The prompt includes "${snippet}"`);
    }
    Assert.ok(
      prompt.includes(digest.description),
      "The prompt includes the digest description"
    );
    respond(JSON.stringify(makeReportSurface(urls.map(urlToken))));

    const page = await pagePromise;
    Assert.stringMatches(
      page.slug,
      /^tourist-news-in-lisbon-\d{8}-\d{6}$/,
      "Without a suggested slug, the page gets its title's slug and the time"
    );
    const stored = await AITabStore.getBySlug(page.slug);
    Assert.equal(stored.uuid, page.uuid, "The returned page is stored");
    Assert.equal(
      stored.pageType,
      AITAB_PAGE_TYPES.DIGEST,
      "The page is a digest page"
    );
    Assert.deepEqual(
      stored.components.surface.dataModel.digest.map(({ href }) => href),
      urls,
      "Every row keeps the URL of the source it cites"
    );

    let conversation;
    // The save can take over 5 seconds on a worker with a slow disk.
    await TestUtils.waitForCondition(
      async () => {
        conversation = await ConversationStore.findConversationById(
          page.toolConvId
        );
        return conversation;
      },
      "The generation conversation is stored",
      100,
      300
    );
    Assert.deepEqual(
      [...conversation.seenUrls],
      urls,
      "The result URLs are seen URLs"
    );
    Assert.deepEqual(
      [...conversation.serpUrlsForAnonymousFetch],
      urls,
      "The result URLs are search results, so they can be fetched anonymously"
    );
    Assert.ok(
      conversation.securityProperties.untrustedInput,
      "The generation conversation is flagged as holding untrusted input"
    );
  });
});

/**
 * Tests that a row linking anything other than a result is dropped
 */
add_task(async function test_create_digest_report_aitab_drops_unknown_links() {
  await withDigestReportModel(async mockEngineManager => {
    const digest = await DigestStore.addDigest(makeDigestPartial());
    const [cited] = REPORT_RESULTS;

    const pagePromise = DigestManager._createDigestReportAITab(
      digest,
      REPORT_RESULTS
    );
    await mockEngineManager.respondTo({
      purpose: MODEL_FEATURES.AITAB,
      response: JSON.stringify(
        makeReportSurface([
          urlToken(cited.url),
          urlToken("https://unknown.example.com/story"),
          "https://unknown.example.com/raw",
        ])
      ),
    });

    const page = await pagePromise;
    Assert.deepEqual(
      page.components.surface.dataModel.digest.map(({ href }) => href),
      [cited.url],
      "Only the row citing a result is kept"
    );
  });
});

/**
 * Tests that a report takes the slug suggested for the digest's first page, or
 * another one if a page took it since
 */
add_task(async function test_create_digest_report_aitab_suggested_slug() {
  await withDigestReportModel(async mockEngineManager => {
    const digest = await DigestStore.addDigest(
      makeDigestPartial({ ai_tab_slug: [SUGGESTED_SLUG] })
    );
    const generateReport = async () => {
      const pagePromise = DigestManager._createDigestReportAITab(
        digest,
        REPORT_RESULTS
      );
      await mockEngineManager.respondTo({
        purpose: MODEL_FEATURES.AITAB,
        response: JSON.stringify(
          makeReportSurface(REPORT_RESULTS.map(({ url }) => urlToken(url)))
        ),
      });
      return pagePromise;
    };

    const page = await generateReport();
    Assert.equal(page.slug, SUGGESTED_SLUG.slug, "The suggested slug is used");
    Assert.equal(
      (await AITabStore.getBySlug(SUGGESTED_SLUG.slug))?.uuid,
      page.uuid,
      "The page is stored under it"
    );

    // The first report now holds the suggested slug, as a page made from chat
    // could have taken it since the suggestion
    const second = await generateReport();
    Assert.notEqual(
      second.slug,
      SUGGESTED_SLUG.slug,
      "A taken suggested slug is not used again"
    );
    Assert.equal(
      (await AITabStore.getBySlug(second.slug))?.uuid,
      second.uuid,
      "The returned page is stored under the slug it got"
    );
  });
});

/**
 * Tests that a failed generation stores no page
 */
add_task(async function test_create_digest_report_aitab_error() {
  await withDigestReportModel(async mockEngineManager => {
    const digest = await DigestStore.addDigest(makeDigestPartial());
    const createSpy = sinon.spy(AITabStore, "createReserved");
    const invalidSurface = {
      components: [
        { id: "root", component: "Page", header: "hdr", children: [] },
        { id: "hdr", component: "Banner" },
      ],
    };
    try {
      for (const [responses, description] of [
        [[{ error: "the sources have nothing to report" }], "A model error"],
        [
          [invalidSurface, invalidSurface],
          "A surface that fails validation, again when asked to correct it",
        ],
      ]) {
        const pagePromise = DigestManager._createDigestReportAITab(
          digest,
          REPORT_RESULTS
        );
        for (const response of responses) {
          await mockEngineManager.respondTo({
            purpose: MODEL_FEATURES.AITAB,
            response: JSON.stringify(response),
          });
        }
        Assert.strictEqual(
          await pagePromise,
          null,
          `${description} returns null`
        );
      }
      Assert.ok(createSpy.notCalled, "No page is stored");
    } finally {
      createSpy.restore();
    }
  });
});

/**
 * Runs a task with search mocked, and DigestManager._createDigestReportAITab
 * and AITab.deletePage stubbed.
 *
 * @param {Function} task - Called with the MockSearchManager and the
 *   _createDigestReportAITab and deletePage stubs.
 */
async function withDigestReportStub(task) {
  await withDigestSearch(async mockSearchManager => {
    const createReportAITab = sinon.stub(
      DigestManager,
      "_createDigestReportAITab"
    );
    const deletePage = sinon.stub(AITab, "deletePage").resolves(true);
    try {
      await task(mockSearchManager, createReportAITab, deletePage);
    } finally {
      createReportAITab.restore();
      deletePage.restore();
    }
  });
}

/**
 * Tests that an unknown digest is not searched or generated
 */
add_task(async function test_generate_digest_report_unknown_id() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    Assert.strictEqual(
      await DigestManager.generateDigestReport("unknown"),
      null,
      "Returns null for an unknown id"
    );
    Assert.equal(mockSearchManager.requests.length, 0, "No search is sent");
    Assert.ok(createReportAITab.notCalled, "No report is generated");
  });
});

/**
 * Tests that a generated report is saved on the digest, with its run times
 */
add_task(async function test_generate_digest_report() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    for (const [overrides, scheduled] of [
      [{ status: DIGEST_STATUS.ENABLED }, true],
      [
        {
          status: DIGEST_STATUS.ENABLED,
          schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
        },
        false,
      ],
      [{}, false],
    ]) {
      const digest = await DigestStore.addDigest(makeDigestPartial(overrides));
      const page = { slug: `report-${digest.id}` };
      createReportAITab.resetHistory();
      createReportAITab.resolves(page);

      const before = Date.now();
      const reportPromise = DigestManager.generateDigestReport(digest.id);
      const search = await mockSearchManager.captureRequest();
      const searchTime = Date.now();
      search.respond(exaResponse(urlRange("https://news.example.com/#", 1, 2)));
      Assert.strictEqual(await reportPromise, page, "Returns the stored page");

      Assert.ok(createReportAITab.calledOnce, "One report is generated");
      const [, , signal] = createReportAITab.firstCall.args;
      Assert.ok(
        AbortSignal.isInstance(signal) && !signal.aborted,
        "The report generation can be canceled"
      );
      Assert.deepEqual(
        createReportAITab.firstCall.args.slice(0, 2),
        [
          digest,
          [
            {
              title: "Title",
              url: "https://news.example.com/1",
              snippet: SEARCH_SNIPPET,
            },
            {
              title: "Title",
              url: "https://news.example.com/2",
              snippet: SEARCH_SNIPPET,
            },
          ],
        ],
        "The report is generated for the digest from its search results"
      );

      const updated = await DigestManager.getDigestById(digest.id);
      Assert.deepEqual(
        updated.ai_tab_slug,
        [{ slug: page.slug, ran_at: updated.last_run_time }],
        "The digest links the page, ran at its last_run_time"
      );
      Assert.equal(
        updated.unread,
        digest.status === DIGEST_STATUS.ENABLED,
        "Only an enabled digest is unread"
      );
      Assert.greaterOrEqual(
        updated.last_run_time,
        before,
        "last_run_time is from this run"
      );
      Assert.lessOrEqual(
        updated.last_run_time,
        searchTime,
        "last_run_time is taken before the search"
      );
      Assert.equal(
        updated.next_run_time,
        scheduled
          ? DigestManager.computeNextRunTime(
              digest.schedule,
              updated.last_run_time
            )
          : null,
        scheduled
          ? "An enabled digest with a schedule is scheduled again"
          : `${digest.status} digest with a ${digest.schedule.type} schedule is not scheduled`
      );
    }
  });
});

/**
 * Tests that a report replaces the slug suggested for the digest's first page
 * with the slug its page got, which may differ
 */
add_task(async function test_generate_digest_report_fills_suggested_slug() {
  await withDigestReportStub(
    async (mockSearchManager, createReportAITab, deletePage) => {
      for (const [slug, description] of [
        [SUGGESTED_SLUG.slug, "the suggested slug"], // Exactly SUGGESTED_SLUG
        [`${SUGGESTED_SLUG.slug}-2026-12-15`, "another slug"], // SUGGESTED_SLUG plus a suffix to differentiate it from the first slug
      ]) {
        const digest = await DigestStore.addDigest(
          makeDigestPartial({
            status: DIGEST_STATUS.ENABLED,
            ai_tab_slug: [SUGGESTED_SLUG],
          })
        );
        const page = { slug };
        createReportAITab.resolves(page);

        const reportPromise = DigestManager.generateDigestReport(digest.id);
        await answerDigestSearches(mockSearchManager, {
          open: {
            response: exaResponse(urlRange("https://news.example.com/#", 1, 2)),
          },
        });
        Assert.strictEqual(await reportPromise, page, "Returns the page");

        const updated = await DigestManager.getDigestById(digest.id);
        Assert.deepEqual(
          updated.ai_tab_slug,
          [{ slug, ran_at: updated.last_run_time }],
          `A page stored under ${description} replaces the suggested slug`
        );
      }
      Assert.ok(deletePage.notCalled, "The suggested slug is not deleted");
    }
  );
});

/**
 * Tests that a pull without content counts as a run without a report, keeping
 * the previous pages or the slug suggested for the first page
 */
add_task(async function test_generate_digest_report_empty_pull() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    for (const [previousReports, description] of [
      [[{ slug: "previous-report", ran_at: 1000 }], "previous pages are kept"],
      [[SUGGESTED_SLUG], "the suggested slug is kept"],
    ]) {
      createReportAITab.resetHistory();
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status: DIGEST_STATUS.ENABLED,
          ai_tab_slug: previousReports,
          last_run_time: 1000,
        })
      );

      const before = Date.now();
      const reportPromise = DigestManager.generateDigestReport(digest.id);
      await answerDigestSearches(mockSearchManager, {
        open: {
          response: {
            results: [
              {
                title: "Script",
                // eslint-disable-next-line no-script-url
                url: "javascript:alert(1)",
                text: SEARCH_SNIPPET,
              },
              {
                title: "Stub",
                url: "https://stub.example.com/",
                text: "Too short",
              },
            ],
          },
        },
      });
      Assert.strictEqual(await reportPromise, null, "Returns null");
      Assert.ok(createReportAITab.notCalled, "No report is generated");

      const updated = await DigestManager.getDigestById(digest.id);
      Assert.greaterOrEqual(
        updated.last_run_time,
        before,
        "The empty pull counts as a run"
      );
      Assert.equal(
        updated.next_run_time,
        DigestManager.computeNextRunTime(
          digest.schedule,
          updated.last_run_time
        ),
        "The digest is scheduled for its next run"
      );
      Assert.ok(!updated.unread, "The digest is still read");
      Assert.deepEqual(
        updated.ai_tab_slug,
        previousReports,
        `No page is linked and ${description}`
      );
    }
  });
});

/**
 * Tests that a failed generation leaves the digest unchanged, keeping the slug
 * suggested for its first page
 */
add_task(async function test_generate_digest_report_generation_failure() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    const digest = await DigestStore.addDigest(
      makeDigestPartial({
        status: DIGEST_STATUS.ENABLED,
        ai_tab_slug: [SUGGESTED_SLUG],
      })
    );
    createReportAITab.resolves(null);

    const reportPromise = DigestManager.generateDigestReport(digest.id);
    await answerDigestSearches(mockSearchManager, {
      open: {
        response: exaResponse(urlRange("https://news.example.com/#", 1, 2)),
      },
    });
    Assert.strictEqual(await reportPromise, null, "Returns null");
    Assert.ok(createReportAITab.calledOnce, "A report was attempted");
    Assert.deepEqual(
      await DigestManager.getDigestById(digest.id),
      digest,
      "The digest is unchanged"
    );
  });
});

/**
 * Tests that a failed search rejects and leaves the digest unchanged
 */
add_task(async function test_generate_digest_report_search_error() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    const isHttpError = error =>
      error.searchErrorCategory === "http_error" && error.httpStatus === 503;

    for (const [overrides, responses] of [
      [{}, { open: { response: "Unavailable", status: 503 } }],
      [
        { domains: ["news.example.com"] },
        {
          domain: { response: "Unavailable", status: 503 },
          open: { response: "Server error", status: 500 },
        },
      ],
    ]) {
      const digest = await DigestStore.addDigest(makeDigestPartial(overrides));
      const reportPromise = DigestManager.generateDigestReport(digest.id);
      await answerDigestSearches(mockSearchManager, responses);
      await Assert.rejects(
        reportPromise,
        isHttpError,
        "Rejects with the search error"
      );
      Assert.deepEqual(
        await DigestManager.getDigestById(digest.id),
        digest,
        "The digest is unchanged"
      );
    }
    Assert.ok(createReportAITab.notCalled, "No report is generated");
  });
});

/**
 * Tests that a second run searches from the first and links its own page
 * after the first run's page, which is kept
 */
add_task(async function test_generate_digest_report_second_run() {
  await withDigestReportStub(
    async (mockSearchManager, createReportAITab, deletePage) => {
      const digest = await DigestStore.addDigest(
        makeDigestPartial({ status: DIGEST_STATUS.ENABLED })
      );
      const response = exaResponse(
        urlRange("https://news.example.com/#", 1, 2)
      );
      const run = async slug => {
        createReportAITab.resolves({ slug });
        const reportPromise = DigestManager.generateDigestReport(digest.id);
        const { open: body } = await answerDigestSearches(mockSearchManager, {
          open: { response },
        });
        await reportPromise;
        return body;
      };

      await run("first-report");
      const firstRun = await DigestManager.getDigestById(digest.id);
      const firstRunTime = firstRun.last_run_time;

      const before = Date.now();
      const body = await run("second-report");
      const after = Date.now();
      const startTime = Date.parse(body.startPublishedDate);
      Assert.greaterOrEqual(
        startTime,
        DigestManager._getSearchStartTime(firstRun, before),
        "The second run searches from the first run's search start time"
      );
      Assert.lessOrEqual(
        startTime,
        DigestManager._getSearchStartTime(firstRun, after),
        "The second run searches from the first run's search start time"
      );
      const updated = await DigestManager.getDigestById(digest.id);
      Assert.deepEqual(
        updated.ai_tab_slug,
        [
          { slug: "first-report", ran_at: firstRunTime },
          { slug: "second-report", ran_at: updated.last_run_time },
        ],
        "The digest links both runs' pages, oldest first"
      );
      Assert.ok(deletePage.notCalled, "No page is deleted");
    }
  );
});

/**
 * Tests that only the 30 newest report pages are kept, and older pages are
 * deleted
 */
add_task(async function test_generate_digest_report_keeps_newest_pages() {
  await withDigestReportStub(
    async (mockSearchManager, createReportAITab, deletePage) => {
      const MAX_REPORTS = 30;
      const previousReports = Array.from(
        { length: MAX_REPORTS },
        (_, index) => ({ slug: `report-${index}`, ran_at: 1000 * (index + 1) })
      );
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status: DIGEST_STATUS.ENABLED,
          ai_tab_slug: previousReports,
          last_run_time: previousReports.at(-1).ran_at,
        })
      );
      const run = async slug => {
        createReportAITab.resolves({ slug });
        const reportPromise = DigestManager.generateDigestReport(digest.id);
        await answerDigestSearches(mockSearchManager, {
          open: {
            response: exaResponse(urlRange("https://news.example.com/#", 1, 2)),
          },
        });
        await reportPromise;
        return DigestManager.getDigestById(digest.id);
      };

      let updated = await run("newest-report");
      Assert.deepEqual(
        updated.ai_tab_slug,
        [
          ...previousReports.slice(1),
          { slug: "newest-report", ran_at: updated.last_run_time },
        ],
        "The oldest page is dropped to keep the 30 newest"
      );
      Assert.deepEqual(
        deletePage.args,
        [["report-0"]],
        "The dropped page is deleted"
      );

      deletePage.resetHistory();
      deletePage.rejects(new Error("Could not delete"));
      const before = updated.ai_tab_slug;
      updated = await run("after-failed-delete");
      Assert.deepEqual(
        updated.ai_tab_slug,
        [
          ...before.slice(1),
          { slug: "after-failed-delete", ran_at: updated.last_run_time },
        ],
        "A failed deletion still links the new page and drops the oldest"
      );
      Assert.deepEqual(
        deletePage.args,
        [["report-1"]],
        "Deleting the dropped page was attempted"
      );
    }
  );
});

/**
 * Tests that a call while a digest's report is being generated waits for that
 * report rather than generating another
 */
add_task(async function test_generate_digest_report_concurrent_calls() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    const digest = await DigestStore.addDigest(
      makeDigestPartial({ status: DIGEST_STATUS.ENABLED })
    );
    const page = { slug: "only-report" };
    createReportAITab.resolves(page);

    const first = DigestManager.generateDigestReport(digest.id);
    const second = DigestManager.generateDigestReport(digest.id);
    await answerDigestSearches(mockSearchManager, {
      open: {
        response: exaResponse(urlRange("https://news.example.com/#", 1, 2)),
      },
    });
    Assert.strictEqual(await first, page, "The first call returns the page");
    Assert.strictEqual(await second, page, "The second call returns it too");
    Assert.ok(
      createReportAITab.calledOnce,
      "One report is generated between the 2 calls"
    );
    Assert.ok(
      !DigestManager._reportRuns.has(digest.id),
      "The finished report is no longer tracked"
    );
  });
});

/**
 * Tests that editing a digest while its report is being generated generates
 * the report again from the edited digest, and that an edit while none is
 * being generated starts none
 */
add_task(async function test_generate_digest_report_restarts_on_edit() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    const digest = await DigestStore.addDigest(
      makeDigestPartial({ status: DIGEST_STATUS.ENABLED })
    );
    await DigestManager.editDigest(digest.id, { title: "Lisbon news" });
    Assert.ok(
      !DigestManager._reportRuns.has(digest.id),
      "An edit without a report being generated starts none"
    );

    const page = { slug: "edited-report" };
    createReportAITab.resolves(page);
    const reportPromise = DigestManager.generateDigestReport(digest.id);
    const firstSearch = await mockSearchManager.captureRequest();
    const edited = await DigestManager.editDigest(digest.id, {
      description: "Ferry timetables across the Tagus.",
    });
    firstSearch.respond(
      exaResponse(urlRange("https://news.example.com/#", 1, 2))
    );
    const { open: body } = await answerDigestSearches(mockSearchManager, {
      open: {
        response: exaResponse(urlRange("https://boats.example.com/#", 1, 2)),
      },
    });
    Assert.ok(
      body.query.includes(edited.description),
      "The edited digest is searched"
    );

    Assert.strictEqual(
      await reportPromise,
      page,
      "Returns the edited digest's report"
    );
    Assert.ok(createReportAITab.calledOnce, "One report is generated");
    Assert.deepEqual(
      createReportAITab.firstCall.args[0],
      edited,
      "The report is generated from the edited digest"
    );
    Assert.deepEqual(
      urlsOf(createReportAITab.firstCall.args[1]),
      urlRange("https://boats.example.com/#", 1, 2),
      "The report is generated from the edited digest's results"
    );
  });
});

/**
 * Tests that disabling or deleting a digest while its report is being
 * generated cancels the report: it returns null, even if its search fails,
 * and generates nothing or writes nothing to the digest
 */
add_task(async function test_generate_digest_report_canceled() {
  await withDigestReportStub(async (mockSearchManager, createReportAITab) => {
    const disable = id => DigestManager.disableDigest(id);
    const remove = id => DigestManager.deleteDigest(id);
    const found = {
      response: exaResponse(urlRange("https://news.example.com/#", 1, 2)),
    };
    for (const [cancel, searchResponse, description] of [
      [disable, found, "disabled digest"],
      [remove, found, "deleted digest"],
      [
        disable,
        { response: exaResponse([]) },
        "disabled digest without content",
      ],
      [
        remove,
        { response: "Unavailable", status: 503 },
        "deleted digest whose search fails",
      ],
    ]) {
      const digest = await DigestStore.addDigest(
        makeDigestPartial({ status: DIGEST_STATUS.ENABLED })
      );
      const reportPromise = DigestManager.generateDigestReport(digest.id);
      const search = await mockSearchManager.captureRequest();
      await cancel(digest.id);
      const canceled = await DigestManager.getDigestById(digest.id);
      const { response, ...options } = searchResponse;
      search.respond(response, options);

      Assert.strictEqual(
        await reportPromise,
        null,
        `The report of a ${description} returns null`
      );
      Assert.deepEqual(
        await DigestManager.getDigestById(digest.id),
        canceled,
        `The report of a ${description} writes nothing to it`
      );
    }
    Assert.ok(createReportAITab.notCalled, "No report is generated");
  });
});

/**
 * Tests that a report canceled after its page was stored deletes the page
 * and writes nothing to the digest
 */
add_task(async function test_generate_digest_report_canceled_after_page() {
  await withDigestReportStub(
    async (mockSearchManager, createReportAITab, deletePage) => {
      const digest = await DigestStore.addDigest(
        makeDigestPartial({ status: DIGEST_STATUS.ENABLED })
      );
      const page = { slug: "canceled-report" };
      let disabled;
      createReportAITab.callsFake(async () => {
        disabled = await DigestManager.disableDigest(digest.id);
        return page;
      });

      const reportPromise = DigestManager.generateDigestReport(digest.id);
      await answerDigestSearches(mockSearchManager, {
        open: {
          response: exaResponse(urlRange("https://news.example.com/#", 1, 2)),
        },
      });
      Assert.strictEqual(await reportPromise, null, "Returns null");
      Assert.deepEqual(
        deletePage.args,
        [[page.slug]],
        "The canceled report's page is deleted"
      );
      Assert.deepEqual(
        await DigestManager.getDigestById(digest.id),
        disabled,
        "The canceled report writes nothing to the digest"
      );
    }
  );
});

/**
 * Runs a task with DigestManager.generateDigestReport stubbed, then resets the
 * store.
 *
 * @param {Function} task - Called with the generateDigestReport stub.
 */
async function withGenerateReportStub(task) {
  const generateReport = sinon.stub(DigestManager, "generateDigestReport");
  try {
    await task(generateReport);
  } finally {
    generateReport.restore();
    await resetStore();
  }
}

/**
 * Makes a generateDigestReport fake that links a new page, as a real run does.
 *
 * @param {string} slug - Slug of the new page.
 * @returns {Function}
 */
function fakeGenerateReport(slug) {
  return async id => {
    const digest = await DigestManager.getDigestById(id);
    const ranAt = Date.now();
    await DigestStore.updateDigest(id, {
      last_run_time: ranAt,
      ai_tab_slug: [
        ...digest.ai_tab_slug.filter(({ ran_at }) => ran_at !== null),
        { slug, ran_at: ranAt },
      ],
    });
    return { slug };
  };
}

/**
 * Tests that getDigestReport returns null for an unknown digest
 */
add_task(async function test_get_digest_report_unknown_id() {
  await withGenerateReportStub(async generateReport => {
    Assert.strictEqual(
      await DigestManager.getDigestReport("unknown"),
      null,
      "Returns null for an unknown id"
    );
    Assert.ok(generateReport.notCalled, "No report is generated");
  });
});

/**
 * Tests that a scheduled digest returns its latest report without generating
 * one, whatever its status
 */
add_task(async function test_get_digest_report_scheduled() {
  await withGenerateReportStub(async generateReport => {
    for (const [overrides, expected, description] of [
      [
        {
          status: DIGEST_STATUS.ENABLED,
          ai_tab_slug: [
            { slug: "first-report", ran_at: 1000 },
            { slug: "second-report", ran_at: 2000 },
          ],
          last_run_time: 2000,
        },
        "second-report",
        "An enabled digest returns its newest report",
      ],
      [
        {
          ai_tab_slug: [{ slug: "try-it-report", ran_at: 1000 }],
          last_run_time: 1000,
        },
        "try-it-report",
        "A suggested digest returns its pregenerated report",
      ],
      [
        { ai_tab_slug: [SUGGESTED_SLUG] },
        null,
        "A suggested slug without a page is not returned",
      ],
      [{}, null, "A digest without reports returns null"],
    ]) {
      const digest = await DigestStore.addDigest(makeDigestPartial(overrides));
      Assert.strictEqual(
        await DigestManager.getDigestReport(digest.id),
        expected,
        description
      );
    }
    Assert.ok(generateReport.notCalled, "No report is generated");
  });
});

/**
 * Tests that an enabled on-demand digest generates a new report whether or not
 * it has run before
 */
add_task(async function test_get_digest_report_on_demand() {
  await withGenerateReportStub(async generateReport => {
    const previousReport = { slug: "previous-report", ran_at: 1000 };
    for (const [lastRunAgo, description] of [
      [null, "A digest that never ran"],
      [60_000, "A digest that ran a minute ago"],
      [10_000, "A digest that ran seconds ago"],
    ]) {
      generateReport.resetHistory();
      generateReport.callsFake(fakeGenerateReport("new-report"));
      const lastRunTime = lastRunAgo === null ? null : Date.now() - lastRunAgo;
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status: DIGEST_STATUS.ENABLED,
          schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
          ai_tab_slug: lastRunTime === null ? [] : [previousReport],
          last_run_time: lastRunTime,
        })
      );

      Assert.strictEqual(
        await DigestManager.getDigestReport(digest.id),
        "new-report",
        `${description} returns its new report`
      );
      Assert.deepEqual(
        generateReport.args,
        [[digest.id]],
        `${description} generates a report`
      );
    }
  });
});

/**
 * Tests that skipRefresh returns an on-demand digest's latest report without
 * generating one
 */
add_task(async function test_get_digest_report_on_demand_skip_refresh() {
  await withGenerateReportStub(async generateReport => {
    for (const [slugs, expected, description] of [
      [
        [{ slug: "previous-report", ran_at: 1000 }],
        "previous-report",
        "A digest with a report returns its previous report",
      ],
      [[], null, "A digest that never ran returns null"],
    ]) {
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status: DIGEST_STATUS.ENABLED,
          schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
          ai_tab_slug: slugs,
          last_run_time: slugs.length ? 1000 : null,
        })
      );
      Assert.strictEqual(
        await DigestManager.getDigestReport(digest.id, { skipRefresh: true }),
        expected,
        description
      );
    }
    Assert.ok(generateReport.notCalled, "No report is generated");
  });
});

/**
 * Tests that skipRefresh returns the pregenerated report of the best on-demand
 * suggestion without generating one, and that a suggestion whose pregeneration
 * failed returns null
 */
add_task(async function test_get_digest_report_best_suggestion_skip_refresh() {
  await withGenerateReportStub(async generateReport => {
    for (const [slugs, lastRunTime, expected, description] of [
      [
        [{ slug: "try-it-report", ran_at: 1000 }],
        1000,
        "try-it-report",
        "The best suggestion returns its pregenerated report",
      ],
      [
        [SUGGESTED_SLUG],
        null,
        null,
        "A best suggestion whose pregeneration failed returns null",
      ],
    ]) {
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status: DIGEST_STATUS.SUGGESTED,
          best_suggestion: true,
          schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
          ai_tab_slug: slugs,
          last_run_time: lastRunTime,
        })
      );
      Assert.strictEqual(
        await DigestManager.getDigestReport(digest.id, { skipRefresh: true }),
        expected,
        description
      );
    }
    Assert.ok(generateReport.notCalled, "No report is generated");
  });
});

/**
 * Tests that a disabled or suggested on-demand digest never generates a report
 */
add_task(async function test_get_digest_report_on_demand_not_enabled() {
  await withGenerateReportStub(async generateReport => {
    for (const status of [DIGEST_STATUS.DISABLED, DIGEST_STATUS.SUGGESTED]) {
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status,
          schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
          ai_tab_slug: [],
          last_run_time: null,
        })
      );
      Assert.strictEqual(
        await DigestManager.getDigestReport(digest.id),
        null,
        `A ${status} on-demand digest returns null`
      );
    }
    Assert.ok(generateReport.notCalled, "No report is generated");
  });
});

/**
 * Tests that an on-demand digest whose refresh fails or finds nothing returns
 * its previous report
 */
add_task(async function test_get_digest_report_on_demand_refresh_failure() {
  await withGenerateReportStub(async generateReport => {
    for (const [setUpStub, description] of [
      [() => generateReport.rejects(new Error("Search failed")), "rejects"],
      [() => generateReport.resolves(null), "finds nothing"],
    ]) {
      generateReport.reset();
      setUpStub();
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status: DIGEST_STATUS.ENABLED,
          schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
          ai_tab_slug: [{ slug: "previous-report", ran_at: 1000 }],
          last_run_time: 1000,
        })
      );
      Assert.strictEqual(
        await DigestManager.getDigestReport(digest.id),
        "previous-report",
        `A refresh that ${description} returns the previous report`
      );
      Assert.ok(generateReport.calledOnce, "A refresh was attempted");
    }
  });
});

/**
 * Tests that refreshDigestReport generates a report regardless of schedule
 */
add_task(async function test_refresh_digest_report() {
  await withGenerateReportStub(async generateReport => {
    for (const schedule of [
      { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 9, minute: 30 },
      { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
    ]) {
      generateReport.resetHistory();
      generateReport.callsFake(fakeGenerateReport("new-report"));
      const digest = await DigestStore.addDigest(
        makeDigestPartial({
          status: DIGEST_STATUS.ENABLED,
          schedule,
          ai_tab_slug: [{ slug: "previous-report", ran_at: Date.now() }],
          last_run_time: Date.now(),
        })
      );
      Assert.equal(
        await DigestManager.refreshDigestReport(digest.id),
        "new-report",
        `A ${schedule.type} digest that just ran returns its new report`
      );
      Assert.deepEqual(
        generateReport.args,
        [[digest.id]],
        "A report is generated"
      );
    }
  });
});

/**
 * Tests that refreshDigestReport applies edits before generating the report
 */
add_task(async function test_refresh_digest_report_with_edits() {
  await withGenerateReportStub(async generateReport => {
    const edits = {
      title: "Restaurant news in Lisbon",
      description: "Give me new restaurant openings in Lisbon.",
      domains: ["food.example.com"],
    };
    let digestAtGeneration;
    generateReport.callsFake(async id => {
      digestAtGeneration = await DigestManager.getDigestById(id);
      return fakeGenerateReport("new-report")(id);
    });
    const digest = await DigestStore.addDigest(
      makeDigestPartial({ status: DIGEST_STATUS.ENABLED })
    );

    Assert.equal(
      await DigestManager.refreshDigestReport(digest.id, edits),
      "new-report",
      "Returns the new report"
    );
    Assert.deepEqual(
      {
        title: digestAtGeneration.title,
        description: digestAtGeneration.description,
        domains: digestAtGeneration.domains,
      },
      edits,
      "The report is generated from the edited digest"
    );
  });
});

/**
 * Tests that refreshDigestReport rejects invalid edits without generating a
 * report or changing the digest
 */
add_task(async function test_refresh_digest_report_invalid_edits() {
  await withGenerateReportStub(async generateReport => {
    const digest = await DigestStore.addDigest(makeDigestPartial());
    for (const edits of [{ status: DIGEST_STATUS.ENABLED }, { title: "" }]) {
      await Assert.rejects(
        DigestManager.refreshDigestReport(digest.id, edits),
        /TypeError/,
        `Rejects ${JSON.stringify(edits)}`
      );
    }
    Assert.ok(generateReport.notCalled, "No report is generated");
    Assert.deepEqual(
      await DigestManager.getDigestById(digest.id),
      digest,
      "The digest is unchanged"
    );
  });
});

/**
 * Tests that refreshDigestReport returns null when no report is generated, and
 * passes on generation errors
 */
add_task(async function test_refresh_digest_report_without_report() {
  await withGenerateReportStub(async generateReport => {
    Assert.strictEqual(
      await DigestManager.refreshDigestReport("unknown", { title: "Title" }),
      null,
      "Returns null for an unknown id"
    );

    const digest = await DigestStore.addDigest(makeDigestPartial());
    generateReport.resolves(null);
    Assert.strictEqual(
      await DigestManager.refreshDigestReport(digest.id),
      null,
      "Returns null when no report is generated"
    );

    const error = new Error("Search failed");
    generateReport.rejects(error);
    await Assert.rejects(
      DigestManager.refreshDigestReport(digest.id),
      e => e === error,
      "Rejects with the generation error"
    );
  });
});
