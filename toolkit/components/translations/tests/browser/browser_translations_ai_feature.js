/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { RemoteSettings } = ChromeUtils.importESModule(
  "resource://services-settings/remote-settings.sys.mjs"
);

const AI_CONTROL_DEFAULT_PREF = "browser.ai.control.default";
const AI_CONTROL_TRANSLATIONS_PREF = "browser.ai.control.translations";
const TRANSLATIONS_ENABLE_PREF = "browser.translations.enable";

/**
 * This test case ensures that the Translations feature contains the proper id.
 */
add_task(async function test_ai_feature_id() {
  is(
    TranslationsFeature.id,
    "translations",
    "AIFeature exposes the translations id"
  );
});

/**
 * This test case ensures that the Translations feature exposes the required
 * AI feature contract values.
 */
add_task(async function test_ai_feature_contract_values() {
  const feature = TranslationsFeature;

  is(
    feature.hasDistinctEnabledState,
    false,
    "Translations does not expose a distinct enabled AI Controls state"
  );
  is(
    feature.canRunOnDevice,
    TranslationsParent.getIsTranslationsEngineSupported(),
    "Translations device support matches the engine capability check"
  );

  await SpecialPowers.pushPrefEnv({
    set: [["browser.translations.simulateUnsupportedEngine", true]],
  });

  try {
    is(
      feature.canRunOnDevice,
      false,
      "Translations reports unsupported devices through canRunOnDevice"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

/**
 * This test case ensures that the Translations feature state is correct for
 * all combinations of the prefs that control its enabled state.
 */
add_task(async function test_ai_feature_state_combinations() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [AI_CONTROL_DEFAULT_PREF, "available"],
      [AI_CONTROL_TRANSLATIONS_PREF, "default"],
      [TRANSLATIONS_ENABLE_PREF, false],
    ],
  });

  const feature = TranslationsFeature;

  const cases = [
    {
      defaultPref: "available",
      translationsPref: "blocked",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "available",
      translationsPref: "blocked",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "available",
      translationsPref: "enabled",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "available",
      translationsPref: "enabled",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "available",
      translationsPref: "default",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "available",
      translationsPref: "default",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "available",
      translationsPref: "invalid",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "available",
      translationsPref: "invalid",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "blocked",
      translationsPref: "blocked",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "blocked",
      translationsPref: "blocked",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "blocked",
      translationsPref: "enabled",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "blocked",
      translationsPref: "enabled",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "blocked",
      translationsPref: "default",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "blocked",
      translationsPref: "default",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "blocked",
      translationsPref: "invalid",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "blocked",
      translationsPref: "invalid",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "invalid",
      translationsPref: "blocked",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "invalid",
      translationsPref: "blocked",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "invalid",
      translationsPref: "enabled",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "invalid",
      translationsPref: "enabled",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "invalid",
      translationsPref: "default",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "invalid",
      translationsPref: "default",
      enabledPref: true,
      expectEnabled: true,
    },
    {
      defaultPref: "invalid",
      translationsPref: "invalid",
      enabledPref: false,
      expectEnabled: false,
    },
    {
      defaultPref: "invalid",
      translationsPref: "invalid",
      enabledPref: true,
      expectEnabled: true,
    },
  ];

  is(cases.length, 24, "Covers all combinations");

  for (const {
    translationsPref,
    defaultPref,
    enabledPref,
    expectEnabled,
  } of cases) {
    const description = `default=${defaultPref} translations=${translationsPref} enabled=${enabledPref}`;
    info(`Translations feature state: ${description}`);
    Services.prefs.setStringPref(AI_CONTROL_DEFAULT_PREF, defaultPref);
    Services.prefs.setStringPref(
      AI_CONTROL_TRANSLATIONS_PREF,
      translationsPref
    );
    Services.prefs.setBoolPref(TRANSLATIONS_ENABLE_PREF, enabledPref);

    is(feature.isAllowed, true, `${description} (allowed state)`);
    is(feature.isBlocked, !expectEnabled, `${description} (blocked state)`);
    is(feature.isEnabled, expectEnabled, `${description} (enabled state)`);
    is(
      feature.aiControlState,
      expectEnabled ? "available" : "blocked",
      `${description} (AI Controls state)`
    );
  }

  await SpecialPowers.popPrefEnv();
});

