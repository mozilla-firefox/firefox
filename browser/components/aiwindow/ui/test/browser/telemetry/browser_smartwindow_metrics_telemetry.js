/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartWindowTelemetry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowTelemetry.sys.mjs"
);

describe("SmartWindowMetricsTelemetry", () => {
  let win;

  beforeEach(async () => {
    SmartWindowTelemetry._initialized = false;
  });

  describe("with the custom model chosen", () => {
    usePrefs([["browser.smartwindow.firstrun.modelChoice", "0"]]);

    it("records model metric when opening smart window", async () => {
      win = await openAIWindow();

      const modelMetric = Glean.smartWindow.model.testGetValue();
      Assert.equal(
        modelMetric,
        "custom-model",
        "The model metric should be custom-model"
      );
      await BrowserTestUtils.closeWindow(win);
    });
  });

  describe("with memories from conversations on", () => {
    usePrefs([["browser.smartwindow.memories.generateFromConversation", true]]);

    it("records memoriesOptin.generateFromConversation as true", async () => {
      SmartWindowTelemetry.updateMemoriesFromConversationMetric();

      Assert.strictEqual(
        Glean.smartWindow.memoriesOptin.generate_from_conversation.testGetValue(),
        true,
        "memoriesOptin.generate_from_conversation should be true"
      );
    });
  });

  describe("with memories from conversations off", () => {
    usePrefs([
      ["browser.smartwindow.memories.generateFromConversation", false],
    ]);

    it("records memoriesOptin.generateFromConversation as false", async () => {
      SmartWindowTelemetry.updateMemoriesFromConversationMetric();

      Assert.strictEqual(
        Glean.smartWindow.memoriesOptin.generate_from_conversation.testGetValue(),
        false,
        "memoriesOptin.generate_from_conversation should be false"
      );
    });
  });

  describe("with memories from history on", () => {
    usePrefs([["browser.smartwindow.memories.generateFromHistory", true]]);

    it("records memoriesOptin.generateFromHistory as true", async () => {
      SmartWindowTelemetry.updateMemoriesFromHistoryMetric();

      Assert.strictEqual(
        Glean.smartWindow.memoriesOptin.generate_from_history.testGetValue(),
        true,
        "memoriesOptin.generate_from_history should be true"
      );
    });
  });

  describe("with memories from history off", () => {
    usePrefs([["browser.smartwindow.memories.generateFromHistory", false]]);

    it("records memoriesOptin.generateFromHistory as false", async () => {
      SmartWindowTelemetry.updateMemoriesFromHistoryMetric();

      Assert.strictEqual(
        Glean.smartWindow.memoriesOptin.generate_from_history.testGetValue(),
        false,
        "memoriesOptin.generate_from_history should be false"
      );
    });
  });

  describe("as the default window", () => {
    usePrefs([["browser.smartwindow.isDefaultWindow", true]]);

    it("records setDefaultOptin as true", async () => {
      SmartWindowTelemetry.updateSetDefaultOptinMetric();

      Assert.strictEqual(
        Glean.smartWindow.setDefaultOptin.testGetValue(),
        true,
        "setDefaultOptin should be true"
      );
    });
  });

  describe("not as the default window", () => {
    usePrefs([["browser.smartwindow.isDefaultWindow", false]]);

    it("records setDefaultOptin as false", async () => {
      SmartWindowTelemetry.updateSetDefaultOptinMetric();

      Assert.strictEqual(
        Glean.smartWindow.setDefaultOptin.testGetValue(),
        false,
        "setDefaultOptin should be false"
      );
    });
  });

  it("records enabled as true", async () => {
    SmartWindowTelemetry.updateEnabledMetric();

    Assert.strictEqual(
      Glean.smartWindow.enabled.testGetValue(),
      true,
      "enabled should be true"
    );
  });

  describe("with Smart Window disabled", () => {
    usePrefs([["browser.smartwindow.enabled", false]]);

    it("records enabled as false", async () => {
      SmartWindowTelemetry.updateEnabledMetric();

      Assert.strictEqual(
        Glean.smartWindow.enabled.testGetValue(),
        false,
        "enabled should be false"
      );
    });
  });

  it("records enabled when the pref flips to true", async () => {
    SmartWindowTelemetry.init();
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.enabled", true]],
    });

    Assert.strictEqual(
      Glean.smartWindow.enabled.testGetValue(),
      true,
      "enabled should be updated by the pref observer"
    );
    await SpecialPowers.popPrefEnv();
  });
});
