/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { DigestManager } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs"
);
const { DigestStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
);
const { DEFAULT_DIGEST_SCHEDULE, DIGEST_STATUS, DIGEST_SCHEDULE_TYPE } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs"
  );
const { MemoryStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs"
);
const { PlacesTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PlacesTestUtils.sys.mjs"
);
const { ChatStore, ChatConversation, ChatMessage, MESSAGE_ROLE } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
  );
const {
  MODEL_FEATURES,
  PURPOSES,
  _setRemoteClientForTesting,
  _clearRemoteClientForTesting,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { loadPrompt } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs"
);
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
);
const { AITab } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs"
);

let gMockEngineManager;
let gFetchDigestContent;
let gCreateDigestReportAITab;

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

/**
 * Adds memories that rank above any other test's as digest candidates.
 *
 * @param {Array<object>} partials - Memory fields, strongest first.
 * @returns {Promise<Array<object>>} The stored memories.
 */
async function addCandidateMemories(partials) {
  const memories = [];
  for (const [index, partial] of partials.entries()) {
    memories.push(
      await MemoryStore.addMemory({
        tags: ["intent:Monitor / Track"],
        strength: 2000 - index,
        ...partial,
      })
    );
  }
  return memories;
}

/**
 * Wait for the next digest suggestion request to the model.
 *
 * @returns {Promise<object>} The captured request, with respond and reject.
 */
function nextDigestSuggestionRequest() {
  return gMockEngineManager.captureRequest({
    purpose: PURPOSES.MEMORY_GENERATION,
  });
}

/**
 * Answer the next digest suggestion request.
 *
 * @param {*} results - Model output, serialized as JSON.
 */
async function answerDigestSuggestions(results) {
  (await nextDigestSuggestionRequest()).respond(JSON.stringify(results));
}

/**
 * Run digest suggestion generation while answering its model requests.
 *
 * @param {Function} answerRequests - Answers every request the run sends.
 * @returns {Promise<Array<object>>} The saved digests.
 */
async function runDigestGeneration(answerRequests) {
  const run = DigestManager.generateAndPersistDigestSuggestions({
    retryDelayMs: 0,
  });
  await answerRequests();
  return run;
}

/**
 * Makes report generation succeed, with a page at each digest's suggested slug
 * or one named for its id if it has none.
 */
function stubReportGeneration() {
  gFetchDigestContent.resolves([
    { title: "News", url: "https://news.example.com/", snippet: "News." },
  ]);
  gCreateDigestReportAITab.callsFake(async digest => ({
    slug: digest.ai_tab_slug[0]?.slug ?? `report-${digest.id}`,
  }));
}

/**
 * Run a task with history enabled, fresh model engine mocks, and report
 * search and page generation stubbed, then check every model request was
 * answered and reset memories, history, and digests.
 *
 * @param {Function} task
 */
async function withDigestGeneration(task) {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["places.history.enabled", true],
      ["browser.privatebrowsing.autostart", false],
    ],
  });
  gMockEngineManager = new MockEngineManager();
  const reportSandbox = sinon.createSandbox();
  gFetchDigestContent = reportSandbox
    .stub(DigestManager, "_fetchDigestContent")
    .resolves([]);
  gCreateDigestReportAITab = reportSandbox
    .stub(DigestManager, "_createDigestReportAITab")
    .resolves(null);
  try {
    await task();
    gMockEngineManager.assertAllRequestsHandled();
  } finally {
    reportSandbox.restore();
    await gMockEngineManager.cleanupMocks();
    gMockEngineManager = null;
    const memories = await MemoryStore.getMemories({
      includeSoftDeleted: true,
    });
    for (const { id } of memories) {
      await MemoryStore.hardDeleteMemory(id);
    }
    await PlacesUtils.history.clear();
    await SpecialPowers.popPrefEnv();
    await resetStore();
  }
}

add_setup(async function setup() {
  registerCleanupFunction(resetStore);
  await resetStore();
});

/**
 * Tests _getDigestCandidateMemories returns the strongest live memories with a
 * digest intent
 */
add_task(async function test_get_digest_candidate_memories() {
  // Strengths are far above any other test's so these memories rank first
  const partials = [
    {
      summary: "Researching home espresso machines",
      intent: "Research / Learn",
      strength: 1001,
    },
    {
      summary: "Planning a weekend in Porto",
      intent: "Plan / Organize",
      strength: 1003,
    },
    {
      summary: "Tracking Lisbon apartment prices",
      intent: "Monitor / Track",
      strength: 1002,
    },
    {
      summary: "Watching cooking shows",
      intent: "Entertain / Relax",
      strength: 1005,
    },
    { summary: "Buying a road bike", intent: "Buy / Acquire", strength: 1004 },
  ];
  const memories = [];
  for (const { summary, intent, strength } of partials) {
    memories.push(
      await MemoryStore.addMemory({
        memory_summary: summary,
        tags: ["category:Hobbies & Leisure", `intent:${intent}`],
        strength,
      })
    );
  }
  const deleted = await MemoryStore.addMemory({
    memory_summary: "Revisiting old Lisbon photos",
    tags: ["intent:Resume / Revisit"],
    strength: 1006,
  });
  await MemoryStore.softDeleteMemory(deleted.id);
  const sensitive = await MemoryStore.addMemory({
    memory_summary: "Researching treatment options for a diagnosis",
    tags: ["intent:Research / Learn"],
    sensitivity_category: "sensitive",
    strength: 1007,
  });
  const cleanup = async () => {
    for (const { id } of [...memories, deleted, sensitive]) {
      await MemoryStore.hardDeleteMemory(id);
    }
  };
  registerCleanupFunction(cleanup);

  const [research, plan, monitor] = memories;
  Assert.deepEqual(
    (await DigestManager._getDigestCandidateMemories()).map(({ id }) => id),
    [plan.id, monitor.id, research.id],
    "Returns 3 memories with digest intents by default, strongest first"
  );
  Assert.deepEqual(
    (await DigestManager._getDigestCandidateMemories({ limit: 2 })).map(
      ({ id }) => id
    ),
    [plan.id, monitor.id],
    "Returns at most the requested number of memories"
  );

  await DigestManager.createDigest(makeDigestPartial({ memory_id: plan.id }));
  Assert.deepEqual(
    (await DigestManager._getDigestCandidateMemories()).map(({ id }) => id),
    [plan.id, monitor.id, research.id],
    "A memory backing a suggested digest is kept"
  );

  await DigestManager.createDigest(makeDigestPartial({ memory_id: plan.id }), {
    enableNow: true,
  });
  Assert.deepEqual(
    (await DigestManager._getDigestCandidateMemories({ limit: 2 })).map(
      ({ id }) => id
    ),
    [monitor.id, research.id],
    "A memory backing an enabled digest is excluded before the limit applies"
  );

  await DigestStore.addDigest(
    makeDigestPartial({
      memory_id: monitor.id,
      status: DIGEST_STATUS.DISABLED,
    })
  );
  Assert.deepEqual(
    (await DigestManager._getDigestCandidateMemories()).map(({ id }) => id),
    [research.id],
    "A memory backing a disabled digest is excluded"
  );

  await cleanup();
  await resetStore();
});

