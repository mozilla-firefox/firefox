/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Auto model in the Smartbar model select.
 */

"use strict";

let win;

useFilePrefs([
  ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
]);

add_setup(async function () {
  _clearModelsDataCacheForTesting();
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Auto in the Smartbar model select", () => {
  let browser;

  usePrefs([
    [AUTO_MODEL_PREF, true],
    ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
  ]);

  afterEach(async () => {
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
    _clearModelsDataCacheForTesting();
  });

  const mock = useMockEngine();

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
      await waitForAutoModelAvailability(browser, true);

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

    describe("after a first turn", () => {
      const sandbox = useSandbox();

      it("loads the routed model's system prompt when switching to Auto", async () => {
        const loadSystemPrompt = sandbox.spy(
          ChatConversation.prototype,
          "loadSystemPrompt"
        );
        Services.fog.testResetFOG();
        await typeInSmartbar(browser, "First message");
        await submitSmartbar(browser);
        await mock.engine.respondTo({ purpose: "chat", response: "Hi." });
        await waitForSmartbarIdle(browser);
        loadSystemPrompt.resetHistory();

        const chromeWindow = browser.documentGlobal;
        const tab = chromeWindow.gBrowser.getTabForBrowser(browser);
        const modelChanged = BrowserTestUtils.waitForEvent(
          chromeWindow,
          AIWINDOW_EVENT.MODEL_CHANGED,
          false,
          ({ detail }) => detail.tab === tab && detail.modelChoiceId === "4"
        );
        await switchSmartbarModel(browser, "4");
        await modelChanged;

        Assert.deepEqual(
          loadSystemPrompt.lastCall.args[0],
          { model: MOCK_AUTO_RS_RECORD.inference_model },
          "Switching to Auto loads the routed model's system prompt"
        );
      });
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
  const page = useModelChoiceWindow({
    enabled: true,
    modelChoice: DEFAULT_MODEL_CHOICE_ID,
    engine: true,
  });

  it("drops the focused tab's Auto choice when the pref turns off", async () => {
    const testWin = page.win;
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
    Services.prefs.setStringPref(
      "browser.smartwindow.firstrun.modelChoice",
      "3"
    );
    await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["3"].model);
  });

  it("ignores a background tab's Auto choice when the pref turns off", async () => {
    const testWin = page.win;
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
    await waitForAutoModelAvailability(browserSidebar, false);

    await BrowserTestUtils.switchTab(testWin.gBrowser, tabB);
    await waitForSelectedModel(browserSidebar, defaultModel);

    Services.prefs.setStringPref(
      "browser.smartwindow.firstrun.modelChoice",
      "3"
    );
    await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["3"].model);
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
  const modelSelect = await getRenderedModelSelect(browser);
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
}

/**
 * @param {MozBrowser} browser - The browser hosting the model picker.
 * @returns {Promise<Element>} The rendered model picker.
 */
async function getRenderedModelSelect(browser) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const modelSelect = smartbar.querySelector("input-model-select");
  await modelSelect.updateComplete;
  return modelSelect;
}

/**
 * @param {MozBrowser} browser - The browser hosting the model picker.
 * @param {boolean} offered - Whether Auto should be offered in the picker.
 */
async function waitForAutoModelAvailability(browser, offered) {
  const modelSelect = await getRenderedModelSelect(browser);
  const { shadowRoot } = modelSelect;
  await waitForChange(
    shadowRoot,
    () =>
      !!shadowRoot.querySelector(
        'button.model-item img[src$="model-choice-auto.svg"]'
      ) === offered,
    "The model picker updates availability of Auto"
  );
}