/**
 * This test case ensures that enabling the Translations feature updates prefs without deleting artifacts.
 */
add_task(async function test_ai_feature_enable() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [AI_CONTROL_DEFAULT_PREF, "available"],
      [AI_CONTROL_TRANSLATIONS_PREF, "default"],
      [TRANSLATIONS_ENABLE_PREF, false],
    ],
  });

  const feature = TranslationsFeature;
  const deleteAllAttachments = translationsSinon
    .stub(TranslationsParent, "deleteAllAttachments")
    .resolves();

  try {
    await feature.enable();
    is(
      Services.prefs.getStringPref(AI_CONTROL_TRANSLATIONS_PREF),
      "enabled",
      "Enable sets the AI control pref"
    );
    is(
      Services.prefs.getBoolPref(TRANSLATIONS_ENABLE_PREF),
      true,
      "Enable turns on translations"
    );
    is(feature.isEnabled, true, "Enable leaves translations enabled");
    is(
      feature.aiControlState,
      "available",
      "Enable reports the available AI Controls state"
    );
    ok(!deleteAllAttachments.called, "Enable does not delete artifacts");

    await TestTranslationsTelemetry.assertEvent(
      Glean.translationsFeature.enable,
      {
        expectedEventCount: 1,
      }
    );
  } finally {
    deleteAllAttachments.restore();
    await SpecialPowers.popPrefEnv();
    TestTranslationsTelemetry.cleanup();
  }
});

/**
 * This test case ensures that disabling the Translations feature updates prefs and deletes artifacts.
 */
add_task(async function test_ai_feature_disable() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [AI_CONTROL_DEFAULT_PREF, "available"],
      [AI_CONTROL_TRANSLATIONS_PREF, "enabled"],
      [TRANSLATIONS_ENABLE_PREF, true],
    ],
  });

  const feature = TranslationsFeature;
  const deleteAllAttachments = translationsSinon
    .stub(TranslationsParent, "deleteAllAttachments")
    .rejects(new Error("Delete failed"));

  try {
    await feature.block();
    is(
      Services.prefs.getStringPref(AI_CONTROL_TRANSLATIONS_PREF),
      "blocked",
      "Disable sets the AI control pref"
    );
    is(
      Services.prefs.getBoolPref(TRANSLATIONS_ENABLE_PREF),
      false,
      "Disable turns off translations"
    );
    is(feature.isBlocked, true, "Disable leaves translations blocked");
    is(
      feature.aiControlState,
      "blocked",
      "Disable reports the blocked AI Controls state"
    );
    ok(deleteAllAttachments.calledOnce, "Disable deletes artifacts");

    await TestTranslationsTelemetry.assertEvent(
      Glean.translationsFeature.disable,
      {
        expectedEventCount: 1,
      }
    );
  } finally {
    deleteAllAttachments.restore();
    await SpecialPowers.popPrefEnv();
    TestTranslationsTelemetry.cleanup();
  }
});

/**
 * This test case ensures that resetting the Translations feature clears prefs and deletes artifacts.
 */
