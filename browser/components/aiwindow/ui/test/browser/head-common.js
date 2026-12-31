/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AIWINDOW_EVENT:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs",
  AIWINDOW_TOPIC:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs",
  AITabStore:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs",
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowTestUtils: "resource://testing-common/AIWindowTestUtils.sys.mjs",
  AIWindowToolbarButtons:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowToolbarButtons.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  AssistantRoleOpts:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatMessage.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  Chat: "moz-src:///browser/components/aiwindow/models/Chat.sys.mjs",
  ChatConversation:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs",
  ChatMessage:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatMessage.sys.mjs",
  ChatStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  Conversation:
    "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs",
  DIGEST_STATUS:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs",
  DigestManager:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs",
  GetOpenTabsTool:
    "moz-src:///browser/components/aiwindow/models/tools/GetOpenTabsTool.sys.mjs",
  GetPageContentTool:
    "moz-src:///browser/components/aiwindow/models/tools/GetPageContentTool.sys.mjs",
  getModelForChoice:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  IntentClassifier:
    "moz-src:///browser/components/aiwindow/models/IntentClassifier.sys.mjs",
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  MEMORY_SENSITIVITY_CATEGORY_NOT_SENSITIVE:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  MemoryStore:
    "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs",
  MENTION_TYPE:
    "moz-src:///browser/components/urlbar/SmartbarMentionsPanelSearch.sys.mjs",
  MESSAGE_ROLE:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatEnums.sys.mjs",
  MLTestUtils: "resource://testing-common/MLTestUtils.sys.mjs",
  MockEngineManager: "resource://testing-common/AIWindowTestUtils.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  NewTabPagePreloading:
    "moz-src:///browser/components/tabbrowser/NewTabPagePreloading.sys.mjs",
  openAIEngine: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  PageExtractorParent: "resource://gre/actors/PageExtractorParent.sys.mjs",
  PlacesTestUtils: "resource://testing-common/PlacesTestUtils.sys.mjs",
  PromiseTestUtils: "resource://testing-common/PromiseTestUtils.sys.mjs",
  promptRecordVersion: "resource://testing-common/AIWindowTestUtils.sys.mjs",
  Region: "resource://gre/modules/Region.sys.mjs",
  RemoteSettings: "resource://services-settings/remote-settings.sys.mjs",
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  SearchTestUtils: "resource://testing-common/SearchTestUtils.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  SessionWindowUI:
    "moz-src:///browser/components/sessionstore/SessionWindowUI.sys.mjs",
  sinon: "resource://testing-common/Sinon.sys.mjs",
  SmartbarMentionsPanelSearch:
    "moz-src:///browser/components/urlbar/SmartbarMentionsPanelSearch.sys.mjs",
  SpecialMessageActions:
    "resource://messaging-system/lib/SpecialMessageActions.sys.mjs",
  TabStateFlusher:
    "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs",
  ToolTabActions:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolTabActions.sys.mjs",
});

SearchTestUtils.init(this);
AIWindowTestUtils.init(this, window);

const { _setLoadPromptForTesting } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
);

const { _setRemoteClientForTesting, _clearRemoteClientForTesting } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
  );

const { JourneyManager } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyManager.sys.mjs"
);
const { JourneyStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyStore.sys.mjs"
);

const { ResumeActivity } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ResumeActivity.sys.mjs"
);

async function modelFor(choiceId) {
  return (await getModelForChoice(choiceId)).model;
}

const AIWINDOW_URL = "chrome://browser/content/aiwindow/aiWindow.html";
const FIRSTRUN_URL = "chrome://browser/content/aiwindow/firstrun.html";

// Wrappers over the shared implementations in AIWindowTestUtils.sys.mjs.
function openAIWindow(options) {
  return AIWindowTestUtils.openReadyAIWindow(options);
}

function getAichatBrowser(browser) {
  return AIWindowTestUtils.getAichatBrowser(browser);
}

function openPanelList(panelList, press) {
  return AIWindowTestUtils.openPanelList(panelList, press);
}

function selectExplicitSmartbarAction(browser, action) {
  return AIWindowTestUtils.selectExplicitSmartbarAction(browser, action);
}

function waitForSmartbarAction(browser, expectedAction) {
  return AIWindowTestUtils.waitForSmartbarAction(browser, expectedAction);
}

let gIntentEngineStub;

// Minimal RS records returned by the global getRemoteClient stub.
const MOCK_RS_RECORDS = [
  "title-generation",
  "conversation-starters-sidebar-system",
  "conversation-suggestions-sidebar-starter",
  "conversation-suggestions-assistant-limitations",
  "conversation-suggestions-memories",
  "memories-message-classification-system",
  "memories-message-classification-user",
  "search-answer-generation",
]
  .map(feature => ({
    feature,
    model: "test-model",
    service_type: "ai",
    parameters: {},
    prompts:
      feature === "conversation-suggestions-sidebar-starter"
        ? "Generate {n} prompts for {current_tab}.\nOpen tabs: {open_tabs}"
        : "Test system prompt.",
    version: promptRecordVersion(feature),
    is_default: true,
  }))
  // Chat resolves model+params from v2 kind:"params" records (one generic
  // fallback + one per model choice).
  .concat([
    {
      kind: "params",
      feature: "chat",
      model: "generic",
      model_choice_id: "0",
      service_type: "ai",
      purpose: "chat",
      parameters: {},
      prompts: "Test system prompt.",
      version: promptRecordVersion("chat"),
      is_default: true,
    },
    {
      kind: "params",
      feature: "chat",
      model: "mistral-small-2603",
      model_choice_id: "3",
      model_details: {
        model: "mistral-small-2603",
        ownerName: "Mistral",
        labelId: "personal",
        shortName: "Mistral Small 4",
        brandName: "Mistral",
      },
      service_type: "ai",
      purpose: "chat",
      parameters: {},
      version: promptRecordVersion("chat"),
    },
    {
      kind: "params",
      feature: "chat",
      model: "gemini-3.1-flash-lite",
      model_choice_id: "1",
      model_details: {
        model: "gemini-3.1-flash-lite",
        ownerName: "Google",
        labelId: "fast",
        shortName: "Gemini 3.1 Flash Lite",
        brandName: "Gemini",
      },
      service_type: "ai",
      purpose: "chat",
      parameters: {},
      prompts: "Test system prompt.",
      version: promptRecordVersion("chat"),
    },
    {
      kind: "params",
      feature: "chat",
      model: "qwen3-235b-a22b-instruct-2507-maas",
      model_choice_id: "2",
      model_details: {
        model: "qwen3-235b-a22b-instruct-2507-maas",
        ownerName: "Alibaba",
        labelId: "allpurpose",
        shortName: "Qwen 3 235B",
        brandName: "Qwen",
      },
      service_type: "ai",
      purpose: "chat",
      parameters: {},
      version: promptRecordVersion("chat"),
    },
    // The relevant-memories module is loaded for the chat model, so it resolves
    // via the "generic" fallback rather than is_default like the v1 records.
    {
      kind: "params",
      feature: "memories-context",
      model: "generic",
      service_type: "memories",
      parameters: {},
      is_default: true,
      modules: [{ name: "relevant-memories", version: "1.0" }],
      version: promptRecordVersion("memories-context"),
    },
    {
      kind: "module",
      feature: "memories-context",
      module: "relevant-memories",
      model: "generic",
      // The prompt renders the retrieved memory list, so it needs the
      // placeholder the real prompt has.
      prompts:
        "# Existing Memories\n\n## Existing Memories\n{relevantMemoriesList}",
      version: "v1.0",
    },
    // tab-group-naming resolves through the v2 modular path: a params manifest
    // plus one module record per prompt module (system-instructions, user-data).
    {
      kind: "params",
      feature: "tab-group-naming",
      model: "test-model",
      service_type: "ai",
      purpose: "auto-tab-grouping",
      parameters: {},
      modules: [
        { name: "system-instructions", version: "v2.0" },
        { name: "user-data", version: "v2.0" },
      ],
      version: promptRecordVersion("tab-group-naming"),
      is_default: true,
    },
    {
      kind: "module",
      feature: "tab-group-naming",
      module: "system-instructions",
      model: "test-model",
      prompts: "Name this group of tabs in {locale}.",
      version: "v2.0",
    },
    {
      kind: "module",
      feature: "tab-group-naming",
      module: "user-data",
      model: "test-model",
      prompts: "Tabs:\n{titles}",
      version: "v2.0",
    },
    // agent-monitor-setup resolves through the v2 modular path. Its prompts
    // render what a suggestion is grounded in, so they need the placeholders
    // and the block tags the real prompts have.
    {
      kind: "params",
      feature: "agent-monitor-setup",
      model: "test-model",
      service_type: "agent",
      purpose: "monitor",
      parameters: {},
      modules: [
        { name: "system-instructions", version: "v1.0" },
        { name: "user-data", version: "v1.0" },
      ],
      version: promptRecordVersion("agent-monitor-setup"),
      is_default: true,
    },
    {
      kind: "module",
      feature: "agent-monitor-setup",
      module: "system-instructions",
      model: "test-model",
      prompts: "Suggest a task name and a condition in {language}.",
      version: "v1.0",
    },
    {
      kind: "module",
      feature: "agent-monitor-setup",
      module: "user-data",
      model: "test-model",
      prompts: [
        "{#pages}Pages to watch:\n{pages}\n{/pages}",
        "{#existingTitles}Existing task names:\n{existingTitles}\n{/existingTitles}",
        "{#memories}<memories>\n{memories}\n</memories>\n{/memories}",
        "{#chatHistory}<recent_chat>\n{chatHistory}\n</recent_chat>\n{/chatHistory}",
        "{#previousDrafts}<earlier_drafts>\n{previousDrafts}\n</earlier_drafts>\n{/previousDrafts}",
        "{#pageText}<page_text>\n{pageText}\n</page_text>\n{/pageText}",
        "Language: {language}",
      ].join("\n"),
      version: "v1.0",
    },
    {
      kind: "module",
      feature: "browser-context",
      module: "tab",
      model: "generic",
      prompts: "Active tab:\n{url}\n{title}\n{description}",
      version: "1.0",
    },
    {
      kind: "module",
      feature: "browser-context",
      module: "mentions",
      model: "generic",
      prompts: "Mentioned tabs:\n{contextUrls}",
      version: "1.0",
    },
  ]);

