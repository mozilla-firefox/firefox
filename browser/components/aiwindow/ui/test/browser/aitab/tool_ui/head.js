/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/aitab/head.js",
  this
);

const SOURCE_URL =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartbar/test_context_url_page.html";

const SURFACE = {
  components: [
    { id: "root", component: "Page", header: "header", children: ["body"] },
    { id: "header", component: "Header", title: "Lisbon hotels" },
    { id: "body", component: "TextBlock", lead: "A generated page." },
  ],
  dataModel: {},
};

let STATE_CHOOSE, STATE_COMPLETE, STATE_DELETED;

/**
 * Registers the per-test setup and cleanup for the AITab ToolUI tests: AITab
 * enabled with an empty AITab database, the AITab prompts in Remote Settings,
 * sign-in skipped, the model engine mocked and a Smart Window the tests share,
 * each on a fresh tab. Call it inside the file's top-level describe.
 *
 * @param {object} [options]
 * @param {boolean} [options.windowPerTest] - Opens a window for each test
 *   instead, for tests that close it.
 * @param {Array<[string, any]>} [options.prefs] - More prefs the window reads
 *   when it opens.
 * @returns {AIWindowTestPage} The current test's page, whose `engine` is its
 *   mock engine.
 */
function useAITabToolUIWindow({ windowPerTest = false, prefs = [] } = {}) {
  const windowPrefs = [["browser.smartwindow.aitab.enabled", true], ...prefs];

  beforeEach(async () => {
    ({ STATE_CHOOSE, STATE_COMPLETE, STATE_DELETED } =
      await import("chrome://browser/content/aiwindow/components/aitab-tool-ui.mjs"));
    await AITabStore.destroyDatabase();
    _setRemoteClientForTesting({
      get: async () => [...MOCK_RS_RECORDS, ...AITAB_GENERATION_RECORDS],
    });
  });

  afterEach(async () => {
    await AITabStore.destroyDatabase();
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
  });

  if (windowPerTest) {
    // A test that replaces its window sets the page's `win`, so that the new
    // one is closed.
    return useAIWindowPerTest({ engine: true, prefs: windowPrefs });
  }
  useFilePrefs(windowPrefs);
  return useSharedAIWindow({ engine: true });
}

/**
 * Asks the chat for a page about the source page and answers with a
 * generate_page tool call.
 *
 * @param {Window} win - The AI Window whose selected tab hosts the chat.
 * @param {MockEngineManager} mockEngine - The mock answering the chat request.
 * @returns {Promise<object>} The captured AITab generation request.
 */
async function startAITabGeneration(win, mockEngine) {
  const browser = win.gBrowser.selectedBrowser;
  await typeInSmartbar(browser, "Create a page about Lisbon hotels");
  await submitSmartbar(browser);

  const chatRequest = await mockEngine.captureRequest({ purpose: "chat" });
  chatRequest.respond({
    text: "",
    tokens: null,
    isPrompt: false,
    toolCalls: [
      {
        id: "aitab-call",
        function: {
          name: "generate_page",
          arguments: JSON.stringify({
            url_list: [SOURCE_URL],
            focus: "Lisbon hotels",
          }),
        },
      },
    ],
  });
  return mockEngine.captureRequest({ purpose: "aitab" });
}

/**
 * Reads the chat's AITab card, waiting for it to reach a state when one is
 * given. Runs in the chat browser's content process, through
 * SpecialPowers.spawn.
 *
 * @param {?string} state - One of the card's STATE_* values, or null.
 * @returns {Promise<?object>} The card's state, heading Fluent ID, page title,
 *   whether the title is a link, its button count and whether the chat shows
 *   a spinner, or null without a card.
 */
