/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// What firefox.ai.runtime.engine_run records, checked against values the
// test controls.

requestLongerTimeout(4);

const ECHO_OPTIONS = {
  taskName: "moz-echo",
  timeoutMS: -1,
  modelId: "Mozilla/test",
  featureId: "test-feature",
  backend: "test-backend",
};

/**
 * @param {object} remoteClients - What setup() returns.
 * @returns {Promise<object>} An echo engine whose runtime is downloaded.
 */
async function createEchoEngine(remoteClients) {
  const engine = await createEngine(ECHO_OPTIONS);
  const warmUp = engine.run({ data: "warm up", sleepTime: 0 });
  await remoteClients["ml-onnx-runtime"].resolvePendingDownloads(1);
  await warmUp;
  return engine;
}

/**
 * @param {number} port - The port of a scripted completions server.
 * @returns {Promise<object>} An engine on the openai backend.
 */
function createCloudEngine(port) {
  return createEngine({
    taskName: "text-generation",
    featureId: "about-inference",
    backend: "openai",
    modelId: "scripted-model",
    apiKey: "test-key",
    baseURL: `http://localhost:${port}/v1`,
    maxRetries: 0,
  });
}

const CLOUD_REQUEST = { args: [{ role: "user", content: "Say hello" }] };
const CLOUD_STREAM_REQUEST = {
  ...CLOUD_REQUEST,
  streamOptions: { enabled: true },
};

/**
 * @param {AsyncGenerator} generator
 * @returns {Promise<{ text: string, chunks: number, promptTokens: number }>}
 *   What the stream generated, and how many prompt tokens it echoed back.
 */
async function drain(generator) {
  let text = "";
  let chunks = 0;
  let promptTokens = 0;
  for await (const chunk of generator) {
    if (chunk.isPrompt) {
      promptTokens += chunk.tokens?.length ?? 0;
    } else if (chunk.text) {
      text += chunk.text;
      chunks++;
    }
  }
  return { text, chunks, promptTokens };
}

add_task(async function test_successful_run() {
  const { cleanup, remoteClients } = await setup();
  try {
    const engine = await createEchoEngine(remoteClients);

    const { run, result } = await recordEngineRunOf(() =>
      engine.run({ data: "echo me", sleepTime: 300 })
    );

    Assert.equal(result.output.echo, "echo me", "The run ran");
    Assert.equal(run.outcome, "success");
    Assert.equal(run.feature_id, "test-feature");
    Assert.equal(run.engine_id, "default-engine");
    Assert.equal(run.model_id, "Mozilla/test");
    Assert.equal(run.backend, "test-backend");
    Assert.equal(run.host_process, "inference");
    Assert.greaterOrEqual(
      Number(run.wall_milliseconds),
      300,
      "The wall time covers the time the run slept"
    );
    Assert.notEqual(run.cpu_milliseconds, undefined, "CPU time is measured");
    Assert.less(
      Number(run.cpu_milliseconds),
      Number(run.wall_milliseconds),
      "A run that sleeps uses less CPU time than wall time"
    );
    Assert.notEqual(run.memory_bytes, undefined, "Memory is measured");
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
  }
});

add_task(async function test_failed_run() {
  const { cleanup, remoteClients } = await setup();
  try {
    const engine = await createEchoEngine(remoteClients);

    const { run, error } = await recordEngineRunOf(() => engine.run("throw"));

    Assert.ok(error, "The run threw");
    Assert.equal(run.outcome, "error");
    Assert.equal(run.error, "Error", "The error is recorded by name");
    Assert.ok(
      !Object.values(run).some(value => value.includes("intentionally")),
      "The error message is not recorded"
    );
    Assert.equal(run.engine_id, "default-engine");
    Assert.equal(run.backend, "test-backend");
    for (const key of ["cpu_milliseconds", "memory_bytes"]) {
      Assert.equal(run[key], undefined, `A run with no response has no ${key}`);
    }
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
  }
});

add_task(async function test_run_aborted_by_its_caller() {
  const { cleanup, remoteClients } = await setup();
  try {
    const engine = await createEchoEngine(remoteClients);

    const controller = new AbortController();
    const { run, error, elapsed } = await recordEngineRunOf(async () => {
      const pending = engine.run(
        { data: "slow", sleepTime: 3000 },
        { signal: controller.signal }
      );
      await waitForEngineStatus(engine, "RUNNING");
      controller.abort();
      return pending;
    });

    Assert.equal(error?.name, "AbortError", "The caller got the abort");
    Assert.equal(run.outcome, "aborted", "The run is recorded as aborted");
    Assert.less(elapsed, 3000, "The caller was released before the run ended");
    Assert.less(
      Number(run.wall_milliseconds),
      3000,
      "The wall time stops at the abort"
    );
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
  }
});

add_task(async function test_run_ended_by_engine_teardown() {
  const { cleanup, remoteClients } = await setup();
  try {
    const engine = await createEchoEngine(remoteClients);

    const { run, error } = await recordEngineRunOf(async () => {
      const pending = engine.run({ data: "slow", sleepTime: 3000 });
      await waitForEngineStatus(engine, "RUNNING");
      engine.terminate();
      return pending;
    });

    Assert.ok(error, "The run did not complete");
    Assert.equal(
      run.outcome,
      "aborted",
      "A run whose engine was torn down under it is aborted, not failed"
    );
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
  }
});