// Cleanup functions run in the order they were registered, so registering this
// first closes the shared windows before the test search engine is removed:
// a window left open would query the restored default engine.
const gSharedWindows = new Set();
// The one that `useSharedAIWindow()` gives every `describe` of the file.
let gSharedWindow = null;

const gTestCleanups = [];
let gInTest = false;
// True while the test file loads and its describe callbacks register hooks.
let gCollectingTests = true;

/**
 * Runs `cleanup` after the running test, once the `afterEach` hooks of its
 * `describe`s are done, or with `useSharedAIWindow()`, the ones declared after
 * it, before it closes the test's pages. Cleanups run in reverse order, and a
 * failing one doesn't stop the rest. For setup in an `add_setup`, use
 * `registerCleanupFunction` instead.
 *
 * @param {Function} cleanup - May return a promise.
 */
function onTestFinished(cleanup) {
  if (!gInTest) {
    throw new Error(
      "onTestFinished only works in a test or its hooks; use registerCleanupFunction in add_setup"
    );
  }
  gTestCleanups.push(cleanup);
}

/**
 * Runs `cleanup` once the running test finishes, or once the file's tests are
 * done when called outside a test, for helpers that can run in either.
 *
 * @param {Function} cleanup - May return a promise.
 */
function cleanupAfterScope(cleanup) {
  if (gInTest) {
    gTestCleanups.push(cleanup);
  } else {
    registerCleanupFunction(cleanup);
  }
}

async function runTestCleanups() {
  while (gTestCleanups.length) {
    const cleanup = gTestCleanups.pop();
    try {
      await cleanup();
    } catch (error) {
      Assert.ok(false, `Test cleanup failed: ${error}`);
    }
  }
}

// Every describe inherits hooks registered outside of one: this beforeEach
// runs first and this afterEach last.
beforeEach(() => {
  gInTest = true;
});

afterEach(async () => {
  await runTestCleanups();
  gInTest = false;
});

add_setup(async function () {
  gCollectingTests = false;
  // Glean drops stored events once 500 pile up, which test-verify's repeated
  // runs in one browser reach.
  Services.fog.testResetFOG();
  registerCleanupFunction(async () => {
    for (const win of gSharedWindows) {
      await BrowserTestUtils.closeWindow(win);
    }
    gSharedWindows.clear();
    gSharedWindow = null;
    // Typing in the Smartbar records this as it would for a user.
    Services.prefs.clearUserPref(
      "browser.urlbar.quickactions.timesShownOnboardingLabel"
    );
  });

  // Creating the database takes seconds on a worker with a slow disk, which the
  // first chat turn's waits would otherwise have to cover.
  await ChatStore.ensureDatabase();

  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.enabled", true],
      ["browser.smartwindow.firstrun.hasCompleted", true],
      ["browser.smartwindow.chat.interactionCount", 0],
      // A new Smart Window tab can otherwise take a preloaded new tab page and
      // never finish loading.
      ["browser.newtab.preload", false],
      // Read a loaded background tab right away instead of letting it settle.
      ["browser.pageextractor.hiddenSettledMs", 0],
      // Animations take a large share of the tests' runtime, most of all in
      // test-verify's chaos mode. Tests of an animation turn motion back on.
      ["ui.prefersReducedMotion", 1],
      // No remote search suggestions while tests type into the Smartbar.
      ["browser.search.suggest.enabled", false],
      ["browser.urlbar.suggest.searches", false],
    ],
  });
  NewTabPagePreloading.removePreloadedBrowser(window);

  // Typing in the smartbar fetches suggestions from the default engine, and a
  // submit that resolves to the "search" action loads its results page. Point
  // the default engine at a local host so neither can reach the network and
  // crash the harness (bug 2050017).
  await SearchTestUtils.installSearchExtension(
    {
      name: "AIWindowTestEngine",
      search_url: "https://example.org/aiwindow-test-serp/",
      search_url_get_params: "?q={searchTerms}",
      favicon_url: "https://example.com/favicon.ico",
    },
    { setAsDefault: true }
  );

  // Stub intent engine so it doesn't attempt network requests
  const fakeIntentEngine = {
    run() {
      return [
        { label: "chat", score: 0.95 },
        { label: "search", score: 0.05 },
      ];
    },
  };
  // A sandbox of its own keeps a test's sinon.restore() from removing it.
  const headSandbox = sinon.createSandbox();
  gIntentEngineStub = headSandbox
    .stub(IntentClassifier, "_createEngine")
    .resolves(fakeIntentEngine);
  registerCleanupFunction(() => headSandbox.restore());

  // Stub the RS client so PromptLoader.buildConversation never hits real Remote Settings.
  _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
  registerCleanupFunction(() => _clearRemoteClientForTesting());

  // Stub ChatConversation's loadPrompt so loadSystemPrompt and
  // injectRealTimeContext don't hit RS.
  _setLoadPromptForTesting(async () => "Test system prompt.");
  registerCleanupFunction(() => {
    _setLoadPromptForTesting(null);
  });
  registerCleanupFunction(clearSmartWindowUsagePrefs);
});

/**
 * Waits for the sidebar's Smartbar and initial conversation.
 *
 * @param {Window} win - Window reference
 * @returns {Promise<MozBrowser>} - The sidebar browser element
 */
async function waitForSidebarReady(win) {
  const sidebarBrowser = win.document.getElementById("ai-window-browser");
  await AIWindowUI.waitForAiWindowReady(sidebarBrowser);
  return sidebarBrowser;
}

/**
 * Waits for the sidebar to restore a tab's conversation transcript.
 *
 * @param {ChromeWindow} win
 * @param {MozTabbrowserTab} tab - The tab whose conversation is restored.
 * @param {string} conversationId - The conversation ID in the sidebar.
 * @returns {Promise<Event>} The matching conversation restore event.
 */
function promiseSidebarConversationRestored(win, tab, conversationId) {
  return BrowserTestUtils.waitForEvent(
    win,
    AIWINDOW_EVENT.CONVERSATION_RESTORED,
    false,
    ({ detail }) =>
      detail.mode === "sidebar" &&
      detail.tab === tab &&
      detail.conversationId === conversationId
  );
}

/**
 * Waits for the sidebar to apply a tab's saved draft and context chips.
 *
 * @param {ChromeWindow} win
 * @param {MozTabbrowserTab} tab - The tab whose draft and chips are applied.
 * @returns {Promise<Event>} The sidebar state update for the requested tab.
 */
function promiseSidebarTabStateApplied(win, tab) {
  return BrowserTestUtils.waitForEvent(
    win,
    AIWINDOW_EVENT.SIDEBAR_TAB_STATE_APPLIED,
    false,
    ({ detail }) => detail.tab === tab
  );
}

/**
 * Waits for the next starter load that matches the caller's condition.
 *
 * @param {ChromeWindow} win
 * @param {Function} check - Tests the event detail for the expected load.
 * @returns {Promise<object>} The load's identity and outcome.
 */
async function promiseStartersSettled(win, check) {
  const { detail } = await BrowserTestUtils.waitForEvent(
    win,
    AIWINDOW_EVENT.STARTERS_SETTLED,
    false,
    event => check(event.detail)
  );
  return detail;
}

