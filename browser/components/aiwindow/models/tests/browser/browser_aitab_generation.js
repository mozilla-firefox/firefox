/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// End-to-end page generation with only the LLM mocked: the chat model calls the
// generate_page tool through Chat.fetchWithHistory, and the source pages are
// served over HTTP and read through the real GetPageContent, so this covers
// tool dispatch, extraction, prompt assembly, page validation, metadata
// derivation and storage.

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  AITabStore:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs",
  AITabValidation:
    "moz-src:///browser/components/aiwindow/models/aitab/AITabValidation.sys.mjs",
  Chat: "moz-src:///browser/components/aiwindow/models/Chat.sys.mjs",
  ConversationStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ConversationStore.sys.mjs",
  createAITab:
    "moz-src:///browser/components/aiwindow/models/tools/GeneratePageTool.sys.mjs",
  MLTestUtils: "resource://testing-common/MLTestUtils.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  PURPOSES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  MockEngineManager: "resource://testing-common/AIWindowTestUtils.sys.mjs",
  AIStorage: "moz-src:///toolkit/components/ai/AIStorage.sys.mjs",
  NetUtil: "resource://gre/modules/NetUtil.sys.mjs",
  newChatConversation: "resource://testing-common/AIWindowTestUtils.sys.mjs",
  newConversation: "resource://testing-common/AIWindowTestUtils.sys.mjs",
  PlacesTestUtils: "resource://testing-common/PlacesTestUtils.sys.mjs",
  GeneratePageTool:
    "moz-src:///browser/components/aiwindow/models/tools/GeneratePageTool.sys.mjs",
  getLocalIsoTime:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  expandUrlTokens:
    "moz-src:///browser/components/aiwindow/ui/modules/UrlTokenizer.sys.mjs",
  UrlTokenizer:
    "moz-src:///browser/components/aiwindow/ui/modules/UrlTokenizer.sys.mjs",
  AITAB_PAGE_TYPES:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs",
  loadPrompt:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
});

add_setup(async function () {
  // Raise AITab's log verbosity for the duration of this file so a failing run
  // surfaces the module's debug/error output. Reverted automatically at teardown.
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.conversation.logLevel", "Debug"],
      ["browser.smartwindow.aitab.enabled", true],
    ],
  });
});

// What the mocked model returns. Schema coverage is browser_aitab_validation.js'
// job, so this is the smallest surface the packaged catalog accepts: a root
// Page, a Header (for the title), and one TextBlock.
const GENERATED_SURFACE = Object.freeze({
  components: [
    { id: "root", component: "Page", header: "hdr", children: ["lead"] },
    { id: "hdr", component: "Header", title: "Hotels in Lisbon" },
    {
      id: "lead",
      component: "TextBlock",
      lead: "Budget Central Hostel is $72 / night.",
    },
  ],
  dataModel: {},
});

// Serve a page for generation to read. The URL is not open in a tab, so
// GetPageContent extracts it headlessly — the real path, no stubbing. cleanup()
// resolves once the page has been served, so only call this when the test
// actually reads the URL.
function servePage() {
  const { html } = lazy.MLTestUtils.serveHTML();
  return html`
    <article>
      <h1>Hotels in Lisbon</h1>
      <p>Budget Central Hostel is $72 / night in Lisbon.</p>
      <p>It is a short walk from the Baixa district and has free breakfast.</p>
    </article>
  `;
}

/**
 * Have the chat model call generate_page. Answer the generation request before
 * awaiting the tool's result.
 *
 * @param {MockEngineManager} mockEngine
 * @param {ChatConversation} conversation
 * @param {object} toolParams - The generate_page arguments.
 */
function generatePage(mockEngine, conversation, toolParams) {
  return callTool(mockEngine, conversation, {
    toolName: lazy.GeneratePageTool.name,
    toolParams,
  });
}

/**
 * The page a successful generate_page call stored.
 *
 * @param {{body: object|string}} result - What `generatePage()` resolved with.
 */
async function storedPage({ body }) {
  Assert.ok(body.page, `generation should succeed: ${JSON.stringify(body)}`);
  return lazy.AITabStore.getBySlug(body.page.slug);
}

/**
 * The token generateAITab gives `url` when it is the first URL in the prompt
 * with its host and path.
 *
 * @param {string} url
 * @returns {string}
 */
function urlToken(url) {
  return new lazy.UrlTokenizer().formatToken(url);
}

add_task(async function test_generateAITab_requires_urls() {
  // No URLs: rejected before any model call, so no engine is needed.
  const result = await lazy.AITab.generateAITab(
    { urlList: [] },
    lazy.newConversation()
  );
  Assert.ok(result.error, "an empty urlList is reported as an error");
});

add_task(async function test_generateAITab_honors_aborted_signal() {
  // Cancellation is checked before the extraction, so the URL is never read and
  // no page needs serving. No model call either, so no engine is needed.
  const result = await lazy.AITab.generateAITab(
    {
      urlList: ["https://example.com/lisbon-hotels"],
      signal: AbortSignal.abort(),
    },
    lazy.newConversation()
  );
  Assert.ok(result.error, "an aborted signal cancels generation");
  Assert.ok(!result.surface, "no surface is returned when canceled");
});

add_task(async function test_createAITab_does_not_save_canceled_page() {
  const mockEngine = new lazy.MockEngineManager();
  const controller = new AbortController();
  const conversation = lazy.newConversation();

  try {
    const resultPromise = lazy.createAITab(
      { raw_content: "Hotels in Lisbon", focus: "Make a hotel comparison" },
      conversation,
      controller.signal
    );
    await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });

    controller.abort();
    const result = await resultPromise;

    Assert.ok(
      !result.success,
      "A canceled generation process does not create an AITab"
    );
    Assert.ok(
      result.toolResult.includes("canceled"),
      "The result reports cancellation of the generation process"
    );
    Assert.deepEqual(
      await lazy.AITabStore.getAITabPagesByConvId(conversation.id),
      [],
      "The canceled AITab is not saved"
    );
  } finally {
    await mockEngine.cleanupMocks();
  }
});

