/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

requestLongerTimeout(2);

const RAW_PIPELINE_OPTIONS = {
  taskName: "moz-echo",
  timeoutMS: -1,
  modelId: "Mozilla/test",
  featureId: "test-feature",
  backend: "test-backend",
};

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

const { MLTelemetry } = ChromeUtils.importESModule(
  "chrome://global/content/ml/MLTelemetry.sys.mjs"
);

// Don't leak this env var into later tests.
registerCleanupFunction(() => {
  Services.env.set("MOZ_ALLOW_EXTERNAL_ML_HUB", "");
});

/**
 * @param {"success" | "error"} outcome
 * @returns {number} How many engine_run events ended that way.
 */
function countRuns(outcome) {
  return (Glean.firefoxAiRuntime.engineRun.testGetValue() ?? []).filter(
    event => event.extra.outcome === outcome
  ).length;
}

/**
 * @param {"success" | "error"} outcome
 * @returns {number} How many engine_creation events ended that way.
 */
function countCreations(outcome) {
  return (Glean.firefoxAiRuntime.engineCreation.testGetValue() ?? []).filter(
    ({ extra }) => extra.outcome === outcome
  ).length;
}

const TELEMETRY_TEST_STUB_URL =
  "chrome://mochitests/content/browser/toolkit/components/ml/tests/browser/ml_telemetry_stub.worker.mjs";

/**
 * Check that we record the engine creation and the inference run
 */
add_task(async function test_default_telemetry() {
  const { cleanup, remoteClients } = await setup();
  const engineCreationSuccessCount = countCreations("success");
  const runInferenceSuccessCount = countRuns("success");
  const runInferenceFailureCount = countRuns("error");
  const engineCreationFailureCount = countCreations("error");

  info("Get the engine");
  const engineInstance = await createEngine(RAW_PIPELINE_OPTIONS);

  info("Run the inference");
  const inferencePromise = engineInstance.run({
    data: "This gets echoed.",
  });

  info("Wait for the pending downloads.");
  await remoteClients["ml-onnx-runtime"].resolvePendingDownloads(1);

  const res = await inferencePromise;
  Assert.equal(
    res.output.echo,
    "This gets echoed.",
    "The text get echoed exercising the whole flow."
  );

  {
    info("Test the engine_run event");
    const value = Glean.firefoxAiRuntime.engineRun.testGetValue();
    Assert.ok(
      value && !!value.length,
      "At least one engine_run event was recorded"
    );
    const lastEngineRunEvent = value.at(-1);
    const { extra } = lastEngineRunEvent;
    const checkNumber = key => {
      const value = extra[key];
      Assert.notEqual(value, null, `${key} should be present`);
      const number = Number(value); // Quantities are stored as strings.
      Assert.ok(!Number.isNaN(number), `${key} should be a number`);
      Assert.greater(number, 0, `${key} should be greater than 0`);
    };
    checkNumber("cpu_milliseconds");
    checkNumber("wall_milliseconds");
    checkNumber("cores");
    checkNumber("cpu_utilization");
    checkNumber("memory_bytes");
    checkNumber("system_memory_mb");

    Assert.equal(extra.feature_id, "test-feature");
    Assert.equal(extra.outcome, "success");
    Assert.equal(extra.error, undefined, "A successful run names no error");
    Assert.equal(extra.engine_id, "default-engine");
    Assert.equal(extra.model_id, "Mozilla/test");
    Assert.equal(extra.backend, "test-backend");
    Assert.equal(extra.host_process, "inference");
  }

  Assert.equal(res.output.dtype, "q8", "The config was enriched by RS");
  ok(
    !EngineProcess.areAllEnginesTerminated(),
    "The engine process is still active."
  );

  Assert.equal(countCreations("success"), engineCreationSuccessCount + 1);

  Assert.equal(countCreations("success"), engineCreationSuccessCount + 1);

  Assert.equal(countRuns("success"), runInferenceSuccessCount + 1);

  Assert.equal(countRuns("error"), runInferenceFailureCount);

  Assert.equal(countCreations("error"), engineCreationFailureCount);

  await EngineProcess.destroyMLEngine();
  await cleanup();
});

