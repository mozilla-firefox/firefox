/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * An actor unit test for testing RemoteSettings update behavior. This uses the
 * recommendations from:
 *
 * https://source.firefox.dev/docs/services/settings/index.html#unit-tests
 */
add_task(async function test_translations_actor_sync_update_wasm() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: LANGUAGE_PAIRS,
  });

  const decoder = new TextDecoder();
  const { bergamotWasmBlob } =
    await TranslationsParent.getTranslationsEnginePayload({
      sourceLanguage: "en",
      targetLanguage: "es",
    });

  is(
    decoder.decode(await bergamotWasmBlob.arrayBuffer()),
    `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0`,
    `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0 model is downloaded.`
  );

  const newWasmRecord = createWasmRecord();
  const [oldWasmRecord] =
    await TranslationsParent.getMaxSupportedVersionRecords(
      remoteClients.translationsWasm.client,
      {
        filters: { name: "bergamot-translator" },
        minSupportedMajorVersion: TranslationsParent.BERGAMOT_MAJOR_VERSION,
        maxSupportedMajorVersion: TranslationsParent.BERGAMOT_MAJOR_VERSION,
      }
    );

  newWasmRecord.id = oldWasmRecord.id;
  newWasmRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;

  await modifyRemoteSettingsRecords(remoteClients.translationsWasm.client, {
    recordsToCreate: [newWasmRecord],
    expectedUpdatedRecordsCount: 1,
  });

  const { bergamotWasmBlob: updatedBergamotWasmBlob } =
    await TranslationsParent.getTranslationsEnginePayload({
      sourceLanguage: "en",
      targetLanguage: "es",
    });

  is(
    decoder.decode(await updatedBergamotWasmBlob.arrayBuffer()),
    `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`,
    `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1 model is downloaded.`
  );

  return cleanup();
});

/**
 * An actor unit test for testing RemoteSettings delete behavior.
 */
add_task(async function test_translations_actor_sync_delete_wasm() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: LANGUAGE_PAIRS,
  });

  const decoder = new TextDecoder();
  const { bergamotWasmBlob } =
    await TranslationsParent.getTranslationsEnginePayload({
      sourceLanguage: "en",
      targetLanguage: "es",
    });

  is(
    decoder.decode(await bergamotWasmBlob.arrayBuffer()),
    `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0`,
    `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0 model is downloaded.`
  );

  const [oldWasmRecord] =
    await TranslationsParent.getMaxSupportedVersionRecords(
      remoteClients.translationsWasm.client,
      {
        filters: { name: "bergamot-translator" },
        minSupportedMajorVersion: TranslationsParent.BERGAMOT_MAJOR_VERSION,
        maxSupportedMajorVersion: TranslationsParent.BERGAMOT_MAJOR_VERSION,
      }
    );

  await modifyRemoteSettingsRecords(remoteClients.translationsWasm.client, {
    recordsToDelete: [oldWasmRecord],
    expectedDeletedRecordsCount: 1,
  });

  let errorMessage;
  await TranslationsParent.getTranslationsEnginePayload({
    sourceLanguage: "en",
    targetLanguage: "es",
  }).catch(error => {
    errorMessage = error?.message;
  });

  info("Error message: " + errorMessage);
  ok(
    errorMessage.startsWith(
      "No bergamot-translators were found that matched the major version:"
    ),
    "The WASM was successfully removed."
  );

  return cleanup();
});

/**
 * An actor unit test for testing creating a new record has a higher minor version than an existing record of the same kind.
 */
