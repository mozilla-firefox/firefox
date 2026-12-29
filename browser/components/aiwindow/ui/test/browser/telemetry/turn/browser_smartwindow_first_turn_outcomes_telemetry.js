/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("First-turn outcome telemetry", () => {
  const page = useSharedAIWindow({ engine: true });
  useTelemetry();
  let aiWindow;
  let browser;

  beforeEach(() => {
    browser = page.browser;
    aiWindow = browser.contentDocument.querySelector("ai-window");
  });

  it("does not record a failed first turn even when its retry succeeds", async () => {
    await typeInSmartbar(browser, "fail this request");
    await submitSmartbar(browser);
    await page.engine.captureRequest({ purpose: "chat" });

    page.engine.engines.get("chat").rejectAllRequests();

    await TestUtils.waitForCondition(
      () => Glean.smartWindow.modelResponse.testGetValue()?.length === 1,
      "The failed response is reported"
    );
    Assert.equal(
      Glean.smartWindow.timeToTurnComplete.testGetValue(),
      undefined,
      "Failure does not count as successful completion"
    );
    Assert.equal(
      Glean.smartWindow.accumulatedTimeToFirstChunk.testGetValue(),
      undefined,
      "A failed turn does not record accumulated timing"
    );

    aiWindow.handleFooterAction({ action: "retry-after-error" });
    await page.engine.respondTo({ purpose: "chat", response: "Recovered." });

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
    Assert.equal(
      Glean.smartWindow.accumulatedTimeToFirstChunk.testGetValue(),
      undefined,
      "A successful retry after failure does not record accumulated timing"
    );
  });

  it("does not record a stopped first turn when its model request resolves later", async () => {
    await typeInSmartbar(browser, "stop this request");
    await submitSmartbar(browser);
    const pending = await page.engine.captureRequest({ purpose: "chat" });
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
    Assert.equal(
      Glean.smartWindow.accumulatedTimeToFirstChunk.testGetValue(),
      undefined,
      "A late reply after cancellation does not record accumulated timing"
    );
  });
});