/**
 * Check that we record the engine creation and the inference failure
 */
add_task(async function test_ml_engine_run_failure() {
  const { cleanup, remoteClients } = await setup();
  const engineCreationSuccessCount = countCreations("success");
  const runInferenceSuccessCount = countRuns("success");
  const runInferenceFailureCount = countRuns("error");
  const engineCreationFailureCount = countCreations("error");

  info("Get the engine");
  const engineInstance = await createEngine(RAW_PIPELINE_OPTIONS);

  info("Run the inference with a throwing example.");
  const inferencePromise = engineInstance.run("throw");

  info("Wait for the pending downloads.");
  await remoteClients["ml-onnx-runtime"].resolvePendingDownloads(1);

  let error;
  try {
    await inferencePromise;
  } catch (e) {
    error = e;
  }
  is(
    error?.message,
    'Error: Received the message "throw", so intentionally throwing an error.',
    "The error is correctly surfaced."
  );

  Assert.equal(countCreations("success"), engineCreationSuccessCount + 1);

  Assert.equal(countRuns("success"), runInferenceSuccessCount);

  Assert.equal(countRuns("error"), runInferenceFailureCount + 1);
  const { extra } = Glean.firefoxAiRuntime.engineRun.testGetValue().at(-1);
  Assert.equal(extra.outcome, "error");
  Assert.equal(extra.error, "Error", "The error is recorded by name");
  Assert.equal(extra.engine_id, "default-engine");

  Assert.equal(countCreations("error"), engineCreationFailureCount);

  await EngineProcess.destroyMLEngine();
  await cleanup();
});

/**
 * Check that we record the engine creation failure
 */
add_task(async function test_engine_creation_failure() {
  const { cleanup } = await setup();
  const engineCreationSuccessCount = countCreations("success");
  const engineCreationFailureCount = countCreations("error");
  const runInferenceSuccessCount = countRuns("success");
  const runInferenceFailureCount = countRuns("error");

  try {
    await createEngine({ taskName: "moz-echo", featureId: "I DONT EXIST" });
  } catch (e) {}

  Assert.equal(countCreations("success"), engineCreationSuccessCount);

  Assert.equal(countCreations("success"), engineCreationSuccessCount);

  Assert.equal(countRuns("success"), runInferenceSuccessCount);

  Assert.equal(countRuns("error"), runInferenceFailureCount);

  Assert.equal(countCreations("error"), engineCreationFailureCount + 1);

  await EngineProcess.destroyMLEngine();
  await cleanup();
});

/**
 * A request refused before an engine is created is a failed creation too, and
 * leaves the lock of a creation under way alone.
 */
add_task(async function test_engine_creation_refused_for_memory() {
  const { cleanup } = await setup({
    prefs: [
      ["browser.ml.checkForMemory", true],
      ["browser.ml.minimumPhysicalMemory", 99999],
    ],
  });
  const creationsBefore = (
    Glean.firefoxAiRuntime.engineCreation.testGetValue() ?? []
  ).length;
  const creationUnderWay = Promise.withResolvers().promise;
  MLEngineParent.engineLocks.set("default-engine", creationUnderWay);

  try {
    await Assert.rejects(
      createEngine(RAW_PIPELINE_OPTIONS),
      error => error.name === "NotEnoughMemoryError",
      "The engine is refused on a machine with too little memory"
    );

    Assert.deepEqual(
      (Glean.firefoxAiRuntime.engineCreation.testGetValue() ?? [])
        .slice(creationsBefore)
        .map(({ extra }) => [extra.engine_id, extra.outcome, extra.error]),
      [["default-engine", "error", "NotEnoughMemoryError"]],
      "The refused creation is recorded once, with the name of its error"
    );
    Assert.equal(
      MLEngineParent.engineLocks.get("default-engine"),
      creationUnderWay,
      "The refused request does not release the lock of the other creation"
    );
  } finally {
    MLEngineParent.engineLocks.delete("default-engine");
    await EngineProcess.destroyMLEngine();
    await cleanup();
  }
});

