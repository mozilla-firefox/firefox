/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/aitab/head.js",
  this
);

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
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
 * sign-in skipped, the model engine mocked and a new AI Window. Call it inside
 * the file's top-level describe.
 *
 * @returns {{win: Window, mockEngine: MockEngineManager}} The current test's
 *   window and engine mock, set before each test and cleared after it.
 */
function useAITabToolUIWindow() {
  const context = {};
  let prefsPushed = false;

  beforeEach(async () => {
    ({ STATE_CHOOSE, STATE_COMPLETE, STATE_DELETED } =
      await import("chrome://browser/content/aiwindow/components/aitab-tool-ui.mjs"));
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.aitab.enabled", true]],
    });
    prefsPushed = true;
    await AITabStore.destroyDatabase();
    _setRemoteClientForTesting({
      get: async () => [...MOCK_RS_RECORDS, ...AITAB_GENERATION_RECORDS],
    });
    context.restoreSignIn = skipSignIn();
    context.mockEngine = new MockEngineManager();
    context.win = await openAIWindow();
  });

  afterEach(async () => {
    try {
      await context.mockEngine?.cleanupMocks();
      context.restoreSignIn?.();
      if (context.win) {
        await BrowserTestUtils.closeWindow(context.win);
      }
    } finally {
      context.win = context.mockEngine = context.restoreSignIn = null;
      await AITabStore.destroyDatabase();
      _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
      if (prefsPushed) {
        prefsPushed = false;
        await SpecialPowers.popPrefEnv();
      }
    }
  });

  return context;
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
 * Reads the chat's AITab card.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @returns {Promise<?object>} The card's state, heading Fluent ID, page title,
 *   whether the title is a link, its button count and whether the chat shows
 *   a spinner, or null without a card.
 */
async function readAITabCard(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindow = content.document.querySelector("ai-window");
    const chatBrowser = aiWindow?.shadowRoot?.querySelector("#aichat-browser");
    if (!chatBrowser) {
      return null;
    }
    return SpecialPowers.spawn(chatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const card = chatContent?.shadowRoot?.querySelector("aitab-tool-ui");
      if (!card) {
        return null;
      }
      const cardElement = card.wrappedJSObject || card;
      await cardElement.updateComplete;
      return {
        state: cardElement.state,
        heading:
          card.shadowRoot.querySelector(".card-title span")?.dataset.l10nId,
        title: card.shadowRoot.querySelector(".page-title")?.textContent.trim(),
        hasTitleLink: !!card.shadowRoot.querySelector("a.page-title"),
        buttonCount: card.shadowRoot.querySelectorAll("moz-button").length,
        hasSpinner: !!chatContent.shadowRoot.querySelector(
          "chat-assistant-loader"
        ),
      };
    });
  });
}

/**
 * Reads the chat's action log.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @returns {Promise<?object>} Whether the log is loading, its row Fluent IDs
 *   and whether the chat shows an AITab card or a spinner, or null without a
 *   log.
 */
async function readAITabActionLog(browser) {
  const chatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(chatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const log = chatContent.shadowRoot.querySelector("ai-action-result");
    if (!log) {
      return null;
    }
    const logElement = log.wrappedJSObject || log;
    await logElement.updateComplete;
    return {
      isLoading: logElement.isLoading,
      rowLabels: logElement.rows.map(row => row.labelL10nId),
      hasCard: !!chatContent.shadowRoot.querySelector("aitab-tool-ui"),
      hasSpinner: !!chatContent.shadowRoot.querySelector(
        "chat-assistant-loader"
      ),
    };
  });
}

/**
 * Waits for the action log to show a row.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @param {string} label - The row's Fluent ID.
 * @returns {Promise<object>} The action log, as readAITabActionLog reads it.
 */
function waitForAITabActionLog(browser, label) {
  return TestUtils.waitForCondition(async () => {
    const log = await readAITabActionLog(browser);
    return log?.rowLabels.includes(label) ? log : false;
  }, `Wait for the AITab action log row ${label}`);
}

/**
 * Waits for the AITab card to reach a state.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @param {string} state - One of the card's STATE_* values.
 * @returns {Promise<object>} The card, as readAITabCard reads it.
 */
function waitForAITabCardState(browser, state) {
  // A fresh window's first card can take over 5 seconds on slow builds.
  return TestUtils.waitForCondition(
    async () => {
      const card = await readAITabCard(browser);
      return card?.state === state ? card : false;
    },
    `Wait for the AITab ${state} state`,
    100,
    300
  );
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
    content.setTimeout(() => link.click());
  });
}
