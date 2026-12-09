/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */

let win;
let sb = null;

/**
 * @param {object} [options]
 * @param {boolean} [options.mockEngine] - Gives each test a MockEngineManager,
 *   cleaned up once the test's window has closed.
 * @returns {?{engine: ?MockEngineManager}} The running test's mock, when
 *   `mockEngine` is set.
 */
function useRequestResponseTelemetry({ mockEngine = false } = {}) {
  // Tests using this helper deliberately reject openAIEngine.build for several
  // error-path subtests. Background ML work scheduled during AI window setup
  // (e.g. memories) can race with stub install/restore and surface its own
  // Connection error from the OpenAI pipeline — orthogonal to what the
  // assertions exercise.
  PromiseTestUtils.allowMatchingRejectionsGlobally(/Connection error/);

  // Test cases "separate conversations have isolated IDs" and
  // "createEngine error path receives flowId matching chat_id" might stop
  // inflight requests and lead to 400 errors.
  PromiseTestUtils.allowMatchingRejectionsGlobally(/400 Bad request/);

  usePrefs([
    ["browser.smartwindow.firstrun.modelChoice", "0"],
    ["browser.smartwindow.customEndpoint", "http://localhost:0/v1"],
  ]);
  sb = useSandbox();

  beforeEach(() => {
    sb.stub(IntentClassifier, "getPromptIntent").resolves("chat");
  });

  useTelemetry();

  const mock = mockEngine ? useMockEngine() : null;

  afterEach(async () => {
    if (win) {
      await BrowserTestUtils.closeWindow(win);
      win = null;
    }
  });

  return mock;
}