/**
 * Check that model download telemetry is working as expected
 */
add_task(async function test_model_download_telemetry_success() {
  let initialModelDownloadsCount =
    Glean.firefoxAiRuntime.modelDownload.testGetValue()?.length || 0;
  // Allow any url
  Services.env.set("MOZ_ALLOW_EXTERNAL_ML_HUB", "true");

  let wasmBufferStub = sinon
    .stub(MLEngineParent, "getWasmArrayBuffer")
    .returns(new ArrayBuffer(16));

  let promiseStub = sinon
    .stub(MLEngineParent, "getWorkerConfig")
    .callsFake(function () {
      return { url: TELEMETRY_TEST_STUB_URL, options: { type: "module" } };
    });

  await IndexedDBCache.init({ reset: true });
  await EngineProcess.destroyMLEngine();

  await createEngine({
    engineId: "main",
    taskName: "real-llama-text-generation",
    featureId: "link-preview",
    backend: "llama.cpp",
    modelId: "acme/bert",
    modelHubUrlTemplate: "{model}/resolve/{revision}",
    modelRevision: "v0.1",
    modelHubRootUrl:
      "chrome://mochitests/content/browser/toolkit/components/ml/tests/browser/data",
    modelFile: "onnx/config.json",
  });

  let observed = Glean.firefoxAiRuntime.modelDownload.testGetValue();

  Assert.equal(
    observed?.length || 0,
    initialModelDownloadsCount + 1,
    "The download recorded one event"
  );
  const download = observed.at(-1).extra;
  Assert.equal(download.outcome, "success");
  Assert.equal(
    download.error,
    undefined,
    "A download that succeeded names no error"
  );
  Assert.equal(Number(download.files), 2, "Both files were downloaded");
  Assert.greater(Number(download.bytes), 0, "Their size is recorded");
  Assert.equal(Number(download.failed_files), 0);
  Assert.greaterOrEqual(Number(download.duration), 0);
  Assert.deepEqual(
    [download.engine_id, download.model_id, download.model_revision],
    ["main", "acme/bert", "v0.1"],
    "The download names the engine it is for, and the model and revision"
  );

  await EngineProcess.destroyMLEngine();
  await IndexedDBCache.init({ reset: true });

  wasmBufferStub.restore();
  promiseStub.restore();
});

/**
 * Check that model download telemetry is working as expected
 */
add_task(async function test_model_download_telemetry_fail() {
  let initialModelDownloadsCount =
    Glean.firefoxAiRuntime.modelDownload.testGetValue()?.length || 0;
  // Allow any url
  Services.env.set("MOZ_ALLOW_EXTERNAL_ML_HUB", "true");

  let wasmBufferStub = sinon
    .stub(MLEngineParent, "getWasmArrayBuffer")
    .returns(new ArrayBuffer(16));

  let promiseStub = sinon
    .stub(MLEngineParent, "getWorkerConfig")
    .callsFake(function () {
      return { url: TELEMETRY_TEST_STUB_URL, options: { type: "module" } };
    });

  await IndexedDBCache.init({ reset: true });
  await EngineProcess.destroyMLEngine();
  await createEngine({
    engineId: "main",
    taskName: "real-llama-text-generation",
    featureId: "link-preview",
    backend: "llama.cpp",
    modelId: "acme-not-found/bert",
    modelHubUrlTemplate: "{model}/resolve/{revision}",
    modelRevision: "v0.1",
    modelHubRootUrl:
      "chrome://mochitests/content/browser/toolkit/components/ml/tests/browser/data",
    modelFile: "onnx/config.json",
  }).catch(() => {});

  let observed = Glean.firefoxAiRuntime.modelDownload.testGetValue();

  Assert.equal(
    observed?.length || 0,
    initialModelDownloadsCount + 1,
    "The download recorded one event"
  );
  const download = observed.at(-1).extra;
  Assert.equal(download.outcome, "error");
  Assert.ok(download.error, "A failed download names its error");
  Assert.equal(Number(download.files), 0);
  Assert.equal(Number(download.failed_files), 2, "Both files failed");

  await EngineProcess.destroyMLEngine();
  await IndexedDBCache.init({ reset: true });

  wasmBufferStub.restore();
  promiseStub.restore();
});