/**
 * Tests _attachPagesToMemories keeps each memory's most recent pages and
 * _buildMemoryInputBlock lists their titles
 */
add_task(async function test_attach_pages_to_memories() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["places.history.enabled", true],
      ["browser.privatebrowsing.autostart", false],
    ],
  });
  registerCleanupFunction(() => PlacesUtils.history.clear());

  // Page 11 is the most recent visit
  const now = Date.now();
  const pages = Array.from({ length: 12 }, (_, i) => ({
    url: `https://example.com/page-${i}`,
    title: `Page ${i}`,
    visitDate: new Date(now - (12 - i) * 60_000),
  }));
  await PlacesTestUtils.addVisits(pages);

  const withPages = {
    memory_summary: "Planning a weekend in Porto",
    reasoning: "Visited Porto travel pages.",
    source_ids: {
      history_source_ids: [
        ...pages.map(({ url }) => PlacesUtils.history.hashURL(url)),
        PlacesUtils.history.hashURL("https://example.com/never-visited"),
      ],
    },
  };
  const withoutPages = {
    memory_summary: "Tracking Lisbon apartment prices",
    reasoning: "Asked about rents in Lisbon.",
    source_ids: { history_source_ids: [] },
  };

  const entries = await DigestManager._attachPagesToMemories([
    withPages,
    withoutPages,
  ]);
  Assert.deepEqual(
    entries.map(({ memory }) => memory),
    [withPages, withoutPages],
    "Memories keep their order"
  );
  Assert.deepEqual(
    entries[0].pages.map(({ title }) => title),
    [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map(i => `Page ${i}`),
    "Keeps the 10 most recent visited pages, newest first"
  );
  Assert.deepEqual(entries[1].pages, [], "No history sources gives no pages");

  const block = DigestManager._buildMemoryInputBlock(entries[0], 0);
  Assert.ok(block.includes("\nWeb Pages:\n"), "The block lists pages");
  Assert.ok(block.includes("Page 11"), "The block includes page titles");
  Assert.ok(!block.includes('Page 1"'), "The block omits older pages");
  Assert.ok(!block.includes("https://"), "The block omits URLs");
  Assert.ok(
    block.includes("\nDomains:\n  - example.com"),
    "The block lists domains"
  );
  Assert.ok(
    !DigestManager._buildMemoryInputBlock(entries[1], 1).includes("Web Pages:"),
    "A memory without pages has no pages section"
  );

  await PlacesUtils.history.clear();
  await SpecialPowers.popPrefEnv();
});

/**
 * Tests _attachPagesToMemories collects candidate domains from all of a
 * memory's pages
 */
add_task(async function test_attach_domains_to_memories() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["places.history.enabled", true],
      ["browser.privatebrowsing.autostart", false],
    ],
  });
  registerCleanupFunction(() => PlacesUtils.history.clear());

  // news22.example.org is the most recent visit; excluded and duplicate
  // domains are visited more recently than any kept domain
  const now = Date.now();
  const pages = [
    ...Array.from({ length: 23 }, (_, i) => ({
      url: `https://news${i}.example.org/story`,
      title: `Story ${i}`,
      visitDate: new Date(now - (30 - i) * 60_000),
    })),
    {
      url: "https://www.news22.example.org/other",
      title: "Other story",
      visitDate: new Date(now - 5 * 60_000),
    },
    {
      url: "https://www.google.com/search?q=porto",
      title: "porto - Google Search",
      visitDate: new Date(now - 4 * 60_000),
    },
    {
      url: "https://accounts.google.com/signin",
      title: "Sign in",
      visitDate: new Date(now - 3 * 60_000),
    },
  ];
  await PlacesTestUtils.addVisits(pages);

  const [{ domains }] = await DigestManager._attachPagesToMemories([
    {
      memory_summary: "Following Porto news",
      source_ids: {
        history_source_ids: pages.map(({ url }) =>
          PlacesUtils.history.hashURL(url)
        ),
      },
    },
  ]);
  Assert.deepEqual(
    domains,
    Array.from({ length: 20 }, (_, i) => `news${22 - i}.example.org`),
    "Keeps 20 unique domains without www, newest first, beyond the 10 pages " +
      "and without search engines or sign-in pages"
  );

  await PlacesUtils.history.clear();
  await SpecialPowers.popPrefEnv();
});

/**
 * Tests _attachChatsToMemories keeps each memory's most recent user messages
 * and _buildMemoryInputBlock lists them
 */
