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

    const turnFinished = promiseTelemetryTurnFinished(browser);
    page.engine.engines.get("chat").rejectAllRequests();

    const { detail } = await turnFinished;
    Assert.equal(detail.outcome, "error", "The failed turn reports an error");
    Assert.equal(
      Glean.smartWindow.modelResponse.testGetValue()?.length,
      1,
      "The failed request is reported"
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

    const retry = aiWindow.handleFooterAction({ action: "retry-after-error" });
    await page.engine.respondTo({ purpose: "chat", response: "Recovered." });
    await retry;
    Assert.equal(
      Glean.smartWindow.modelResponse.testGetValue()?.length,
      2,
      "The failed request and its successful retry are reported"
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
    const turnFinished = promiseTelemetryTurnFinished(browser);

    await submitSmartbar(browser, { useButton: true });

    Assert.ok(!aiWindow.isGenerating, "The stop action ends generation");

    pending.respond("A late reply.");
    const { detail } = await turnFinished;
    Assert.equal(detail.outcome, "stopped", "A late reply does not undo stop");
    Assert.equal(
      Glean.smartWindow.modelResponse.testGetValue()?.length,
      1,
      "The cancelled request is reported once"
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
