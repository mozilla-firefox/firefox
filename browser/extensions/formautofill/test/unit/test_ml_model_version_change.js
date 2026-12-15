/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that changing `extensions.formautofill.useml.modelVersion` while
 * engines are cached recreates them with the new revision, whether the cached
 * engine is live or suspended for being idle.
 */

"use strict";

const { FormAutofillML } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/formautofill/shared/FormAutofillML.sys.mjs"
);
const { EngineProcess } = ChromeUtils.importESModule(
  "chrome://global/content/ml/EngineProcess.sys.mjs"
);
const { MLEngineParent } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ml/actors/MLEngineParent.sys.mjs"
);
const { ModelHub } = ChromeUtils.importESModule(
  "chrome://global/content/ml/ModelHub.sys.mjs"
);

const MODEL_VERSION_PREF = "extensions.formautofill.useml.modelVersion";
const DEFAULT_REVISION = "v0.1.0";
const NEW_REVISION = "v1.0.0";

let installedRevisions;
let createdEngines;

add_setup(() => {
  Services.prefs.setBoolPref("extensions.formautofill.useml", true);

  const sandbox = sinon.createSandbox();
  sandbox.stub(MLEngineParent, "getAllowDenyList").resolves(null);
  sandbox
    .stub(MLEngineParent, "getInferenceOptions")
    .resolves({ modelRevision: DEFAULT_REVISION });
  sandbox
    .stub(ModelHub.prototype, "isModelInstalled")
    .callsFake(async (_modelId, revision) => installedRevisions.has(revision));
  sandbox.stub(EngineProcess, "getMLEngineParent").resolves({
    async getEngine({ pipelineOptions }) {
      const engine = {
        engineStatus: "ready",
        featureId: pipelineOptions.featureId,
        modelRevision: pipelineOptions.modelRevision,
      };
      createdEngines.push(engine);
      return engine;
    },
  });

  registerCleanupFunction(() => {
    sandbox.restore();
    Services.prefs.clearUserPref("extensions.formautofill.useml");
    Services.prefs.clearUserPref("extensions.formautofill.useml.twoHead");
    Services.prefs.clearUserPref(MODEL_VERSION_PREF);
  });
});

async function testModelVersionChange(twoHead) {
  Services.prefs.setBoolPref("extensions.formautofill.useml.twoHead", twoHead);
  Services.prefs.clearUserPref(MODEL_VERSION_PREF);
  installedRevisions = new Set([DEFAULT_REVISION]);
  createdEngines = [];
  const engineCount = twoHead ? 2 : 1;
  const ml = new FormAutofillML();

  Assert.ok(await ml.detectFields([]), "Detection runs with the default model");
  Assert.equal(createdEngines.length, engineCount, "Engines were created");
  Assert.ok(await ml.detectFields([]), "Detection runs again");
  Assert.equal(createdEngines.length, engineCount, "Cached engines are reused");

  Services.prefs.setStringPref(MODEL_VERSION_PREF, NEW_REVISION);
  Assert.ok(
    !(await ml.detectFields([])),
    "Detection is skipped while the new revision is not installed"
  );
  await TestUtils.waitForCondition(
    () => FormAutofillML.getModelVersion().includes(NEW_REVISION),
    "Wait for the engines for the new revision to be created"
  );
  const newEngines = createdEngines.slice(engineCount);
  Assert.equal(
    newEngines.length,
    engineCount,
    "Engines were recreated after the model version changed"
  );
  Assert.ok(
    newEngines.every(engine => engine.modelRevision == NEW_REVISION),
    "The new engines use the new revision"
  );

  installedRevisions.add(NEW_REVISION);
  Assert.ok(
    await ml.detectFields([]),
    "Detection runs once the new revision is installed"
  );
  Assert.equal(
    createdEngines.length,
    2 * engineCount,
    "The new engines are reused"
  );

  newEngines.forEach(engine => (engine.engineStatus = "suspended"));
  Assert.ok(await ml.detectFields([]), "Detection runs with suspended engines");
  Assert.equal(
    createdEngines.length,
    2 * engineCount,
    "Suspended engines for the current revision are reused"
  );

  Services.prefs.clearUserPref(MODEL_VERSION_PREF);
  Assert.ok(
    await ml.detectFields([]),
    "Detection runs after going back to the default revision"
  );
  Assert.equal(
    createdEngines.length,
    3 * engineCount,
    "Suspended engines are recreated after the model version changed"
  );
  Assert.ok(
    createdEngines
      .slice(2 * engineCount)
      .every(engine => engine.modelRevision != NEW_REVISION),
    "The recreated engines no longer pin the old override"
  );
  Assert.equal(
    FormAutofillML.getModelVersion(),
    new Array(engineCount).fill(DEFAULT_REVISION).join("/"),
    "The reported model version follows the default revision again"
  );
}

add_task(async function test_model_version_change_single() {
  await testModelVersionChange(false);
});

add_task(async function test_model_version_change_two_head() {
  await testModelVersionChange(true);
});