add_task(async function test_attach_chats_to_memories() {
  const now = Date.now();
  let ordinal = 0;
  const makeMessage = (role, body, minutesAgo, overrides = {}) =>
    new ChatMessage({
      ordinal: ordinal++,
      role,
      content: { type: "text", body },
      createdDate: now - minutesAgo * 60_000,
      ...overrides,
    });

  // Message 11 is the most recent user message, split across two chats
  const older = new ChatConversation({
    title: "Porto trip",
    messages: [
      ...Array.from({ length: 6 }, (_, i) =>
        makeMessage(MESSAGE_ROLE.USER, `Message ${i}`, 100 - i)
      ),
      makeMessage(MESSAGE_ROLE.ASSISTANT, "Assistant reply", 1),
    ],
  });
  const newer = new ChatConversation({
    title: "Porto food",
    messages: [
      ...Array.from({ length: 5 }, (_, i) =>
        makeMessage(MESSAGE_ROLE.USER, `Message ${i + 6}`, 50 - i)
      ),
      makeMessage(MESSAGE_ROLE.USER, "Message\n11   spans lines", 10),
      makeMessage(MESSAGE_ROLE.USER, "Edited away", 5, {
        isActiveBranch: false,
      }),
    ],
  });
  for (const conversation of [older, newer]) {
    await ChatStore.updateConversation(conversation);
  }
  const cleanup = async () => {
    for (const { id } of [older, newer]) {
      await ChatStore.deleteConversationById(id);
    }
  };
  registerCleanupFunction(cleanup);

  const withChats = {
    memory_summary: "Planning a weekend in Porto",
    reasoning: "Asked about Porto.",
    source_ids: {
      conversation_source_ids: [older.id, newer.id, "missing-conversation"],
    },
  };
  const withoutChats = {
    memory_summary: "Tracking Lisbon apartment prices",
    reasoning: "Visited rental listings.",
    source_ids: { conversation_source_ids: [] },
  };
  const pages = [{ title: "Porto guide" }];

  const entries = await DigestManager._attachChatsToMemories([
    { memory: withChats, pages },
    { memory: withoutChats, pages: [] },
  ]);
  Assert.deepEqual(
    entries.map(({ memory }) => memory),
    [withChats, withoutChats],
    "Memories keep their order"
  );
  Assert.deepEqual(entries[0].pages, pages, "Attached pages are kept");
  Assert.deepEqual(
    entries[0].chatMessages,
    [
      "Message 11 spans lines",
      ...[10, 9, 8, 7, 6, 5, 4, 3, 2].map(i => `Message ${i}`),
    ],
    "Keeps the 10 most recent active user messages, newest first, on one line"
  );
  Assert.deepEqual(
    entries[1].chatMessages,
    [],
    "No conversation sources gives no messages"
  );

  const block = DigestManager._buildMemoryInputBlock(entries[0], 0);
  Assert.ok(
    block.includes("\nChat Messages:\n  - Message 11 spans lines\n"),
    "The block lists chat messages"
  );
  Assert.ok(!block.includes("Assistant reply"), "Omits assistant messages");
  Assert.ok(
    !DigestManager._buildMemoryInputBlock(entries[1], 1).includes(
      "Chat Messages:"
    ),
    "A memory without messages has no chat_messages section"
  );

  await cleanup();
});

/**
 * Tests generateAndPersistDigestSuggestions sends the Remote Settings prompts and the
 * candidate memories to the model, then saves its results as suggestions
 */
add_task(async function test_generate_and_persist_digest_suggestions() {
  await withDigestGeneration(async () => {
    stubReportGeneration();
    const pageUrl = "https://www.portonews.example/match";
    await PlacesTestUtils.addVisits({
      url: pageUrl,
      title: "Porto wins again",
    });

    // Seed 3 memories
    const [suggested, porto] = await addCandidateMemories([
      { memory_summary: "Following Benfica transfers" },
      {
        memory_summary: "Following FC Porto matches",
        reasoning: "Read Porto match reports.",
        source_ids: {
          history_source_ids: [PlacesUtils.history.hashURL(pageUrl)],
        },
      },
      { memory_summary: "Tracking Lisbon apartment rents" },
    ]);

    // 1st memory already backs a digest
    const existing = await DigestManager.createDigest(
      makeDigestPartial({ memory_id: suggested.id })
    );

    const saved = await runDigestGeneration(async () => {
      const { request, respond } = await nextDigestSuggestionRequest();

      Assert.deepEqual(
        request.args.map(({ role }) => role),
        ["system", "user"],
        "Sends a system and a user message"
      );
      const { prompt: systemPrompt } = await loadPrompt(
        MODEL_FEATURES.DIGEST_SUGGESTION_GENERATION,
        { module: "system-instructions" }
      );
      Assert.equal(
        request.args[0].content,
        systemPrompt,
        "The system message is the Remote Settings prompt"
      );
      const userPrompt = request.args[1].content;

      // Check intended memory ordering in the prompt by index
      Assert.ok(
        userPrompt.includes("Memory ID: 0\nMemory Summary: Following FC Porto"),
        "The strongest memory without a suggestion comes first"
      );
      Assert.ok(
        userPrompt.includes("Memory ID: 1\nMemory Summary: Tracking Lisbon"),
        "The next memory follows"
      );

      // Memory that already backs a digest suggestion shouldn't be sent
      Assert.ok(
        !userPrompt.includes("Benfica"),
        "A memory with a suggestion is not sent again"
      );

      Assert.ok(
        userPrompt.includes("Porto wins again") &&
          userPrompt.includes("portonews.example"),
        "Page titles and domains are sent"
      );
      Assert.equal(
        request.inferenceParams.response_format.json_schema.name,
        "DigestSuggestions",
        "Requests the digest suggestion response format"
      );

      respond(
        JSON.stringify([
          {
            id: 0,
            title: "FC Porto Match News",
            description: "Cover FC Porto match results and reports.",
            domains: ["portonews.example"],
          },
        ])
      );
    });
    Assert.equal(saved.length, 1, "Saves the model's one result");
    Assert.equal(saved[0].memory_id, porto.id, "Saved for the right memory");
    Assert.equal(saved[0].title, "FC Porto Match News", "Saves the title");
    Assert.deepEqual(saved[0].domains, ["portonews.example"], "Saves domains");
    const { best, other } = await DigestManager.getSuggestedDigests();
    Assert.deepEqual(
      best.map(({ id }) => id),
      [existing.id],
      "The existing suggestion, for the strongest memory, is the best"
    );
    Assert.deepEqual(
      other.map(({ id }) => id),
      [saved[0].id],
      "The new suggestion is kept alongside it"
    );
  });
});

