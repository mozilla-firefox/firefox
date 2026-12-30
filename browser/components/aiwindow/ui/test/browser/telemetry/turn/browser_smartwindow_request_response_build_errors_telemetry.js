/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The window shared by the classified build error tests observes these prefs,
// so keep the values useRequestResponseTelemetry sets between tests too.
useFilePrefs([
  ["browser.smartwindow.firstrun.modelChoice", "0"],
  ["browser.smartwindow.customEndpoint", "http://localhost:0/v1"],
]);

describe("SmartWindowRequestResponseTelemetry", () => {
  useRequestResponseTelemetry();

  it("createEngine error path receives flowId matching chat_id", async () => {
    const createError = new Error("engine process unavailable");
    createError.error = 1;
    const createEngineSpy = sb
      .stub(openAIEngine, "_createEngine")
      .rejects(createError);

    win = await openAIWindow();
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "trigger engine error");
    const turnFinished = promiseTelemetryTurnFinished(browser);
    await submitSmartbar(browser);
    await turnFinished;

    const responseEvents = Glean.smartWindow.modelResponse.testGetValue();
    const chatId = responseEvents[0].extra.chat_id;
    Assert.ok(chatId, "Error response has a non-empty chat_id");

    const chatCreateCalls = createEngineSpy
      .getCalls()
      .filter(call => call.args[0]?.featureId === "chat");
    Assert.greaterOrEqual(
      chatCreateCalls.length,
      1,
      "At least one chat createEngine call"
    );
    Assert.equal(
      chatCreateCalls[0].args[0].flowId,
      chatId,
      "createEngine received flowId matching chat_id"
    );
  });

  it("records model_response with error when build fails", async () => {
    const error = new Error("test error");
    error.error = 1;
    sb.stub(openAIEngine, "build").rejects(error);

    win = await openAIWindow();
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "trigger error");
    const turnFinished = promiseTelemetryTurnFinished(browser);
    await submitSmartbar(browser);
    await turnFinished;

    const requestEvents = Glean.smartWindow.modelRequest.testGetValue();
    Assert.equal(
      requestEvents,
      undefined,
      "No model_request event when build fails"
    );

    const responseEvents = Glean.smartWindow.modelResponse.testGetValue();
    Assert.equal(
      responseEvents?.length,
      1,
      "One model_response event was recorded"
    );
    Assert.equal(
      responseEvents[0].extra.location,
      "home",
      "model_response: location is home"
    );
    Assert.equal(
      responseEvents[0].extra.model,
      "custom-model",
      "model_response: model is custom-model"
    );
    Assert.equal(
      responseEvents[0].extra.message_seq,
      0,
      "model_response: message_seq is 0"
    );
    Assert.equal(
      responseEvents[0].extra.memories,
      0,
      "model_response: memories is 0"
    );
    Assert.equal(
      responseEvents[0].extra.intent,
      "chat",
      "model_response: intent is chat"
    );
    Assert.ok(
      "tokens" in responseEvents[0].extra,
      "model_response: tokens exists"
    );
    Assert.ok(
      "duration" in responseEvents[0].extra,
      "model_response: duration exists"
    );
    Assert.ok(
      "latency" in responseEvents[0].extra,
      "model_response: latency exists"
    );
    Assert.ok(
      "chat_id" in responseEvents[0].extra,
      "model_response: chat_id exists"
    );
    Assert.equal(
      responseEvents[0].extra.error,
      "budgetExceeded",
      "model_response: error is budgetExceeded"
    );
    Assert.equal(
      Number(responseEvents[0].extra.http_status),
      0,
      "model_response: http_status is 0"
    );
  });

  describe("when the engine build fails with a classified error", () => {
    // Share one AI window across these tests: a fresh window per test pushed
    // the file past the timeout in test-verify chaos mode.
    let errorWindow = null;
    let buildStub = null;

    beforeEach(async () => {
      if (!buildStub) {
        // Stub build *before* opening the window. Background flows scheduled
        // during window startup (e.g. memory-related work) would otherwise
        // reach the real openAIEngine.build and surface as an uncaught
        // Connection error from the ML pipeline. Re-arm the stub per test via
        // `.rejects(error)` instead of restoring between tests.
        buildStub = sinon
          .stub(openAIEngine, "build")
          .rejects(new Error("build errors test setup"));
        registerCleanupFunction(async () => {
          if (errorWindow) {
            await BrowserTestUtils.closeWindow(errorWindow);
          }
          buildStub.restore();
        });
      }
      errorWindow ??= await openAIWindow();
    });

    useTelemetry();

    it("records upstreamRateLimit and http_status 429 for error code 5", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { error: 5, status: 429 },
        "upstreamRateLimit",
        429
      );
    });

    it("records fastlyWafRateLimit and http_status 429 for error code 6", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { error: 6, status: 429 },
        "fastlyWafRateLimit",
        429
      );
    });

    it("records guestPoolBudgetExceeded and http_status 429 for error code 11", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { error: 11, status: 429 },
        "guestPoolBudgetExceeded",
        429
      );
    });

    it("records guestsDisabled and http_status 401 for error code 15", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { error: 15, status: 401 },
        "guestsDisabled",
        401
      );
    });

    it("records maxUsersReached and http_status 403 for error code 4", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { error: 4, status: 403 },
        "maxUsersReached",
        403
      );
    });

    it("records the fxaTokenUnavailable client reason", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { clientReason: "fxaTokenUnavailable" },
        "fxaTokenUnavailable",
        0
      );
    });

    it("records the remoteSettingsUnavailable client reason", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { clientReason: "remoteSettingsUnavailable" },
        "remoteSettingsUnavailable",
        0
      );
    });

    it("records the modelConfigUnavailable client reason", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { clientReason: "modelConfigUnavailable" },
        "modelConfigUnavailable",
        0
      );
    });

    it("records the promptLoadFailure client reason", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { clientReason: "promptLoadFailure" },
        "promptLoadFailure",
        0
      );
    });

    it("records the missingBrowsingContext client reason", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { clientReason: "missingBrowsingContext" },
        "missingBrowsingContext",
        0
      );
    });

    it("records the offline client reason", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { clientReason: "offline" },
        "offline",
        0
      );
    });

    it("records the connectionFailure client reason", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { clientReason: "connectionFailure" },
        "connectionFailure",
        0
      );
    });

    it("records serverError and http_status 401 for a 401 without an error code", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { status: 401 },
        "serverError",
        401
      );
    });

    it("records serverError and http_status 500 for an unknown error code", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { error: 99, status: 500 },
        "serverError",
        500
      );
    });

    it("records serverError and http_status 502 for a 502 without an error code", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { status: 502 },
        "serverError",
        502
      );
    });

    it("records the Error name for an error without a code, status or client reason", async () => {
      await assertBuildErrorTelemetry(errorWindow, buildStub, {}, "Error", 0);
    });

    it("records the TypeError name for a TypeError", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { name: "TypeError" },
        "TypeError",
        0
      );
    });

    it("records the APIConnectionError name for an APIConnectionError", async () => {
      await assertBuildErrorTelemetry(
        errorWindow,
        buildStub,
        { name: "APIConnectionError" },
        "APIConnectionError",
        0
      );
    });
  });
});

