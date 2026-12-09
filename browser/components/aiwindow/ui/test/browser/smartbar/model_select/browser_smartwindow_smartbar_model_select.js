/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the input-model-select component in the Smartbar.
 */

"use strict";

const CUSTOM_ENDPOINT = "https://custom.endpoint/v1";
const CUSTOM_MODEL_FULL_NAME =
  "hf.co/bartowski/Llama-3.2-1B-Instruct-GGUF:Q4_K_M";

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

describe("Smartbar model select", () => {
  let mockEngineManager;
  let browser;
  let prefsPushed = false;

  beforeEach(() => {
    mockEngineManager = new MockEngineManager();
  });

  afterEach(async () => {
    if (prefsPushed) {
      await SpecialPowers.popPrefEnv();
      prefsPushed = false;
    }
    await mockEngineManager.cleanupMocks();
  });

  describe("with the preset models", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [
          ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
        ],
      });
      prefsPushed = true;
      browser = await openModelSelectTab();
    });

    it("shows the default model from the model choice pref", async () => {
      const expectedDefaultModel =
        FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;

      const { selectedModelId } = await getSmartbarModelSelectData(browser);

      Assert.equal(
        selectedModelId,
        expectedDefaultModel,
        "Should show the default model based on modelChoice pref"
      );
    });

    it("marks the default model with a badge in the panel", async () => {
      const defaultItemHasBadge = await SpecialPowers.spawn(
        browser,
        [FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].brandName.toLowerCase()],
        async iconName => {
          const aiWindowElement = content.document.querySelector("ai-window");
          const smartbar = aiWindowElement.shadowRoot.querySelector(
            "#ai-window-smartbar"
          );
          const modelSelect = smartbar.querySelector("input-model-select");
          const triggerButton =
            modelSelect.shadowRoot.querySelector("moz-button");
          triggerButton.click();

          const panelList = modelSelect.shadowRoot.querySelector("panel-list");
          await ContentTaskUtils.waitForMutationCondition(
            panelList,
            { attributes: true },
            () => panelList.hasAttribute("open")
          );

          const defaultItem = panelList.querySelector(
            `button.model-item:has(.model-item-icon[src*="model-choice-${iconName}.svg"])`
          );
          return !!defaultItem.querySelector("moz-badge");
        }
      );

      Assert.ok(
        defaultItemHasBadge,
        "Default model item should have the badge"
      );
    });

    it("moves the panel checkmark to the selected model", async () => {
      // A fresh tab starts on the user's currently selected model (the saved
      // modelChoice pref), so the check sits on that selection.
      Assert.deepEqual(
        await getCheckedModelChoiceIds(browser),
        [DEFAULT_MODEL_CHOICE_ID],
        "The checkmark should be on the currently selected model"
      );

      // Switching models should move the check to the new selection, proving
      // the check tracks the selected model rather than any fixed default.
      await switchSmartbarModel(browser, "1");
      Assert.deepEqual(
        await getCheckedModelChoiceIds(browser),
        ["1"],
        "The checkmark should follow the newly selected model"
      );
    });

    it("changes the selected model when switching models", async () => {
      const { selectedModelId: initialModelId } =
        await getSmartbarModelSelectData(browser);

      await switchSmartbarModel(browser, "1");
      const { selectedModelId: updatedModelId } =
        await getSmartbarModelSelectData(browser);

      Assert.notEqual(
        initialModelId,
        updatedModelId,
        "Model should have changed"
      );
    });

    it("sends the next turn to the new model with the earlier messages", async () => {
      await typeInSmartbar(browser, "First message");
      await submitSmartbar(browser);
      const firstRequest = await mockEngineManager.captureRequest({
        purpose: "chat",
      });
      const firstModel = getLastChatEngineOptions().modelId;
      firstRequest.respond(["Hello", "from mock server."]);

      await switchSmartbarModel(browser, "1");

      await typeInSmartbar(browser, "Second message");
      await submitSmartbar(browser);
      const secondRequest = await mockEngineManager.captureRequest({
        purpose: "chat",
      });
      const secondModel = getLastChatEngineOptions().modelId;
      secondRequest.respond(["Hello", "from mock server."]);

      const userMessages = secondRequest.request.args
        .filter(message => message.role === "user")
        .map(message => message.content);

      Assert.notEqual(
        firstModel,
        secondModel,
        "Model should change after model switch"
      );
      Assert.ok(
        userMessages.some(message => message.includes("First message")),
        "Should include first message"
      );
      Assert.ok(
        userMessages.some(message => message.includes("Second message")),
        "Should include second message"
      );
    });

    it("follows a change of the default model choice", async () => {
      const { selectedModelId: initialModelId } =
        await getSmartbarModelSelectData(browser);
      Assert.equal(
        initialModelId,
        FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model,
        "Should be the initial default model"
      );

      const newModelChoiceId = "1";
      const expectedNewModel = FALLBACK_MODELS[newModelChoiceId].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        newModelChoiceId
      );

      await waitForSelectedModel(browser, expectedNewModel);

      const { selectedModelId: updatedModelId } =
        await getSmartbarModelSelectData(browser);
      Assert.equal(
        updatedModelId,
        expectedNewModel,
        "Selected model should update when pref changes"
      );
    });
  });

  describe("with a custom endpoint", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.customEndpoint", CUSTOM_ENDPOINT]],
      });
      prefsPushed = true;
      browser = await openModelSelectTab();
    });

    it("offers the custom model", async () => {
      const { availableModels } = await getSmartbarModelSelectData(browser);

      const hasCustomModel = Object.values(availableModels).some(
        m => m.model === "custom-model"
      );

      Assert.ok(hasCustomModel, "Custom model should show when configured");
    });
  });

  describe("with a custom model name", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [
          ["browser.smartwindow.customEndpoint", CUSTOM_ENDPOINT],
          ["browser.smartwindow.model", CUSTOM_MODEL_FULL_NAME],
          ["browser.smartwindow.firstrun.modelChoice", "0"],
        ],
      });
      prefsPushed = true;
      browser = await openModelSelectTab();
    });

    it("shows the first word on the button and the full name in its tooltip and menu item", async () => {
      const labels = await getCustomModelLabels(browser);

      Assert.equal(
        labels.buttonLabel,
        "Llama",
        "Button should show the first word of the custom model name"
      );
      Assert.equal(
        labels.buttonTitle,
        CUSTOM_MODEL_FULL_NAME,
        "Button tooltip should show the full custom model name"
      );
      Assert.equal(
        labels.itemLabel,
        CUSTOM_MODEL_FULL_NAME,
        "Menu item should show the full custom model name"
      );
    });

    it("shortens a model file path to the model name on the button", async () => {
      await assertShortenedButtonLabel(
        browser,
        "/models/Qwen2.5-7B-Instruct-Q4_K_M.gguf",
        "Qwen2.5"
      );
    });

    it("drops the organization prefix from the button label", async () => {
      await assertShortenedButtonLabel(
        browser,
        "meta-llama/Llama-3.1-8B-Instruct",
        "Llama"
      );
    });

    it("drops the tag after a colon from the button label", async () => {
      await assertShortenedButtonLabel(browser, "llama3.2:3b", "llama3.2");
    });

    it("shortens a hyphenated model name to its first word on the button", async () => {
      await assertShortenedButtonLabel(browser, "gpt-oss-120b", "gpt");
    });

    it("keeps a one-word model name whole on the button", async () => {
      await assertShortenedButtonLabel(browser, "mistral", "mistral");
    });

    it("falls back to the Custom label without a model name", async () => {
      Services.prefs.setStringPref("browser.smartwindow.model", "");

      const labels = await getCustomModelLabels(browser);

      Assert.equal(
        labels.buttonL10nId,
        "aiwindow-input-model-select-button-label-custom",
        "Button should fall back to the Custom label without a model name"
      );
      Assert.equal(
        labels.buttonTitle,
        null,
        "Button should have no tooltip without a model name"
      );
      Assert.equal(
        labels.itemL10nId,
        "aiwindow-input-model-select-button-label-custom",
        "Menu item should fall back to the Custom label without a model name"
      );
    });
  });

  describe("without a custom endpoint", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        clear: [["browser.smartwindow.customEndpoint"]],
      });
      prefsPushed = true;
      browser = await openModelSelectTab();
    });

    it("hides the custom model", async () => {
      const { availableModels } = await getSmartbarModelSelectData(browser);

      const hasCustomModel = Object.values(availableModels).some(
        m => m.model === "custom-model"
      );

      Assert.ok(
        !hasCustomModel,
        "Custom model should NOT be available without a custom endpoint"
      );
    });
  });

  describe("when switching between a preset and a custom model", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [
          ["browser.smartwindow.customEndpoint", CUSTOM_ENDPOINT],
          ["browser.smartwindow.model", "custom-model"],
          ["browser.smartwindow.apiKey", "custom-key"],
        ],
      });
      prefsPushed = true;
      browser = await openModelSelectTab();
    });

    it("routes each request to its model's endpoint", async () => {
      // The custom model choice option "0" is available when configured
      const { availableModels } = await getSmartbarModelSelectData(browser);
      Assert.ok(availableModels["0"], "Custom model is available");

      // Test initial preset turn
      await typeInSmartbar(browser, "Preset message");
      await submitSmartbar(browser);
      const presetRequest = await mockEngineManager.captureRequest({
        purpose: "chat",
      });
      const presetBaseURL = getLastChatEngineOptions().baseURL;
      Assert.equal(
        presetBaseURL,
        openAIEngine.endpoint,
        "MLPA endpoint should receive the preset request"
      );
      presetRequest.respond("Preset reply");
      await waitForSmartbarIdle(browser);

      // Test switch to custom model
      await switchSmartbarModel(browser, "0");
      await typeInSmartbar(browser, "Custom message");
      await submitSmartbar(browser);
      const customRequest = await mockEngineManager.captureRequest({
        purpose: "chat",
      });
      const customBaseURL = getLastChatEngineOptions().baseURL;
      Assert.equal(
        customBaseURL,
        CUSTOM_ENDPOINT,
        "Custom endpoint should receive the custom-model request"
      );
      customRequest.respond("Custom reply");

      // Custom model choice stays available
      const { availableModels: afterSwitch } =
        await getSmartbarModelSelectData(browser);
      Assert.ok(
        Object.values(afterSwitch).some(m => m.model === "custom-model"),
        "Custom option stays available"
      );
    });
  });

  // The sidebar's one ai-window follows whichever tab is selected, so each
  // test gets a window of its own.
  describe("in the sidebar", () => {
    let sidebarWin;

    beforeEach(async () => {
      sidebarWin = null;
      await SpecialPowers.pushPrefEnv({
        set: [
          ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
        ],
      });
      prefsPushed = true;
      sidebarWin = await openAIWindow();
    });

    afterEach(async () => {
      if (sidebarWin) {
        await BrowserTestUtils.closeWindow(sidebarWin);
      }
    });

    it("follows a default change in the full page and the sidebar", async () => {
      const browserFullpage = sidebarWin.gBrowser.selectedBrowser;

      // Open second tab with sidebar
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      // Both tabs match the default
      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;
      await waitForSelectedModel(browserFullpage, defaultModel);
      await waitForSelectedModel(browserSidebar, defaultModel);

      // Change the default model
      const newModel = FALLBACK_MODELS["1"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "1"
      );
      await waitForSelectedModel(browserFullpage, newModel);
      await waitForSelectedModel(browserSidebar, newModel);
    });

    it("keeps a tab's model switch across tab switches", async () => {
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;
      const fastModel = FALLBACK_MODELS["1"].model;

      // Tab B starts with the default and then overrides
      await waitForSelectedModel(browserSidebar, defaultModel);
      await switchSmartbarModel(browserSidebar, "1");

      // Tab A stays on the default
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, defaultModel);

      // Tab B restores its override choice
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabB);
      await waitForSelectedModel(browserSidebar, fastModel);
    });

    // Change default while override tab is focused: Override tab keeps model
    // choice and the background tab mirrors default when switching back to tab.
    it("keeps the focused tab's override when the default changes", async () => {
      // Tab A mirrors the default and tab B overrides model choice
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      // Tab B stays focused as the override tab.
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      await switchSmartbarModel(browserSidebar, "1");

      // Change the default model
      const newDefaultModel = FALLBACK_MODELS["3"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );

      // Focused override tab B does not change
      Assert.equal(
        (await getSmartbarModelSelectData(browserSidebar)).selectedModelId,
        FALLBACK_MODELS["1"].model,
        "Override tab B should keep its picked model"
      );

      // Tab A updates to the new default on switching back
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, newDefaultModel);
    });

    // Change default while tab without override is focused: Default tab choice
    // changes and the override tab restores its pick when switching back to
    // the tab.
    it("updates the focused tab without an override when the default changes", async () => {
      // Tab A overrides the default model
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);
      await switchSmartbarModel(browserSidebar, "1");

      // Tab B mirrors the default and stays focused while the default changes
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );

      // Change the default model
      const newDefaultModel = FALLBACK_MODELS["3"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );

      // Focused tab B changes to the new default
      await waitForSelectedModel(browserSidebar, newDefaultModel);

      // Background override tab A keeps its model when switching back
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["1"].model);
    });

    // Model override persists even after the global default changes to match.
    it("keeps an override after the default changes to match it", async () => {
      // Tab A overrides the default model
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);
      await switchSmartbarModel(browserSidebar, "1");

      // Tab B mirrors the default
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );

      // Move the default to match the override of tab A
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "1"
      );

      // Tab A keeps its override even though it now matches the default
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["1"].model);

      // Change the default model away again
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );
      // Tab A keeps the overridden model instead of following the default
      await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["1"].model);
    });

    // Typing in the smartbar should not persist a model override.
    it("does not keep a model override from typing in the smartbar", async () => {
      // Tab A mirrors the default
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      // Type into the smartbar without picking a model from the select
      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;
      await waitForSelectedModel(browserSidebar, defaultModel);
      await typeInSmartbar(browserSidebar, "Hello there");

      // Open tab B and change the global default
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );
      const newDefaultModel = FALLBACK_MODELS["3"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );
      await waitForSelectedModel(browserSidebar, newDefaultModel);

      // Tab A should mirror the new default
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, newDefaultModel);

      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabB);
      await waitForSelectedModel(browserSidebar, newDefaultModel);
    });
  });
});