/**
 * Tests the model's results are saved as suggested digests for the memory at
 * each id
 */
add_task(async function test_persist_digest_suggestions() {
  await withDigestGeneration(async () => {
    const manyDomains = Array.from({ length: 7 }, (_, i) => `site${i}.example`);
    const manyPages = manyDomains.map(domain => ({
      url: `https://${domain}/news`,
      title: `News on ${domain}`,
    }));
    const portoPages = [
      { url: "https://www.visitporto.travel/events", title: "Porto events" },
      { url: "https://porto.example/news", title: "Porto news" },
      { url: "https://www.porto.example/food", title: "Porto food" },
    ];
    await PlacesTestUtils.addVisits([...manyPages, ...portoPages]);
    const sourceIds = pages => ({
      history_source_ids: pages.map(({ url }) =>
        PlacesUtils.history.hashURL(url)
      ),
    });

    const [first, second, third] = await addCandidateMemories([
      { memory_summary: "Following Benfica transfers" },
      {
        memory_summary: "Reading local news sites",
        source_ids: sourceIds(manyPages),
      },
      {
        memory_summary: "Planning a weekend in Porto",
        source_ids: sourceIds(portoPages),
      },
    ]);

    Assert.deepEqual(
      await runDigestGeneration(() => answerDigestSuggestions({ id: 0 })),
      [],
      "Output that is not an array saves nothing"
    );
    Assert.deepEqual(await DigestManager.getDigests(), [], "Nothing is stored");

    const saved = await runDigestGeneration(() =>
      answerDigestSuggestions([
        {
          id: 2,
          title: " Porto Weekend Events ",
          description: "Keep me updated on events in Porto.",
          domains: [
            "https://www.visitporto.travel/events",
            "porto.example",
            "made-up.example",
            "www.porto.example",
          ],
        },
        { id: 0, title: "", description: "Blank titles are rejected." },
        {
          id: 7,
          title: "Unknown Memory",
          description: "No memory has this id.",
        },
        {
          id: 2,
          title: "Duplicate",
          description: "Only the first result for a duplicated ID counts.",
        },
      ])
    );
    Assert.equal(saved.length, 1, "Only the valid result is saved");
    const [digest] = saved;
    Assert.deepEqual(
      digest.domains,
      ["visitporto.travel", "porto.example"],
      "Keeps normalized domains offered for the memory, deduplicated, in order"
    );
    Assert.equal(digest.memory_id, third.id, "Saved for the memory at its id");
    Assert.equal(digest.status, DIGEST_STATUS.SUGGESTED, "Saved as suggested");
    Assert.equal(digest.title, "Porto Weekend Events", "Title is trimmed");
    Assert.equal(
      digest.description,
      "Keep me updated on events in Porto.",
      "Description is saved"
    );
    Assert.deepEqual(
      digest.schedule,
      DEFAULT_DIGEST_SCHEDULE,
      "The only suggestion is the best, so it gets the default schedule"
    );
    Assert.equal(digest.ai_tab_slug.length, 1, "Saved with one slug");
    Assert.stringMatches(
      digest.ai_tab_slug[0].slug,
      /^porto-weekend-events-\d{8}-\d{6}$/,
      "The suggested slug is the title's slug and the current date and time"
    );
    Assert.strictEqual(
      digest.ai_tab_slug[0].ran_at,
      null,
      "The suggested slug has no page"
    );
    Assert.ok(digest.best_suggestion, "The only suggestion is the best");
    Assert.deepEqual(
      await DigestManager.getDigests(),
      saved,
      "Nothing else is stored"
    );

    // The Porto memory now has a suggestion, so only the first two are sent
    const [capped, missing] = await runDigestGeneration(() =>
      answerDigestSuggestions([
        {
          id: 1,
          title: "Many Sources",
          description: "Picks every domain.",
          domains: manyDomains,
        },
        { id: 0, title: "No Domains", description: "Omits domains." },
      ])
    );
    Assert.equal(capped.memory_id, second.id, "Saved for the second memory");
    Assert.deepEqual(
      capped.domains,
      manyDomains.slice(0, 5),
      "Keeps at most 5 domains, the first ones picked"
    );
    Assert.equal(missing.memory_id, first.id, "Saved for the first memory");
    Assert.deepEqual(missing.domains, [], "Missing domains save as empty");
  });
});

/**
 * Tests generateAndPersistDigestSuggestions replaces suggestions for memories
 * that are no longer candidates only once every new candidate has one
 */