add_task(async function test_generateAITab_success() {
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [GEN_URL],
      focus: "hotels in Lisbon",
    });
    // AITAB generation runs on the chat engine purpose (selectFeatureConfig
    // remaps the aitab purpose to chat), so respond there with a valid config.
    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    const serializedRequest = JSON.stringify(request.args);
    Assert.ok(
      serializedRequest.includes("Budget Central Hostel is $72 / night"),
      "the extracted page content reaches the model prompt"
    );
    Assert.ok(
      serializedRequest.includes("hotels in Lisbon"),
      "the requested focus reaches the model prompt"
    );
    respond(JSON.stringify(GENERATED_SURFACE));

    const page = await storedPage(await call);
    const { metadata, surface } = page.components;
    Assert.deepEqual(
      surface,
      GENERATED_SURFACE,
      "the validated surface is stored unchanged"
    );
    Assert.equal(
      metadata.title,
      "Hotels in Lisbon",
      "metadata title comes from the Header component"
    );
    Assert.equal(
      metadata.id,
      "hotels-in-lisbon",
      "metadata id is the slugified title"
    );
    Assert.equal(metadata.howCreated, "chat", "howCreated is chat");
    Assert.deepEqual(
      page.context.urlsUsed.map(u => u.url),
      [GEN_URL],
      "the requested URL is recorded in the generation context"
    );
    Assert.ok(
      page.context.urlsUsed[0].extractedText.includes("Budget Central Hostel"),
      "the extracted page text is recorded in the generation context"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_renders_environment_placeholders() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "browser.smartwindow.customPrompts",
        JSON.stringify({
          [lazy.MODEL_FEATURES.AITAB]:
            "Write the page in {locale} for {timezone} on {todayDate}.\n{pageContent}",
        }),
      ],
    ],
  });
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [GEN_URL],
    });
    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const todayDate = lazy.getLocalIsoTime().split("T")[0];
    const expected = `Write the page in ${Services.locale.appLocale} for ${timezone} on ${todayDate}.`;
    for (const role of ["system", "user"]) {
      const content = request.args.find(m => m.role === role)?.content ?? "";
      Assert.ok(
        content.includes(expected),
        `the ${role} prompt has the locale, timezone and date substituted`
      );
      Assert.ok(
        !/\{(locale|timezone|todayDate)\}/.test(content),
        `no environment placeholder is left in the ${role} prompt`
      );
    }
    respond(JSON.stringify(GENERATED_SURFACE));
    await storedPage(await call);
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
    await SpecialPowers.popPrefEnv();
  }
});

const CHECKLIST_PROMPT =
  "Base rules.\n{#checklists}Checklist rules.\n{/checklists}{pageContent}";

/**
 * Generates a page with a custom prompt and returns the system prompt the
 * model was sent.
 *
 * @param {object} [catalog] - Catalog to use in place of the packaged one.
 * @returns {Promise<string>}
 */
async function systemPromptSent(catalog) {
  const prefs = [
    [
      "browser.smartwindow.customPrompts",
      JSON.stringify({ [lazy.MODEL_FEATURES.AITAB]: CHECKLIST_PROMPT }),
    ],
  ];
  if (catalog) {
    prefs.push([
      "browser.smartwindow.aitab.components",
      JSON.stringify(catalog),
    ]);
  }
  await SpecialPowers.pushPrefEnv({ set: prefs });
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [GEN_URL],
    });
    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    respond(JSON.stringify(GENERATED_SURFACE));
    await storedPage(await call);
    return request.args.find(m => m.role === "system").content;
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await lazy.AITabStore.destroyDatabase();
    await SpecialPowers.popPrefEnv();
  }
}

add_task(async function test_generateAITab_prompt_has_checklist_guidance() {
  const system = await systemPromptSent();

  Assert.ok(
    system.includes("Checklist rules."),
    "a catalog with checklist lists brings the checklist section into the prompt"
  );
  Assert.ok(
    !system.includes("{#checklists}"),
    "no section tag is left in the prompt"
  );
});

add_task(
  async function test_generateAITab_prompt_omits_checklist_guidance_without_the_property() {
    const { env } = await lazy.AITabValidation.loadAssets();
    const catalog = structuredClone(env.catalog);
    delete catalog.components.List.properties.checklist;

    const system = await systemPromptSent(catalog);

    Assert.ok(
      system.includes("Base rules."),
      "the rest of the prompt is unchanged"
    );
    Assert.ok(
      !system.includes("Checklist rules."),
      "a catalog without checklist leaves the checklist section out"
    );
  }
);

add_task(async function test_generateAITab_telemetry_success() {
  Services.fog.testResetFOG();
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  try {
    const conversation = await lazy.newChatConversation();
    // Set when the chat was opened from the tab group menu.
    conversation.aitabSource = "tab_group";
    const call = generatePage(mockEngine, conversation, {
      url_list: [GEN_URL],
      raw_content: "some notes",
    });
    const response = JSON.stringify(GENERATED_SURFACE);
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response,
    });
    await storedPage(await call);

    const [initiate] = Glean.smartWindow.aitabCreateInitiate.testGetValue();
    Assert.deepEqual(
      initiate.extra,
      {
        num_tabs: "1",
        how_initiated: "tab_group",
        raw_content_len: "10",
        num_tabs_total_attempted: "1",
      },
      "aitab_create_initiate describes the request"
    );

    const [complete] = Glean.smartWindow.aitabCreateComplete.testGetValue();
    Assert.equal(
      complete.extra.how_initiated,
      "tab_group",
      "aitab_create_complete says how it was requested too"
    );
    Assert.equal(complete.extra.is_success, "true", "is_success is true");
    Assert.ok(!("error" in complete.extra), "no error on success");
    Assert.deepEqual(
      JSON.parse(complete.extra.components_used),
      ["Page", "Header", "TextBlock"],
      "components are listed in render order"
    );
    Assert.equal(
      complete.extra.components_converted,
      "[]",
      "no conversions when every block renders as sent"
    );
    Assert.greater(
      Number(complete.extra.num_chars_read),
      "some notes".length,
      "num_chars_read counts the page and raw content"
    );
    Assert.equal(
      complete.extra.num_chars_out,
      String(response.length),
      "num_chars_out is the model output length"
    );
    Assert.ok("seconds_elapsed" in complete.extra, "seconds_elapsed is set");
    Assert.equal(
      Glean.smartWindow.aitabEditComplete.testGetValue(),
      null,
      "a new page is not reported as an edit"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_telemetry_failure() {
  Services.fog.testResetFOG();
  await lazy.AITab.generateAITab({ urlList: [] }, lazy.newConversation());

  const [initiate] = Glean.smartWindow.aitabCreateInitiate.testGetValue();
  Assert.equal(initiate.extra.how_initiated, "chat", "defaults to chat");
  const [complete] = Glean.smartWindow.aitabCreateComplete.testGetValue();
  Assert.equal(complete.extra.is_success, "false", "is_success is false");
  Assert.equal(complete.extra.error, "no_content", "the error code is set");
  Assert.equal(
    complete.extra.components_used,
    "[]",
    "no components on failure"
  );
  Assert.equal(
    complete.extra.components_converted,
    "[]",
    "no conversions on failure"
  );
});

add_task(async function test_generateAITab_telemetry_conversions() {
  Services.fog.testResetFOG();
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  try {
    const conversation = await lazy.newChatConversation();
    const call = generatePage(mockEngine, conversation, {
      url_list: [GEN_URL],
    });
    // A Highlights block with one statement renders as a TextBlock.
    const surface = structuredClone(GENERATED_SURFACE);
    surface.components[0].children.push("verdict");
    surface.components.push({
      id: "verdict",
      component: "Highlights",
      title: "Verdict",
      items: [
        {
          title: "Budget Central Hostel is the pick.",
          body: "It is $72 / night and has free breakfast.",
        },
      ],
    });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify(surface),
    });
    await storedPage(await call);

    const [complete] = Glean.smartWindow.aitabCreateComplete.testGetValue();
    Assert.deepEqual(
      JSON.parse(complete.extra.components_used),
      ["Page", "Header", "TextBlock", "Highlights"],
      "components_used lists the types that the model sent"
    );
    Assert.deepEqual(
      JSON.parse(complete.extra.components_converted),
      ["Highlights>TextBlock"],
      "components_converted lists the block that renders as another type"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_includes_page_image() {
  // A page's cached preview image (og:image in Places) should reach the model
  // prompt as an `Image:` line and be recorded on its urlsUsed entry.
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  const IMAGE_URL = "https://example.com/lisbon-hero.jpg";
  // Seed the preview image in Places for the page that generation will read.
  await lazy.PlacesTestUtils.addVisits(GEN_URL);
  await PlacesUtils.history.update({
    url: GEN_URL,
    previewImageURL: IMAGE_URL,
  });
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [GEN_URL],
      focus: "hotels in Lisbon",
    });
    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    const serializedRequest = JSON.stringify(request.args);
    Assert.ok(
      serializedRequest.includes(
        "Image: §url_token: EXAMPLE_COM_LISBON_HERO_JPG_1§"
      ),
      "the page's preview image URL reaches the model prompt as a token"
    );
    Assert.ok(
      !serializedRequest.includes(IMAGE_URL),
      "the raw preview image URL does not reach the model prompt"
    );
    respond(JSON.stringify(GENERATED_SURFACE));

    const page = await storedPage(await call);
    Assert.equal(
      page.context.urlsUsed[0].imageUrl,
      IMAGE_URL,
      "the preview image URL is recorded on the urlsUsed entry"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
    await PlacesUtils.history.clear();
  }
});