add_task(
  async function test_translations_actor_sync_create_wasm_higher_minor_version() {
    const { remoteClients, cleanup } = await setupActorTest({
      autoDownloadFromRemoteSettings: true,
      languagePairs: LANGUAGE_PAIRS,
    });

    const decoder = new TextDecoder();
    const { bergamotWasmBlob } =
      await TranslationsParent.getTranslationsEnginePayload({
        sourceLanguage: "en",
        targetLanguage: "es",
      });

    is(
      decoder.decode(await bergamotWasmBlob.arrayBuffer()),
      `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0`,
      `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0 model is downloaded.`
    );

    const newWasmRecord = createWasmRecord();
    newWasmRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;

    await modifyRemoteSettingsRecords(remoteClients.translationsWasm.client, {
      recordsToCreate: [newWasmRecord],
      expectedCreatedRecordsCount: 1,
    });

    const { bergamotWasmBlob: updatedBergamotWasmBlob } =
      await TranslationsParent.getTranslationsEnginePayload({
        sourceLanguage: "en",
        targetLanguage: "es",
      });

    is(
      decoder.decode(await updatedBergamotWasmBlob.arrayBuffer()),
      `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`,
      `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1 model is downloaded.`
    );

    return cleanup();
  }
);

/**
 * An actor unit test for testing creating a new record has a higher major version than an existing record of the same kind.
 */
add_task(
  async function test_translations_actor_sync_create_wasm_higher_major_version() {
    const { remoteClients, cleanup } = await setupActorTest({
      autoDownloadFromRemoteSettings: true,
      languagePairs: LANGUAGE_PAIRS,
    });

    const decoder = new TextDecoder();
    const { bergamotWasmBlob } =
      await TranslationsParent.getTranslationsEnginePayload({
        sourceLanguage: "en",
        targetLanguage: "es",
      });

    is(
      decoder.decode(await bergamotWasmBlob.arrayBuffer()),
      `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0`,
      `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0 model is downloaded.`
    );

    const newWasmRecord = createWasmRecord();
    newWasmRecord.version = `${
      TranslationsParent.BERGAMOT_MAJOR_VERSION + 1
    }.0`;

    await modifyRemoteSettingsRecords(remoteClients.translationsWasm.client, {
      recordsToCreate: [newWasmRecord],
      expectedCreatedRecordsCount: 1,
    });

    const { bergamotWasmBlob: updatedBergamotWasmBlob } =
      await TranslationsParent.getTranslationsEnginePayload({
        sourceLanguage: "en",
        targetLanguage: "es",
      });

    is(
      decoder.decode(await updatedBergamotWasmBlob.arrayBuffer()),
      `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0`,
      `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0 model is still downloaded.`
    );

    return cleanup();
  }
);

/**
 * An actor unit test for testing removing a record that has a higher minor version than another record, ensuring
 * that the models roll back to the previous version.
 */
add_task(async function test_translations_actor_sync_rollback_wasm() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: LANGUAGE_PAIRS,
  });

  const decoder = new TextDecoder();
  const { bergamotWasmBlob } =
    await TranslationsParent.getTranslationsEnginePayload({
      sourceLanguage: "en",
      targetLanguage: "es",
    });

  is(
    decoder.decode(await bergamotWasmBlob.arrayBuffer()),
    `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0`,
    `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0 model is downloaded.`
  );

  const newWasmRecord = createWasmRecord();
  newWasmRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;

  await modifyRemoteSettingsRecords(remoteClients.translationsWasm.client, {
    recordsToCreate: [newWasmRecord],
    expectedCreatedRecordsCount: 1,
  });

  const { bergamotWasmBlob: updatedBergamotWasmBlob } =
    await TranslationsParent.getTranslationsEnginePayload({
      sourceLanguage: "en",
      targetLanguage: "es",
    });

  is(
    decoder.decode(await updatedBergamotWasmBlob.arrayBuffer()),
    `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`,
    `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1 model is downloaded.`
  );

  await modifyRemoteSettingsRecords(remoteClients.translationsWasm.client, {
    recordsToDelete: [newWasmRecord],
    expectedDeletedRecordsCount: 1,
  });

  const { bergamotWasmBlob: rolledBackBergamotWasmBlob } =
    await TranslationsParent.getTranslationsEnginePayload({
      sourceLanguage: "en",
      targetLanguage: "es",
    });

  is(
    decoder.decode(await rolledBackBergamotWasmBlob.arrayBuffer()),
    `Mocked download: test-translation-wasm bergamot-translator ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0`,
    `The version ${TranslationsParent.BERGAMOT_MAJOR_VERSION}.0 model is downloaded.`
  );

  return cleanup();
});

