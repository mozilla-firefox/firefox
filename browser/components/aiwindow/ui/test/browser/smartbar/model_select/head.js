/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const {
  _clearModelsDataCacheForTesting,
  AUTO_MODEL_CHOICE_ID,
  FALLBACK_MODELS,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);

// Auto's chat record, routing to an existing model choice like the real one.
const MOCK_AUTO_RS_RECORD = {
  kind: "params",
  feature: MODEL_FEATURES.CHAT,
  model: "auto",
  inference_model: FALLBACK_MODELS[1].model,
  model_details: FALLBACK_MODELS[1],
  model_choice_id: AUTO_MODEL_CHOICE_ID,
  service_type: "ai",
  purpose: "chat",
  parameters: {},
  version: promptRecordVersion(MODEL_FEATURES.CHAT),
};

const AUTO_MODEL_PREF = "browser.smartwindow.firstrun.singlePageWithAutoModel";
const DEFAULT_MODEL_CHOICE_ID = "2";

/**
 * Opens a Smart Window before each test of the enclosing `describe`, with a
 * model choice and the auto model’s routing record in Remote Settings. The
 * window closes before its prefs are restored, so a model change can't reach
 * it.
 *
 * @param {object} options
 * @param {boolean} [options.enabled] - Value of the auto model pref
 * @param {string} options.modelChoice - Default model choice
 * @param {?object} [options.autoRecord] - The auto model’s routing record in
 *   Remote Settings, or null for none
 * @param {boolean|object} [options.engine] - As for `useAIWindowPerTest()`.
 * @returns {AIWindowTestPage} The running test's window.
 */
function useModelChoiceWindow({
  enabled = true,
  modelChoice,
  autoRecord = MOCK_AUTO_RS_RECORD,
  engine,
}) {
  usePrefs([
    [AUTO_MODEL_PREF, enabled],
    ["browser.smartwindow.firstrun.modelChoice", modelChoice],
  ]);

  beforeEach(() => {
    _setRemoteClientForTesting({
      get: async () =>
        autoRecord ? [...MOCK_RS_RECORDS, autoRecord] : MOCK_RS_RECORDS,
    });
    _clearModelsDataCacheForTesting();
  });

  afterEach(() => {
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
    _clearModelsDataCacheForTesting();
  });

  return useAIWindowPerTest({ engine });
}

/**
 * Waits for the expected model in the smartbar model select.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} expectedModel - The expected model name
 */
async function waitForSelectedModel(browser, expectedModel) {
  await SpecialPowers.spawn(browser, [expectedModel], async expected => {
    const aiWindowElement = content.document.querySelector("ai-window");
    await ContentTaskUtils.waitForMutationCondition(
      aiWindowElement,
      { attributes: true },
      () => aiWindowElement.selectedModelId === expected
    );
  });
}

/**
 * Gets the smartbar model select data.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<object>} Returns model select data
 */
async function getSmartbarModelSelectData(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = aiWindowElement.smartbar;
    const modelSelect = smartbar.querySelector("input-model-select");

    return {
      availableModels: modelSelect.availableModels,
      selectedModelId: aiWindowElement.selectedModelId,
    };
  });
}

// Routes the auto model to a model no other choice uses, so its name can only
// come from the auto model’s record.
const ROUTED_AUTO_RS_RECORD = {
  ...MOCK_AUTO_RS_RECORD,
  inference_model: "routed-model",
  model_details: {
    ...MOCK_AUTO_RS_RECORD.model_details,
    model: "routed-model",
    shortName: "Routed Model",
  },
};

const MODEL_ONLY_ACTION_LOG = [
  {
    label: { args: { count: 1 }, id: "action-log-completed-steps" },
    steps: [{ args: { model: "Routed Model" }, id: "action-log-picked-model" }],
  },
];

/**
 * Offers the auto model in the file's tests, with Remote Settings routing it to
 * a model no other choice uses.
 */
