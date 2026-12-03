/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// One task per telemetry contract of the HWInference text generation path:
// what a creation, a run and a stream record in firefox.ai.runtime. The
// failure modes are in browser_ml_textgeneration_failure_telemetry.js.

const HWI_PREFS = [["browser.ml.llama.hwInference", true]];

const { LLAMA_CPP_VERSION } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ml/actors/MLEngineParent.sys.mjs"
);

const RUN_REQUEST = {
  prompt: TINYSTORIES_STORYTELLER_PROMPT,
  samplers: TINYSTORIES_GREEDY_SAMPLERS,
  nPredict: 16,
};

function events(name) {
  return Glean.firefoxAiRuntime[name].testGetValue() ?? [];
}

function only(name) {
  const all = events(name);
  Assert.equal(all.length, 1, `Exactly one ${name} event`);
  return all[0].extra;
}

function unsuccessfulRuns() {
  return events("engineRun").filter(event => event.extra.outcome !== "success");
}

add_task(async function test_creation_records_success_and_download() {
  const { cleanup } = await setup({ prefs: HWI_PREFS });
  await IndexedDBCache.init({ reset: true });
  try {
    const engine = await createEngine({
      ...TINYSTORIES_ENGINE_OPTIONS,
      engineId: "hwi-tel-create",
      featureId: "link-preview",
    });
    await engine.terminate();

    const created = only("engineCreation");
    Assert.equal(created.outcome, "success");
    Assert.equal(created.engine_id, "hwi-tel-create");
    Assert.equal(created.host_process, "hwinference");
    Assert.equal(
      created.device_kind,
      "cpu",
      "The creation records the device kind"
    );
    Assert.greaterOrEqual(Number(created.duration), 0);

    const download = only("modelDownload");
    Assert.equal(download.outcome, "success", "The model download succeeded");
    Assert.equal(Number(download.files), 1);
    Assert.equal(Number(download.failed_files), 0);
  } finally {
    await cleanup();
  }
});

add_task(async function test_run_records_the_inference_flow() {
  const { cleanup } = await setup({ prefs: HWI_PREFS });
  try {
    const engine = await createEngine({
      ...TINYSTORIES_ENGINE_OPTIONS,
      engineId: "hwi-tel-run",
      featureId: "link-preview",
    });
    const { metrics } = await engine.run(RUN_REQUEST);
    await engine.terminate();

    Assert.greater(metrics.outputTokens, 0, "The run generated");
    const recorded = only("engineRun");
    Assert.equal(recorded.host_process, "hwinference");
    Assert.equal(Number(recorded.input_tokens), metrics.inputTokens);
    Assert.equal(Number(recorded.output_tokens), metrics.outputTokens);
    Assert.equal(unsuccessfulRuns().length, 0);
  } finally {
    await cleanup();
  }
});

add_task(async function test_run_records_the_engine_run() {
  const { cleanup } = await setup({ prefs: HWI_PREFS });
  try {
    const engine = await createEngine({
      ...TINYSTORIES_ENGINE_OPTIONS,
      engineId: "hwi-tel-resources",
      featureId: "link-preview",
    });
    const result = await engine.run(RUN_REQUEST);
    await engine.terminate();

    const run = only("engineRun");
    Assert.ok(
      ["eos", "length"].includes(result.finishReason),
      `The generation ran to its end (${result.finishReason})`
    );
    Assert.equal(
      run.finish_reason,
      result.finishReason,
      "The run records why the generation stopped"
    );
    Assert.equal(run.engine_id, "hwi-tel-resources");
    Assert.equal(run.model_id, "Mozilla/test-llama");
    Assert.equal(run.backend, "llama.cpp");
    Assert.equal(run.host_process, "hwinference");
    Assert.equal(
      run.backend_source_revision,
      LLAMA_CPP_VERSION,
      "The run names the llama.cpp revision, as the MLEngine path does"
    );

    for (const key of ["wall_milliseconds", "memory_bytes"]) {
      Assert.greater(Number(run[key]), 0, `${key} is measured`);
    }
    Assert.notEqual(run.cpu_milliseconds, null, "cpu_milliseconds is measured");
    Assert.greaterOrEqual(Number(run.cpu_milliseconds), 0);
    Assert.greater(Number(run.system_memory_mb), 0);

    Assert.greater(
      Number(run.output_tokens),
      0,
      "output_tokens is reported whether or not the run streams"
    );
    for (const key of ["time_to_first_chunk", "average_chunk_time"]) {
      Assert.equal(run[key], null, `${key} is only reported for a stream`);
    }
  } finally {
    await cleanup();
  }
});