/**
 * Check that model download telemetry is working as expected
 */
add_task(async function test_model_download_telemetry_mixed() {
  let initialModelDownloadsCount =
    Glean.firefoxAiRuntime.modelDownload.testGetValue()?.length || 0;
  // Allow any url
  Services.env.set("MOZ_ALLOW_EXTERNAL_ML_HUB", "true");

  let wasmBufferStub = sinon
    .stub(MLEngineParent, "getWasmArrayBuffer")
    .returns(new ArrayBuffer(16));

  let promiseStub = sinon
    .stub(MLEngineParent, "getWorkerConfig")
    .callsFake(function () {
      return { url: TELEMETRY_TEST_STUB_URL, options: { type: "module" } };
    });

  await createEngine({
    engineId: "main",
    taskName: "real-llama-text-generation",
    featureId: "link-preview",
    backend: "llama.cpp",
    modelId: "acme/bert",
    modelHubUrlTemplate: "{model}/resolve/{revision}",
    modelRevision: "v0.4",
    modelHubRootUrl:
      "chrome://mochitests/content/browser/toolkit/components/ml/tests/browser/data",
    modelFile: "onnx/config.json",
  }).catch(() => {});

  let observed = Glean.firefoxAiRuntime.modelDownload.testGetValue();

  Assert.equal(
    observed?.length || 0,
    initialModelDownloadsCount + 1,
    "The download recorded one event"
  );
  const download = observed.at(-1).extra;
  Assert.equal(
    download.outcome,
    "error",
    "A download with a file that failed is recorded as failed"
  );
  Assert.equal(Number(download.files), 1);
  Assert.equal(Number(download.failed_files), 1, "The failed file is counted");
  await EngineProcess.destroyMLEngine();
  await IndexedDBCache.init({ reset: true });

  wasmBufferStub.restore();
  promiseStub.restore();
});

/**
 * Check that downloads started through the model hub service, which native
 * callers use, are attributed to the task that asked for them.
 */
add_task(async function test_model_hub_service_download_attribution() {
  Services.env.set("MOZ_ALLOW_EXTERNAL_ML_HUB", "true");
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "browser.ml.modelHubRootUrl",
        "chrome://mochitests/content/browser/toolkit/components/ml/tests/browser/data",
      ],
      ["browser.ml.modelHubUrlTemplate", "{model}/resolve/{revision}"],
    ],
  });
  await IndexedDBCache.init({ reset: true });

  let initialModelDownloadsCount =
    Glean.firefoxAiRuntime.modelDownload.testGetValue()?.length || 0;

  let hub = Cc["@mozilla.org/ml-modelhub;1"].getService(Ci.nsIMLModelHub);
  await new Promise((resolve, reject) => {
    hub.downloadModel(
      "main",
      "speech-recognition",
      "acme/bert",
      "v0.1",
      ["onnx/config.json"],
      "progress-token",
      null,
      {
        QueryInterface: ChromeUtils.generateQI([
          "nsIMLModelDownloadCompletionCallback",
        ]),
        onSuccess: resolve,
        onError: reject,
      }
    );
  });

  let observed = Glean.firefoxAiRuntime.modelDownload
    .testGetValue()
    .slice(initialModelDownloadsCount);

  Assert.greater(observed.length, 0, "The download was measured");
  Assert.deepEqual(
    observed.map(obj => obj.extra.feature_id),
    ["speech-recognition"],
    "The download is attributed to the task that asked for it"
  );

  await IndexedDBCache.init({ reset: true });
  await SpecialPowers.popPrefEnv();
});