add_task(async function test_generateAITab_omits_image_for_denied_url() {
  // Threat model: a prompt injection could ask AITab to build a page from an
  // attacker-chosen URL. When the conversation holds both untrusted input and
  // private data, get_page_content refuses to fetch unmentioned, non-SERP URLs
  // headlessly to block that exfiltration channel. This test asserts the image
  // path honors the same refusal — the denied URL's cached og:image must reach
  // neither the model prompt nor the urlsUsed metadata — so it cannot become a
  // side channel around the existing block.
  const mockEngine = new lazy.MockEngineManager();
  const DENIED_URL = "https://example.com/denied-private-untrusted-page";
  const IMAGE_URL = "https://example.com/denied-hero.jpg";
  await lazy.PlacesTestUtils.addVisits(DENIED_URL);
  await PlacesUtils.history.update({
    url: DENIED_URL,
    previewImageURL: IMAGE_URL,
  });
  // A second, readable URL: generation stops before the model when nothing at
  // all can be read, and the denied URL alone would trip that. The SERP ledger
  // exempts this one, so the read is partial rather than empty.
  const { url: ALLOWED_URL, cleanup: stopServing } = servePage();
  try {
    const conversation = await lazy.newChatConversation();
    // Mark the conversation as holding private data and untrusted input;
    // commit() makes the staged flags visible to the security getters.
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();
    conversation.addSerpUrlsForAnonymousFetch([ALLOWED_URL]);
    const call = generatePage(mockEngine, conversation, {
      url_list: [DENIED_URL, ALLOWED_URL],
    });
    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    const serializedRequest = JSON.stringify(request.args);
    Assert.ok(
      serializedRequest.includes("Access is not allowed"),
      "the denied URL surfaces the refusal message, not page content"
    );
    Assert.ok(
      !serializedRequest.includes(IMAGE_URL) &&
        !serializedRequest.includes("EXAMPLE_COM_DENIED_HERO_JPG"),
      "the denied URL's preview image does not reach the model prompt"
    );
    respond(JSON.stringify(GENERATED_SURFACE));

    const page = await storedPage(await call);
    Assert.equal(
      page.context.urlsUsed[0].imageUrl,
      null,
      "no preview image URL is recorded for a denied URL"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
    await PlacesUtils.history.clear();
  }
});

// A decodable favicon payload for Places (setFaviconForPage rejects data it
// cannot decode as an image).
const FAVICON_DATA_URL =
  "data:image/svg+xml;base64," +
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#424e5a"/></svg>`
  );

add_task(async function test_generateAITab_hydrates_link_favicons() {
  // Covers the `items` shapes hydration must handle: a literal array
  // (Header.references), an absolute data-model binding (SourceLinks), and a
  // relative binding (left alone — validation does not check those). Also
  // covers that model-supplied favicons are replaced or stripped, never kept.
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  const FAVICON_URL = "https://example.com/favicon.ico";
  const NO_FAVICON_URL = "https://example.org/never-visited";
  const MODEL_FAVICON = "https://model.example/injected.ico";
  await lazy.PlacesTestUtils.addVisits(GEN_URL);
  await lazy.PlacesTestUtils.setFaviconForPage(
    GEN_URL,
    FAVICON_URL,
    FAVICON_DATA_URL
  );
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [GEN_URL],
      focus: `hotels in Lisbon, see ${NO_FAVICON_URL}`,
    });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify({
        components: [
          {
            id: "root",
            component: "Page",
            header: "hdr",
            children: ["lead", "links", "more"],
          },
          {
            id: "hdr",
            component: "Header",
            title: "Hotels in Lisbon",
            references: {
              items: [
                {
                  href: urlToken(GEN_URL),
                  title: "Hotels",
                  favicon: MODEL_FAVICON,
                },
                {
                  href: urlToken(NO_FAVICON_URL),
                  title: "Unvisited",
                  favicon: MODEL_FAVICON,
                },
              ],
            },
          },
          {
            id: "lead",
            component: "TextBlock",
            lead: "Budget Central Hostel is $72 / night.",
          },
          {
            id: "links",
            component: "SourceLinks",
            items: { path: "/sources" },
          },
          {
            id: "more",
            component: "SourceLinks",
            items: { path: "more" },
          },
        ],
        dataModel: {
          sources: [{ href: urlToken(GEN_URL), title: "Hotels" }],
          more: [{ href: urlToken(GEN_URL), title: "More" }],
        },
      }),
    });

    const { surface } = (await storedPage(await call)).components;
    const header = surface.components.find(c => c.component === "Header");
    Assert.equal(
      header.references.items[0].favicon,
      `page-icon:${GEN_URL}`,
      "a literal SourceLink item gets its stored favicon URL, replacing the model's"
    );
    Assert.ok(
      !("favicon" in header.references.items[1]),
      "a model-supplied favicon is stripped when Places has none stored"
    );
    Assert.equal(
      surface.dataModel.sources[0].favicon,
      `page-icon:${GEN_URL}`,
      "an absolutely-bound SourceLink item gets its stored favicon URL"
    );
    Assert.ok(
      !("favicon" in surface.dataModel.more[0]),
      "a relatively-bound array is not resolved, so its items are not touched"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
    await PlacesUtils.history.clear();
  }
});