/**
 * Waits for the next sidebar starter load that matches the caller's condition.
 *
 * @param {ChromeWindow} win
 * @param {Function} check - Tests the sidebar starter load's details.
 * @returns {Promise<object>} The matching sidebar starter load's outcome.
 */
function promiseSidebarStarters(win, check) {
  return promiseStartersSettled(
    win,
    detail => detail.mode === "sidebar" && check(detail)
  );
}

/**
 * Waits until the sidebar's current chat shows starters that pass `check`,
 * which it may already do.
 *
 * @param {ChromeWindow} win
 * @param {Function} [check] - Tests the starters. Defaults to having any.
 * @returns {Promise<object[]>} The starters, once rendered.
 */
async function waitForSidebarStarters(
  win,
  check = starters => starters.length
) {
  const aiWindow = await AIWindowUI.waitForAiWindow(
    win.document.getElementById(AIWindowUI.BROWSER_ID)
  );
  let starters = aiWindow.conversation.transientStarters;
  if (!starters || !check(starters)) {
    ({ starters } = await promiseSidebarStarters(
      win,
      detail => detail.outcome === "published" && check(detail.starters)
    ));
  }
  await aiWindow.updateComplete;
  await aiWindow.shadowRoot.querySelector("smartwindow-prompts")
    ?.updateComplete;
  return starters;
}

/**
 * Waits for the sidebar to finish closing.
 *
 * @param {Window} win - Window reference
 * @returns {Promise<Element>} - The sidebar box element
 */
async function waitForSidebarClosed(win) {
  const box = win.document.getElementById("ai-window-box");
  if (!box.collapsed) {
    await BrowserTestUtils.waitForEvent(win, AIWINDOW_EVENT.SIDEBAR_HIDDEN);
  }
  return box;
}

/**
 * Waits for the sidebar to finish opening. A loaded sidebar that isn't laid out
 * yet resizes once it is, which closes a panel opening meanwhile, so this also
 * waits for that first resize.
 *
 * @param {Window} win - Window reference
 * @returns {Promise<Element>} - The sidebar box element
 */
async function waitForSidebarOpen(win) {
  const box = win.document.getElementById("ai-window-box");
  const splitter = win.document.getElementById("ai-window-splitter");
  if (box.collapsed || splitter.collapsed || !AIWindowUI.isSidebarOpen(win)) {
    await BrowserTestUtils.waitForEvent(win, AIWINDOW_EVENT.SIDEBAR_SHOWN);
  }
  const sidebarWin =
    win.document.getElementById("ai-window-browser")?.contentWindow;
  if (
    sidebarWin?.document.querySelector("ai-window") &&
    !sidebarWin.innerWidth
  ) {
    await BrowserTestUtils.waitForEvent(sidebarWin, "resize");
  }
  return box;
}

/**
 * Opens a new AI Window with about:blank
 * and the chat assistant sidebar open
 *
 * @param {string} [url] - URL to navigate the tab to
 * @returns {Promise<{win: Window, sidebarBrowser: MozBrowser}>}
 */
async function openAIWindowWithSidebar(url = "about:blank") {
  const win = await openAIWindow();
  return openAIWindowSidebar(win, url);
}

/**
 * Navigates an AI Window to the given URL and opens the sidebar.
 *
 * @param {Window} win
 * @param {string} [url] - URL to navigate the tab to
 * @returns {Promise<{win: Window, sidebarBrowser: MozBrowser}>}
 */
async function openAIWindowSidebar(win, url = "about:blank") {
  BrowserTestUtils.startLoadingURIString(win.gBrowser.selectedBrowser, url);
  await BrowserTestUtils.browserLoaded(win.gBrowser.selectedBrowser, {
    wantLoad: url,
  });
  if (!AIWindowUI.isSidebarOpen(win)) {
    info("Opening sidebar");
    AIWindowUI.toggleSidebar(win);
  }
  await waitForSidebarOpen(win);
  const sidebarBrowser = await waitForSidebarReady(win);
  return { win, sidebarBrowser };
}

/**
 * Clears the prefs a Smart Window writes while it is in use, so they do not
 * outlive the test file that opened it.
 */
function clearSmartWindowUsagePrefs() {
  Services.prefs.clearUserPref("browser.smartwindow.lastSmartWindowUsageTime");
  Services.prefs.clearUserPref("browser.smartwindow.lastLLMTelemetryRunTime");
  Services.prefs.clearUserPref("places.semanticHistory.initialized");
}

/**
 * Opens the Smart Window that a file's tests share, closed after them.
 *
 * @returns {Promise<ChromeWindow>}
 */
async function openSharedAIWindow() {
  const win = await openAIWindow();
  gSharedWindows.add(win);
  return win;
}

/**
 * Runs `task` with model requests mocked, then rejects the requests it left
 * pending. For setup that tests' own MockEngineManagers don't cover, such as
 * opening the window they share.
 *
 * @template T
 * @param {(mockEngine: MockEngineManager) => Promise<T>} task
 * @returns {Promise<T>}
 */
async function withMockedEngines(task) {
  const mockEngine = new MockEngineManager();
  try {
    return await task(mockEngine);
  } finally {
    await mockEngine.cleanupMocks();
  }
}

/**
 * Answers sidebar starter requests with responseContent[0], after `released`
 * if set.
 *
 * @param {MockEngineManager} engine
 * @param {string[]} responseContent
 * @returns {{requestCount: number, released: ?Promise, nextRequest: Promise}}
 */
function answerStarterRequests(engine, responseContent) {
  let nextRequest = Promise.withResolvers();
  const starters = {
    requestCount: 0,
    released: null,
    get nextRequest() {
      return nextRequest.promise;
    },
  };
  (async () => {
    for (;;) {
      const { respond } = await engine.captureRequest({
        purpose: "convo-starters-sidebar",
      });
      starters.requestCount++;
      nextRequest.resolve();
      nextRequest = Promise.withResolvers();
      await starters.released;
      respond(responseContent[0]);
    }
  })().catch(() => {});
  return starters;
}

/**
 * Replaces every tab in the window with one new tab, so the window only holds
 * the tabs a test opens. The replaced tabs skip session history, which the
 * smartbar also offers. Waits for their pages to be destroyed, since one that
 * outlives its test can send a request to the next test's mock engine.
 *
 * @param {ChromeWindow} win
 * @param {string} url
 * @returns {Promise<MozTabbrowserTab>}
 */
async function openOnlyTab(win, url) {
  const tab = await BrowserTestUtils.openNewForegroundTab(win.gBrowser, url);
  const destroyed = win.gBrowser.tabs
    .filter(t => t != tab)
    .map(other => {
      // An unloaded tab has no page.
      const windowGlobal =
        other.linkedBrowser.browsingContext?.currentWindowGlobal;
      const pageDestroyed =
        windowGlobal &&
        TestUtils.topicObserved(
          "window-global-destroyed",
          subject => subject === windowGlobal
        );
      BrowserTestUtils.removeTab(other, { skipSessionStore: true });
      return pageDestroyed;
    });
  await Promise.all(destroyed);
  return tab;
}

/**
 * Replaces every tab in the window with a fresh Smart Window full page.
 *
 * @param {ChromeWindow} win
 * @returns {Promise<Element>} The page's ai-window element.
 */
async function openOnlyAIWindowTab(win) {
  const tab = await openOnlyTab(win, AIWINDOW_URL);
  const aiWindow = await AIWindowUI.waitForAiWindowReady(tab.linkedBrowser);
  if (!aiWindow) {
    throw new Error("The new Smart Window tab closed during startup");
  }
  return aiWindow;
}

/**
 * Shares one Smart Window among the tests of the enclosing `describe`, opened
 * before the file's tests with its model requests mocked. Other `describe`s in
 * the file that call this get the same window. Each test starts on a fresh
 * Smart Window tab in the focused window. After it, even when it fails, its
 * menus, panels and pages close and the window is a Smart Window again.
 *
 * The window opens in an `add_setup`, so a file's own `add_setup` that must
 * run first, such as one pushing prefs the window reads, has to come before
 * the first `describe` that calls this. Prefs the window only reads when it
 * opens need `useAIWindowPerTest({ prefs })` instead of `usePrefs`.
 *
 * @param {object} [options]
 * @param {boolean|object} [options.engine] - Gives each test a mock engine,
 *   as `page.engine`, cleaned up after the test's pages close; an object is
 *   passed to `useMockEngine()`.
 * @param {boolean} [options.blankTab] - Starts each test on about:blank, which
 *   is faster, for tests that load a page of their own.
 * @returns {AIWindowTestPage}
 */
