/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Test for EmbeddingsGenerator.sys.mjs
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
  EMBEDDING_TYPE: "chrome://global/content/ml/EmbeddingsGenerator.sys.mjs",
  EmbeddingsGenerator: "chrome://global/content/ml/EmbeddingsGenerator.sys.mjs",
  EmbeddingsGeneratorFactory:
    "chrome://global/content/ml/EmbeddingsGenerator.sys.mjs",
  sinon: "resource://testing-common/Sinon.sys.mjs",
});

const EMBEDDING_SIZE = 256;

// Contextual embeddings are only selected on Mac/Windows, see
// isMacOrWindows() in EmbeddingsGenerator.sys.mjs.
const IS_MAC_OR_WINDOWS =
  AppConstants.platform === "macosx" || AppConstants.platform === "win";

async function setup() {
  const { removeMocks, remoteClients } = await createAndMockMLRemoteSettings({
    autoDownloadFromRemoteSettings: false,
  });

  await SpecialPowers.pushPrefEnv({
    set: [
      // Enabled by default.
      ["browser.ml.enable", true],
      ["browser.ml.logLevel", "All"],
      ["browser.ml.modelCacheTimeout", 1000],
    ],
  });

  return {
    remoteClients,
    async cleanup() {
      await removeMocks();
      await waitForCondition(
        () => EngineProcess.areAllEnginesTerminated(),
        "Waiting for all of the engines to be terminated.",
        100,
        200
      );
    },
  };
}

add_task(async function test_EmbeddingsGenerator_for_minimum_physical_memory() {
  let embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();
  Assert.ok(
    embeddingsGenerator.isEnoughPhysicalMemoryAvailable(),
    "Physical Memory size < 7GiB."
  );
});

add_task(async function test_EmbeddingsGenerator_for_minimum_cpu_cores() {
  let embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();
  Assert.ok(
    embeddingsGenerator.isEnoughCpuCoresAvailable(),
    "Number CPU cores < 2."
  );
});

class MockMLEngineForEmbedMany {
  constructor(is_static_embedding = false) {
    this.is_static_embedding = is_static_embedding;
  }

  async run(request) {
    // Contextual embedding engine has an additional array wrapping
    let texts = this.is_static_embedding ? request.args : request.args[0];
    return texts.map(text => {
      if (typeof text !== "string" || text.trim() === "") {
        throw new Error("Invalid input: text must be a non-empty string");
      }
      // Return a mock embedding vector (e.g., an array of zeros)
      return Array(EMBEDDING_SIZE).fill(0);
    });
  }
}