add_task(async function test_generateAITab_hydrates_favicon_for_denied_url() {
  // Unlike the og:image path above, favicon hydration is not subject to the
  // conversation's access-control decision: Places only has favicons for
  // sites the user has visited, so they already count as seen. A visited
  // page's favicon hydrates (replacing the model's value) even when the
  // conversation refuses to read the page itself.
  const mockEngine = new lazy.MockEngineManager();
  const DENIED_URL = "https://example.com/denied-sourcelink-page";
  const FAVICON_URL = "https://example.com/denied-favicon.ico";
  await lazy.PlacesTestUtils.addVisits(DENIED_URL);
  await lazy.PlacesTestUtils.setFaviconForPage(
    DENIED_URL,
    FAVICON_URL,
    FAVICON_DATA_URL
  );
  // See the og:image test: a readable companion URL so the read is partial
  // rather than empty, which would stop generation before the model.
  const { url: ALLOWED_URL, cleanup: stopServing } = servePage();
  try {
    const conversation = await lazy.newChatConversation();
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();
    conversation.addSerpUrlsForAnonymousFetch([ALLOWED_URL]);
    // A refused URL may only be linked when the chat has seen it, as it would
    // have from history search.
    conversation.addSeenUrls([DENIED_URL]);
    const call = generatePage(mockEngine, conversation, {
      url_list: [DENIED_URL, ALLOWED_URL],
    });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify({
        components: [
          {
            id: "root",
            component: "Page",
            header: "hdr",
            children: ["lead", "links"],
          },
          { id: "hdr", component: "Header", title: "Hotels in Lisbon" },
          {
            id: "lead",
            component: "TextBlock",
            lead: "Budget Central Hostel is $72 / night.",
          },
          {
            id: "links",
            component: "SourceLinks",
            items: [
              {
                href: urlToken(DENIED_URL),
                favicon: "https://model.example/injected.ico",
              },
            ],
          },
        ],
        dataModel: {},
      }),
    });

    const { surface } = (await storedPage(await call)).components;
    const links = surface.components.find(c => c.component === "SourceLinks");
    Assert.equal(
      links.items[0].favicon,
      `page-icon:${DENIED_URL}`,
      "the visited page's stored favicon hydrates despite the content refusal"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
    await PlacesUtils.history.clear();
  }
});

// A structurally valid JSON object that does not match the catalog: a root Page
// that refers to an unknown component type.
const INVALID_SURFACE = Object.freeze({
  components: [
    { id: "root", component: "Page", header: "hdr", children: ["b"] },
    { id: "hdr", component: "Header", title: "Hotels in Lisbon" },
    { id: "b", component: "Banner" },
  ],
});

