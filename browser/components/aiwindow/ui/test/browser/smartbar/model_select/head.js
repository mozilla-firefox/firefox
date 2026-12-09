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