add_task(async function test_generate_digest_suggestions_replaces_stale() {
  await withDigestGeneration(async () => {
    const stale = await DigestManager.createDigest(
      makeDigestPartial({ memory_id: "mem.stale" })
    );
    const enabled = await DigestManager.createDigest(
      makeDigestPartial({ memory_id: "mem.enabled" }),
      { enableNow: true }
    );
    const [kept, first, second] = await addCandidateMemories([
      { memory_summary: "Following Benfica transfers" },
      { memory_summary: "Following FC Porto matches" },
      { memory_summary: "Tracking Lisbon apartment rents" },
    ]);
    await DigestManager.createDigest(makeDigestPartial({ memory_id: kept.id }));
    const suggestedMemoryIds = async () => {
      const { best, other } = await DigestManager.getSuggestedDigests();
      return new Set([...best, ...other].map(({ memory_id }) => memory_id));
    };
    const result = (id, title) => ({ id, title, description: title });

    Assert.deepEqual(
      await runDigestGeneration(async () =>
        (await nextDigestSuggestionRequest()).reject(
          new Error("Non-retryable failure")
        )
      ),
      [],
      "A failed model call saves nothing"
    );
    Assert.deepEqual(
      await suggestedMemoryIds(),
      new Set(["mem.stale", kept.id]),
      "A failed model call keeps the existing suggestions"
    );

    await runDigestGeneration(() =>
      answerDigestSuggestions([result(0, ""), result(1, "")])
    );
    Assert.deepEqual(
      await suggestedMemoryIds(),
      new Set(["mem.stale", kept.id]),
      "Rejecting every result keeps the existing suggestions"
    );

    await runDigestGeneration(() =>
      answerDigestSuggestions([result(0, "Porto"), result(1, "")])
    );
    Assert.deepEqual(
      await suggestedMemoryIds(),
      new Set(["mem.stale", kept.id, first.id]),
      "Rejecting some results adds the rest and keeps the existing suggestions"
    );

    await runDigestGeneration(() =>
      answerDigestSuggestions([result(0, "Lisbon")])
    );
    Assert.deepEqual(
      await suggestedMemoryIds(),
      new Set([kept.id, first.id, second.id]),
      "Once every candidate has a suggestion, stale suggestions are deleted"
    );
    Assert.equal(
      await DigestManager.getDigestById(stale.id),
      null,
      "The stale suggestion is deleted"
    );
    Assert.ok(
      await DigestManager.getDigestById(enabled.id),
      "Enabled digests are never deleted"
    );

    const laterStale = await DigestManager.createDigest(
      makeDigestPartial({ memory_id: "mem.later-stale" })
    );
    Assert.deepEqual(
      await DigestManager.generateAndPersistDigestSuggestions({
        retryDelayMs: 0,
      }),
      [],
      "No request is sent when every candidate has a suggestion"
    );
    Assert.ok(
      await DigestManager.getDigestById(laterStale.id),
      "Suggestions are kept when there are no new candidates"
    );
  });
});

/**
 * Tests generateAndPersistDigestSuggestions saves nothing, without calling the model,
 * when its Remote Settings records are missing
 */
add_task(
  async function test_generate_and_persist_digest_suggestions_without_records() {
    await withDigestGeneration(async () => {
      await addCandidateMemories([
        { memory_summary: "Following FC Porto matches" },
      ]);
      const engineBuilds = openAIEngine._createEngine.callCount;
      const addSpy = sinon.spy(DigestStore, "addDigest");
      const updateSpy = sinon.spy(DigestStore, "updateDigest");
      _setRemoteClientForTesting({ get: async () => [] });
      try {
        Assert.deepEqual(
          await DigestManager.generateAndPersistDigestSuggestions({
            retryDelayMs: 0,
          }),
          [],
          "Returns no suggestions instead of throwing"
        );
        Assert.equal(
          openAIEngine._createEngine.callCount,
          engineBuilds,
          "No model engine is built"
        );
        Assert.ok(addSpy.notCalled, "No digest is added");
        Assert.ok(updateSpy.notCalled, "No digest is updated");
        Assert.deepEqual(await DigestManager.getDigests(), [], "Saves nothing");
      } finally {
        _clearRemoteClientForTesting();
        addSpy.restore();
        updateSpy.restore();
      }
    });
  }
);

/**
 * Tests suggestions with the same title get different suggested slugs, which
 * are free again once generation finishes
 */
add_task(async function test_digest_suggestion_slugs_are_unique() {
  await withDigestGeneration(async () => {
    // addCandidateMemories seeds strengths 2000, 1999, ... in list order, so
    // the first memory is the strongest, and so on
    await addCandidateMemories([
      { memory_summary: "Following Lisbon news" },
      { memory_summary: "Following more Lisbon news" },
    ]);
    const saved = await runDigestGeneration(() =>
      answerDigestSuggestions([
        { id: 0, title: "Lisbon News", description: "Lisbon news." },
        { id: 1, title: "Lisbon News", description: "More Lisbon news." },
      ])
    );
    const [first, second] = saved.map(({ ai_tab_slug }) => ai_tab_slug);
    Assert.stringMatches(
      first[0].slug,
      /^lisbon-news-\d{8}-\d{6}$/,
      "The first suggestion gets the slug of its title and the time"
    );
    Assert.notEqual(
      second[0].slug,
      first[0].slug,
      "The second suggestion gets a different slug"
    );
    Assert.strictEqual(first[0].ran_at, null, "The first slug has no page");
    Assert.strictEqual(second[0].ran_at, null, "The second slug has no page");

    const probe = await AITabStore.reserveSlug(first[0].slug);
    AITabStore.releaseSlug(probe);
    Assert.equal(probe, first[0].slug, "The suggested slugs are not held");
  });
});

/**
 * Tests a result whose slug can't be suggested is not saved
 */
add_task(async function test_digest_suggestion_slug_failure_rejects() {
  await withDigestGeneration(async () => {
    await addCandidateMemories([{ memory_summary: "Following Lisbon news" }]);
    const stub = sinon
      .stub(AITabStore, "reserveSlug")
      .rejects(new Error("database is locked"));
    try {
      Assert.deepEqual(
        await runDigestGeneration(() =>
          answerDigestSuggestions([
            { id: 0, title: "Lisbon News", description: "Lisbon news." },
          ])
        ),
        [],
        "Nothing is saved"
      );
      Assert.deepEqual(await DigestManager.getDigests(), [], "Nothing stored");
    } finally {
      stub.restore();
    }
  });
});

