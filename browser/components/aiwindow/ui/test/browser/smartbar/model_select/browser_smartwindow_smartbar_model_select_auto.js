/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Auto model in the Smartbar model select.
 */

"use strict";

let win;

add_setup(async function () {
  _clearModelsDataCacheForTesting();
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
      ["places.semanticHistory.smartwindow.featureGate", false],
    ],
  });
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Auto in the Smartbar model select", () => {
  let engineManager;
  let browser;
  let prefsPushed = false;

  beforeEach(async () => {
    engineManager = new MockEngineManager();
    await SpecialPowers.pushPrefEnv({
      set: [
        [AUTO_MODEL_PREF, true],
        ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
      ],
    });
    prefsPushed = true;
  });

  afterEach(async () => {
    await engineManager.cleanupMocks();
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
    _clearModelsDataCacheForTesting();
    if (prefsPushed) {
      await SpecialPowers.popPrefEnv();
      prefsPushed = false;
    }
  });

  describe("when the Auto pref is off", () => {
    beforeEach(async () => {
      browser = await openModelChoiceTab({ enabled: false });
    });

    it("does not offer Auto and keeps the presets' order and labels", async () => {
      const { items } = await getModelSelectContents(browser);

      Assert.ok(
        !items.some(item => item.icon === "auto"),
        "Auto is not offered while the pref is off"
      );
      Assert.deepEqual(
        items.map(({ icon, detailsL10nId }) => [icon, detailsL10nId]),
        [
          ["mistral", "aiwindow-input-model-select-button-label-personal"],
          ["gemini", "aiwindow-input-model-select-button-label-fast"],
          ["qwen", "aiwindow-input-model-select-button-label-allpurpose"],
        ],
        "The presets keep their order and labels while the pref is off"
      );
    });

    it("offers Auto once the pref turns on", async () => {
      Services.prefs.setBoolPref(AUTO_MODEL_PREF, true);
      await TestUtils.waitForCondition(
        () =>
          AUTO_MODEL_CHOICE_ID in
          browser.contentDocument.querySelector("ai-window").availableModels,
        "Wait for Auto to be offered"
      );

      const { items } = await getModelSelectContents(browser);
      Assert.deepEqual(
        items.map(item => item.icon),
        ["auto", "qwen", "mistral", "gemini"],
        "Auto is offered without reopening the window"
      );
    });
  });

  describe("when the Auto pref is off and Auto is the default", () => {
    beforeEach(async () => {
      browser = await openModelChoiceTab({
        enabled: false,
        modelChoice: AUTO_MODEL_CHOICE_ID,
      });
    });

    it("keeps showing the saved Auto default after the presets", async () => {
      await waitForSelectedModel(browser, "auto");

      const { buttonL10nId, items } = await getModelSelectContents(browser);
      Assert.equal(
        buttonL10nId,
        "aiwindow-input-model-select-button-label-auto",
        "The picker shows the saved Auto default"
      );
      Assert.deepEqual(
        items.map(item => item.icon),
        ["mistral", "gemini", "qwen", "auto"],
        "Auto stays listed after the presets"
      );
    });
  });

  describe("when the Auto pref is on", () => {
    beforeEach(async () => {
      browser = await openModelChoiceTab({ enabled: true });
    });

    it("lists Auto first as recommended", async () => {
      const { items } = await getModelSelectContents(browser);
      const [auto, ...presets] = items;

      Assert.equal(auto.icon, "auto", "Auto leads the preset models");
      Assert.equal(
        auto.labelL10nId,
        "aiwindow-input-model-select-button-label-auto",
        "Auto uses its own label instead of the routed model's name"
      );
      Assert.equal(
        auto.detailsL10nId,
        "aiwindow-input-model-select-auto-description",
        "Auto shows its description"
      );
      Assert.deepEqual(
        auto.badges,
        ["aiwindow-input-model-select-recommended-badge"],
        "Auto is marked as recommended"
      );
      Assert.ok(
        presets.every(
          item =>
            !item.badges.includes(
              "aiwindow-input-model-select-recommended-badge"
            )
        ),
        "Only Auto is marked as recommended"
      );
      Assert.deepEqual(
        presets.map(({ icon, detailsL10nId }) => [icon, detailsL10nId]),
        [
          ["qwen", "aiwindow-input-model-select-flexible-description"],
          ["mistral", "aiwindow-input-model-select-personal-description"],
          ["gemini", "aiwindow-input-model-select-fast-description"],
        ],
        "The presets follow the Auto-Model order and descriptions"
      );
    });

    it("falls back to the default model from a tab's Auto choice when the pref turns off", async () => {
      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;
      await waitForSelectedModel(browser, defaultModel);

      await switchSmartbarModel(browser, "4");
      await waitForSelectedModel(browser, "auto");

      Services.prefs.setBoolPref(AUTO_MODEL_PREF, false);
      await waitForSelectedModel(browser, defaultModel);

      const { items } = await getModelSelectContents(browser);
      Assert.deepEqual(
        items.map(item => item.icon),
        ["mistral", "gemini", "qwen"],
        "Auto is removed from the list"
      );
    });

    it("loads the routed model's system prompt when switching to Auto", async () => {
      const sandbox = sinon.createSandbox();
      const loadSystemPrompt = sandbox.spy(
        ChatConversation.prototype,
        "loadSystemPrompt"
      );
      try {
        Services.fog.testResetFOG();
        await typeInSmartbar(browser, "First message");
        await submitSmartbar(browser);
        await engineManager.respondTo({ purpose: "chat", response: "Hi." });
        await TestUtils.waitForCondition(
          () => Glean.smartWindow.modelResponse.testGetValue()?.length,
          "Wait for the first turn to complete"
        );
        loadSystemPrompt.resetHistory();

        await switchSmartbarModel(browser, "4");
        await TestUtils.waitForCondition(
          () => loadSystemPrompt.called,
          "Wait for the system prompt to reload"
        );

        Assert.deepEqual(
          loadSystemPrompt.lastCall.args[0],
          { model: MOCK_AUTO_RS_RECORD.inference_model },
          "Switching to Auto loads the routed model's system prompt"
        );
      } finally {
        sandbox.restore();
      }
    });
  });

  describe("when Auto is the default", () => {
    beforeEach(async () => {
      browser = await openModelChoiceTab({ enabled: true, modelChoice: "4" });
    });

    it("shows Auto on the button and marks it Default", async () => {
      await waitForSelectedModel(browser, "auto");

      const { buttonL10nId, buttonLabel, items } =
        await getModelSelectContents(browser);
      Assert.equal(
        buttonL10nId,
        "aiwindow-input-model-select-button-label-auto",
        "The button reads Auto"
      );
      Assert.equal(buttonLabel, null, "The routed brand name is not shown");
      Assert.deepEqual(
        items.find(item => item.icon === "auto").badges,
        ["aiwindow-input-model-select-default-badge"],
        "Auto as the default is marked Default instead of Recommended"
      );
    });
  });

  describe("without Auto's routing record", () => {
    beforeEach(async () => {
      browser = await openModelChoiceTab({ enabled: true, autoRecord: null });
    });

    it("does not offer Auto", async () => {
      const { items } = await getModelSelectContents(browser);

      Assert.deepEqual(
        items.map(item => item.icon),
        ["qwen", "mistral", "gemini"],
        "Auto is not offered without its routing record"
      );
    });
  });
});