add_task(async function test_generateAITab_rejects_invalid_page() {
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  Services.fog.testResetFOG();
  try {
    const conversation = await lazy.newChatConversation();
    const call = generatePage(mockEngine, conversation, {
      url_list: [GEN_URL],
    });
    // The surface fails validation two times: the first reply and the one
    // correction the model is asked for. It must then be an error rather than
    // be returned, and the model is not asked a third time.
    const invalid = JSON.stringify(INVALID_SURFACE);
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: invalid,
    });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: invalid,
    });

    const { body } = await call;
    Assert.ok(
      body.startsWith("The page could not be created"),
      `a surface that fails validation is an error: ${body}`
    );
    Assert.deepEqual(
      await lazy.AITabStore.getAITabPagesByConvId(conversation.id),
      [],
      "no page is stored on validation failure"
    );
    const [complete] = Glean.smartWindow.aitabCreateComplete.testGetValue();
    Assert.equal(complete.extra.error, "invalid_format", "the error code");
    Assert.equal(
      complete.extra.retry_reason,
      "invalid_format",
      "the event records that the model was asked to correct the surface"
    );
    Assert.equal(
      Number(complete.extra.num_chars_out),
      invalid.length * 2,
      "the characters of the two replies are counted"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

// Bug 2088277: a surface that fails validation goes back to the model one time,
// with the validation errors, so that the model can correct it.
add_task(async function test_generateAITab_corrects_invalid_page() {
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  const before = await storedAITabConvIds();
  let convId;
  try {
    const conversation = await lazy.newChatConversation();
    const call = generatePage(mockEngine, conversation, {
      url_list: [GEN_URL],
    });
    const first = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    const firstMessages = first.request.args;
    // The model links to the source with the token it was given.
    const invalid = JSON.stringify({
      ...INVALID_SURFACE,
      dataModel: { source: urlToken(GEN_URL) },
    });
    first.respond(invalid);

    const second = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    const messages = second.request.args;
    Assert.deepEqual(
      messages.slice(0, firstMessages.length),
      firstMessages,
      "the correction request starts with the messages of the first request"
    );
    Assert.equal(
      messages.length,
      firstMessages.length + 2,
      "and adds the reply and the correction request"
    );
    const [reply, correction] = messages.slice(-2);
    Assert.equal(reply.role, "assistant", "the reply is an assistant message");
    Assert.equal(
      reply.content,
      invalid,
      "the model sees its reply as it wrote it, with the URL token"
    );
    Assert.equal(correction.role, "user", "the correction is a user message");
    Assert.ok(
      correction.content.includes('unknown component "Banner" (id "b")'),
      `the correction request has the validation error: ${correction.content}`
    );
    Assert.ok(
      !correction.content.includes(GEN_URL),
      "the correction request has no raw URL"
    );
    second.respond(JSON.stringify(GENERATED_SURFACE));

    const page = await storedPage(await call);
    Assert.deepEqual(
      page.components.surface.components,
      GENERATED_SURFACE.components,
      "the corrected surface is the stored page"
    );

    // The failed attempt is not a part of the conversation that a later
    // modification continues.
    convId = page.toolConvId;
    const after = await storedAITabConvIds();
    Assert.deepEqual(
      [...after].filter(id => !before.has(id)),
      [convId],
      "generation stores one tool conversation"
    );
    const stored = await lazy.ConversationStore.findConversationById(convId);
    const roles = stored
      .getMessagesInChatCompletionsFormat()
      .map(message => message.role);
    Assert.deepEqual(
      roles,
      ["system", "user", "assistant"],
      "the stored conversation has one request and one reply"
    );
    const text = JSON.stringify(stored.getMessagesInChatCompletionsFormat());
    Assert.ok(
      !text.includes("Banner"),
      "the stored conversation does not have the failed attempt"
    );
  } finally {
    await mockEngine.cleanupMocks();
    if (convId) {
      await lazy.ConversationStore.deleteConversationById(convId);
    }
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

// The correction request names each problem one time. For one bad value, the
// validator also reports the keywords around it, and those are left out.
add_task(async function test_generateAITab_correction_lists_specific_errors() {
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  try {
    const conversation = await lazy.newChatConversation();
    const call = generatePage(mockEngine, conversation, {
      url_list: [GEN_URL],
    });
    // The lead has the wrong type, and "color" is not a TextBlock property.
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify({
        components: [
          GENERATED_SURFACE.components[0],
          GENERATED_SURFACE.components[1],
          { id: "lead", component: "TextBlock", lead: 72, color: "red" },
        ],
        dataModel: {},
      }),
    });

    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    const correction = request.args.at(-1).content;
    info(correction);
    const lines = correction.split("\n").filter(line => line.startsWith("- "));
    Assert.ok(
      lines.some(line => line.startsWith('- id "lead": #/lead: ')),
      "the wrong type of the lead is in the list"
    );
    Assert.ok(
      lines.includes('- id "lead": #/color: this property is not allowed'),
      "the unknown property is in the list"
    );
    Assert.ok(
      !correction.includes("False boolean schema") &&
        !correction.includes("does not match schema") &&
        !correction.includes("additional properties"),
      "the errors of the keywords around the two values are not in the list"
    );
    respond(JSON.stringify(GENERATED_SURFACE));
    await storedPage(await call);
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

// A reply that is not valid JSON goes back to the model one time, with the
// message of the JSON parser.
add_task(async function test_generateAITab_corrects_invalid_json() {
  for (const invalid of [
    // A trailing comma, inside a code fence.
    "```json\n" +
      JSON.stringify(GENERATED_SURFACE).replace(/\}$/, ",}") +
      "\n```",
    // The closing brace is missing, so the reply ends with "]". The model
    // completed the reply; it is not cut off.
    JSON.stringify({ components: GENERATED_SURFACE.components }).slice(0, -1),
  ]) {
    const mockEngine = new lazy.MockEngineManager();
    const { url: GEN_URL, cleanup: stopServing } = servePage();
    Services.fog.testResetFOG();
    try {
      const conversation = await lazy.newChatConversation();
      const call = generatePage(mockEngine, conversation, {
        url_list: [GEN_URL],
      });
      await mockEngine.respondTo({
        purpose: lazy.MODEL_FEATURES.AITAB,
        response: invalid,
      });

      const { request, respond } = await mockEngine.captureRequest({
        purpose: lazy.MODEL_FEATURES.AITAB,
      });
      const [reply, correction] = request.args.slice(-2);
      Assert.equal(
        reply.role,
        "assistant",
        "the reply is an assistant message"
      );
      Assert.equal(reply.content, invalid, "the model sees its reply");
      Assert.equal(correction.role, "user", "the correction is a user message");
      Assert.ok(
        correction.content.includes(
          "the response is not valid JSON: JSON.parse"
        ),
        `the correction request has the parser error: ${correction.content}`
      );
      respond(JSON.stringify(GENERATED_SURFACE));

      const page = await storedPage(await call);
      Assert.deepEqual(
        page.components.surface,
        GENERATED_SURFACE,
        "the corrected surface is the stored page"
      );
      const [complete] = Glean.smartWindow.aitabCreateComplete.testGetValue();
      Assert.equal(complete.extra.is_success, "true", "is_success is true");
      Assert.equal(
        complete.extra.retry_reason,
        "invalid_json",
        "the event records why the model was asked to correct its reply"
      );
    } finally {
      await mockEngine.cleanupMocks();
      await stopServing();
      await AIWindowTestUtils.clearAITabStore();
    }
  }
});

// A reply that stopped at the output limit of the model (finish reason
// "length") is not sent back: a second attempt would stop at the same place.
// cleanupMocks() fails the test if a second request is pending.
add_task(async function test_generateAITab_does_not_retry_cut_off_reply() {
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  Services.fog.testResetFOG();
  try {
    const conversation = await lazy.newChatConversation();
    const call = generatePage(mockEngine, conversation, {
      url_list: [GEN_URL],
    });
    const cutOff = JSON.stringify(GENERATED_SURFACE).slice(0, -30);
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: { finalOutput: cutOff, finishReason: "length" },
    });

    const { body } = await call;
    Assert.ok(
      body.startsWith("The page could not be created"),
      `a reply that is cut off is an error: ${body}`
    );
    const [complete] = Glean.smartWindow.aitabCreateComplete.testGetValue();
    Assert.equal(complete.extra.error, "invalid_json", "the error code");
    Assert.equal(
      complete.extra.retry_reason,
      undefined,
      "the event records no correction request"
    );
    Assert.equal(
      Number(complete.extra.num_chars_out),
      cutOff.length,
      "only one reply was received"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_telemetry_thrown_error() {
  const mockEngine = new lazy.MockEngineManager();
  const { cleanup: stopServing, url: GEN_URL } = servePage();
  Services.fog.testResetFOG();
  const error = new TypeError("boom");
  try {
    const conversation = await lazy.newChatConversation();
    const call = generatePage(mockEngine, conversation, {
      url_list: [GEN_URL],
    });
    const { reject } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    reject(error);
    await call;

    const [{ extra }] = Glean.smartWindow.aitabCreateComplete.testGetValue();
    Assert.equal(extra.error, "generation_failed", "the error code");
    Assert.equal(extra.filename, error.fileName, "the file it came from");
    Assert.equal(extra.lineno, String(error.lineNumber), "the line in it");
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_slug_keeps_accented_letters() {
  const mockEngine = new lazy.MockEngineManager();
  const { url, cleanup } = servePage();
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [url],
    });

    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify({
        ...GENERATED_SURFACE,
        components: GENERATED_SURFACE.components.map(c =>
          c.id == "hdr" ? { ...c, title: "Cafés in São Paulo" } : c
        ),
      }),
    });

    const page = await storedPage(await call);
    Assert.equal(
      page.components.metadata.id,
      "cafes-in-sao-paulo",
      "accents are dropped but their letters are kept"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await cleanup();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_model_reported_error() {
  Services.fog.testResetFOG();
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();
  try {
    const genPromise = lazy.AITab.generateAITab(
      { urlList: [GEN_URL] },
      lazy.newConversation()
    );

    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify({ error: "the pages have nothing to compare" }),
    });

    const result = await genPromise;
    Assert.ok(
      result.error?.includes("the pages have nothing to compare"),
      `the model's error is returned: ${result.error}`
    );
    Assert.equal(result.code, "content_related", "the error code is returned");

    const [complete] = Glean.smartWindow.aitabCreateComplete.testGetValue();
    Assert.equal(complete.extra.is_success, "false", "is_success is false");
    Assert.equal(
      complete.extra.error,
      "content_related",
      "the error code is set"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
  }
});

add_task(async function test_generateAITab_default_title_is_localized() {
  const mockEngine = new lazy.MockEngineManager();
  // Two URLs, so the single-URL heading fallback doesn't apply either.
  const first = servePage();
  const second = servePage();
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [first.url, second.url],
    });
    // The model bound the Header title to data that is not a string, so no
    // title can be derived from the surface; with no focus from the user
    // either, it falls all the way through to the localized default.
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify({
        components: [
          { id: "root", component: "Page", header: "hdr", children: ["lead"] },
          { id: "hdr", component: "Header", title: { path: "/nights" } },
          {
            id: "lead",
            component: "TextBlock",
            lead: "Budget Central Hostel is $72 / night.",
          },
        ],
        dataModel: { nights: 3 },
      }),
    });

    const page = await storedPage(await call);
    Assert.equal(
      page.components.metadata.title,
      "Generated page",
      "the default title comes from ai-tab-default-page-title"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await first.cleanup();
    await second.cleanup();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_createAITab_links_to_the_stored_page() {
  const mockEngine = new lazy.MockEngineManager();
  const { url, cleanup: stopServing } = servePage();
  try {
    // The tool generates the page and returns a markdown link carrying the
    // viewer URL as a token.
    const conversation = await lazy.newChatConversation();
    const call = generatePage(mockEngine, conversation, {
      url_list: [url],
      focus: "hotels in Lisbon",
    });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify(GENERATED_SURFACE),
    });
    const { body: toolResult, toolUIData } = await call;
    Assert.equal(toolUIData.properties.state, "choose");

    Assert.ok(
      toolResult.page.slug,
      "the tool reports the stored page's slug, so a later turn can find it"
    );

    const expanded = lazy.expandUrlTokens(
      toolResult.message,
      conversation.tokenToUrl
    );
    const viewerURL = `about:smartpage?page=${toolResult.page.slug}`;
    Assert.ok(
      expanded.includes(`](${viewerURL})`),
      `the link names the stored page: ${expanded}`
    );
    Assert.ok(
      conversation.seenUrls.has(viewerURL),
      "the link is seen, so the chat renders it as a trusted link"
    );
    Assert.equal(toolUIData.properties.viewerURL, viewerURL);
  } finally {
    await mockEngine.cleanupMocks();
    await AIWindowTestUtils.clearAITabStore();
    await stopServing();
  }
});

