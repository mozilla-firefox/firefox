/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let sharedWindow;

add_setup(async function () {
  sharedWindow = await withMockedEngines(openSharedAIWindow);
});

describe("First-turn outcome telemetry", () => {
  let engineManager = null;
  let aiWindow;
  let browser;

  beforeEach(async () => {
    engineManager = new MockEngineManager();
    aiWindow = await openOnlyAIWindowTab(sharedWindow);
    browser = sharedWindow.gBrowser.selectedBrowser;
    Services.fog.testResetFOG();
  });

  afterEach(async () => {
    await engineManager?.cleanupMocks();
    engineManager = null;
    Services.fog.testResetFOG();
  });

  it("does not record a failed first turn even when its retry succeeds", async () => {
    await typeInSmartbar(browser, "fail this request");
    await submitSmartbar(browser);
    await engineManager.captureRequest({ purpose: "chat" });

    engineManager.engines.get("chat").rejectAllRequests();

    await TestUtils.waitForCondition(
      () => Glean.smartWindow.modelResponse.testGetValue()?.length === 1,
      "The failed response is reported"
    );
    Assert.equal(
      Glean.smartWindow.timeToTurnComplete.testGetValue(),
      undefined,
      "Failure does not count as successful completion"
    );

    aiWindow.handleFooterAction({ action: "retry-after-error" });
    await engineManager.respondTo({ purpose: "chat", response: "Recovered." });

    await TestUtils.waitForCondition(
      () => Glean.smartWindow.modelResponse.testGetValue()?.length === 2,
      "The retry succeeds"
    );
    Assert.equal(
      Glean.smartWindow.modelResponse.testGetValue()[1].extra.error,
      "",
      "The retried response succeeds"
    );
    Assert.equal(
      Glean.smartWindow.timeToTurnComplete.testGetValue(),
      undefined,
      "A successful retry does not turn a failed first attempt into a sample"
    );
  });

  it("does not record a stopped first turn when its model request resolves later", async () => {
    await typeInSmartbar(browser, "stop this request");
    await submitSmartbar(browser);
    const pending = await engineManager.captureRequest({ purpose: "chat" });
    const doc = aiWindow.ownerDocument;

    doc.dispatchEvent(
      new doc.defaultView.CustomEvent("smartbar-stop-generation")
    );

    Assert.ok(!aiWindow.isGenerating, "The stop action ends generation");

    pending.respond("A late reply.");
    await TestUtils.waitForCondition(
      () => Glean.smartWindow.modelResponse.testGetValue()?.length === 1,
      "The cancelled request settles"
    );

    Assert.equal(
      Glean.smartWindow.timeToTurnComplete.testGetValue(),
      undefined,
      "A cancelled turn never records successful completion"
    );
  });
});