/**
 * Tests generation marks the suggestion for the strongest candidate memory as
 * the best, and moves the mark when strengths change
 */
add_task(async function test_digest_suggestion_best_follows_strength() {
  await withDigestGeneration(async () => {
    stubReportGeneration();
    const [strong, weak] = await addCandidateMemories([
      { memory_summary: "Following FC Porto matches" },
      { memory_summary: "Tracking Lisbon apartment rents" },
    ]);
    const saved = await runDigestGeneration(() =>
      answerDigestSuggestions([
        { id: 1, title: "Lisbon Rents", description: "Lisbon rents." },
        { id: 0, title: "Porto Matches", description: "Porto matches." },
      ])
    );
    const [strongDigest, weakDigest] = [strong, weak].map(memory =>
      saved.find(digest => digest.memory_id === memory.id)
    );
    Assert.ok(strongDigest.best_suggestion, "The strongest memory's is best");
    Assert.ok(!weakDigest.best_suggestion, "The other is not");
    Assert.deepEqual(
      strongDigest.schedule,
      DEFAULT_DIGEST_SCHEDULE,
      "The best gets the default schedule"
    );
    Assert.strictEqual(weakDigest.schedule, null, "The other has no schedule");

    await MemoryStore.updateMemory(weak.id, { strength: strong.strength + 1 });
    Assert.deepEqual(
      await DigestManager.generateAndPersistDigestSuggestions({
        retryDelayMs: 0,
      }),
      [],
      "No request is sent when every candidate has a suggestion"
    );
    const { best, other } = await DigestManager.getSuggestedDigests();
    Assert.deepEqual(
      best.map(({ id }) => id),
      [weakDigest.id],
      "The mark moves to the now strongest memory's suggestion"
    );
    Assert.deepEqual(
      other.map(({ id }) => id),
      [strongDigest.id],
      "The previous best is unmarked"
    );
    Assert.deepEqual(
      best[0].schedule,
      DEFAULT_DIGEST_SCHEDULE,
      "The new best gets the default schedule"
    );
    Assert.strictEqual(
      other[0].schedule,
      null,
      "The previous best loses its schedule"
    );
  });
});

/**
 * Seeds the best of two suggestions, with a pregenerated report page, and the
 * other with only its suggested slug.
 *
 * @returns {Promise<object>} The memories, digests, and report page.
 */
async function seedBestSuggestionWithReport() {
  const [strong, weak] = await addCandidateMemories([
    { memory_summary: "Following FC Porto matches" },
    { memory_summary: "Tracking Lisbon apartment rents" },
  ]);
  const page = await AITabStore.create({
    convId: "lisbon-rents-chat",
    toolConvId: "lisbon-rents-tool",
    slug: "lisbon-rents-20261215-090000",
    title: "Lisbon Rents",
  });
  const previousBest = await DigestStore.addDigest(
    makeDigestPartial({
      memory_id: weak.id,
      best_suggestion: true, // Seed this one as the best, which is cleared when _markBestDigestSuggestion is run
      ai_tab_slug: [{ slug: page.slug, ran_at: 1000 }],
      last_run_time: 1000,
    })
  );
  const nextBest = await DigestStore.addDigest(
    makeDigestPartial({
      memory_id: strong.id,
      schedule: null,
      ai_tab_slug: [{ slug: "porto-matches-20261215-090000", ran_at: null }],
    })
  );
  return { memories: [strong, weak], previousBest, nextBest, page };
}

/**
 * Tests a suggestion that loses the best mark has its pregenerated report
 * deleted and goes back to never having run
 */
add_task(async function test_mark_best_digest_suggestion_resets_previous() {
  await withDigestGeneration(async () => {
    const { memories, previousBest, nextBest, page } =
      await seedBestSuggestionWithReport();

    const best = await DigestManager._markBestDigestSuggestion(memories);
    Assert.equal(best.id, nextBest.id, "Returns the new best");
    Assert.ok(best.best_suggestion, "The returned best is marked");
    Assert.deepEqual(
      best.schedule,
      DEFAULT_DIGEST_SCHEDULE,
      "The returned best has the default schedule"
    );

    const demoted = await DigestManager.getDigestById(previousBest.id);
    Assert.ok(!demoted.best_suggestion, "The previous best is unmarked");
    Assert.strictEqual(demoted.schedule, null, "It loses its schedule");
    Assert.deepEqual(
      demoted.ai_tab_slug,
      [{ slug: page.slug, ran_at: null }],
      "Its report's slug becomes its suggested slug again"
    );
    Assert.strictEqual(demoted.last_run_time, null, "Its last run is cleared");
    Assert.strictEqual(
      await AITabStore.getBySlug(page.slug),
      null,
      "Its report page is deleted"
    );

    Assert.strictEqual(
      await DigestManager._markBestDigestSuggestion([]),
      null,
      "Returns null when no suggestion backs a candidate memory"
    );
  });
});

/**
 * Tests a suggestion that loses the best mark keeps its report when the page
 * can't be deleted, without failing the run
 */
add_task(
  async function test_mark_best_digest_suggestion_keeps_undeleted_report() {
    await withDigestGeneration(async () => {
      const { memories, previousBest, nextBest, page } =
        await seedBestSuggestionWithReport();
      const stub = sinon
        .stub(AITabStore, "deleteBySlug")
        .rejects(new Error("database is locked"));
      let best;
      try {
        best = await DigestManager._markBestDigestSuggestion(memories);
      } finally {
        stub.restore();
      }
      Assert.equal(best.id, nextBest.id, "The new best is still marked");

      const demoted = await DigestManager.getDigestById(previousBest.id);
      Assert.ok(!demoted.best_suggestion, "The previous best is unmarked");
      Assert.strictEqual(demoted.schedule, null, "It loses its schedule");
      Assert.deepEqual(
        demoted.ai_tab_slug,
        previousBest.ai_tab_slug,
        "It keeps its report when it can't be deleted, so a later delete can find it"
      );
      Assert.equal(demoted.last_run_time, 1000, "It keeps its last run");

      await AITabStore.deleteBySlug(page.slug);
    });
  }
);

