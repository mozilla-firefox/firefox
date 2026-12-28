/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { handleMessage } = ChromeUtils.importESModule(
  "moz-src:///browser/components/ai/driver/BrowserAIDriver.sys.mjs"
);

// Mirrors devtools/client/performance-new/test/browser/head.js: these tests
// manipulate profiler state directly, which conflicts with startup profiling.
if (Services.profiler.IsActive()) {
  if (Services.env.exists("MOZ_PROFILER_STARTUP")) {
    info("Stopping the startup profiler before starting the test.");
    Services.profiler.StopProfiler();
  } else {
    throw new Error(
      "The profiler must not be active before starting it in a test."
    );
  }
}

registerCleanupFunction(() => {
  if (Services.profiler.IsActive()) {
    Services.profiler.StopProfiler();
  }
});

async function tempProfilePath() {
  return IOUtils.createUniqueFile(
    PathUtils.tempDir,
    "aidriver-profiler-test.json"
  );
}

add_task(async function test_start_stop_capture_profiler() {
  Assert.ok(
    !(await handleMessage("is_profiler_active")).active,
    "The profiler is not active before starting it."
  );

  await handleMessage("start_profiler", {
    entries: 1024 * 1024,
    interval: 1,
    features: ["js"],
    threads: ["GeckoMain"],
  });
  Assert.ok(
    (await handleMessage("is_profiler_active")).active,
    "The profiler is active after starting it."
  );

  await handleMessage("add_profiler_marker", "AIDriverTestMarker", {
    testField: "test-value",
  });

  const filePath = await tempProfilePath();
  const { path } = await handleMessage("stop_and_capture_profile", filePath);
  is(path, filePath, "The capture command returns the path it wrote to.");
  Assert.ok(
    !(await handleMessage("is_profiler_active")).active,
    "The profiler is stopped after capturing."
  );

  const profile = JSON.parse(await IOUtils.readUTF8(filePath));
  const mainThread = profile.threads.find(
    thread => thread.name === "GeckoMain"
  );
  ok(mainThread, "The captured profile has a GeckoMain thread.");

  const nameIndex = mainThread.stringTable.indexOf("AIDriverTestMarker");
  Assert.notEqual(
    nameIndex,
    -1,
    "The marker name is present in the string table."
  );

  const { name: nameColumn, data: dataColumn } = mainThread.markers.schema;
  const markerRow = mainThread.markers.data.find(
    row => row[nameColumn] === nameIndex
  );
  ok(markerRow, "The marker is present in the thread's marker table.");
  is(
    markerRow[dataColumn].testField,
    "test-value",
    "The marker's custom data survives the round trip."
  );

  await IOUtils.remove(filePath);
});

add_task(async function test_start_profiler_rejects_when_already_active() {
  await handleMessage("start_profiler", {
    entries: 1024 * 1024,
    interval: 1,
    features: ["js"],
    threads: ["GeckoMain"],
  });
  try {
    await Assert.rejects(
      handleMessage("start_profiler"),
      /already running/,
      "Starting an already-running profiler rejects."
    );
  } finally {
    const filePath = await tempProfilePath();
    await handleMessage("stop_and_capture_profile", filePath);
    await IOUtils.remove(filePath);
  }
});

add_task(async function test_stop_and_capture_rejects_when_not_active() {
  const filePath = await tempProfilePath();
  await IOUtils.remove(filePath);
  await Assert.rejects(
    handleMessage("stop_and_capture_profile", filePath),
    /not running/,
    "Capturing with no active profiler rejects."
  );
});

add_task(async function test_start_profiler_preset() {
  await handleMessage("start_profiler", { preset: "web-developer" });
  Assert.ok(
    (await handleMessage("is_profiler_active")).active,
    "A preset-based start activates the profiler."
  );
  const filePath = await tempProfilePath();
  await handleMessage("stop_and_capture_profile", filePath);
  await IOUtils.remove(filePath);
});

add_task(
  async function test_start_profiler_rejects_preset_with_explicit_options() {
    await Assert.rejects(
      handleMessage("start_profiler", {
        preset: "web-developer",
        features: ["js"],
      }),
      /cannot be combined/,
      "Combining preset with explicit options rejects."
    );
  }
);

add_task(async function test_start_profiler_rejects_unknown_preset() {
  await Assert.rejects(
    handleMessage("start_profiler", { preset: "not-a-real-preset" }),
    /Unknown preset/,
    "An unknown preset name rejects."
  );
});

add_task(async function test_add_profiler_marker_rejects_empty_name() {
  await Assert.rejects(
    handleMessage("add_profiler_marker", ""),
    /non-empty marker name/,
    "An empty marker name rejects."
  );
});