add_task(async function test_embedMany_valid_inputs() {
  // Pin the family: forPlaces() otherwise depends on the OS, and the
  // static/contextual engines take differently shaped args.
  await SpecialPowers.pushPrefEnv({
    set: [["places.semanticHistory.embeddingType", "static"]],
  });
  const embeddingsGenerator = new EmbeddingsGeneratorFactory().forPlaces();
  sinon.stub(embeddingsGenerator, "createEngineIfNotPresent").callsFake(() => {
    return new MockMLEngineForEmbedMany(true);
  });
  embeddingsGenerator.setEngine(new MockMLEngineForEmbedMany(true));

  const texts = ["mdn documentation", "jira board"];
  const result = await embeddingsGenerator.embedMany(texts, {
    purpose: "test",
  });

  Assert.ok(Array.isArray(result), "Result should be an array");
  Assert.equal(result.length, 2, "Should return 2 embeddings");
  for (const vector of result) {
    Assert.equal(vector.length, EMBEDDING_SIZE, "Check embeddings dimension");
  }

  sinon.restore();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_embedMany_empty_array_input() {
  const embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();
  sinon.stub(embeddingsGenerator, "createEngineIfNotPresent").callsFake(() => {
    return new MockMLEngineForEmbedMany();
  });
  embeddingsGenerator.setEngine(new MockMLEngineForEmbedMany());

  let threw = false;
  try {
    await embeddingsGenerator.embedMany([], { purpose: "test" });
  } catch (e) {
    threw = true;
    Assert.ok(
      e.message.includes("empty array"),
      "Should throw for empty array input"
    );
  }
  Assert.ok(threw, "Error should be thrown for empty array input");

  sinon.restore();
});

add_task(async function test_embedMany_invalid_input_null() {
  const embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();
  sinon.stub(embeddingsGenerator, "createEngineIfNotPresent").callsFake(() => {
    return new MockMLEngineForEmbedMany();
  });
  embeddingsGenerator.setEngine(new MockMLEngineForEmbedMany());

  let caught = false;
  try {
    await embeddingsGenerator.embedMany([null, "hello"], { purpose: "test" });
  } catch (e) {
    caught = true;
    Assert.ok(e.message.includes("Invalid input"), "Should throw for null");
  }
  Assert.ok(caught, "Error should be thrown");

  sinon.restore();
});

add_task(async function test_embedMany_invalid_input_nonstring() {
  const embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();
  sinon.stub(embeddingsGenerator, "createEngineIfNotPresent").callsFake(() => {
    return new MockMLEngineForEmbedMany();
  });
  embeddingsGenerator.setEngine(new MockMLEngineForEmbedMany());

  let caught = false;
  try {
    await embeddingsGenerator.embedMany(["hello", 123], { purpose: "test" });
  } catch (e) {
    caught = true;
    Assert.ok(
      e.message.includes("Invalid input"),
      "Should throw for non-string"
    );
  }
  Assert.ok(caught, "Error should be thrown");

  sinon.restore();
});

class MockMLEngineForEmbed {
  async run(request) {
    const texts = [request.args[0]];
    return texts.map(text => {
      if (typeof text !== "string" || text.trim() === "") {
        throw new Error("Invalid input: text must be a non-empty string");
      }
      // Return a mock embedding vector (e.g., an array of zeros)
      return Array(EMBEDDING_SIZE).fill(0);
    });
  }
}

add_task(async function test_embed_valid_input() {
  const embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();
  sinon.stub(embeddingsGenerator, "createEngineIfNotPresent").callsFake(() => {
    return new MockMLEngineForEmbed();
  });
  embeddingsGenerator.setEngine(new MockMLEngineForEmbed());

  const result = await embeddingsGenerator.embed("test string", {
    purpose: "test",
  });

  Assert.ok(Array.isArray(result), "Embedding result should be an array");
  Assert.equal(result[0].length, EMBEDDING_SIZE, "Check embedding dimension");

  sinon.restore();
});

add_task(async function test_embed_invalid_input_empty_string() {
  const embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();
  sinon.stub(embeddingsGenerator, "createEngineIfNotPresent").callsFake(() => {
    return new MockMLEngineForEmbed();
  });
  embeddingsGenerator.setEngine(new MockMLEngineForEmbed());

  let threw = false;
  try {
    await embeddingsGenerator.embed("", { purpose: "test" });
  } catch (e) {
    threw = true;
    Assert.ok(
      e.message.includes("Invalid input"),
      "Should throw for empty string"
    );
  }
  Assert.ok(threw, "Error should be thrown for empty string");

  sinon.restore();
});

add_task(async function test_onnx() {
  const embeddingsGenerator = EmbeddingsGenerator.forTest({
    type: EMBEDDING_TYPE.CONTEXTUAL,
  });

  Assert.equal(
    embeddingsGenerator.options.backend,
    "best-onnx",
    "Contextual resolves to the best-onnx sentinel backend"
  );
  Assert.equal(
    embeddingsGenerator.embeddingSize,
    384,
    "Default contextual dim comes from the engine's preferredDimension"
  );
});

add_task(async function test_forPlaces_prefDrivesContextual() {
  // forPlaces() reads `places.semanticHistory.embeddingType`. Setting it to
  // "contextual" picks the onnx engine only on Mac/Windows; on other
  // platforms (e.g. Linux) it falls back to static-embeddings.
  await SpecialPowers.pushPrefEnv({
    set: [["places.semanticHistory.embeddingType", "contextual"]],
  });
  try {
    const contextual = new EmbeddingsGeneratorFactory().forPlaces();
    if (IS_MAC_OR_WINDOWS) {
      Assert.equal(
        contextual.options.backend,
        "best-onnx",
        "forPlaces + 'contextual' pref resolves to best-onnx on Mac/Windows"
      );
      Assert.equal(
        contextual.embeddingSize,
        384,
        "Contextual dim defaults to 384 when no override pref is set"
      );
    } else {
      Assert.equal(
        contextual.options.backend,
        "static-embeddings",
        "forPlaces + 'contextual' falls back to static on non-Mac/Windows"
      );
    }
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_forGeneral_returnsContextualEmbeddings() {
  const eg = new EmbeddingsGeneratorFactory().forGeneral();
  Assert.equal(
    eg.options.backend,
    "best-onnx",
    `forGeneral always uses best-onnx, got ${eg.options.backend}`
  );
  Assert.equal(
    eg.options.embeddingDimension,
    384,
    "forGeneral uses the contextual (384)"
  );
});

add_task(async function test_forPlaces_explicitStaticPref() {
  await SpecialPowers.pushPrefEnv({
    set: [["places.semanticHistory.embeddingType", "static"]],
  });
  try {
    const eg = new EmbeddingsGeneratorFactory().forPlaces();
    Assert.equal(
      eg.options.backend,
      "static-embeddings",
      "An explicit 'static' pref wins over the contextual default"
    );
    Assert.equal(
      eg.options.embeddingDimension,
      512,
      "forPlaces static path uses the engine's preferredDimension (512)"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_forPlaces_defaultsToContextual() {
  // With no pref value, Places uses contextual embeddings on Mac/Windows and
  // static embeddings everywhere else.
  await SpecialPowers.pushPrefEnv({
    set: [["places.semanticHistory.embeddingType", ""]],
  });
  try {
    Assert.equal(
      new EmbeddingsGeneratorFactory().forPlaces().options.backend,
      IS_MAC_OR_WINDOWS ? "best-onnx" : "static-embeddings",
      "An empty pref resolves to the contextual default"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_factorySingletonIsShared() {
  // Guard the singleton against being turned into a per-caller instance.
  const a = ChromeUtils.importESModule(
    "chrome://global/content/ml/EmbeddingsGenerator.sys.mjs"
  );
  const b = ChromeUtils.importESModule(
    "chrome://global/content/ml/EmbeddingsGenerator.sys.mjs"
  );
  Assert.strictEqual(
    a.embeddingsGeneratorFactory,
    b.embeddingsGeneratorFactory,
    "Separate imports resolve to the same factory instance"
  );
  Assert.ok(
    a.embeddingsGeneratorFactory instanceof EmbeddingsGeneratorFactory,
    "The exported singleton is an EmbeddingsGeneratorFactory"
  );
});

add_task(async function test_forPlaces_invalidPrefFallsBackToDefault() {
  // A junk pref value must not leak into resolveEngineOptions(), which would
  // throw "Unknown embedding type".
  await SpecialPowers.pushPrefEnv({
    set: [["places.semanticHistory.embeddingType", "bogus"]],
  });
  try {
    Assert.equal(
      new EmbeddingsGeneratorFactory().forPlaces().options.backend,
      IS_MAC_OR_WINDOWS ? "best-onnx" : "static-embeddings",
      "An unrecognized pref value falls back to the contextual default"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_forTest_rejectsUnsupportedDimensions() {
  Assert.throws(
    () =>
      EmbeddingsGenerator.forTest({
        type: EMBEDDING_TYPE.STATIC,
        embeddingSize: 384,
      }),
    /Unsupported static embedding size/,
    "Static engine only accepts its supportedDimensions"
  );

  Assert.throws(
    () =>
      EmbeddingsGenerator.forTest({
        type: EMBEDDING_TYPE.CONTEXTUAL,
        embeddingSize: 100,
      }),
    /Unsupported contextual embedding size/,
    "Contextual dims must be a multiple of 8 within [128, 2048]"
  );

  Assert.throws(
    () => EmbeddingsGenerator.forTest({ type: "nope" }),
    /Unknown embedding type/,
    "Unknown embedding types are rejected"
  );
});

add_task(async function test_contextual_devPrefOverrides() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.ml.embedGen.textEmbeddingSize", 512],
      ["browser.ml.embedGen.textEmbeddingFeatureModel", "test/model"],
    ],
  });
  try {
    const eg = EmbeddingsGenerator.forTest({
      type: EMBEDDING_TYPE.CONTEXTUAL,
    });
    Assert.equal(
      eg.embeddingSize,
      512,
      "Contextual dimension comes from the dev pref"
    );
    Assert.equal(
      eg.options.modelId,
      "test/model",
      "Contextual modelId comes from the dev pref"
    );
    Assert.deepEqual(
      eg.modelContext,
      {
        featureId: "simple-text-embedder",
        embeddingDimension: 512,
        modelId: "test/model",
      },
      "modelContext reflects the overridden model configuration"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_contextual_hasNoManualFallbackEngine() {
  // best-onnx resolves native -> wasm inside MLEngineChild, so the generator
  // must not carry (or act on) its own fallback engine config.
  for (const eg of [
    new EmbeddingsGeneratorFactory().forGeneral(),
    EmbeddingsGenerator.forTest({ type: EMBEDDING_TYPE.CONTEXTUAL }),
  ]) {
    Assert.equal(
      eg.options.fallbackEngine,
      undefined,
      "The contextual engine config declares no manual fallback"
    );
  }
});

add_task(
  async function test_ensureEngine_all_concurrent_callers_reject_on_failure() {
    const embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();

    sinon
      .stub(embeddingsGenerator, "createEngineIfNotPresent")
      .callsFake(async () => {
        throw new Error("Engine init failed");
      });

    const p1 = embeddingsGenerator.ensureEngine();
    const p2 = embeddingsGenerator.ensureEngine();
    const p3 = embeddingsGenerator.ensureEngine();

    const [r1, r2, r3] = await Promise.allSettled([p1, p2, p3]);

    for (const result of [r1, r2, r3]) {
      Assert.equal(
        result.status,
        "rejected",
        "All callers should reject on failure"
      );
      Assert.ok(
        result.reason.message.includes("Engine init failed"),
        "All callers should receive the original error"
      );
    }

    sinon.restore();
  }
);

add_task(async function test_ensureEngine_allows_retry_after_failure() {
  const embeddingsGenerator = new EmbeddingsGeneratorFactory().forGeneral();

  let callCount = 0;
  sinon
    .stub(embeddingsGenerator, "createEngineIfNotPresent")
    .callsFake(async () => {
      callCount++;
      if (callCount === 1) {
        throw new Error("Engine init failed");
      }
    });

  let threw = false;
  try {
    await embeddingsGenerator.ensureEngine();
  } catch (e) {
    threw = true;
  }
  Assert.ok(threw, "First call should reject on failure");
  Assert.equal(callCount, 1, "createEngineIfNotPresent was called once");

  await embeddingsGenerator.ensureEngine();
  Assert.equal(
    callCount,
    2,
    "createEngineIfNotPresent should be retried after failure"
  );

  sinon.restore();
});

/**
 * The contextual engine shuts down after browser.ml.modelCacheTimeout of idle,
 * and the generator still embeds afterwards. The test swaps only the model, for
 * test-echo.
 */
add_task(async function test_contextual_engine_shuts_down_when_idle() {
  const { cleanup } = await setup();
  const embeddingsGenerator = EmbeddingsGenerator.forTest({
    type: EMBEDDING_TYPE.CONTEXTUAL,
  });
  embeddingsGenerator.options = {
    ...embeddingsGenerator.options,
    modelId: "test-echo",
  };

  Assert.deepEqual(
    (await embeddingsGenerator.embed("before going idle", { purpose: "test" }))
      .output,
    ["before going idle"],
    "The contextual engine embeds text"
  );
  await TestUtils.waitForCondition(
    () => EngineProcess.areAllEnginesTerminated(),
    "The contextual engine shuts down after browser.ml.modelCacheTimeout of idle"
  );
  Assert.deepEqual(
    (await embeddingsGenerator.embed("after going idle", { purpose: "test" }))
      .output,
    ["after going idle"],
    "The generator still embeds text after its engine shut down for being idle"
  );

  await EngineProcess.destroyMLEngine();
  await cleanup();
  await SpecialPowers.popPrefEnv();
});
