/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("SmartWindowRequestResponseTelemetry", () => {
  useRequestResponseTelemetry();

  const originalOffline = Services.io.offline;

  afterEach(() => {
    Services.io.offline = originalOffline;
  });

  it("records fxaTokenUnavailable when FxA token is missing", async () => {
    sb.stub(openAIEngine, "build").resolves(makeFakeEngine());
    sb.stub(AuthProvider, "getToken").resolves(null);

    win = await openAIWindow();
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "trigger fxa error");
    const finished = promiseTelemetryTurnFinished(browser);
    await submitSmartbar(browser);
    const { detail } = await finished;

    Assert.equal(detail.outcome, "error", "The turn ended with an error");

    const events = Glean.smartWindow.modelResponse.testGetValue();
    Assert.equal(events.length, 1, "One model_response event was recorded");
    Assert.equal(
      events[0].extra.error,
      "fxaTokenUnavailable",
      "model_response: error is fxaTokenUnavailable"
    );
    Assert.equal(
      Number(events[0].extra.http_status),
      0,
      "model_response: http_status is 0"
    );
  });

  it("records connectionFailure when streaming fails with no status or error code", async () => {
    sb.stub(openAIEngine, "build").resolves(
      makeFakeEngine({
        // eslint-disable-next-line require-yield
        async *runWithGenerator() {
          throw new Error("network request failed");
        },
      })
    );
    sb.stub(AuthProvider, "getToken").resolves("mock-fxa-token");

    Services.io.offline = false;
    win = await openAIWindow();
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "trigger connection failure");
    const finished = promiseTelemetryTurnFinished(browser);
    await submitSmartbar(browser);
    const { detail } = await finished;

    Assert.equal(detail.outcome, "error", "The turn ended with an error");

    const events = Glean.smartWindow.modelResponse.testGetValue();
    Assert.equal(events.length, 1, "One model_response event was recorded");
    Assert.equal(
      events[0].extra.error,
      "connectionFailure",
      "model_response: error is connectionFailure"
    );
    Assert.equal(
      Number(events[0].extra.http_status),
      0,
      "model_response: http_status is 0"
    );
    Assert.ok(
      !("error_code" in events[0].extra),
      "model_response: the service gave no code"
    );
  });

  async function recordServiceError(errorMessage) {
    // What the engine throws for a stream that failed, which isn't an Error.
    const lastChunk = { metadata: { errorMessage, text: "" }, ok: false };
    sb.stub(openAIEngine, "build").resolves(
      makeFakeEngine({
        // eslint-disable-next-line require-yield
        async *runWithGenerator() {
          throw lastChunk;
        },
      })
    );
    sb.stub(AuthProvider, "getToken").resolves("mock-fxa-token");
    win = await openAIWindow();
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "trigger an unknown error");
    await submitSmartbar(browser);
    await TestUtils.waitForCondition(
      () => Glean.smartWindow.modelResponse.testGetValue()?.length,
      "Wait for model_response event with an unknown error"
    );
    return Glean.smartWindow.modelResponse.testGetValue()[0].extra;
  }

  it("records the service's code for an error without a name here", async () => {
    const extra = await recordServiceError(987654);
    Assert.equal(extra.error, "genericError", "It has no name");
    Assert.equal(extra.error_code, "987654", "The code can be looked up");
  });

  it("leaves out the service's text for an error without a code", async () => {
    const extra = await recordServiceError("Text from the service");
    Assert.equal(extra.error, "genericError", "It has no name");
    Assert.ok(!("error_code" in extra), "Only a number is recorded");
  });

  it("records offline when streaming fails while the browser is offline", async () => {
    sb.stub(openAIEngine, "build").resolves(
      makeFakeEngine({
        // eslint-disable-next-line require-yield
        async *runWithGenerator() {
          throw new Error("network request failed");
        },
      })
    );
    sb.stub(AuthProvider, "getToken").resolves("mock-fxa-token");

    Services.io.offline = true;
    win = await openAIWindow();
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "trigger offline error");
    const finished = promiseTelemetryTurnFinished(browser);
    await submitSmartbar(browser);
    const { detail } = await finished;

    Assert.equal(detail.outcome, "error", "The turn ended with an error");

    const events = Glean.smartWindow.modelResponse.testGetValue();
    Assert.equal(events.length, 1, "One model_response event was recorded");
    Assert.equal(
      events[0].extra.error,
      "offline",
      "model_response: error is offline"
    );
    Assert.equal(
      Number(events[0].extra.http_status),
      0,
      "model_response: http_status is 0"
    );
  });

  it("records fastlyBlocked and http_status 406 on streaming 406", async () => {
    sb.stub(openAIEngine, "build").resolves(
      makeFakeEngine({
        // eslint-disable-next-line require-yield
        async *runWithGenerator() {
          const err = new Error("test 406 from upstream");
          err.status = 406;
          throw err;
        },
      })
    );
    sb.stub(AuthProvider, "getToken").resolves("mock-fxa-token");

    win = await openAIWindow();
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "trigger 406");
    const finished = promiseTelemetryTurnFinished(browser);
    await submitSmartbar(browser);
    const { detail } = await finished;

    Assert.equal(detail.outcome, "error", "The turn ended with an error");

    const events = Glean.smartWindow.modelResponse.testGetValue();
    Assert.equal(events.length, 1, "One model_response event was recorded");
    Assert.equal(
      events[0].extra.error,
      "fastlyBlocked",
      "model_response: error is fastlyBlocked"
    );
    Assert.equal(
      Number(events[0].extra.http_status),
      406,
      "model_response: http_status is 406"
    );
  });
});

/**
 * Creates a chat engine for a stubbed openAIEngine.build to resolve with.
 *
 * @param {object} [options]
 * @param {Function} [options.runWithGenerator] - Generator that streams the
 *   response, or throws to fail the stream. Defaults to an empty stream.
 * @returns {object}
 */
function makeFakeEngine({ runWithGenerator } = {}) {
  return {
    feature: "chat",
    model: "custom-model",
    runWithGenerator: runWithGenerator ?? async function* () {},
  };
}