function useSharedAIWindow({ engine, blankTab = false } = {}) {
  const context = new AIWindowTestPage(
    engine ? useMockEngine(engine === true ? {} : engine) : null
  );

  add_setup(async () => {
    gSharedWindow ??= await withMockedEngines(openSharedAIWindow);
    context.win = gSharedWindow;
  });

  beforeEach(async () => {
    await SimpleTest.promiseFocus(context.win);
    if (blankTab) {
      await openOnlyTab(context.win, "about:blank");
    } else {
      await openOnlyAIWindowTab(context.win);
    }
    context.browser = context.win.gBrowser.selectedBrowser;
  });

  // These run last to first, each even when the one before it failed.
  afterEach(() => AIWindow.toggleAIWindow(context.win, true));
  afterEach(() => openOnlyTab(context.win, "about:blank"));
  afterEach(runTestCleanups);
  afterEach(async () => {
    await closeOpenPopups(context.win);
    context.win.gNotificationBox.removeAllNotifications(true);
  });

  return context;
}

/**
 * Clicks an infobar's button once the infobar accepts clicks.
 *
 * @param {Element} notification
 * @param {string} l10nId - The button's Fluent ID.
 */
async function clickNotificationButton(notification, l10nId) {
  const button = notification.buttonContainer.querySelector(
    `moz-button[data-l10n-id="${l10nId}"]`
  );
  await waitForAttribute(
    button,
    "disabled",
    () => !button.disabled,
    "The infobar button accepts clicks"
  );
  button.click();
}

/**
 * Closes the menus and panels left open in a window.
 *
 * @param {ChromeWindow} win
 */
async function closeOpenPopups(win) {
  for (const popup of win.document.querySelectorAll("menupopup, panel")) {
    if (popup.state == "open" || popup.state == "showing") {
      const hidden = BrowserTestUtils.waitForPopupEvent(popup, "hidden");
      popup.hidePopup();
      await hidden;
    }
  }
}

/**
 * Opens a Smart Window before each test of the enclosing `describe` and closes
 * it after, for tests of the window itself or of state a test can't restore.
 * With `useMockEngine()` instead of the `engine` option, call it after
 * `useMockEngine()`, so the window closes before the mock is cleaned up.
 *
 * @param {object} [options] - Options for `openAIWindow`, and:
 * @param {Array<[string, any]>|object} [options.prefs] - Prefs the window
 *   reads when it opens, pushed before it opens and popped after it closes.
 * @param {boolean|object} [options.engine] - Gives each test a mock engine,
 *   created before the window opens and cleaned up after it closes, as
 *   `page.engine`; an object is passed to `useMockEngine()`.
 * @returns {AIWindowTestPage}
 */
function useAIWindowPerTest({ prefs, engine, ...openOptions } = {}) {
  const context = new AIWindowTestPage(
    engine ? useMockEngine(engine === true ? {} : engine) : null
  );
  if (prefs) {
    usePrefs(prefs);
  }

  beforeEach(async () => {
    context.win = await openAIWindow(openOptions);
    context.browser = context.win.gBrowser.selectedBrowser;
  });

  afterEach(async () => {
    if (context.win) {
      await BrowserTestUtils.closeWindow(context.win);
    }
    context.win = null;
    context.browser = null;
  });

  return context;
}

/**
 * The Smart Window that `useSharedAIWindow()` or `useAIWindowPerTest()` gives
 * the tests of a `describe`. Directory helpers add their own fields to it.
 */
class AIWindowTestPage {
  /** @type {?ChromeWindow} */
  win = null;

  /** @type {?MozBrowser} The running test's Smart Window tab browser. */
  browser = null;

  #mock = null;

  /**
   * @param {?{engine: ?MockEngineManager}} mock - From `useMockEngine()`.
   */
  constructor(mock) {
    this.#mock = mock;
  }

  /**
   * @returns {?MockEngineManager} The running test's mock engine, with the
   *   window helper's `engine` option.
   */
  get engine() {
    return this.#mock?.engine ?? null;
  }

  /**
   * @returns {?AIWindow} The running test's ai-window element, which tests
   *   can read directly since the Smart Window page runs in the parent process.
   */
  get aiWindow() {
    return AIWindowUI.findAiWindow(this.browser);
  }

  /**
   * @returns {?Element} The running test's Smartbar.
   */
  get smartbar() {
    return this.aiWindow?.smartbar ?? null;
  }

  /**
   * Opens a tab in this window, removed after the test.
   *
   * @param {string} url
   * @param {object} [options] - As for `useTabs().open`.
   * @returns {Promise<MozTabbrowserTab>}
   */
  openTab(url, options) {
    return useTabs().open(url, { win: this.win, ...options });
  }

  /**
   * Opens this window's Smart Window sidebar, closed after the test.
   *
   * @param {string} [url] - The page to load in the tab first.
   * @returns {Promise<{win: ChromeWindow, sidebarBrowser: MozBrowser}>}
   */
  async openSidebar(url) {
    const { win } = this;
    cleanupAfterScope(() => {
      if (!win.closed && AIWindowUI.isSidebarOpen(win)) {
        AIWindowUI.closeSidebar(win);
      }
    });
    return openAIWindowSidebar(win, url);
  }
}

/**
 * Opens tabs that are removed without session history, unless the test already
 * closed them. Called in a `describe`, it removes them in an `afterEach` at
 * that point among the describe's hooks; called in a test or hook, once the
 * test is done.
 *
 * @returns {{open: Function, track: Function}}
 */
function useTabs() {
  const remove = tab => {
    const win = tab.documentGlobal;
    if (tab.isConnected && win && !win.closed && !win.closing && !tab.closing) {
      BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
    }
  };
  let opened = null;
  if (gCollectingTests) {
    opened = [];
    afterEach(() => {
      for (const tab of opened.splice(0).reverse()) {
        remove(tab);
      }
    });
  }
  const removeAfter = tab =>
    opened ? opened.push(tab) : cleanupAfterScope(() => remove(tab));
  return {
    /**
     * @param {string} url
     * @param {object} [options]
     * @param {ChromeWindow} [options.win] - Defaults to the test's window.
     * @param {boolean} [options.background] - Leaves the selected tab selected.
     * @returns {Promise<MozTabbrowserTab>} The tab, once its page has loaded.
     */
    async open(url, { win = window, background = false } = {}) {
      let tab;
      if (background) {
        tab = BrowserTestUtils.addTab(win.gBrowser, url);
        removeAfter(tab);
        await BrowserTestUtils.browserLoaded(tab.linkedBrowser);
      } else {
        tab = await BrowserTestUtils.openNewForegroundTab(win.gBrowser, url);
        removeAfter(tab);
      }
      return tab;
    },

    /**
     * Removes a tab the test didn't open itself, such as one a click opened,
     * after the test.
     *
     * @param {MozTabbrowserTab} tab
     * @returns {MozTabbrowserTab} The same tab.
     */
    track(tab) {
      removeAfter(tab);
      return tab;
    },
  };
}

/**
 * Waits for anything under a node in a parent-process document to change
 * until `condition` passes: children, attributes or text.
 *
 * @param {Node} node - The closest node containing every change.
 * @param {Function} condition - Returns a truthy value once done.
 * @param {string} msg - What is being waited for.
 * @returns {Promise<any>} The value `condition` returned.
 */
function waitForChange(node, condition, msg) {
  return BrowserTestUtils.waitForMutationCondition(
    node,
    { childList: true, subtree: true, attributes: true, characterData: true },
    condition,
    { msg }
  );
}

/**
 * Waits for an attribute of a chrome element to change until `condition`
 * passes.
 *
 * @param {Element} element
 * @param {string} name - The attribute's name.
 * @param {Function} condition - Returns a truthy value once done.
 * @param {string} msg - What is being waited for.
 * @returns {Promise<any>} The value `condition` returned.
 */
function waitForAttribute(element, name, condition, msg) {
  return BrowserTestUtils.waitForMutationCondition(
    element,
    { attributes: true, attributeFilter: [name] },
    condition,
    { msg }
  );
}

/**
 * Waits for the rendered width used to target a mouse action.
 *
 * @param {Element} target
 * @returns {Promise<void>}
 */