async function contentReadAITabCard(state) {
  const chatContent = () => content.document.querySelector("ai-chat-content");
  const findCard = () =>
    chatContent()?.shadowRoot?.querySelector("aitab-tool-ui");
  const matchesState = () => {
    const card = findCard();
    return (card?.wrappedJSObject ?? card)?.state === state;
  };
  if (state && !matchesState()) {
    await ContentTaskUtils.waitForEvent(
      content.document,
      "aitab-tool-ui:state-changed",
      false,
      matchesState,
      true
    );
  }
  const card = findCard();
  if (!card) {
    return null;
  }
  const cardElement = card.wrappedJSObject || card;
  await cardElement.updateComplete;
  return {
    state: cardElement.state,
    heading: card.shadowRoot.querySelector(".card-title span")?.dataset.l10nId,
    title: card.shadowRoot.querySelector(".page-title")?.textContent.trim(),
    hasTitleLink: !!card.shadowRoot.querySelector("a.page-title"),
    buttonCount: card.shadowRoot.querySelectorAll("moz-button").length,
    hasSpinner: !!chatContent().shadowRoot.querySelector(
      "chat-assistant-loader"
    ),
  };
}

/**
 * Reads the chat's AITab card.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @returns {Promise<?object>} The card, as contentReadAITabCard reads it.
 */
async function readAITabCard(browser) {
  const chatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(chatBrowser, [null], contentReadAITabCard);
}

/**
 * Waits for the AITab card to reach a state.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @param {string} state - One of the card's STATE_* values.
 * @returns {Promise<object>} The card, as contentReadAITabCard reads it.
 */
async function waitForAITabCardState(browser, state) {
  const chatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(chatBrowser, [state], contentReadAITabCard);
}

/**
 * Waits for an AI Tab card in the conversation to render a state.
 *
 * @param {AIWindow} aiWindow - The Smart Window hosting the card.
 * @param {string} conversationId - The conversation to watch.
 * @param {string} state - The expected rendered state.
 * @returns {Promise<CustomEvent>} The parent-validated render event.
 */
function promiseAITabCardStateChanged(aiWindow, conversationId, state) {
  return BrowserTestUtils.waitForEvent(
    aiWindow,
    AIWINDOW_EVENT.AITAB_CARD_STATE_CHANGED,
    false,
    ({ detail }) =>
      detail.conversationId === conversationId && detail.state === state
  );
}

/**
 * Waits for the action log to show a row.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @param {string} label - The row's Fluent ID.
 * @returns {Promise<object>} Whether the log is loading, its row Fluent IDs
 *   and whether the chat shows an AITab card or a spinner.
 */
async function waitForAITabActionLog(browser, label) {
  const chatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(chatBrowser, [label], async expectedLabel => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const chatRoot = chatContent.shadowRoot;
    const findLog = () => chatRoot.querySelector("ai-action-result");
    await ContentTaskUtils.waitForMutationCondition(
      chatRoot,
      { childList: true, subtree: true },
      findLog
    );
    const log = findLog().wrappedJSObject;
    await log.updateComplete;
    const rowLabels = () => log.rows.map(row => row.labelL10nId);
    await ContentTaskUtils.waitForMutationCondition(
      Cu.unwaiveXrays(log.shadowRoot),
      { childList: true, attributes: true, subtree: true },
      () => rowLabels().includes(expectedLabel)
    );
    return {
      isLoading: log.isLoading,
      rowLabels: rowLabels(),
      hasCard: !!chatRoot.querySelector("aitab-tool-ui"),
      hasSpinner: !!chatRoot.querySelector("chat-assistant-loader"),
    };
  });
}

/**
 * Clicks the page title link of a completed AITab card.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 */
async function clickCompletedAITabTitle(browser) {
  const chatBrowser = await getAichatBrowser(browser);
  await SpecialPowers.spawn(chatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const card = chatContent.shadowRoot.querySelector("aitab-tool-ui");
    await card.wrappedJSObject.updateComplete;
    const link = card.shadowRoot.querySelector("a.page-title");
    link.click();
  });
}