/**
 * This test case ensures that publishing a newer WASM binary removes
 * the old download without fetching its replacement.
 */
add_task(async function test_prune_current_collection_wasm() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [
      { fromLang: "en", toLang: "es" },
      { fromLang: "es", toLang: "en" },
    ],
  });
  const client = remoteClients.translationsWasm.client;

  try {
    await TranslationsParent.getTranslationsEnginePayload({
      sourceLanguage: "en",
      targetLanguage: "es",
    });

    const [original] = await client.get();
    const replacement = createWasmRecord();
    const future = createWasmRecord();
    const unrelated = { ...createWasmRecord(), name: "other-engine" };

    future.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION + 1}.0`;

    replacement.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;

    ok(
      await client.attachments.isDownloaded(original),
      "The original file is downloaded."
    );

    await client.attachments.download(future);
    await client.attachments.download(unrelated);

    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: [replacement, future, unrelated],
      expectedCreatedRecordsCount: 3,
    });

    ok(
      !(await client.attachments.isDownloaded(original)),
      "The original file was removed."
    );
    ok(
      !(await client.attachments.isDownloaded(replacement)),
      "The replacement was not downloaded."
    );

    ok(
      await client.attachments.isDownloaded(future),
      "Kept the incompatible future binary."
    );

    ok(
      await client.attachments.isDownloaded(unrelated),
      "Kept the unrelated WASM download."
    );

    await modifyRemoteSettingsRecords(client, {});

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: client.identifier,
          pruned_count: 1,
          pruned_bytes: 64,
        },
      }
    );
  } finally {
    await cleanup();
  }
});

const { RemoteSettings } = ChromeUtils.importESModule(
  "resource://services-settings/remote-settings.sys.mjs"
);

/**
 * This test case ensures that a sync clears downloads from the retired
 * translations-wasm collection.
 */
add_task(async function test_prune_legacy_collection_wasm() {
  const { remoteClients, cleanup } = await setupActorTest({
    languagePairs: LANGUAGE_PAIRS,
  });
  const client = remoteClients.translationsWasm.client;
  const sandbox = translationsSinon.createSandbox();
  const legacyClient = RemoteSettings("translations-wasm");
  const { db } = legacyClient;
  const record = { id: crypto.randomUUID(), attachment: { size: 3 } };
  const orphan = { id: crypto.randomUUID() };

  try {
    await db.saveAttachment(orphan.id, {
      record: orphan,
      blob: new Blob(["abc"]),
    });
    await db.create(record);
    await db.saveAttachment(record.id, { record, blob: new Blob(["abc"]) });

    ok(await db.getAttachment(record.id), "The legacy file is on disk.");

    const hasAttachments = sandbox
      .stub(client.db, "hasAttachments")
      .resolves(false);
    const cleanupRead = sandbox
      .spy(client, "get")
      .withArgs(translationsSinon.match({ syncIfEmpty: false }));

    await client.emit("sync", {
      data: { created: [], updated: [], deleted: [] },
    });

    ok(hasAttachments.called, "Checked the active cache for downloads.");
    ok(cleanupRead.notCalled, "An empty active cache needs no record lookup.");
    is(await db.getAttachment(record.id), null, "The legacy file was removed.");
    is(await db.getAttachment(orphan.id), null, "The orphan was removed.");

    await client.emit("sync", {
      data: { created: [], updated: [], deleted: [] },
    });

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: legacyClient.identifier,
          pruned_count: 2,
          pruned_bytes: 2,
        },
      }
    );
  } finally {
    sandbox.restore();
    await db.saveAttachment(record.id, null);
    await db.saveAttachment(orphan.id, null);
    await db.delete(record.id);

    await cleanup();
  }
});