/**
 * Check that a download through the model hub service completes, once, when
 * recording it fails.
 */
add_task(async function test_model_hub_service_download_outlives_telemetry() {
  Services.env.set("MOZ_ALLOW_EXTERNAL_ML_HUB", "true");
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "browser.ml.modelHubRootUrl",
        "chrome://mochitests/content/browser/toolkit/components/ml/tests/browser/data",
      ],
      ["browser.ml.modelHubUrlTemplate", "{model}/resolve/{revision}"],
    ],
  });
  await IndexedDBCache.init({ reset: true });
  const notify = sinon
    .stub(ModelHub.prototype, "notifyModelDownloadComplete")
    .rejects(new Error("Recording failed"));

  try {
    const hub = Cc["@mozilla.org/ml-modelhub;1"].getService(Ci.nsIMLModelHub);
    const outcomes = [];
    await new Promise(resolve => {
      hub.downloadModel(
        "main",
        "speech-recognition",
        "acme/bert",
        "v0.1",
        ["onnx/config.json"],
        "outlives-telemetry",
        null,
        {
          QueryInterface: ChromeUtils.generateQI([
            "nsIMLModelDownloadCompletionCallback",
          ]),
          onSuccess: () => {
            outcomes.push("success");
            resolve();
          },
          onError: () => {
            outcomes.push("error");
            resolve();
          },
        }
      );
    });

    Assert.ok(notify.calledOnce, "The download was reported for recording");
    Assert.deepEqual(outcomes, ["success"], "The download completes once");
  } finally {
    notify.restore();
    await IndexedDBCache.init({ reset: true });
    await SpecialPowers.popPrefEnv();
  }
});

function getLastEvent(gleanMetric) {
  const events = gleanMetric.testGetValue() || [];
  return events.length ? events.at(-1) : null;
}

// A helper to wait for a new Glean event
async function waitForGleanEvent(gleanMetric) {
  const originalEvent = getLastEvent(gleanMetric);
  await TestUtils.waitForCondition(() => {
    return getLastEvent(gleanMetric) !== originalEvent;
  }, "Waiting for new Glean event");
  return getLastEvent(gleanMetric);
}

/**
 * Tests that the MLTelemetry constructor auto-generates a flowId
 * if one is not provided.
 */
add_task(async function test_ml_telemetry_flow_id_auto_generated() {
  info("Starting MLTelemetry test: Constructor auto-generates flowId");

  const telemetry1 = new MLTelemetry({ featureId: "feature-auto-id" });
  telemetry1.sessionStart({ interaction: "test-1" });
  let recordedEvent = await waitForGleanEvent(
    Glean.firefoxAiRuntime.sessionStart
  );

  Assert.ok(
    recordedEvent.extra.flow_id,
    "An event was recorded with a flow_id"
  );
  Assert.equal(
    recordedEvent.extra.flow_id,
    telemetry1.flowId,
    "Glean's recorded flow_id matches the instance's flowId"
  );
  Assert.equal(
    recordedEvent.extra.flow_id.length,
    36,
    "The auto-generated flow_id looks like a UUID"
  );
});

/**
 * Tests that the MLTelemetry constructor correctly uses a flowId
 * when one is provided.
 */
add_task(async function test_ml_telemetry_flow_id_provided() {
  info("Starting MLTelemetry test: Constructor accepts provided flowId");

  const telemetry2 = new MLTelemetry({
    featureId: "feature-custom-id",
    flowId: "my-custom-flow-id-69420",
  });
  telemetry2.sessionStart({ interaction: "test-2" });

  let recordedEvent = await waitForGleanEvent(
    Glean.firefoxAiRuntime.sessionStart
  );

  Assert.ok(
    recordedEvent.extra.flow_id,
    "An event was recorded with a flow_id"
  );
  Assert.equal(
    recordedEvent.extra.flow_id,
    "my-custom-flow-id-69420",
    "Glean's recorded flow_id matches the provided flowId"
  );
  Assert.equal(
    recordedEvent.extra.flow_id,
    telemetry2.flowId,
    "Glean's recorded flow_id also matches the instance's flowId"
  );
});