/**
 * Reads an ai: URL the way the protocol handler serves it.
 *
 * @param {string} spec
 * @returns {Promise<?{text: string, contentType: string}>} Null when the
 *   resource cannot be loaded.
 */
function readAIURL(spec) {
  const channel = lazy.NetUtil.newChannel({
    uri: spec,
    loadUsingSystemPrincipal: true,
  });
  return new Promise(resolve => {
    lazy.NetUtil.asyncFetch(channel, (stream, status) => {
      resolve(
        Components.isSuccessCode(status)
          ? {
              text: lazy.NetUtil.readInputStreamToString(
                stream,
                stream.available(),
                { charset: "UTF-8" }
              ),
              contentType: channel.contentType,
            }
          : null
      );
    });
  });
}

async function clearAIOrigin(slug) {
  await new Promise(resolve =>
    Services.clearData.deleteDataFromPrincipal(
      Services.scriptSecurityManager.createContentPrincipal(
        Services.io.newURI(`ai://${slug}`),
        {}
      ),
      false,
      Ci.nsIClearDataService.CLEAR_DOM_QUOTA,
      resolve
    )
  );
}

add_task(async function test_createAITab_stores_the_page_in_its_ai_origin() {
  for (const enabled of [false, true]) {
    await SpecialPowers.pushPrefEnv({
      set: [
        ["browser.smartwindow.aitab.ai-scheme.enabled", enabled],
        ["network.ai-scheme.enabled", true],
      ],
    });

    const mockEngine = new lazy.MockEngineManager();
    const { url, cleanup: stopServing } = servePage();
    let slug;
    try {
      const call = generatePage(mockEngine, await lazy.newChatConversation(), {
        url_list: [url],
        focus: "hotels in Lisbon",
      });
      await mockEngine.respondTo({
        purpose: lazy.MODEL_FEATURES.AITAB,
        response: JSON.stringify(GENERATED_SURFACE),
      });
      const page = await storedPage(await call);
      slug = page.slug;

      const served = await readAIURL(`ai://${slug}/`);
      Assert.equal(served.contentType, "application/vnd.mozilla.aitab+json");
      Assert.deepEqual(
        JSON.parse(served.text),
        { title: page.title, components: page.components },
        `The AITab document holds the title and the components (pref ${enabled ? "on" : "off"})`
      );
    } finally {
      await mockEngine.cleanupMocks();
      await stopServing();
      await AIWindowTestUtils.clearAITabStore();
      if (slug) {
        await clearAIOrigin(slug);
      }
      await SpecialPowers.popPrefEnv();
    }
  }
});

add_task(async function test_createAITab_starts_from_an_empty_ai_origin() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.aitab.ai-scheme.enabled", true],
      ["network.ai-scheme.enabled", true],
    ],
  });

  const slug = "hotels-in-lisbon";
  await lazy.AIStorage.put(slug, "/leftover.txt", "stale", "text/plain");

  const mockEngine = new lazy.MockEngineManager();
  const { url, cleanup: stopServing } = servePage();
  try {
    const call = generatePage(mockEngine, await lazy.newChatConversation(), {
      url_list: [url],
      focus: "hotels in Lisbon",
    });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify(GENERATED_SURFACE),
    });
    const page = await storedPage(await call);
    Assert.equal(page.slug, slug, "The new page reuses the slug");

    Assert.equal(
      await readAIURL(`ai://${slug}/leftover.txt`),
      null,
      "Content left in the origin by a previous page is cleared"
    );
    Assert.ok(await readAIURL(`ai://${slug}/`), "The new page is stored");
  } finally {
    await mockEngine.cleanupMocks();
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
    await clearAIOrigin(slug);
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_modification_is_answered_by_the_model() {
  const mockEngine = new lazy.MockEngineManager();
  const { url, cleanup: stopServing } = servePage();
  let pageTab;
  try {
    const conversation = await lazy.newChatConversation();
    const created = generatePage(mockEngine, conversation, { url_list: [url] });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify(GENERATED_SURFACE),
    });
    const { body: createdResult } = await created;

    const viewerURL = lazy.AITab.buildViewerURL(createdResult.page.slug);
    pageTab = await BrowserTestUtils.openNewForegroundTab(gBrowser, viewerURL);
    const reloadSpy = sinon.spy(pageTab.linkedBrowser, "reload");

    conversation.addUserMessage("Make it shorter");
    conversation.addAssistantMessage("text", "");
    const turn = lazy.Chat.fetchWithHistory({
      conversation,
      browsingContext: pageTab.linkedBrowser.browsingContext,
    });
    const id = await mockEngine.respondToWithToolCall({
      toolName: lazy.GeneratePageTool.name,
      toolParams: {
        modify_slug: createdResult.page.slug,
        modify_instructions: "Make it shorter",
      },
    });
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify(GENERATED_SURFACE),
    });

    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.PURPOSES.CHAT,
    });
    Assert.ok(
      JSON.stringify(request.args).includes("The page was modified."),
      "the model gets a follow-up turn to tell the user about the change"
    );
    respond("I made the page shorter.");
    await turn;
    Assert.ok(
      reloadSpy.calledOnce,
      "the open page reloads to show the modified version"
    );

    Assert.ok(
      !conversation.messages.some(m => m.toolUIData?.toolCallId === id),
      "a modification leaves no tool card in the chat"
    );
  } finally {
    if (pageTab) {
      BrowserTestUtils.removeTab(pageTab);
    }
    await mockEngine.cleanupMocks();
    await AIWindowTestUtils.clearAITabStore();
    await stopServing();
  }
});