/**
 * Submits a turn whose engine build rejects with an error carrying
 * `errorProps`, and checks the model_response event it records.
 *
 * @param {ChromeWindow} errorWindow - The AI window to submit in.
 * @param {object} buildStub - Sinon stub of openAIEngine.build.
 * @param {object} errorProps - Properties assigned to the rejected Error.
 * @param {string} expectedName - The expected model_response error.
 * @param {number} expectedHttpStatus - The expected model_response http_status.
 */
async function assertBuildErrorTelemetry(
  errorWindow,
  buildStub,
  errorProps,
  expectedName,
  expectedHttpStatus
) {
  const browser = errorWindow.gBrowser.selectedBrowser;
  const error = new Error("test error");
  Object.assign(error, errorProps);
  buildStub.rejects(error);

  await typeInSmartbar(browser, "trigger error");
  const turnFinished = promiseTelemetryTurnFinished(browser);
  await submitSmartbar(browser);
  await turnFinished;

  const events = Glean.smartWindow.modelResponse.testGetValue();
  Assert.equal(
    events.length,
    1,
    `${expectedName}: one model_response event was recorded`
  );
  Assert.equal(
    events[0].extra.error,
    expectedName,
    `${expectedName}: model_response.error matches`
  );
  Assert.equal(
    Number(events[0].extra.http_status),
    expectedHttpStatus,
    `${expectedName}: model_response.http_status is ${expectedHttpStatus}`
  );
}