/**
 * Tests that the flowId set on the instance is used by all
 * telemetry methods (e.g., sessionStart and sessionEnd).
 */
add_task(async function test_ml_telemetry_flow_id_persistent_on_instance() {
  info("Starting MLTelemetry test: Instance flowId persists across methods");

  const telemetry3 = new MLTelemetry({
    featureId: "feature-persistent",
    flowId: "my-instance-flow-id-789",
  });

  // Check sessionStart
  telemetry3.sessionStart({ interaction: "test-3" });
  let startEvent = await waitForGleanEvent(Glean.firefoxAiRuntime.sessionStart);
  Assert.equal(
    startEvent.extra.flow_id,
    "my-instance-flow-id-789",
    "sessionStart event used the instance flowId"
  );

  // Check sessionEnd
  telemetry3.endSession({
    status: "ok",
  });
  let endEvent = await waitForGleanEvent(Glean.firefoxAiRuntime.sessionEnd);

  Assert.ok(
    endEvent.extra.flow_id,
    "endSession event was recorded with a flow_id"
  );
  Assert.equal(
    endEvent.extra.flow_id,
    "my-instance-flow-id-789",
    "endSession event used the *same* instance flowId"
  );

  // Final check that the instance property itself wasn't modified
  Assert.equal(
    telemetry3.flowId,
    "my-instance-flow-id-789",
    "The instance's flowId property remained unchanged"
  );
});

add_task(async function test_run_with_generator_telemetry() {
  const { cleanup } = await setup();
  const { server: mockServer, port } = startMockOpenAI({
    echo: "Streaming response.",
  });

  info("Create the engine with OpenAI backend");
  const engineInstance = await createEngine({
    taskName: "text-generation",
    featureId: "about-inference",
    backend: "openai",
    modelId: "test-model",
    apiKey: "test-key",
    baseURL: `http://localhost:${port}/v1`,
  });

  info("Call runWithGenerator");
  const generator = engineInstance.runWithGenerator({
    args: [{ role: "user", content: "test streaming" }],
    streamOptions: { enabled: true },
  });

  info("Manually iterate to capture both chunks and return value");
  let iterResult;
  while (true) {
    iterResult = await generator.next();
    if (iterResult.done) {
      break;
    }
  }

  {
    info("Test the engine_run event for runWithGenerator");
    const value = Glean.firefoxAiRuntime.engineRun.testGetValue();
    Assert.ok(
      value && !!value.length,
      "At least one engine_run event was recorded"
    );
    const lastEngineRunEvent = value.at(-1);
    const { extra } = lastEngineRunEvent;
    info("Recorded Glean engine_run event: " + JSON.stringify(extra, null, 2));
    const checkNumber = key => {
      const value = extra[key];
      Assert.notEqual(value, null, `${key} should be present`);
      const number = Number(value);
      Assert.ok(!Number.isNaN(number), `${key} should be a number`);
      Assert.greater(number, 0, `${key} should be greater than 0`);
    };
    checkNumber("cpu_milliseconds");
    checkNumber("wall_milliseconds");
    checkNumber("cores");
    checkNumber("cpu_utilization");
    checkNumber("memory_bytes");
    checkNumber("system_memory_mb");
    checkNumber("character_count");
    checkNumber("time_to_first_chunk");
    Assert.ok(!extra.output_tokens, "Token count is not implemented yet.");

    Assert.notEqual(
      extra.average_chunk_time,
      null,
      "average_chunk_time is recorded when more than one chunk streams"
    );
    Assert.greaterOrEqual(
      Number(extra.average_chunk_time),
      0,
      "average_chunk_time should be a non-negative number"
    );

    Assert.equal(extra.feature_id, "about-inference");
    Assert.equal(extra.backend, "openai");
  }

  await EngineProcess.destroyMLEngine();
  await cleanup();
  await stopMockOpenAI(mockServer);
});
