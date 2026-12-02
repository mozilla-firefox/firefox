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

add_task(async function test_successful_run() {
  const { cleanup, remoteClients } = await setup();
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

  await EngineProcess.destroyMLEngine();
  await cleanup();
});

add_task(async function test_failed_run() {
  const { cleanup, remoteClients } = await setup();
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

  await EngineProcess.destroyMLEngine();
  await cleanup();
});