add_task(async function test_run_records_its_purpose() {
  const { cleanup } = await setup({ prefs: HWI_PREFS });
  try {
    const engine = await createEngine({
      ...TINYSTORIES_ENGINE_OPTIONS,
      engineId: "hwi-tel-feature",
      featureId: "test-feature",
    });
    await engine.run(RUN_REQUEST);
    await collectGeneratedText(engine.runWithGenerator(RUN_REQUEST));
    await engine.run(RUN_REQUEST, { purpose: "hwi-prompt" });
    await collectGeneratedText(
      engine.runWithGenerator(RUN_REQUEST, { purpose: "hwi-prompt" })
    );

    Assert.deepEqual(
      events("engineRun").map(({ extra }) => extra.purpose),
      ["test-feature", "test-feature", "hwi-prompt", "hwi-prompt"],
      "A run records the purpose it names or falls back to its engine's feature id"
    );
    await engine.terminate();
  } finally {
    await cleanup();
  }
});

add_task(async function test_run_records_its_flow() {
  const { cleanup } = await setup({ prefs: HWI_PREFS });
  try {
    const engine = await createEngine({
      ...TINYSTORIES_ENGINE_OPTIONS,
      engineId: "hwi-tel-flow",
    });
    await engine.run(RUN_REQUEST);
    await engine.run(RUN_REQUEST, { flowId: "flow-b" });
    await collectGeneratedText(
      engine.runWithGenerator(RUN_REQUEST, { flowId: "flow-b" })
    );
    await engine.terminate();

    const engineFlow = only("engineCreation").flow_id;
    Assert.deepEqual(
      events("engineRun").map(({ extra }) => extra.flow_id),
      [engineFlow, "flow-b", "flow-b"],
      "A run records the flow it names, defaulting to its engine's"
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_stream_stopped_at_its_terminal_chunk() {
  const { cleanup } = await setup({ prefs: HWI_PREFS });
  try {
    const engine = await createEngine({
      ...TINYSTORIES_ENGINE_OPTIONS,
      engineId: "hwi-tel-terminal",
    });
    for await (const chunk of engine.runWithGenerator(RUN_REQUEST)) {
      if (chunk.text === "") {
        break;
      }
    }
    await engine.terminate();

    Assert.equal(
      only("engineRun").outcome,
      "success",
      "A stream its consumer read to the terminal chunk is not aborted"
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_stream_records_the_chunk_metrics() {
  const { cleanup } = await setup({ prefs: HWI_PREFS });
  try {
    const engine = await createEngine({
      ...TINYSTORIES_ENGINE_OPTIONS,
      engineId: "hwi-tel-stream",
      featureId: "link-preview",
    });

    let chunks = 0;
    for await (const chunk of engine.runWithGenerator({
      ...RUN_REQUEST,
      minOutputBufferSize: 1,
    })) {
      chunks += chunk.text ? 1 : 0;
    }
    Assert.greater(chunks, 1, "The stream came in several chunks");

    const [run] = events("engineRun");
    Assert.greater(
      Number(run.extra.output_tokens),
      0,
      "output_tokens is the generated token count"
    );
    Assert.equal(
      run.extra.device_kind,
      "cpu",
      "The run records the device kind"
    );
    Assert.greaterOrEqual(Number(run.extra.time_to_first_chunk), 0);
    Assert.notEqual(run.extra.average_chunk_time, null);
    Assert.greaterOrEqual(Number(run.extra.average_chunk_time), 0);

    for await (const chunk of engine.runWithGenerator({
      ...RUN_REQUEST,
      nPredict: 4,
      minOutputBufferSize: 20,
    })) {
      void chunk;
    }
    await engine.terminate();

    const single = events("engineRun")[1].extra;
    Assert.equal(Number(single.output_tokens), 4);
    Assert.equal(
      single.average_chunk_time,
      null,
      "One chunk has no chunk cadence to report"
    );
  } finally {
    await cleanup();
  }
});
