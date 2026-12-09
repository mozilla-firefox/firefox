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
  MODEL_FEATURES,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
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
 * Opens a Smart Window with a model choice and the auto model’s routing record
 * in Remote Settings.
 *
 * @param {object} options
 * @param {boolean} [options.enabled] - Value of the auto model pref
 * @param {string} [options.modelChoice] - Default model choice
 * @param {?object} [options.autoRecord] - The auto model’s routing record in
 *   Remote Settings, or null for none
 * @param {(fixture: {win: Window, browser: MozBrowser, engineManager: MockEngineManager}) => Promise<void>} task
 */
async function withModelChoiceWindow(
  {
    enabled = true,
    modelChoice = Services.prefs.getStringPref(
      "browser.smartwindow.firstrun.modelChoice",
      ""
    ),
    autoRecord = MOCK_AUTO_RS_RECORD,
  },
  task
) {
  let prefsPushed = false;
  let engineManager;
  let win;
  try {
    await SpecialPowers.pushPrefEnv({
      set: [
        [AUTO_MODEL_PREF, enabled],
        ["browser.smartwindow.firstrun.modelChoice", modelChoice],
      ],
    });
    prefsPushed = true;
    engineManager = new MockEngineManager();
    _setRemoteClientForTesting({
      get: async () =>
        autoRecord ? [...MOCK_RS_RECORDS, autoRecord] : MOCK_RS_RECORDS,
    });
    _clearModelsDataCacheForTesting();
    win = await openAIWindow();
    await task({ win, browser: win.gBrowser.selectedBrowser, engineManager });
  } finally {
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    await engineManager?.cleanupMocks();
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
    _clearModelsDataCacheForTesting();
    if (prefsPushed) {
      await SpecialPowers.popPrefEnv();
    }
  }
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