add_task(async function test_ai_feature_reset() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [AI_CONTROL_DEFAULT_PREF, "available"],
      [AI_CONTROL_TRANSLATIONS_PREF, "enabled"],
      [TRANSLATIONS_ENABLE_PREF, true],
    ],
  });

  const feature = TranslationsFeature;
  const deleteAllAttachments = translationsSinon
    .stub(TranslationsParent, "deleteAllAttachments")
    .resolves();

  try {
    await feature.makeAvailable();
    is(
      Services.prefs.getStringPref(AI_CONTROL_TRANSLATIONS_PREF),
      "available",
      "makeAvailable sets the AI control pref to 'available'"
    );
    is(
      Services.prefs.getBoolPref(TRANSLATIONS_ENABLE_PREF),
      true,
      "makeAvailable enables translations"
    );
    is(feature.isEnabled, true, "makeAvailable leaves translations enabled");
    is(
      feature.aiControlState,
      "available",
      "makeAvailable reports the available AI Controls state"
    );
    ok(deleteAllAttachments.calledOnce, "Reset deletes artifacts");

    await TestTranslationsTelemetry.assertEvent(
      Glean.translationsFeature.reset,
      {
        expectedEventCount: 1,
      }
    );
  } finally {
    deleteAllAttachments.restore();
    await SpecialPowers.popPrefEnv();
    TestTranslationsTelemetry.cleanup();
  }
});

/**
 * This test case ensures that policy-managed translations enable pref rejects Translations feature changes.
 */
add_task(async function test_ai_feature_policy_lock_enable_pref() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [AI_CONTROL_DEFAULT_PREF, "available"],
      [AI_CONTROL_TRANSLATIONS_PREF, "default"],
      [TRANSLATIONS_ENABLE_PREF, false],
    ],
  });

  const feature = TranslationsFeature;

  ok(!feature.isManagedByPolicy, "Policy managed state starts off");
  Services.prefs.lockPref(TRANSLATIONS_ENABLE_PREF);
  try {
    ok(
      feature.isManagedByPolicy,
      "Policy managed state reflects translations pref management"
    );
    let threw = false;
    try {
      await feature.enable();
    } catch (error) {
      threw = true;
    }
    ok(threw, "Enable rejects when prefs are managed by policy");

    threw = false;
    try {
      await feature.block();
    } catch (error) {
      threw = true;
    }
    ok(threw, "Disable rejects when prefs are managed by policy");

    threw = false;
    try {
      await feature.makeAvailable();
    } catch (error) {
      threw = true;
    }
    ok(threw, "Reset rejects when prefs are managed by policy");
  } finally {
    Services.prefs.unlockPref(TRANSLATIONS_ENABLE_PREF);
    ok(
      !feature.isManagedByPolicy,
      "Policy managed state clears when prefs are unlocked"
    );
    await SpecialPowers.popPrefEnv();
  }
});

/**
 * This test case ensures that policy-managed AI control pref rejects Translations feature changes.
 */
add_task(async function test_ai_feature_policy_lock_ai_control_pref() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [AI_CONTROL_DEFAULT_PREF, "available"],
      [AI_CONTROL_TRANSLATIONS_PREF, "default"],
      [TRANSLATIONS_ENABLE_PREF, false],
    ],
  });

  const feature = TranslationsFeature;

  ok(!feature.isManagedByPolicy, "Policy managed state starts off");
  Services.prefs.lockPref(AI_CONTROL_TRANSLATIONS_PREF);
  try {
    ok(
      feature.isManagedByPolicy,
      "Policy managed state reflects AI control pref management"
    );
    let threw = false;
    try {
      await feature.enable();
    } catch (error) {
      threw = true;
    }
    ok(threw, "Enable rejects when AI control pref is managed by policy");

    threw = false;
    try {
      await feature.block();
    } catch (error) {
      threw = true;
    }
    ok(threw, "Disable rejects when AI control pref is managed by policy");

    threw = false;
    try {
      await feature.makeAvailable();
    } catch (error) {
      threw = true;
    }
    ok(threw, "Reset rejects when AI control pref is managed by policy");
  } finally {
    Services.prefs.unlockPref(AI_CONTROL_TRANSLATIONS_PREF);
    ok(
      !feature.isManagedByPolicy,
      "Policy managed state clears when prefs are unlocked"
    );
    await SpecialPowers.popPrefEnv();
  }
});

/**
 * This test case ensures that blocking Translations removes active, orphaned,
 * and retired downloads, including a language download already in progress.
 */