/**
 * Opens a fresh Smart Window tab in the shared window.
 *
 * @returns {Promise<MozBrowser>} The tab's browser
 */
async function openModelSelectTab() {
  await openOnlyAIWindowTab(win);
  return win.gBrowser.selectedBrowser;
}

/**
 * Opens the model select panel, returns the choice IDs of the items showing the
 * selected-model checkmark, then closes the panel again.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<string[]>} Choice IDs of items with a checkmark
 */
async function getCheckedModelChoiceIds(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = aiWindowElement.shadowRoot.querySelector(
      "#ai-window-smartbar"
    );
    const modelSelect = smartbar.querySelector("input-model-select");
    const triggerButton = modelSelect.shadowRoot.querySelector("moz-button");
    const panelList = modelSelect.shadowRoot.querySelector("panel-list");

    // Selecting a model leaves the panel open, so only toggle it open when it
    // is currently closed.
    if (!panelList.hasAttribute("open")) {
      triggerButton.click();
      await ContentTaskUtils.waitForMutationCondition(
        panelList,
        { attributes: true },
        () => panelList.hasAttribute("open")
      );
    }
    await modelSelect.updateComplete;

    const checkedIds = [];
    for (const item of panelList.querySelectorAll("button.model-item")) {
      if (item.querySelector(".model-item-check")) {
        const iconSrc = item
          .querySelector(".model-item-icon")
          .getAttribute("src");
        const iconName = iconSrc.match(/model-choice-(.+)\.svg/)?.[1];
        checkedIds.push(
          { 0: "0", gemini: "1", qwen: "2", mistral: "3" }[iconName]
        );
      }
    }

    triggerButton.click();
    await ContentTaskUtils.waitForMutationCondition(
      panelList,
      { attributes: true },
      () => !panelList.hasAttribute("open")
    );

    return checkedIds;
  });
}