add_task(async function test_run_on_an_engine_already_torn_down() {
  const { cleanup, remoteClients } = await setup();
  try {
    const engine = await createEchoEngine(remoteClients);
    await engine.terminate();

    const { run, error } = await recordEngineRunOf(() =>
      engine.run({ data: "anyone there?" })
    );
    Assert.ok(
      error?.message.includes("Port does not exist"),
      "The run is refused"
    );
    Assert.equal(
      run.outcome,
      "aborted",
      "A run on an engine its holder tore down is recorded, as aborted"
    );

    const stream = await recordEngineRunOf(() =>
      drain(engine.runWithGenerator({ data: "anyone there?" }))
    );
    Assert.ok(
      stream.error?.message.includes("The port is null"),
      "The stream is refused"
    );
    Assert.equal(stream.run.outcome, "aborted", "and so is a stream on it");
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
  }
});

add_task(async function test_stream_cut_off_mid_answer() {
  const { cleanup } = await setup();
  const { server, port } = startScriptedOpenAI({
    chunks: ["one", " two", " three", " four"],
    chunkDelayMs: 20,
    cutOffAfter: 2,
  });
  try {
    const engine = await createCloudEngine(port);

    const { run, result, error } = await recordEngineRunOf(() =>
      drain(engine.runWithGenerator(CLOUD_STREAM_REQUEST))
    );

    Assert.equal(error, null, "The cut-off stream ends without an error");
    Assert.equal(result.text, "one two", "Half the answer arrived");
    Assert.equal(run.outcome, "success", "The run is recorded as it returned");
    Assert.equal(
      run.finish_reason,
      undefined,
      "No finish reason tells the cut-off answer from a complete one"
    );
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
    await stopMockOpenAI(server);
  }
});

add_task(async function test_completion_refused_by_the_server() {
  const { cleanup } = await setup();
  try {
    for (const status of [500, 401]) {
      const { server, port } = startScriptedOpenAI({ status });
      try {
        const engine = await createCloudEngine(port);

        for (const makeRun of [
          () => engine.run(CLOUD_REQUEST),
          () => drain(engine.runWithGenerator(CLOUD_STREAM_REQUEST)),
        ]) {
          const { run, error } = await recordEngineRunOf(makeRun);
          Assert.equal(error?.status, status, "The run threw the refusal");
          Assert.equal(run.outcome, "error");
          Assert.equal(
            run.http_status,
            String(status),
            "The status the service answered with tells refusals apart"
          );
          Assert.equal(run.backend, "openai");
          Assert.equal(run.output_tokens, undefined, "Nothing was generated");
          Assert.equal(run.finish_reason, undefined, "and nothing finished");
        }
      } finally {
        await EngineProcess.destroyMLEngine();
        await stopMockOpenAI(server);
      }
    }
  } finally {
    await cleanup();
  }
});

add_task(async function test_completion_from_a_server_out_of_reach() {
  const { cleanup } = await setup();
  const { server, port } = startScriptedOpenAI();
  try {
    await stopMockOpenAI(server);
    const engine = await createCloudEngine(port);

    for (const makeRun of [
      () => engine.run(CLOUD_REQUEST),
      () => drain(engine.runWithGenerator(CLOUD_STREAM_REQUEST)),
    ]) {
      const { run, error } = await recordEngineRunOf(makeRun);
      Assert.ok(error, "The run threw");
      Assert.equal(run.outcome, "error");
      Assert.equal(
        run.http_status,
        undefined,
        "A run that got no response has no HTTP status"
      );
    }
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
  }
});

add_task(async function test_completion_rate_limited_by_the_server() {
  const { cleanup } = await setup();
  const { server, port } = startScriptedOpenAI({ status: 429 });
  try {
    const engine = await createCloudEngine(port);

    for (const makeRun of [
      () => engine.run(CLOUD_REQUEST),
      () => drain(engine.runWithGenerator(CLOUD_STREAM_REQUEST)),
    ]) {
      const { run, error } = await recordEngineRunOf(makeRun);
      Assert.equal(error?.status, 429, "The run threw the rate limit");
      Assert.equal(run.http_status, "429", "The status is recorded");
      Assert.equal(
        run.outcome,
        "limited",
        "A rate-limited run is recorded apart from failed ones"
      );
      Assert.equal(run.error, undefined, "It names no error");
    }
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
    await stopMockOpenAI(server);
  }
});

add_task(async function test_stream_abandoned_by_its_consumer() {
  const { cleanup } = await setup();
  const { server, port } = startScriptedOpenAI({
    chunks: ["one", " two", " three", " four", " five"],
    chunkDelayMs: 200,
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
  try {
    const engine = await createCloudEngine(port);

    const { run } = await recordEngineRunOf(async () => {
      for await (const chunk of engine.runWithGenerator(CLOUD_STREAM_REQUEST)) {
        Assert.equal(
          chunk.text,
          "one",
          "The consumer stops at the first chunk"
        );
        break;
      }
    });

    Assert.equal(
      run.outcome,
      "aborted",
      "A stream its consumer stopped reading is aborted"
    );
  } finally {
    await EngineProcess.destroyMLEngine();
    await cleanup();
    await stopMockOpenAI(server);
  }
});