function useRoutedAutoModel() {
  useFilePrefs([[AUTO_MODEL_PREF, true]]);

  add_setup(() => {
    _setRemoteClientForTesting({
      get: async () => [...MOCK_RS_RECORDS, ROUTED_AUTO_RS_RECORD],
    });
    _clearModelsDataCacheForTesting();
    registerCleanupFunction(() => {
      _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
      _clearModelsDataCacheForTesting();
    });
  });
}

/**
 * Waits for the reply and returns the label and steps of each action log.
 *
 * @param {MozBrowser} browser
 * @param {string} reply - Text of the assistant reply
 * @returns {Promise<Array<{label: object, steps: Array<object>}>>}
 */
async function getActionLogs(browser, reply) {
  return SpecialPowers.spawn(
    await getAichatBrowser(browser),
    [reply],
    async expectedReply => {
      const { shadowRoot } = content.document.querySelector("ai-chat-content");
      await ContentTaskUtils.waitForCondition(
        () =>
          Array.from(shadowRoot.querySelectorAll("ai-chat-message")).some(
            el => el.wrappedJSObject.message === expectedReply
          ),
        "The reply is rendered"
      );
      const actionLogs = Array.from(
        shadowRoot.querySelectorAll("ai-action-result")
      );
      await ContentTaskUtils.waitForMutationCondition(
        shadowRoot,
        { attributeFilter: ["shimmering"], attributes: true, subtree: true },
        () => actionLogs.every(log => !log.hasAttribute("shimmering"))
      );

      const toL10n = el => ({
        args: JSON.parse(el.getAttribute("data-l10n-args")),
        id: el.getAttribute("data-l10n-id"),
      });
      const result = [];
      for (const log of actionLogs) {
        log.shadowRoot.querySelector(".action-result-header").click();
        await ContentTaskUtils.waitForMutationCondition(
          log.shadowRoot,
          { childList: true, subtree: true },
          () => log.shadowRoot.querySelector(".action-result-expanded")
        );
        result.push({
          label: toL10n(log.shadowRoot.querySelector(".action-result-label")),
          steps: Array.from(
            log.shadowRoot.querySelectorAll(
              ".action-result-expanded-row-label"
            ),
            toL10n
          ),
        });
      }
      return result;
    }
  );
}

/**
 * Runs a chat turn with a tool call and returns the steps of its action log.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} engineManager
 * @param {string} [tabModelChoice] - Model choice picked in the smartbar
 * @returns {Promise<Array<{args: ?object, id: string}>>}
 */
async function getToolTurnSteps(browser, engineManager, tabModelChoice) {
  if (tabModelChoice) {
    await switchSmartbarModel(browser, tabModelChoice);
  }
  Services.fog.testResetFOG();
  await typeInSmartbar(browser, "Which tabs are open?");
  await submitSmartbar(browser);
  await engineManager.respondToWithToolCall({
    toolName: "get_open_tabs",
    toolParams: {},
  });
  await engineManager.respondTo({ purpose: "chat", response: "Done." });
  const [{ steps }] = await getActionLogs(browser, "Done.");
  await TestUtils.waitForCondition(
    () => Glean.smartWindow.timeToFirstActionLog.testGetValue()?.length,
    "The action log records its latency"
  );
  Assert.equal(
    Glean.smartWindow.timeToFirstActionLog.testGetValue().length,
    1,
    "The turn records its action log latency once"
  );
  return steps;
}

/**
 * Waits for the loader to show before the model answers.
 *
 * @param {MozBrowser} browser
 */
async function assertLoaderShows(browser) {
  await SpecialPowers.spawn(await getAichatBrowser(browser), [], async () => {
    const { shadowRoot } = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      shadowRoot,
      { childList: true, subtree: true },
      () => !!shadowRoot.querySelector("chat-assistant-loader")
    );
  });
}