async function waitForRenderedWidth(target) {
  if (target.getBoundingClientRect().width) {
    return;
  }
  await new Promise(resolve => {
    const observer = new target.documentGlobal.ResizeObserver(entries => {
      if (entries[0].contentRect.width) {
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(target);
  });
}

/**
 * Gives the tests of the enclosing `describe` one sinon sandbox, restored after
 * each test.
 *
 * @returns {object} The sinon sandbox.
 */
function useSandbox() {
  const sandbox = sinon.createSandbox();
  afterEach(() => {
    sandbox.restore();
  });
  return sandbox;
}

/**
 * Sets the home region for each test of the enclosing `describe`, and restores
 * it after.
 *
 * @param {string} region - A region code, such as "US".
 */
function useHomeRegion(region) {
  let originalRegion;
  let changed = false;
  beforeEach(() => {
    originalRegion = Region.home;
    Region._setHomeRegion(region, false);
    changed = true;
  });
  afterEach(() => {
    if (!changed) {
      return;
    }
    changed = false;
    Region._setHomeRegion(originalRegion ?? "", false);
    if (!originalRegion) {
      Services.prefs.clearUserPref("browser.search.region");
    }
  });
}

/**
 * Resets Glean before each test of the enclosing `describe`. Call it after the
 * window helpers, so the events of opening the test's tab don't count.
 */
function useTelemetry() {
  beforeEach(() => {
    Services.fog.testResetFOG();
  });
}

/**
 * @param {MozBrowser} browser - A Smart Window tab's browser, or its sidebar's.
 * @returns {?ChatConversation} The conversation that browser's page shows. In
 *   a window with the sidebar open, `AIWindow.getActiveConversation` can
 *   return the tab page's conversation instead of the sidebar's.
 */
function getChatConversation(browser) {
  return AIWindowUI.findAiWindow(browser)?.conversation ?? null;
}

/**
 * Waits for the chat to render an assistant reply.
 *
 * @param {MozBrowser} browser - A Smart Window tab's browser, or its sidebar's.
 * @returns {Promise<{message: string}>} The reply's message.
 */
async function waitForAssistantReply(browser) {
  const aichatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chat = content.document.querySelector("ai-chat-content");
    await chat.wrappedJSObject.updateComplete;
    let reply;
    await ContentTaskUtils.waitForMutationCondition(
      chat.shadowRoot,
      { childList: true, subtree: true },
      () =>
        (reply = Array.from(
          chat.shadowRoot.querySelectorAll("ai-chat-message")
        ).find(element => element.wrappedJSObject.role === "assistant"))
    );
    await reply.wrappedJSObject.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      reply.shadowRoot,
      { childList: true, subtree: true },
      () => reply.shadowRoot.querySelector(".message-assistant")
    );
    return { message: reply.wrappedJSObject.message };
  });
}

/**
 * NOTE: If using to navigate to https://example.com/ make sure
 * to use a trailing slash in the URL or this function will hang.
 *
 * @param {MozBrowser} browser
 * @param {string} url
 */
function promiseNavigateAndLoad(browser, url) {
  let loaded = BrowserTestUtils.browserLoaded(browser, {
    wantLoad: url,
  });
  BrowserTestUtils.startLoadingURIString(browser, url);
  return loaded;
}

/**
 * Opens a fresh fullpage chat and waits for its default starters.
 *
 * @param {ChromeWindow} win
 * @returns {Promise<{browser: MozBrowser, aiWindow: Element, buttons: Element[]}>}
 */
async function openStartersPage(win) {
  const previousTab = win.gBrowser.selectedTab;
  const settled = promiseStartersSettled(
    win,
    ({ mode, tab, outcome }) =>
      mode === "fullpage" &&
      tab !== previousTab &&
      tab === win.gBrowser.selectedTab &&
      outcome !== "canceled"
  );
  const aiWindow = await openOnlyAIWindowTab(win);
  const { tab, conversationId, outcome, starters } = await settled;
  if (
    tab !== win.gBrowser.selectedTab ||
    conversationId !== aiWindow.conversationId ||
    outcome !== "published" ||
    !starters.length
  ) {
    throw new Error(`Expected starters for the new tab, got ${outcome}`);
  }
  await aiWindow.updateComplete;
  const prompts = aiWindow.shadowRoot.querySelector("smartwindow-prompts");
  if (!prompts) {
    throw new Error("The published starter set has no prompt component");
  }
  await prompts.updateComplete;
  return {
    browser: tab.linkedBrowser,
    aiWindow,
    buttons: [...prompts.shadowRoot.querySelectorAll(".sw-prompt-button")],
  };
}

/**
 * Waits for a new reply in the current conversation to render. Call it before
 * the action, since it skips the reply that exists when it is called.
 *
 * @param {MozBrowser} browser - The browser hosting the Smart Window.
 * @returns {Promise<CustomEvent>} The event carrying the rendered message ID.
 */
function promiseAssistantMessageRendered(browser) {
  const aiWindow = AIWindowUI.findAiWindow(browser);
  const { conversationId, conversation } = aiWindow;
  const previousReplyId = conversation.getCurrentReplyMessage()?.id;
  return BrowserTestUtils.waitForEvent(
    aiWindow,
    AIWINDOW_EVENT.ASSISTANT_MESSAGE_RENDERED,
    false,
    ({ detail }) =>
      detail.conversationId === conversationId &&
      detail.messageId !== previousReplyId
  );
}

/**
 * Waits for a chat turn in the conversation to finish.
 *
 * @param {Element} aiWindow - The Smart Window hosting the turn.
 * @param {string} [conversationId] - The conversation whose turn must finish.
 * @returns {Promise<CustomEvent>} The turn outcome.
 */
function promiseChatTurnFinished(
  aiWindow,
  conversationId = aiWindow.conversationId
) {
  return BrowserTestUtils.waitForEvent(
    aiWindow,
    AIWINDOW_EVENT.TURN_FINISHED,
    false,
    ({ detail }) => detail.conversationId === conversationId
  );
}

/**
 * Waits for the relevant saved state of this chat, which may already exist.
 *
 * @param {string} conversationId
 * @param {Function} matches - Tests the stored conversation.
 * @returns {Promise<Conversation>}
 */
function waitForSavedChat(conversationId, matches) {
  const topic = AIWINDOW_TOPIC.CONVERSATION_SAVED;
  const saved = Promise.withResolvers();
  const observe = (_subject, _topic, id) => {
    if (id === conversationId) {
      ChatStore.findConversationById(id)
        .then(conversation => {
          if (conversation && matches(conversation)) {
            saved.resolve(conversation);
          }
        })
        .catch(saved.reject);
    }
  };
  Services.obs.addObserver(observe, topic);
  let observing = true;
  const remove = () => {
    if (observing) {
      Services.obs.removeObserver(observe, topic);
      observing = false;
    }
  };
  onTestFinished(remove);
  observe(null, topic, conversationId);
  return saved.promise.finally(remove);
}

/**
 * Waits for the ai-window's resume cards to load.
 *
 * @param {Browser} browser
 * @returns {Promise<Element>} The ai-window element
 */
async function waitForResumeCards(browser) {
  const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  const outcome = await aiWindow.resumeCardsSettled;
  if (outcome !== "published") {
    throw new Error(`Expected resume cards, got ${outcome}`);
  }
  await aiWindow.updateComplete;
  await aiWindow.shadowRoot.querySelector("smartwindow-resume-section")
    .updateComplete;
  return aiWindow;
}

/**
 * @param {Element} aiWindow
 * @returns {Array<Element>} The rendered smartwindow-resume-card elements
 */
function getResumeCardElements(aiWindow) {
  const section = aiWindow.shadowRoot.querySelector(
    "smartwindow-resume-section"
  );
  return Array.from(
    section?.shadowRoot.querySelectorAll("smartwindow-resume-card") ?? []
  );
}

/**
 * Clicks a resume card's body, which resumes the card.
 *
 * @param {Element} card - The smartwindow-resume-card element
 */
function clickResumeCard(card) {
  card.shadowRoot.querySelector(".resume-card-title").click();
}

async function getConversationId(browser) {
  const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  return aiWindow.conversationId.toString();
}

/**
 * Session state such as dismissals is keyed by memory id, so ids that differ
 * on every call keep it from carrying over to the next test or test-verify run.
 *
 * @returns {string}
 */
function memoryIdSuffix() {
  return Services.uuid.generateUUID().toString().slice(1, 9);
}

/**
 * Stores journeys for the supplied memories and URLs so they are suggested.
 *
 * @param {object} sb - Sinon sandbox, owned and restored by the caller
 * @param {object} options
 * @param {Array<object>} options.memories
 * @param {Array<{memoryId: string, headline: string, status: string}>} options.journeys
 *   - Journey metadata stored for a subset of memories, cleared on cleanup
 * @param {Array<{url: string, title: string}>} options.urls - Inserted into
 *   Places and removed again on cleanup
 * @param {?string} [options.token]
 * @param {boolean} [options.stubToken]
 */