// The sidebar's one ai-window follows whichever tab is selected, so each test
// gets a window of its own.
describe("Auto in the sidebar model select", () => {
  it("drops the focused tab's Auto choice when the pref turns off", async () => {
    await withModelChoiceWindow({ enabled: true }, async ({ win: testWin }) => {
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        testWin.gBrowser,
        "https://example.com/"
      );
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        testWin.gBrowser,
        "https://example.org/"
      );
      const browserSidebar = await waitForSidebarReady(testWin);
      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;

      await waitForSelectedModel(browserSidebar, defaultModel);
      await switchSmartbarModel(browserSidebar, "4");
      await waitForSelectedModel(browserSidebar, "auto");

      Services.prefs.setBoolPref(AUTO_MODEL_PREF, false);
      await waitForSelectedModel(browserSidebar, defaultModel);

      await BrowserTestUtils.switchTab(testWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, defaultModel);
      await BrowserTestUtils.switchTab(testWin.gBrowser, tabB);
      await waitForSelectedModel(browserSidebar, defaultModel);

      // Tab B dropped its override, so it follows a new default.
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.firstrun.modelChoice", "3"]],
      });
      try {
        await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["3"].model);
      } finally {
        await SpecialPowers.popPrefEnv();
      }
    });
  });

  it("ignores a background tab's Auto choice when the pref turns off", async () => {
    await withModelChoiceWindow({ enabled: true }, async ({ win: testWin }) => {
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        testWin.gBrowser,
        "https://example.com/"
      );
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        testWin.gBrowser,
        "https://example.org/"
      );
      const browserSidebar = await waitForSidebarReady(testWin);
      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;

      await waitForSelectedModel(browserSidebar, defaultModel);
      await switchSmartbarModel(browserSidebar, "4");
      await waitForSelectedModel(browserSidebar, "auto");

      // Turn Auto off while tab B, which keeps the Auto override, is in the
      // background.
      await BrowserTestUtils.switchTab(testWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, defaultModel);
      Services.prefs.setBoolPref(AUTO_MODEL_PREF, false);
      await TestUtils.waitForCondition(
        () =>
          !(
            AUTO_MODEL_CHOICE_ID in
            browserSidebar.contentDocument.querySelector("ai-window")
              .availableModels
          ),
        "Wait for Auto to leave the available models"
      );

      await BrowserTestUtils.switchTab(testWin.gBrowser, tabB);
      await waitForSelectedModel(browserSidebar, defaultModel);

      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.firstrun.modelChoice", "3"]],
      });
      try {
        await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["3"].model);
      } finally {
        await SpecialPowers.popPrefEnv();
      }
    });
  });
});