/**
 * Tests pregenerating a best suggestion's report generates the new one as a
 * first run, then deletes the report an earlier run pregenerated
 */
add_task(async function test_pregenerate_best_digest_report_replaces_report() {
  await withDigestGeneration(async () => {
    const { previousBest: best, page } = await seedBestSuggestionWithReport();
    const newPage = { slug: "lisbon-rents-20261216-090000" };
    const results = [
      { title: "Rents", url: "https://news.example.com/", snippet: "Rents." },
    ];

    // Only the search and the page generation are stubbed, so the real
    // generateDigestReport saves the report on the digest
    gFetchDigestContent.resolves(results);
    // Stub captures the original page and returns the new prepared one
    let earlierPageAtGeneration;
    gCreateDigestReportAITab.callsFake(async () => {
      earlierPageAtGeneration = await AITabStore.getBySlug(page.slug);
      return newPage;
    });

    const before = Date.now();
    Assert.strictEqual(
      await DigestManager._pregenerateBestDigestReport(best),
      newPage,
      "Returns the new report's page"
    );
    Assert.ok(
      earlierPageAtGeneration,
      "The earlier report's page still exists while the new one is generated"
    );
    Assert.strictEqual(
      await AITabStore.getBySlug(page.slug),
      null,
      "The earlier report's page is deleted once the new one is saved"
    );

    Assert.ok(gCreateDigestReportAITab.calledOnce, "One report is generated");
    const [digestAtGeneration, resultsAtGeneration] =
      gCreateDigestReportAITab.firstCall.args;
    Assert.strictEqual(
      digestAtGeneration.last_run_time,
      null,
      "The report is generated as a first run"
    );
    Assert.deepEqual(
      resultsAtGeneration,
      results,
      "The report is generated from the search results"
    );

    const updated = await DigestManager.getDigestById(best.id);
    Assert.greaterOrEqual(
      updated.last_run_time,
      before,
      "last_run_time is from this run"
    );
    Assert.deepEqual(
      updated.ai_tab_slug,
      [{ slug: newPage.slug, ran_at: updated.last_run_time }],
      "The new page replaces the earlier one, ran at its last_run_time"
    );
    Assert.ok(!updated.unread, "The suggestion is not marked unread");
    Assert.strictEqual(
      updated.next_run_time,
      null,
      "The suggestion is not scheduled"
    );

    gFetchDigestContent.resetHistory();
    Assert.strictEqual(
      await DigestManager._pregenerateBestDigestReport(null),
      null,
      "Returns null without a best suggestion"
    );
    Assert.ok(
      gFetchDigestContent.notCalled,
      "Nothing is searched without a best"
    );
  });
});

/**
 * Tests pregenerating a best suggestion's report keeps the earlier report when
 * the search fails, and keeps its undeletable page tracked after a new report
 * is saved
 */
add_task(async function test_pregenerate_best_digest_report_failures() {
  await withDigestGeneration(async () => {
    const { previousBest: best, page } = await seedBestSuggestionWithReport();
    const search = gFetchDigestContent.rejects(new Error("Search unavailable"));

    Assert.strictEqual(
      await DigestManager._pregenerateBestDigestReport(best),
      null,
      "Returns null when the search fails"
    );
    Assert.ok(search.calledOnce, "A search was attempted");
    const kept = await DigestManager.getDigestById(best.id);
    Assert.deepEqual(
      kept.ai_tab_slug,
      best.ai_tab_slug,
      "The best keeps its earlier report"
    );
    Assert.equal(kept.last_run_time, 1000, "The best keeps its last run");
    Assert.ok(
      await AITabStore.getBySlug(page.slug),
      "The earlier report's page is kept"
    );

    const newPage = { slug: "lisbon-rents-20261216-090000" };
    gFetchDigestContent.resolves([
      { title: "Rents", url: "https://news.example.com/", snippet: "Rents." },
    ]);
    gCreateDigestReportAITab.resolves(newPage);
    const deleteBySlug = sinon
      .stub(AITabStore, "deleteBySlug")
      .rejects(new Error("database is locked"));
    try {
      Assert.strictEqual(
        await DigestManager._pregenerateBestDigestReport(best),
        newPage,
        "Returns the new page when the earlier report can't be deleted"
      );
    } finally {
      deleteBySlug.restore();
    }
    const updated = await DigestManager.getDigestById(best.id);
    Assert.deepEqual(
      updated.ai_tab_slug,
      [
        { slug: page.slug, ran_at: 1000 },
        { slug: newPage.slug, ran_at: updated.last_run_time },
      ],
      "The undeleted page stays tracked so a later delete can find it"
    );

    await AITabStore.deleteBySlug(page.slug);
  });
});

/**
 * Tests each suggestion run pregenerates a report for its best suggestion
 * only. A run without new candidates keeps a report under a day old and
 * regenerates an older one as a first run
 */