/**
 * Ids of every stored aitab conversation, so a test can tell which row a
 * generation just created.
 *
 * @returns {Promise<Set<string>>}
 */
async function storedAITabConvIds() {
  await lazy.ConversationStore.ensureDatabase();
  const rows = await lazy.ConversationStore.connection.execute(
    "SELECT conv_id FROM conversation WHERE feature = :feature",
    { feature: "aitab" }
  );
  return new Set(rows.map(row => row.getResultByName("conv_id")));
}

add_task(async function test_generateAITab_persists_its_tool_conversation() {
  const mockEngine = new lazy.MockEngineManager();
  const { url: GEN_URL, cleanup: stopServing } = servePage();

  const SEEN = "https://parent.example/already-seen";
  const SERP = "https://parent.example/search-result";

  const before = await storedAITabConvIds();
  let convId;
  try {
    const chat = await lazy.newChatConversation();
    chat.addSeenUrls([SEEN]);
    chat.addSerpUrlsForAnonymousFetch([SERP]);
    const call = generatePage(mockEngine, chat, {
      url_list: [GEN_URL],
      focus: "",
    });
    const { respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    respond(JSON.stringify(GENERATED_SURFACE));
    const page = await storedPage(await call);
    convId = page.toolConvId;
    const after = await storedAITabConvIds();
    Assert.deepEqual(
      [...after].filter(id => !before.has(id)),
      [convId],
      "Generation stores exactly one tool conversation"
    );

    // Nothing here sets the flags or the URLs: generateAITab does. Reading
    // the row back is what shows it did, and did it before saving.
    const stored = await lazy.ConversationStore.findConversationById(convId);
    Assert.ok(
      stored.securityProperties.privateData,
      "the stored tool conversation is marked as holding private data"
    );
    Assert.ok(
      stored.securityProperties.untrustedInput,
      "the stored tool conversation is marked as holding untrusted input"
    );
    Assert.deepEqual(
      Array.from(stored.seenUrls),
      [SEEN],
      "it inherits the chat's seen URLs and adds none of its own"
    );
    Assert.deepEqual(
      Array.from(stored.serpUrlsForAnonymousFetch),
      [SERP],
      "search result URLs come across with their anonymous-fetch exemption"
    );
  } finally {
    await mockEngine.cleanupMocks();
    if (convId) {
      await lazy.ConversationStore.deleteConversationById(convId);
    }
    await stopServing();
    await AIWindowTestUtils.clearAITabStore();
  }
});

// Bug 2092513: a Smart Page that was opened and closed is in history. When the
// chat model finds it with search_browsing_history, it must get a URL token for
// it, so that the link in its reply resolves to the page.
add_task(async function test_closed_page_in_history_gets_url_token() {
  const WEB_URL = "https://example.com/lisbon-hotels";
  const mockEngine = new lazy.MockEngineManager();
  const { url, cleanup: stopServing } = servePage();
  await PlacesUtils.history.clear();
  let pageTab;
  try {
    // Generate a real page, open it so that history records the visit, then
    // close it.
    const { body: created } = await (async () => {
      const call = generatePage(mockEngine, await lazy.newChatConversation(), {
        url_list: [url],
      });
      await mockEngine.respondTo({
        purpose: lazy.MODEL_FEATURES.AITAB,
        response: JSON.stringify(GENERATED_SURFACE),
      });
      return call;
    })();
    const viewerURL = lazy.AITab.buildViewerURL(created.page.slug);
    const titled = lazy.PlacesTestUtils.waitForNotification(
      "page-title-changed",
      events =>
        events.some(
          event =>
            event.url === viewerURL && event.title.includes("Hotels in Lisbon")
        )
    );
    pageTab = await BrowserTestUtils.openNewForegroundTab(gBrowser, viewerURL);
    await titled;
    const visit = await PlacesUtils.history.fetch(viewerURL);
    Assert.stringContains(
      visit.title,
      "Hotels in Lisbon",
      "History records the page's title"
    );
    BrowserTestUtils.removeTab(pageTab);
    pageTab = null;
    await lazy.PlacesTestUtils.addVisits([
      { uri: WEB_URL, title: "Hotels in Lisbon guide" },
    ]);

    // A new conversation, which has never seen the page.
    const conversation = await lazy.newChatConversation();
    conversation.addUserMessage("Find the Lisbon hotels page in my history");
    conversation.addAssistantMessage("text", "");
    const turn = lazy.Chat.fetchWithHistory({ conversation });
    await mockEngine.respondToWithToolCall({
      toolName: "search_browsing_history",
      toolParams: { searchTerm: "Hotels in Lisbon" },
    });

    const { request, respond } = await mockEngine.captureRequest({
      purpose: lazy.PURPOSES.CHAT,
    });
    // What the model reads: the search result, as the real code sent it.
    const { results } = JSON.parse(
      request.args.findLast(m => m.role === "tool").content
    );
    const pageResult = results.find(r =>
      r.title.includes('"Hotels in Lisbon"')
    );
    Assert.ok(pageResult, "the closed page is in the search results");
    Assert.equal(results.length, 2, "the web page is in the results too");
    for (const result of results) {
      Assert.ok(
        /^§url_token: \w+§$/.test(result.url),
        `the model gets a URL token and no raw URL: ${result.url}`
      );
    }
    Assert.equal(
      lazy.expandUrlTokens(pageResult.url, conversation.tokenToUrl),
      viewerURL,
      "the page's token resolves to the page"
    );

    // The model links the page with the token it was given.
    respond(`I found it: [Hotels in Lisbon](${pageResult.url})`);
    await turn;
    const reply = conversation.messages.at(-1).content.body;
    Assert.ok(
      lazy
        .expandUrlTokens(reply, conversation.tokenToUrl)
        .includes(`[Hotels in Lisbon](${viewerURL})`),
      `the link in the reply opens the page: ${reply}`
    );
  } finally {
    if (pageTab) {
      BrowserTestUtils.removeTab(pageTab);
    }
    await mockEngine.cleanupMocks();
    await PlacesUtils.history.clear();
    await AIWindowTestUtils.clearAITabStore();
    await stopServing();
  }
});

add_task(async function test_generateAITab_digest_system_prompt_addendum() {
  const { prompt: addendum } = await lazy.loadPrompt(
    lazy.MODEL_FEATURES.AITAB,
    { module: "system-instructions-digest" }
  );
  const { DIGEST, CHAT } = lazy.AITAB_PAGE_TYPES;
  for (const [pageType, expected, description] of [
    [DIGEST, true, "A digest page's system prompt has the digest addendum"],
    [CHAT, false, "A chat page's system prompt has no digest addendum"],
  ]) {
    const mockEngine = new lazy.MockEngineManager();
    try {
      const generation = lazy.AITab.generateAITab(
        { rawContent: "Lisbon trams run again.", pageType },
        lazy.newConversation()
      );
      const { request, respond } = await mockEngine.captureRequest({
        purpose: lazy.MODEL_FEATURES.AITAB,
      });
      const system = request.args.find(m => m.role === "system").content;
      Assert.equal(system.includes(addendum), expected, description);
      respond(JSON.stringify(GENERATED_SURFACE));
      const result = await generation;
      Assert.ok(!result.error, `Generation succeeds: ${result.error}`);
    } finally {
      await mockEngine.cleanupMocks();
    }
  }
});

/**
 * Checks that `slug` is reserved for a page that is still being generated:
 * nothing is stored under it yet, and it is held so it is not handed out again.
 *
 * @param {string} slug
 */
async function assertSlugReserved(slug) {
  Assert.equal(
    await lazy.AITabStore.getBySlug(slug),
    null,
    "Nothing is stored while the page generates"
  );
  const probe = await lazy.AITabStore.reserveSlug(slug);
  Assert.notEqual(
    probe,
    slug,
    "The slug is held, so it is not handed out again"
  );
  lazy.AITabStore.releaseSlug(probe);
}

add_task(async function test_generateAITab_reserves_the_suggested_slug() {
  const mockEngine = new lazy.MockEngineManager();
  const conversation = lazy.newConversation();
  try {
    const { promise: reservedSlug, resolve: onSlugReserved } =
      Promise.withResolvers();
    const generation = lazy.AITab.generateAITab(
      {
        rawContent: "Lisbon trams run again.",
        pageType: lazy.AITAB_PAGE_TYPES.DIGEST,
        slugSuggestion: "Weekly Digest",
        onSlugReserved,
      },
      conversation
    );
    const { respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });

    const slug = await reservedSlug;
    Assert.equal(slug, "weekly-digest", "The suggestion is slugified");
    await assertSlugReserved(slug);

    respond(JSON.stringify(GENERATED_SURFACE));
    const result = await generation;
    Assert.ok(!result.error, `Generation succeeds: ${result.error}`);
    Assert.equal(result.metadata.id, slug, "The metadata names the slug");
    Assert.equal(result.stored.slug, slug, "The page is stored under it");

    const page = await lazy.AITabStore.getBySlug(slug);
    Assert.equal(page.convId, conversation.id, "The chat owns the page");
    Assert.equal(page.title, "Hotels in Lisbon", "The title is the page's");
    Assert.equal(page.pageType, lazy.AITAB_PAGE_TYPES.DIGEST);
    Assert.deepEqual(page.components.surface, GENERATED_SURFACE);
  } finally {
    await mockEngine.cleanupMocks();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_uses_a_prevalidated_slug() {
  const validated = await lazy.AITabStore.reserveSlug(
    "lisbon-news-20261215-093000"
  );
  lazy.AITabStore.releaseSlug(validated);

  const mockEngine = new lazy.MockEngineManager();
  try {
    const generation = lazy.AITab.generateAITab(
      {
        rawContent: "Lisbon trams run again.",
        pageType: lazy.AITAB_PAGE_TYPES.DIGEST,
        slugSuggestion: validated,
      },
      lazy.newConversation()
    );
    await mockEngine.respondTo({
      purpose: lazy.MODEL_FEATURES.AITAB,
      response: JSON.stringify(GENERATED_SURFACE),
    });
    const result = await generation;
    Assert.ok(!result.error, `Generation succeeds: ${result.error}`);
    Assert.equal(result.stored.slug, validated, "The validated slug is used");
    Assert.ok(
      await lazy.AITabStore.getBySlug(validated),
      "The page loads by it"
    );
  } finally {
    await mockEngine.cleanupMocks();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_failure_releases_the_slug() {
  const mockEngine = new lazy.MockEngineManager();
  try {
    const { promise: reservedSlug, resolve: onSlugReserved } =
      Promise.withResolvers();
    const generation = lazy.AITab.generateAITab(
      {
        rawContent: "Lisbon trams run again.",
        slugSuggestion: "failed-page",
        onSlugReserved,
      },
      lazy.newConversation()
    );
    const { respond } = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });

    const slug = await reservedSlug;
    Assert.equal(slug, "failed-page", "The suggested slug is reserved");
    await assertSlugReserved(slug);

    respond("not a page");
    const correction = await mockEngine.captureRequest({
      purpose: lazy.MODEL_FEATURES.AITAB,
    });
    await assertSlugReserved(slug);
    correction.respond("still not a page");
    const result = await generation;
    Assert.equal(result.code, "invalid_json", "Generation fails");
    Assert.equal(
      await lazy.AITabStore.getBySlug(slug),
      null,
      "No page is stored under it"
    );
    Assert.equal(
      await lazy.AITabStore.reserveSlug("failed-page"),
      slug,
      "The slug is released"
    );
    lazy.AITabStore.releaseSlug(slug);
  } finally {
    await mockEngine.cleanupMocks();
    await AIWindowTestUtils.clearAITabStore();
  }
});

add_task(async function test_generateAITab_no_content_reserves_nothing() {
  const onSlugReserved = sinon.spy();
  const result = await lazy.AITab.generateAITab(
    { slugSuggestion: "empty-page", onSlugReserved },
    lazy.newConversation()
  );
  Assert.equal(result.code, "no_content", "Generation is refused");
  Assert.ok(onSlugReserved.notCalled, "No slug is reserved");
});

add_task(async function test_generateAITab_cannot_reserve_for_a_modification() {
  await Assert.rejects(
    lazy.AITab.generateAITab(
      { modifySlug: "some-page", slugSuggestion: "other-page" },
      lazy.newConversation()
    ),
    /cannot reserve a slug for a modification/,
    "A modification keeps its page's slug, so it cannot reserve another"
  );
});