add_task(async function test_block_during_language_download() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [
      { fromLang: "en", toLang: "es" },
      { fromLang: "es", toLang: "en" },
    ],
    prefs: [[AI_CONTROL_TRANSLATIONS_PREF, "enabled"]],
  });
  const modelClient = remoteClients.translationModels.client;
  const wasmClient = remoteClients.translationsWasm.client;
  const retiredClients = [
    RemoteSettings("translations-models"),
    RemoteSettings("translations-wasm"),
  ];
  const clients = [modelClient, wasmClient, ...retiredClients];
  const orphanedRecord = { id: crypto.randomUUID() };
  const retiredRecord = { id: crypto.randomUUID(), attachment: { size: 3 } };
  const heldDownload = holdNextAsyncResult(modelClient.attachments, "download");

  try {
    const [wasmRecord] = await wasmClient.get();

    await wasmClient.attachments.download(wasmRecord);

    for (const client of retiredClients) {
      await client.db.create(retiredRecord);
      await client.db.saveAttachment(retiredRecord.id, {
        record: retiredRecord,
        blob: new Blob(["abc"]),
      });
    }

    for (const client of clients) {
      await client.db.saveAttachment(orphanedRecord.id, {
        record: orphanedRecord,
        blob: new Blob(["abc"]),
      });
    }

    const downloadPromise = TranslationsParent.downloadLanguageFiles("es");

    await heldDownload.entered;

    const blockPromise = TranslationsFeature.block();

    await heldDownload.release();
    await Promise.all([downloadPromise, blockPromise]);

    for (const client of clients) {
      ok(
        !(await client.db.hasAttachments()),
        `No attachments remain in ${client.identifier}.`
      );
    }

    await Assert.rejects(
      TranslationsParent.getTranslationModelPayload("en", "es"),
      /Translations is blocked/,
      "Blocked Translations cannot download a model."
    );
  } finally {
    heldDownload.restore();

    for (const client of retiredClients) {
      await client.db.delete(retiredRecord.id);
      await client.db.saveAttachment(retiredRecord.id, null);
      await client.db.saveAttachment(orphanedRecord.id, null);
    }

    await cleanup();
  }
});

/**
 * This test case ensures that resetting Translations clears a pending
 * language download even when deleting Bergamot fails.
 */
add_task(async function test_reset_during_language_download() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [
      { fromLang: "en", toLang: "es" },
      { fromLang: "es", toLang: "en" },
    ],
    prefs: [[AI_CONTROL_TRANSLATIONS_PREF, "enabled"]],
  });
  const modelClient = remoteClients.translationModels.client;
  const wasmClient = remoteClients.translationsWasm.client;
  const heldDownload = holdNextAsyncResult(modelClient.attachments, "download");
  const deleteWasm = translationsSinon.stub(
    wasmClient.attachments,
    "deleteAll"
  );

  try {
    const [wasmRecord] = await wasmClient.get();

    deleteWasm.onFirstCall().rejects(new Error("Failed to delete Bergamot."));
    deleteWasm.callThrough();
    await wasmClient.attachments.download(wasmRecord);

    const downloadPromise = TranslationsParent.downloadLanguageFiles("es");

    await heldDownload.entered;

    const resetPromise = TranslationsFeature.makeAvailable();

    await heldDownload.release();
    await Promise.all([downloadPromise, resetPromise]);

    ok(!(await modelClient.db.hasAttachments()), "Reset removed the models.");

    ok(
      await wasmClient.db.hasAttachments(),
      "The failed deletion left Bergamot on disk."
    );

    await TranslationsParent.downloadLanguageFiles("es");

    ok(await modelClient.db.hasAttachments(), "Downloaded Spanish again.");

    await TranslationsFeature.block();

    ok(
      !(await wasmClient.db.hasAttachments()),
      "Blocking retried the failed deletion."
    );
  } finally {
    deleteWasm.restore();
    heldDownload.restore();
    await cleanup();
  }
});