/**
 * Returns the options the chat engine was last created with, which carry the
 * model and endpoint its requests go to.
 *
 * @returns {object} The options passed to openAIEngine._createEngine
 */
function getLastChatEngineOptions() {
  return openAIEngine._createEngine
    .getCalls()
    .map(call => call.args[0])
    .findLast(options => options.purpose === "chat");
}

/**
 * Reads the custom model's labels from the model select button and menu item.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<{buttonLabel: ?string, buttonTitle: ?string, buttonL10nId: ?string, itemLabel: string, itemL10nId: ?string}>}
 */
async function getCustomModelLabels(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = aiWindowElement.shadowRoot.querySelector(
      "#ai-window-smartbar"
    );
    const modelSelect = smartbar.querySelector("input-model-select");
    await ContentTaskUtils.waitForCondition(
      () => modelSelect.shadowRoot?.querySelector("moz-button"),
      "Model select button should render"
    );
    await modelSelect.updateComplete;
    const button = modelSelect.shadowRoot.querySelector("moz-button");
    const customItemLabel = modelSelect.shadowRoot.querySelector(
      "button.model-item:has(.model-item-icon--custom) .model-item-label"
    );
    return {
      buttonLabel: button.getAttribute("label"),
      buttonTitle: button.shadowRoot
        .querySelector("button")
        .getAttribute("title"),
      buttonL10nId: button.getAttribute("data-l10n-id"),
      itemLabel: customItemLabel.textContent.trim(),
      itemL10nId: customItemLabel.getAttribute("data-l10n-id"),
    };
  });
}

/**
 * Sets the custom model name and checks how the model select button shortens
 * it.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} name - Custom model name to set
 * @param {string} expected - Expected button label
 */
async function assertShortenedButtonLabel(browser, name, expected) {
  Services.prefs.setStringPref("browser.smartwindow.model", name);

  const labels = await getCustomModelLabels(browser);
  Assert.equal(
    labels.buttonLabel,
    expected,
    `Button should shorten "${name}" to "${expected}"`
  );
}

/**
 * Waits for the smartbar to return to idle after a turn completes.
 *
 * @param {MozBrowser} browser - The browser element
 */
async function waitForSmartbarIdle(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    const inputCta = ContentTaskUtils.querySelectorDeep(
      content.document,
      "input-cta"
    );
    await ContentTaskUtils.waitForCondition(
      () => inputCta.getAttribute("action") !== "stop",
      "Smartbar should return to idle after generating"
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
    const smartbar = aiWindowElement.shadowRoot.querySelector(
      "#ai-window-smartbar"
    );
    const modelSelect = smartbar.querySelector("input-model-select");

    return {
      availableModels: modelSelect.availableModels,
      selectedModelId: aiWindowElement.selectedModelId,
    };
  });
}
