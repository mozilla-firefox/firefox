/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const ROUTED_MODEL = MOCK_AUTO_RS_RECORD.inference_model;
const PRESET_MODEL = FALLBACK_MODELS[3].model;

// Events about the user's model choice.
const CHOICE_EVENTS = ["chatSubmit", "modelResponse", "clientError"];
// Events about a model request.
const REQUEST_EVENTS = [
  "toolCall",
  "timeToFirstActionLog",
  "timeToFirstCharacter",
  "timeToTurnComplete",
];

// Errors that earlier files and test-verify reruns recorded count toward the
// per-session cap.
useFilePrefs([["browser.smartwindow.telemetry.clientErrorCap", 1000]]);

describe("when a chat turn records the model", () => {
  describe("with Auto as the default", () => {
    const page = useModelChoiceWindow({ modelChoice: "4", engine: true });

    it("reports Auto on choice events and the routed model on request events", async () => {
      const models = await runTurnAndCollectModels(page.browser, page.engine);

      Assert.deepEqual(
        models,
        Object.fromEntries([
          ...CHOICE_EVENTS.map(name => [name, "auto"]),
          ...REQUEST_EVENTS.map(name => [name, ROUTED_MODEL]),
        ]),
        "Choice events report Auto, request events the model Auto picked"
      );
    });
  });

  describe("with a preset as the default", () => {
    const page = useModelChoiceWindow({ modelChoice: "3", engine: true });

    it("reports a preset default model on every event", async () => {
      const models = await runTurnAndCollectModels(page.browser, page.engine);

      Assert.deepEqual(
        models,
        Object.fromEntries(
          [...CHOICE_EVENTS, ...REQUEST_EVENTS].map(name => [
            name,
            PRESET_MODEL,
          ])
        ),
        "Every event reports the preset model"
      );
    });

    it("reports a tab's Auto choice instead of the default model", async () => {
      const models = await runTurnAndCollectModels(
        page.browser,
        page.engine,
        "4"
      );

      Assert.deepEqual(
        models,
        Object.fromEntries([
          ...CHOICE_EVENTS.map(name => [name, "auto"]),
          ...REQUEST_EVENTS.map(name => [name, ROUTED_MODEL]),
        ]),
        "A tab's Auto choice is reported instead of the default model"
      );
    });
  });
});

/**
 * Runs one chat turn with a tool call, raises a client error in the page, and
 * returns the `model` extra of the first event of each kind.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} engineManager
 * @param {string} [tabModelChoice] - Model choice picked for the tab in the
 *   smartbar
 * @returns {Promise<{[event: string]: string}>}
 */
async function runTurnAndCollectModels(browser, engineManager, tabModelChoice) {
  if (tabModelChoice) {
    await switchSmartbarModel(browser, tabModelChoice);
  }
  Services.fog.testResetFOG();

  await typeInSmartbar(browser, "testing auto model telemetry");
  await submitSmartbar(browser);
  await engineManager.respondToWithToolCall({
    toolName: "get_open_tabs",
    toolParams: {},
  });
  await engineManager.respondTo({ purpose: "chat", response: "Done." });

  const view = browser.contentDocument.defaultView;
  view.dispatchEvent(
    new view.ErrorEvent("error", {
      error: new view.TypeError("auto model test"),
      message: "auto model test",
    })
  );
  const events = [...CHOICE_EVENTS, ...REQUEST_EVENTS];
  await TestUtils.waitForCondition(
    () => events.every(name => Glean.smartWindow[name].testGetValue()?.length),
    "Wait for every event to be recorded",
    100,
    300
  );

  return Object.fromEntries(
    events.map(name => [
      name,
      Glean.smartWindow[name].testGetValue()[0].extra.model,
    ])
  );
}