async function _stubResumeActivityGenerationCore(
  sb,
  { memories, journeys, urls, token = null, stubToken = true }
) {
  for (const [index, page] of urls.entries()) {
    await PlacesUtils.history.insert({
      ...page,
      visits: [
        {
          date: new Date(Date.now() - (urls.length - index) * 60_000),
          transition: PlacesUtils.history.TRANSITIONS.LINK,
        },
      ],
    });
  }

  sb.stub(MemoriesManager, "getAllMemories").resolves(memories);
  await JourneyStore.clear();
  for (const journey of journeys) {
    await JourneyStore.addOrUpdateJourney(journey);
  }
  const suggestSpy = sb.spy(JourneyManager, "suggestJourneysToResume");
  JourneyManager._setGetConversationsByIdForTesting(async () => []);
  JourneyManager._setLoadPromptForTesting(async () => ({
    prompt: "Test prompt",
  }));
  if (stubToken) {
    sb.stub(AuthProvider, "getToken").resolves(token);
  }

  const originalAvailableLocales = Services.locale.availableLocales;
  const originalRequestedLocales = Services.locale.requestedLocales;
  const hadRequestedPref = Services.prefs.prefHasUserValue(
    "intl.locale.requested"
  );
  Services.locale.availableLocales = ["en-US"];
  Services.locale.requestedLocales = ["en-US"];

  return {
    suggestSpy,
    memories,
    async cleanup() {
      JourneyManager._setGetConversationsByIdForTesting(null);
      JourneyManager._setLoadPromptForTesting(null);
      await JourneyStore.clear();
      for (const { url } of urls) {
        await PlacesUtils.history.remove(url);
      }
      Services.locale.availableLocales = originalAvailableLocales;
      Services.locale.requestedLocales = originalRequestedLocales;
      // Setting requestedLocales leaves a user value even when restoring one.
      if (!hadRequestedPref) {
        Services.prefs.clearUserPref("intl.locale.requested");
      }
    },
  };
}

/**
 * Stubs two memories, only one of which has a stored journey.
 *
 * @param {object} sb - Sinon sandbox, owned and restored by the caller
 * @param {object} [options]
 * @param {?string} [options.token]
 * @param {boolean} [options.stubToken]
 */
async function stubResumeActivityGeneration(sb, { token, stubToken } = {}) {
  const suffix = memoryIdSuffix();
  const urls = [1, 2, 3, 4, 5].map(id => ({
    url: `https://example.com/${id}`,
    title: `Example ${id}`,
  }));
  const memories = [
    {
      id: `memory-1-${suffix}`,
      memory_summary: "Research project",
      sensitivity_category: MEMORY_SENSITIVITY_CATEGORY_NOT_SENSITIVE,
      lifetime_accessed_count: 0,
      recent_accessed_counts: {},
      source_ids: {
        history_source_ids: urls
          .slice(0, 4)
          .map(({ url }) => PlacesUtils.history.hashURL(url)),
      },
    },
    {
      id: `memory-2-${suffix}`,
      memory_summary: "Trip planning",
      sensitivity_category: MEMORY_SENSITIVITY_CATEGORY_NOT_SENSITIVE,
      lifetime_accessed_count: 0,
      recent_accessed_counts: {},
      source_ids: {
        history_source_ids: [PlacesUtils.history.hashURL(urls[4].url)],
      },
    },
  ];
  const journeys = [
    {
      memoryId: `memory-1-${suffix}`,
      headline: "Pick up your research",
      status: "Continue reading",
    },
  ];
  return _stubResumeActivityGenerationCore(sb, {
    memories,
    journeys,
    urls,
    token,
    stubToken,
  });
}

/**
 * Has each test of the enclosing `describe` start on a fresh Smart Window tab
 * showing a resume card, for tests that click one: enables the memories prefs
 * and stores a journey so a real card renders, undoing both after the test.
 * Stubs the page needs when it opens go in a `beforeEach` declared before this.
 *
 * @param {() => ChromeWindow} getWindow - Returns the window to open the tab
 *   in, such as the file's shared window.
 * @param {object} [options]
 * @param {boolean} [options.stubToken] - Leave false when a mock engine owns the token stub.
 * @returns {AIWindowTestPage} The running test's page, with its first resume
 *   card as `resumeCard`.
 */
function useResumeActivityCard(getWindow, { stubToken = true } = {}) {
  const context = Object.assign(new AIWindowTestPage(null), {
    resumeCard: null,
  });
  const sandbox = sinon.createSandbox();
  let stubs = null;
  usePrefs([
    ["browser.smartwindow.memories.generateFromConversation", true],
    ["browser.smartwindow.memories.generateFromHistory", true],
  ]);

  beforeEach(async () => {
    stubs = await stubResumeActivityGeneration(sandbox, { stubToken });
    context.win = getWindow();
    await openOnlyAIWindowTab(context.win);
    context.browser = context.win.gBrowser.selectedBrowser;
    const aiWindow = await waitForResumeCards(context.browser);
    [context.resumeCard] = getResumeCardElements(aiWindow);
    Assert.ok(context.resumeCard, "The fixture rendered a resume card");
  });

  afterEach(async () => {
    await stubs?.cleanup();
    stubs = null;
    sandbox.restore();
    context.win = null;
    context.browser = null;
    context.resumeCard = null;
  });

  return context;
}

/**
 * Stubs AuthProvider.maybeSignIn to skip sign-in flow
 * Call the returned restore function to clean up the stub
 *
 * @returns {Function} restore function to clean up the stub
 */
function skipSignIn() {
  const stub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  return () => stub.restore();
}

/**
 * Skips the sign-in flow in each test of the enclosing `describe`.
 */
function useSkipSignIn() {
  let restore = null;
  beforeEach(() => {
    restore = skipSignIn();
  });
  afterEach(() => {
    restore?.();
    restore = null;
  });
}

/**
 * Pushes prefs for the whole file, before any window a later `add_setup`
 * opens, such as the one `useSharedAIWindow()` shares. The harness pops them
 * once the file's tests are done.
 *
 * @param {Array<[string, any]>|object} prefs - Prefs to set, or a `pushPrefEnv` environment.
 */
function useFilePrefs(prefs) {
  add_setup(async () => {
    await SpecialPowers.pushPrefEnv(prefEnv(prefs));
  });
}

/**
 * Turns the suggestions toolbar off for the whole file, since the sidebar asks
 * for its own starters only without the toolbar's suggestions.
 */
function useSidebarStarters() {
  useFilePrefs([["browser.smartwindow.actionsToolbar.enabled", false]]);
}

/**
 * Pushes prefs before each test of the enclosing describe and pops them after
 * it, once its nested describes' afterEach have run.
 *
 * @param {Array<[string, any]>|object} prefs - Prefs to set, or a `pushPrefEnv` environment.
 */
function usePrefs(prefs) {
  let pushed = false;
  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv(prefEnv(prefs));
    pushed = true;
  });
  afterEach(async () => {
    if (pushed) {
      await SpecialPowers.popPrefEnv();
      pushed = false;
    }
  });
}

/**
 * @param {Array<[string, any]>|{set?: Array, clear?: Array}} prefs - Prefs to
 *   set, or a `pushPrefEnv` environment that also clears some.
 * @returns {object} The environment for `SpecialPowers.pushPrefEnv`.
 */
function prefEnv(prefs) {
  return Array.isArray(prefs) ? { set: prefs } : prefs;
}

/**
 * Gives each test in the enclosing `describe` its own MockEngineManager, and
 * skips sign-in, undoing both once the test ends.
 *
 * @param {object} [options]
 * @param {boolean} [options.signIn] - Leaves sign-in alone, for tests that
 *   stub `AuthProvider.maybeSignIn` themselves.
 * @returns {{engine: ?MockEngineManager}} Holds the running test's mock.
 */
function useMockEngine({ signIn = false } = {}) {
  const mock = { engine: null };
  let restoreSignIn = null;

  beforeEach(() => {
    mock.engine = new MockEngineManager();
    if (!signIn) {
      restoreSignIn = skipSignIn();
    }
  });

  afterEach(async () => {
    restoreSignIn?.();
    restoreSignIn = null;
    await mock.engine?.cleanupMocks();
    mock.engine = null;
  });

  return mock;
}

/**
 * @param {string} [id]
 * @returns {ChatConversation} A conversation with one user message and its
 *   reply.
 */
function createMockConversation(id = "test-conv-id") {
  const conversation = new ChatConversation({
    id,
    title: "Test Conversation",
    pageUrl: new URL("https://example.com/"),
  });

  conversation.messages = [
    new ChatMessage({
      ordinal: 0,
      role: MESSAGE_ROLE.USER,
      content: { text: "Hello" },
    }),
    new ChatMessage({
      ordinal: 1,
      role: MESSAGE_ROLE.ASSISTANT,
      content: { text: "Hi there" },
    }),
  ];

  return conversation;
}

/**
 * Opens the Smartbar's context menu via the "+" button and clicks the
 * panel item whose visible text matches the given label. Waits for the
 * panel to populate before selecting.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser element
 *   (e.g. win.document.getElementById("ai-window-browser"))
 * @param {string} label - The visible text label of the tab to select
 *   (e.g. the tab's title)
 */