/**
 * Sets the Auto pref, the default model choice and the auto model’s routing
 * record, which the suite's afterEach restores, then opens a fresh Smart
 * Window tab.
 *
 * @param {object} options
 * @param {boolean} options.enabled - Value of the auto model pref
 * @param {string} [options.modelChoice] - Default model choice
 * @param {?object} [options.autoRecord] - The auto model’s routing record in
 *   Remote Settings, or null for none
 * @returns {Promise<MozBrowser>} The tab's browser
 */
async function openModelChoiceTab({
  enabled,
  modelChoice = DEFAULT_MODEL_CHOICE_ID,
  autoRecord = MOCK_AUTO_RS_RECORD,
}) {
  _setRemoteClientForTesting({
    get: async () =>
      autoRecord ? [...MOCK_RS_RECORDS, autoRecord] : MOCK_RS_RECORDS,
  });
  Services.prefs.setBoolPref(AUTO_MODEL_PREF, enabled);
  Services.prefs.setStringPref(
    "browser.smartwindow.firstrun.modelChoice",
    modelChoice
  );
  _clearModelsDataCacheForTesting();
  await openOnlyAIWindowTab(win);
  return win.gBrowser.selectedBrowser;
}

/**
 * Reads the smartbar model select button and panel items.
 *
 * @param {MozBrowser} browser - The browser element
 */
async function getModelSelectContents(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const modelSelect = await ContentTaskUtils.waitForCondition(
      () =>
        aiWindowElement.shadowRoot
          .querySelector("#ai-window-smartbar")
          ?.querySelector("input-model-select"),
      "Wait for the model select"
    );
    await ContentTaskUtils.waitForCondition(
      () => modelSelect.shadowRoot?.querySelector("button.model-item"),
      "Wait for the model items"
    );
    const button = modelSelect.shadowRoot.querySelector("moz-button");
    const items = [
      ...modelSelect.shadowRoot.querySelectorAll("button.model-item"),
    ].map(item => ({
      icon: item
        .querySelector(".model-item-icon")
        .getAttribute("src")
        .match(/model-choice-(.+)\.svg/)[1],
      labelL10nId: item
        .querySelector(".model-item-label")
        .getAttribute("data-l10n-id"),
      detailsL10nId: item
        .querySelector(".model-item-details")
        .getAttribute("data-l10n-id"),
      badges: [...item.querySelectorAll("moz-badge")].map(badge =>
        badge.getAttribute("data-l10n-id")
      ),
    }));
    return {
      buttonL10nId: button.getAttribute("data-l10n-id"),
      buttonLabel: button.getAttribute("label"),
      items,
    };
  });
}