add_task(async function test_generate_digest_suggestions_pregenerates_report() {
  await withDigestGeneration(async () => {
    const [strong, weak] = await addCandidateMemories([
      { memory_summary: "Following FC Porto matches" },
      { memory_summary: "Tracking Lisbon apartment rents" },
    ]);
    gFetchDigestContent.resolves([
      { title: "Porto", url: "https://news.example.com/", snippet: "Porto." },
    ]);
    let reportCount = 0;
    gCreateDigestReportAITab.callsFake(async digest => ({
      slug: `${digest.ai_tab_slug[0].slug}${reportCount++ ? "-new" : ""}`,
    }));

    const saved = await runDigestGeneration(() =>
      answerDigestSuggestions([
        { id: 0, title: "Porto Matches", description: "Porto matches." },
        { id: 1, title: "Lisbon Rents", description: "Lisbon rents." },
      ])
    );
    const [best, other] = [strong, weak].map(memory =>
      saved.find(digest => digest.memory_id === memory.id)
    );
    Assert.ok(
      gCreateDigestReportAITab.calledOnce,
      "Only one report is generated"
    );
    Assert.equal(
      gCreateDigestReportAITab.firstCall.args[0].id,
      best.id,
      "The report is generated for the best suggestion"
    );
    Assert.equal(best.ai_tab_slug.length, 1, "The best has one slug");
    Assert.equal(
      best.ai_tab_slug[0].ran_at,
      best.last_run_time,
      "The returned best carries its pregenerated report"
    );
    Assert.notStrictEqual(best.last_run_time, null, "The best has run");
    Assert.strictEqual(
      other.ai_tab_slug[0].ran_at,
      null,
      "The other suggestion has no report"
    );
    Assert.strictEqual(other.last_run_time, null, "The other has not run");

    Assert.deepEqual(
      await DigestManager.generateAndPersistDigestSuggestions({
        retryDelayMs: 0,
      }),
      [],
      "No request is sent when every candidate has a suggestion"
    );
    Assert.ok(
      gCreateDigestReportAITab.calledOnce,
      "The best's report is under a day old, so it is kept"
    );

    const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000;
    await DigestStore.updateDigest(best.id, {
      last_run_time: twoDaysAgo,
      ai_tab_slug: [{ slug: best.ai_tab_slug[0].slug, ran_at: twoDaysAgo }],
    });
    await DigestManager.generateAndPersistDigestSuggestions({
      retryDelayMs: 0,
    });
    Assert.ok(
      gCreateDigestReportAITab.calledTwice,
      "The best's report is generated again once it is over a day old"
    );
    const regenerated = gCreateDigestReportAITab.secondCall.args[0];
    Assert.equal(regenerated.id, best.id, "It is the same best suggestion");
    Assert.strictEqual(
      regenerated.last_run_time,
      null,
      "It is regenerated as a first run"
    );
    const updated = await DigestManager.getDigestById(best.id);
    Assert.deepEqual(
      updated.ai_tab_slug,
      [
        {
          slug: `${best.ai_tab_slug[0].slug}-new`,
          ran_at: updated.last_run_time,
        },
      ],
      "The regenerated report replaces the earlier one"
    );
  });
});

/**
 * Tests a failed suggestion model call pregenerates no report, and a failed
 * report or stale suggestion delete doesn't fail the suggestion run
 */
add_task(async function test_generate_digest_suggestions_report_failures() {
  await withDigestGeneration(async () => {
    await addCandidateMemories([{ memory_summary: "Following Lisbon news" }]);
    Assert.deepEqual(
      await runDigestGeneration(async () =>
        (await nextDigestSuggestionRequest()).reject(
          new Error("Non-retryable failure")
        )
      ),
      [],
      "A failed model call saves nothing"
    );
    Assert.ok(gFetchDigestContent.notCalled, "No report is searched for");

    const stalePage = await AITabStore.create({
      convId: "stale-chat",
      toolConvId: "stale-tool",
      slug: "stale-20261215-090000",
      title: "Stale",
    });
    const stale = await DigestStore.addDigest(
      makeDigestPartial({
        memory_id: "mem.stale",
        ai_tab_slug: [{ slug: stalePage.slug, ran_at: 1000 }],
        last_run_time: 1000,
      })
    );
    gFetchDigestContent.rejects(new Error("Search unavailable"));
    const deleteStub = sinon
      .stub(AITabStore, "deleteBySlug")
      .rejects(new Error("database is locked"));
    let saved;
    try {
      saved = await runDigestGeneration(() =>
        answerDigestSuggestions([
          { id: 0, title: "Lisbon News", description: "Lisbon news." },
        ])
      );
    } finally {
      deleteStub.restore();
    }
    Assert.equal(saved.length, 1, "The suggestion is still saved");
    Assert.ok(saved[0].best_suggestion, "It is still marked the best");
    Assert.ok(gFetchDigestContent.calledOnce, "A report was attempted");
    Assert.strictEqual(
      saved[0].ai_tab_slug[0].ran_at,
      null,
      "It has no report after the failed search"
    );
    Assert.ok(
      await DigestManager.getDigestById(stale.id),
      "A stale suggestion whose page can't be deleted is kept"
    );

    await AITabStore.deleteBySlug(stalePage.slug);
  });
});

/**
 * Tests a long title's suggested slug is shortened so it keeps the time and
 * passes through AITab.slugify unchanged
 */
add_task(async function test_digest_suggestion_slug_long_title() {
  await withDigestGeneration(async () => {
    await addCandidateMemories([{ memory_summary: "Following Lisbon news" }]);
    const title =
      "Everything happening in Lisbon this week across food music and art";
    const [digest] = await runDigestGeneration(() =>
      answerDigestSuggestions([{ id: 0, title, description: "Lisbon." }])
    );
    const { slug } = digest.ai_tab_slug[0];
    Assert.lessOrEqual(slug.length, 60, "The slug fits 60 characters");
    Assert.stringMatches(
      slug,
      /^everything-happening-in-lisbon[a-z0-9-]*[a-z0-9]-\d{8}-\d{6}$/,
      "The title part is shortened, without a trailing hyphen, before the time"
    );
    Assert.equal(AITab.slugify(slug), slug, "slugify leaves the slug as is");
  });
});