async function openTabContextMenuAndClickTabByLabel(sidebarBrowser, label) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(sidebarBrowser);
  const contextButton = smartbar.querySelector("context-icon-button");
  const button = contextButton.shadowRoot.querySelector("moz-button");
  button.click();

  const panelList = smartbar.querySelector("smartwindow-panel-list");
  const panel = panelList.shadowRoot.querySelector("panel-list");
  const targetItem = await waitForChange(
    panel,
    () =>
      Array.from(
        panel.querySelectorAll("panel-item:not(.panel-section-header)")
      ).find(item => item.textContent.trim() === label),
    `Find the tab labeled '${label}' in the context menu`
  );
  targetItem.click();
}

/**
 * Assert the current smartbar value.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} expectedValue - The expected value
 * @param {string} message - The assertion message
 */
async function assertSmartbarValue(browser, expectedValue, message) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  Assert.equal(smartbar.value, expectedValue, message);
}

/**
 * Waits for the Smartbar to stop generating.
 *
 * @param {MozBrowser} browser - A Smart Window tab's browser, or its sidebar's.
 */
async function waitForSmartbarIdle(browser) {
  const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  while (aiWindow.isGenerating) {
    await BrowserTestUtils.waitForEvent(aiWindow, AIWINDOW_EVENT.TURN_FINISHED);
  }
  await aiWindow.updateComplete;
}

/**
 * Submits the current smartbar input.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {object} [options] - Options for submission
 * @param {boolean} [options.useButton=false] - If true, submit via CTA button
 * @param {?string} [options.action="chat"] - The action to pick from the CTA
 *   menu first, so the intent guess can't turn the submit into another one,
 *   such as a search. Null keeps the current action, either the guess or an
 *   earlier pick. No pick is made while the CTA shows stop.
 */
async function submitSmartbar(
  browser,
  { useButton = false, action = "chat" } = {}
) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const inputCta = smartbar.querySelector("input-cta");
  if (!useButton) {
    await waitForSmartbarIdle(browser);
  }
  const shownAction = inputCta.getAttribute("action");
  if (action && shownAction && shownAction != "stop") {
    inputCta.shadowRoot.querySelector(`panel-item[icon="${action}"]`).click();
  }
  if (useButton) {
    const mozButton = inputCta.shadowRoot.querySelector("moz-button");
    mozButton.shadowRoot.querySelector("button").click();
  } else {
    smartbar.inputField.focus();
    EventUtils.synthesizeKey("KEY_Enter", {}, browser.contentWindow);
  }
}

/**
 * Chat turn that includes a get_open_tabs tool call:
 * Returns the tool result message.
 *
 * @param {object} options
 * @param {MockEngineManager} options.mockEngineManager
 * @param {ChatConversation} options.conversation
 * @param {string} options.callId
 */
async function triggerGetOpenTabsToolCall({
  mockEngineManager,
  conversation,
  callId,
}) {
  const topic = "chat-conversation:message-update";
  const { promise, resolve } = Promise.withResolvers();
  const onUpdate = (_, message) => {
    if (
      message.role === MESSAGE_ROLE.TOOL &&
      message.content.tool_call_id === callId &&
      message.content.name === GetOpenTabsTool.name &&
      !message.content.body?.pending
    ) {
      resolve(message);
    }
  };
  conversation.on(topic, onUpdate);
  try {
    await mockEngineManager.respondTo({
      purpose: "chat",
      response: {
        text: "",
        tokens: null,
        isPrompt: false,
        toolCalls: [
          {
            id: callId,
            function: { name: GetOpenTabsTool.name, arguments: "{}" },
          },
        ],
      },
    });
    return await promise;
  } finally {
    conversation.off(topic, onUpdate);
  }
}

/**
 * Stub the smartbar's load path to prevent navigation. The load funnels through
 * the private #loadURL into the parent controller's loadURL, which is the seam.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {object} [options] - Options for the stub
 * @param {boolean} [options.captureURL=false] - If true, capture the URL
 */
async function stubLoadURL(browser, { captureURL = false } = {}) {
  await AIWindowUI.waitForAiWindowReady(browser);
  await SpecialPowers.spawn(browser, [captureURL], async capture => {
    const { smartbar } = content.document.querySelector("ai-window");
    if (capture) {
      content._stubLoadURLCalled = false;
      content._stubLoadedURL = null;
      smartbar.parentController.loadURL = ({ loadRequest }) => {
        content._stubLoadURLCalled = true;
        content._stubLoadedURL = loadRequest.urlLoad?.url ?? null;
        return {};
      };
    } else {
      smartbar.parentController.loadURL = () => ({});
    }
  });
}

/**
 * Get the result of a stubbed and captured stubLoadURL call.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<{called: boolean, url: string|null}>}
 */
async function getStubLoadURLResult(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    return {
      called: content._stubLoadURLCalled,
      url: content._stubLoadedURL,
    };
  });
}

/**
 * Stub the controller's openSERP method to capture the search terms instead of
 * running a real search.
 *
 * @param {MozBrowser} browser - The browser element
 */
async function stubOpenSERP(browser) {
  await AIWindowUI.waitForAiWindowReady(browser);
  await SpecialPowers.spawn(browser, [], () => {
    const { smartbar } = content.document.querySelector("ai-window");
    content._stubOpenSERPCalled = false;
    content._stubOpenSERPTerms = null;
    content._stubOpenSERPEngine = null;
    smartbar.parentController.openSERP = (engineId, searchTerms) => {
      content._stubOpenSERPCalled = true;
      content._stubOpenSERPTerms = searchTerms;
      content._stubOpenSERPEngine = engineId;
    };
  });
}

/**
 * Type text into the smartbar and wait for a pending query to complete.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} text - Text to type
 */
async function typeInSmartbar(browser, text) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const { inputField } = smartbar;
  if (!inputField.ownerDocument.hasFocus()) {
    await SimpleTest.promiseFocus(browser);
  }
  const focused = inputField.matches(":focus-within")
    ? null
    : BrowserTestUtils.waitForEvent(inputField, "focusin");
  inputField.focus();
  await focused;
  // The editor applies typed text from a mutation observer after sendString
  // returns, so wait for its input event before reading lastQueryContextPromise.
  const textApplied = BrowserTestUtils.waitForEvent(inputField, "input");
  EventUtils.sendString(text, browser.contentWindow);
  await textApplied;
  await smartbar.lastQueryContextPromise;
}

/**
 * Waits for the Smartbar to clear its draft after a submit.
 *
 * @param {MozBrowser} browser - The page whose Smartbar is submitting a draft.
 * @returns {Promise<Event>} The committed empty draft for the current chat.
 */
function promiseSmartbarDraftCleared(browser) {
  const { smartbar } = AIWindowUI.findAiWindow(browser);
  return BrowserTestUtils.waitForEvent(
    smartbar,
    "smartbar-context-chips-changed",
    false,
    () => smartbar.value === ""
  );
}

/**
 * Waits for the Smartbar suggestions view to open.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {Function} openFn - A function that should trigger the view opening
 */
async function promiseSmartbarSuggestionsOpen(browser, openFn) {
  if (!openFn) {
    throw new Error(
      "openFn should be supplied to promiseSmartbarSuggestionsOpen"
    );
  }

  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const opened = waitForAttribute(
    smartbar,
    "open",
    () => smartbar.view.isOpen,
    "Smartbar suggestions open"
  );
  await openFn();
  await opened;
}

/**
 * Waits for the Smartbar suggestions view to close.
 *
 * @param {MozBrowser} browser - The browser element
 */
async function promiseSmartbarSuggestionsClose(browser) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  await waitForAttribute(
    smartbar,
    "open",
    () => !smartbar.view.isOpen,
    "Smartbar suggestions close"
  );
}

/**
 * Switches the app locale to a mock locale that copies the en-US
 * browser/aiWindow.ftl and preview/aiWindow.ftl, with the /watch command
 * keywords replaced in whichever file holds them. Keywords are cached per
 * locale, so use a different locale for each keyword list.
 *
 * @param {string} locale - Mock app locale, e.g. "fr"
 * @param {string} keywords - Value of smartbar-command-watch-keywords
 * @returns {Promise<Function>} Restores the original locales and sources
 */
async function setLocalizedWatchKeywords(locale, keywords) {
  const files = await Promise.all(
    ["browser/aiWindow.ftl", "preview/aiWindow.ftl"].map(async file => {
      const response = await fetch(`resource://app/localization/en-US/${file}`);
      const source = (await response.text()).replace(
        /^smartbar-command-watch-keywords = .*$/m,
        `smartbar-command-watch-keywords = ${keywords}`
      );
      return { path: `/localization/${locale}/${file}`, source };
    })
  );
  const sourceName = "test-agent-command-keywords";
  L10nRegistry.getInstance().registerSources([
    L10nFileSource.createMock(
      sourceName,
      "app",
      [locale],
      "/localization/{locale}/",
      files
    ),
  ]);
  const { availableLocales, requestedLocales } = Services.locale;
  Services.locale.availableLocales = [locale, "en-US"];
  Services.locale.requestedLocales = [locale];

  return () => {
    Services.locale.requestedLocales = requestedLocales;
    Services.locale.availableLocales = availableLocales;
    L10nRegistry.getInstance().removeSources([sourceName]);
  };
}

/**
 * Waits for the Smartbar's panel list, such as the mentions list, to open.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<boolean>} True if panel is visible
 */
async function waitForPanelOpen(browser) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const panelList = smartbar.querySelector("smartwindow-panel-list");
  const panel = panelList.shadowRoot.querySelector("panel-list");
  return waitForAttribute(panel, "open", () => panel.hasAttribute("open"));
}

/**
 * Wait for a mention to be inserted.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<boolean>} True if the mention exists
 */
async function waitForMentionInserted(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = aiWindowElement.smartbar;
    const editor = smartbar.querySelector("moz-multiline-editor");

    await ContentTaskUtils.waitForMutationCondition(
      editor.shadowRoot,
      { childList: true, subtree: true },
      () => editor.shadowRoot.querySelector("smartwindow-chip") !== null
    );

    return !!editor.shadowRoot.querySelector("smartwindow-chip");
  });
}

/**
 * Click the first non-header item in the smartbar mention suggestions panel.
 *
 * @param {MozBrowser} browser - The browser element
 */
async function selectFirstMentionPanelItem(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = aiWindowElement.smartbar;
    const panelList = smartbar.querySelector("smartwindow-panel-list");
    const panel = panelList.shadowRoot.querySelector("panel-list");
    const firstItem = panel.querySelector(
      "panel-item:not(.panel-section-header)"
    );
    firstItem.click();
  });
}

/**
 * Type "@", wait for the mention panel, click the first suggestion, and wait
 * for the mention chip to appear in the editor.
 *
 * @param {MozBrowser} browser - The browser element
 */
async function insertInlineMention(browser) {
  await typeInSmartbar(browser, "@");
  await waitForPanelOpen(browser);
  await selectFirstMentionPanelItem(browser);
  await waitForMentionInserted(browser);
}

/**
 * Get the context chips from the smartbar header.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<Array<{url: string, label: string}>>} The context chip data
 */
async function getSmartbarContextChips(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = aiWindowElement.smartbar;
    const chipContainer = smartbar.querySelector(
      ".smartbar-context-chips-header"
    );
    return chipContainer.websites.map(
      ({ type, url, groupId, label, color }) => ({
        type,
        url,
        groupId,
        label,
        color,
      })
    );
  });
}

/**
 * Opens tabs with the passed URLs and groups them.
 *
 * @param {Window} win - The browser window
 * @param {string[]} urls - URL per tab of the new group
 * @param {object} group - Tab group options
 * @returns {Promise<MozTabbrowserTabGroup>} The new tab group
 */
async function addTabsInNewGroup(win, urls, group) {
  const tabs = urls.map(url => BrowserTestUtils.addTab(win.gBrowser, url));
  await Promise.all(
    tabs.map(tab => BrowserTestUtils.browserLoaded(tab.linkedBrowser))
  );
  return win.gBrowser.addTabGroup(tabs, group);
}

/**
 * Switches to a model in the smartbar by choice ID.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} modelChoiceId - Model choice id to switch to
 */
async function switchSmartbarModel(browser, modelChoiceId) {
  const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  const modelSelect = aiWindow.smartbar.querySelector("input-model-select");
  await modelSelect.updateComplete;
  const panelList = await openPanelList(
    modelSelect.shadowRoot.querySelector("panel-list"),
    () => modelSelect.shadowRoot.querySelector("moz-button").click()
  );

  const { getModelDisplayOrder } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
  );
  const modelKeys = ["0", ...getModelDisplayOrder()].filter(
    id => id in modelSelect.availableModels
  );
  const index = modelKeys.indexOf(modelChoiceId);
  if (index === -1) {
    throw new Error(`Model choice "${modelChoiceId}" not available`);
  }
  const targetModelId = modelSelect.availableModels[modelChoiceId].model;
  const changed =
    aiWindow.selectedModelId === targetModelId
      ? null
      : BrowserTestUtils.waitForEvent(
          browser.documentGlobal,
          AIWINDOW_EVENT.MODEL_CHANGED,
          false,
          ({ detail }) =>
            detail.conversation === aiWindow.conversation &&
            aiWindow.selectedModelId === targetModelId
        );
  panelList.querySelectorAll("button.model-item")[index].click();
  await changed;
}

/**
 * Returns the chat messages currently displayed in the sidebar.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser element
 * @returns {Promise<Array<{role: string, message: string}>>}
 */
async function getSidebarChatMessages(sidebarBrowser) {
  const aichatBrowser = await getAichatBrowser(sidebarBrowser);
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const contentEl = content.document.querySelector("ai-chat-content");
    await contentEl.updateComplete;
    const messageEls = contentEl.shadowRoot.querySelectorAll("ai-chat-message");
    return Array.from(messageEls, el => {
      const elJS = el.wrappedJSObject || el;
      return {
        role: elJS.role,
        message: elJS.message,
        hasRendered: !!el.shadowRoot?.querySelector(
          ".message-assistant, .message-user"
        ),
      };
    });
  });
}

/**
 * Seeds the chat with a user message and an assistant reply carrying tool UI
 * data, as if the model had responded with tool information.
 *
 * @param {MozBrowser} aichatBrowser - The aichat browser element
 * @param {object} toolUIData - The conversation to show
 * @param {string} toolUIData.userMessage - Body of the user message
 * @param {string} toolUIData.assistantMessage - Body of the assistant reply
 * @param {string} toolUIData.messageId - ID of the assistant reply
 * @param {object} toolUIData.toolUIData - Tool UI data the reply carries
 */
async function setupConversationWithToolUI(aichatBrowser, toolUIData) {
  await SpecialPowers.spawn(aichatBrowser, [toolUIData], async data => {
    const chatContent = content.document.querySelector("ai-chat-content");

    const chatContentJS = chatContent.wrappedJSObject || chatContent;
    await chatContentJS.updateComplete;

    // Simulate receiving tool UI data from the LLM
    // This represents the state after the LLM has responded with tool information
    const messages = [
      {
        role: "user",
        body: data.userMessage,
        ordinal: 0,
        convId: "test-conv",
      },
      {
        role: "assistant",
        body: data.assistantMessage,
        ordinal: 1,
        convId: "test-conv",
        messageId: data.messageId,
        appliedMemories: [],
        isFinalChunk: true,
        toolUIData: data.toolUIData,
      },
    ];

    chatContentJS.conversationState = Cu.cloneInto(messages, content);
    await chatContentJS.updateComplete;
  });
}

/**
 * Default bound for the render waits below. Generous enough to never false-fail
 * behind the mock LLM round-trip, but a fraction of the harness timeout so a
 * genuine stall fails fast with a clear message rather than hanging.
 */
const RENDER_TIMEOUT_MS = 15000;

/**
 * Runs a SpecialPowers.spawn task bounded by a timeout. The content task can use
 * plain ContentTaskUtils.waitForMutationCondition (event-driven, no polling),
 * which never rejects on its own; this wrapper races the spawn against a timer so
 * a task that never settles fails fast with a clear message instead of hanging
 * until the harness aborts the SpecialPowers actor.
 *
 * @param {MozBrowser} browser - The frame to run the task in
 * @param {Array} args - Arguments forwarded to the task
 * @param {Function} task - The content task
 * @param {string} label - Description used in the timeout error message
 * @param {number} [timeoutMs=RENDER_TIMEOUT_MS]
 *
 * @returns {Promise<any>} The task's return value
 */
function spawnBounded(
  browser,
  args,
  task,
  label,
  timeoutMs = RENDER_TIMEOUT_MS
) {
  const spawned = SpecialPowers.spawn(browser, args, task);
  // If the timeout wins, the spawn promise is abandoned; handle its eventual
  // rejection (the actor is torn down at cleanup) so it isn't surfaced as an
  // unhandled rejection. A real task error still propagates through the race.
  spawned.catch(() => {});

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timed out waiting for: ${label}`)),
      timeoutMs
    );
  });
  return Promise.race([spawned, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Opens a test page from this directory in a new tab and waits for the
 * components it hosts to be defined. The tab is removed after the test.
 *
 * @param {string} page - The page's file name.
 * @param {...string} elementNames - The components' custom element names.
 * @returns {Promise<MozTabbrowserTab>}
 */
async function openComponentTestPage(page, ...elementNames) {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    new URL(page, getRootDirectory(gTestPath)).href
  );
  useTabs().track(tab);
  await SpecialPowers.spawn(tab.linkedBrowser, [elementNames], async names => {
    await Promise.all(
      names.map(name => content.customElements.whenDefined(name))
    );
  });
  return tab;
}
