/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test case ensures that publishing a newer model removes
 * the old downloads without fetching their replacements.
 */
add_task(async function test_prune_current_collection_models() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [
      { fromLang: "en", toLang: "es" },
      { fromLang: "es", toLang: "en" },
    ],
  });
  const client = remoteClients.translationModels.client;

  try {
    const { languageModelFiles } =
      await TranslationsParent.getTranslationModelPayload("en", "es");
    const originalFiles = Object.values(languageModelFiles).filter(Boolean);
    const replacementRecords = createRecordsForLanguagePair({
      sourceLanguage: "en",
      targetLanguage: "es",
      minorVersion: 1,
    });

    for (const { record } of originalFiles) {
      ok(
        await client.attachments.isDownloaded(record),
        `Downloaded the original ${record.name}.`
      );
    }

    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: replacementRecords,
      expectedCreatedRecordsCount: replacementRecords.length,
    });

    let deletedBytes = 0;

    for (const { record } of originalFiles) {
      ok(
        !(await client.attachments.isDownloaded(record)),
        `Removed the original ${record.name}.`
      );

      deletedBytes += record.attachment.size;
    }

    for (const record of replacementRecords) {
      ok(
        !(await client.attachments.isDownloaded(record)),
        `Did not download the replacement ${record.name}.`
      );
    }

    await modifyRemoteSettingsRecords(client, {});

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: client.identifier,
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: originalFiles.length,
          pruned_bytes: 2 ** Math.floor(Math.log2(deletedBytes)),
        },
      }
    );
  } finally {
    await cleanup();
  }
});

/**
 * This test case ensures that models with the same filename are upgraded
 * independently across language pairs and variants.
 */
add_task(async function test_prune_same_filename() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "zh-Hans", toLang: "en" }],
  });
  const client = remoteClients.translationModels.client;
  const majorVersion = TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MAX;

  try {
    const records = await client.get();
    const originalRecord = records.find(record => record.fileType === "model");
    const traditionalChineseRecord = {
      ...originalRecord,
      id: crypto.randomUUID(),
      sourceLanguage: "zh-Hant",
    };
    const variantRecord = {
      ...originalRecord,
      id: crypto.randomUUID(),
      variant: "test",
    };
    const futureRecord = {
      ...originalRecord,
      id: crypto.randomUUID(),
      version: `${majorVersion + 1}.0`,
    };
    const currentRecord = {
      ...originalRecord,
      id: crypto.randomUUID(),
      version: `${majorVersion}.1`,
    };

    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: [traditionalChineseRecord, variantRecord, futureRecord],
      expectedCreatedRecordsCount: 3,
    });

    for (const record of [
      originalRecord,
      traditionalChineseRecord,
      variantRecord,
      futureRecord,
    ]) {
      await client.attachments.download(record);
    }

    info("Upgrade only the default Simplified Chinese model.");
    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: [currentRecord],
      expectedCreatedRecordsCount: 1,
    });

    await client.attachments.download(currentRecord);
    await modifyRemoteSettingsRecords(client, {});

    ok(
      !(await client.attachments.isDownloaded(originalRecord)),
      "The superseded model was removed."
    );

    for (const record of [
      traditionalChineseRecord,
      variantRecord,
      futureRecord,
      currentRecord,
    ]) {
      ok(
        await client.attachments.isDownloaded(record),
        `Kept ${record.sourceLanguage} ${record.variant ?? "default"} ${record.version}.`
      );
    }
  } finally {
    await cleanup();
  }
});

/**
 * This test case ensures that upgrading between shared and split vocabularies
 * removes the previous files and preserves the new downloads.
 */
add_task(async function test_prune_vocabulary_changes() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [
      { fromLang: "en", toLang: "es" },
      { fromLang: "es", toLang: "en" },
    ],
  });
  const client = remoteClients.translationModels.client;
  const majorVersion = TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MAX;

  try {
    let { languageModelFiles } =
      await TranslationsParent.getTranslationModelPayload("en", "es");

    for (const minorVersion of [1, 2]) {
      const splitVocab = minorVersion === 1;
      const version = `${majorVersion}.${minorVersion}`;

      info(
        `Publish version ${version} with a ${splitVocab ? "split" : "shared"} vocabulary.`
      );

      const records = createRecordsForLanguagePair({
        sourceLanguage: "en",
        targetLanguage: "es",
        splitVocab,
        minorVersion,
      });

      await modifyRemoteSettingsRecords(client, {
        recordsToCreate: records,
        expectedCreatedRecordsCount: records.length,
      });

      for (const file of Object.values(languageModelFiles)) {
        if (file) {
          ok(
            !(await client.attachments.isDownloaded(file.record)),
            `Removed ${file.record.name}.`
          );
        }
      }

      ({ languageModelFiles } =
        await TranslationsParent.getTranslationModelPayload("en", "es"));

      is(
        languageModelFiles.model.record.version,
        version,
        "The new model is available."
      );

      const vocabularyFiles = splitVocab
        ? [languageModelFiles.srcvocab, languageModelFiles.trgvocab]
        : [languageModelFiles.vocab];

      await modifyRemoteSettingsRecords(client, {});

      for (const file of vocabularyFiles) {
        is(file.record.version, version, "The vocabulary matches the model.");
        ok(
          await client.attachments.isDownloaded(file.record),
          `Kept ${file.record.name}.`
        );
      }
    }
  } finally {
    await cleanup();
  }
});

/**
 * This test case ensures that a model upgrade received before the first
 * translation is cleaned up once, even when another sync arrives during cleanup.
 */
add_task(async function test_prune_after_missed_sync() {
  const { client } = await createTranslationModelsRemoteClient({
    uniquePerTestRun: true,
    autoDownloadFromRemoteSettings: true,
    languagePairs: [
      { fromLang: "en", toLang: "es" },
      { fromLang: "es", toLang: "en" },
    ],
  });
  const sandbox = translationsSinon.createSandbox();
  const heldDeletion = holdNextAsyncResult(
    client.attachments,
    "deleteDownloaded"
  );
  const addListenerSpy = sandbox.spy(client, "on");

  try {
    TestTranslationsTelemetry.cleanup();

    const records = await client.get();
    const originalRecord = records.find(
      record => record.sourceLanguage === "en" && record.fileType === "model"
    );

    await client.attachments.download(originalRecord);

    info(
      "Publish a complete upgrade before Translations registers its listener."
    );

    const replacementRecords = createRecordsForLanguagePair({
      sourceLanguage: "en",
      targetLanguage: "es",
      minorVersion: 1,
    });

    await client.db.importChanges({}, Date.now(), replacementRecords);

    sandbox
      .stub(TranslationsUtils, "translationsModelsCollectionName")
      .get(() => client.collectionName);

    TranslationsParent.clearCache();
    await TranslationsParent.getNonPivotLanguagePairs();
    await heldDeletion.entered;

    info("Sync the same collection while the idle cleanup is still running.");

    const syncPromise = client.emit("sync", {
      data: { created: [], updated: [], deleted: [] },
    });

    await heldDeletion.release();
    await syncPromise;

    ok(
      !(await client.attachments.isDownloaded(originalRecord)),
      "The missed upgrade was cleaned up."
    );

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: client.identifier,
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: 1,
          pruned_bytes: 64,
        },
      }
    );
  } finally {
    heldDeletion.restore();

    for (const [event, listener] of addListenerSpy.args) {
      client.off(event, listener);
    }

    sandbox.restore();
    TranslationsParent.clearCache();
    TestTranslationsTelemetry.cleanup();
    await client.db.clear();
  }
});

/**
 * This test case ensures that a failed deletion leaves just that attachment
 * for a later sync and contributes no bytes to the first cleanup event.
 */
add_task(async function test_retry_failed_deletion() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const { attachments } = client;
  const sandbox = translationsSinon.createSandbox();

  try {
    const originalRecords = await client.get();

    for (const record of originalRecords) {
      await attachments.download(record);
    }

    const failedRecord = originalRecords.find(
      record => record.fileType === "model"
    );
    const deleteDownloadedStub = sandbox
      .stub(attachments, "deleteDownloaded")
      .callThrough();

    deleteDownloadedStub
      .withArgs(translationsSinon.match({ id: failedRecord.id }))
      .rejects(new Error("Simulated deletion failure"));

    const replacementRecords = createRecordsForLanguagePair({
      sourceLanguage: "en",
      targetLanguage: "es",
      minorVersion: 1,
    });

    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: replacementRecords,
      expectedCreatedRecordsCount: replacementRecords.length,
    });

    let deletedBytes = 0;

    for (const record of originalRecords) {
      is(
        await attachments.isDownloaded(record),
        record.id === failedRecord.id,
        `Only the failed deletion should leave a download for ${record.name}.`
      );

      if (record.id !== failedRecord.id) {
        deletedBytes += record.attachment.size;
      }
    }

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: originalRecords.length - 1,
          pruned_bytes: 2 ** Math.floor(Math.log2(deletedBytes)),
        },
      }
    );

    deleteDownloadedStub.restore();
    await modifyRemoteSettingsRecords(client, {});

    ok(
      !(await attachments.isDownloaded(failedRecord)),
      "The next sync reclaimed the remaining attachment."
    );

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 2,
        assertForMostRecentEvent: {
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: 1,
          pruned_bytes: 64,
        },
      }
    );
  } finally {
    sandbox.restore();
    await cleanup();
  }
});

/**
 * This test case ensures a second upgrade can reuse a record ID while
 * cleanup of the first upgrade is checking the old download.
 */
add_task(async function test_prune_during_record_update() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const { attachments } = client;
  const majorVersion = TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MAX;
  const records = await client.get();
  const originalRecord = records.find(record => record.fileType === "model");
  const intermediateRecord = {
    ...originalRecord,
    id: crypto.randomUUID(),
    version: `${majorVersion}.1`,
  };
  const latestRecord = {
    ...originalRecord,
    version: `${majorVersion}.2`,
    attachment: { ...originalRecord.attachment, hash: crypto.randomUUID() },
  };
  const heldRecordLookup = holdNextAsyncResult(
    client,
    "get",
    (_, [options]) => options?.syncIfEmpty === false
  );
  const heldDownload = holdNextAsyncResult(
    attachments,
    "download",
    (_, [record]) => record.version === latestRecord.version
  );

  try {
    await attachments.download(originalRecord);
    await attachments.download(intermediateRecord);

    const firstSync = modifyRemoteSettingsRecords(client, {
      recordsToCreate: [intermediateRecord],
      expectedCreatedRecordsCount: 1,
    });

    await heldRecordLookup.entered;

    const secondSync = modifyRemoteSettingsRecords(client, {
      recordsToCreate: [latestRecord],
      expectedUpdatedRecordsCount: 1,
    });

    await heldDownload.entered;
    await heldDownload.release();
    await heldRecordLookup.release();
    await Promise.all([firstSync, secondSync]);

    ok(
      await attachments.isDownloaded(latestRecord),
      "Kept the updated download."
    );
    ok(
      !(await attachments.isDownloaded(intermediateRecord)),
      "Removed the intervening release."
    );
  } finally {
    heldRecordLookup.restore();
    heldDownload.restore();
    await cleanup();
  }
});

/**
 * This test case ensures that cleanup counts confirmed removals and reports
 * known sizes even when it also removes orphaned downloads.
 */
add_task(async function test_report_known_pruned_bytes_with_orphans() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const sandbox = translationsSinon.createSandbox();

  const [currentRecord, unchangedRecord] = await client.get();
  const staleRecord = {
    ...currentRecord,
    version: `${TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MAX - 1}.0`,
    last_modified: currentRecord.last_modified - 1,
    attachment: { ...currentRecord.attachment, hash: crypto.randomUUID() },
  };
  const orphanedRecord = {
    ...staleRecord,
    id: crypto.randomUUID(),
    sourceLanguage: "fr",
  };

  try {
    const deleteDownloadedStub = sandbox
      .stub(client.attachments, "deleteDownloaded")
      .resolves();

    await client.db.saveAttachments([
      [staleRecord.id, { record: staleRecord, blob: new Blob(["abcd"]) }],
      [
        unchangedRecord.id,
        { record: unchangedRecord, blob: new Blob(["keep"]) },
      ],
    ]);

    await modifyRemoteSettingsRecords(client, {});

    ok(deleteDownloadedStub.called, "Attempted to remove the stale download.");
    ok(
      await client.db.getAttachment(staleRecord.id),
      "The no-op left the download in storage."
    );

    deleteDownloadedStub.restore();

    await modifyRemoteSettingsRecords(client, {});

    is(
      await client.db.getAttachment(staleRecord.id),
      null,
      "Removed the old cached version."
    );
    ok(
      await client.db.getAttachment(unchangedRecord.id),
      "Kept the current download."
    );

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: client.identifier,
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: 1,
          pruned_bytes: 4,
        },
      }
    );

    await client.db.saveAttachment(orphanedRecord.id, {
      record: orphanedRecord,
      blob: new Blob(["abcd"]),
    });

    await modifyRemoteSettingsRecords(client, {});
    await modifyRemoteSettingsRecords(client, {});

    is(
      await client.db.getAttachment(orphanedRecord.id),
      null,
      "Removed the orphan."
    );

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 2,
        assertForMostRecentEvent: {
          identifier: client.identifier,
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: 1,
          pruned_bytes: value => value === undefined,
        },
      }
    );

    for (const { blob, expectedBytes, expectedEventCount } of [
      { blob: new Blob(["abcdef"]), expectedBytes: 4, expectedEventCount: 3 },
      { blob: new Blob(), expectedBytes: 0, expectedEventCount: 4 },
    ]) {
      await client.db.saveAttachments([
        [staleRecord.id, { record: staleRecord, blob }],
        [
          orphanedRecord.id,
          { record: orphanedRecord, blob: new Blob(["orphan"]) },
        ],
      ]);

      await modifyRemoteSettingsRecords(client, {});

      await TestTranslationsTelemetry.assertEvent(
        Glean.translations.pruneOutdatedAttachments,
        {
          expectedEventCount,
          assertForMostRecentEvent: {
            pruned_count: 2,
            pruned_bytes: expectedBytes,
          },
        }
      );
    }
  } finally {
    sandbox.restore();
    await client.db.deleteAttachments([
      staleRecord.id,
      orphanedRecord.id,
      unchangedRecord.id,
    ]);
    await cleanup();
  }
});

/**
 * This test case ensures that a download waits for pruning to verify its
 * deletion while the vocabulary for the same language pair can download.
 */
add_task(async function test_download_during_attachment_pruning() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const records = await client.get();
  const model = records.find(record => record.fileType === "model");
  const staleModel = { ...model, version: "1.0" };
  const heldDeletion = holdNextAsyncResult(
    client.attachments,
    "deleteDownloaded"
  );
  const heldVocabularyDownload = holdNextAsyncResult(
    client.attachments,
    "download",
    (_, [record]) => record.fileType === "vocab"
  );

  try {
    await client.db.saveAttachment(model.id, {
      record: staleModel,
      blob: new Blob(["abc"]),
    });

    const syncPromise = modifyRemoteSettingsRecords(client, {});
    await heldDeletion.entered;

    const payloadPromise = TranslationsParent.getTranslationModelPayload(
      "en",
      "es"
    );
    await heldVocabularyDownload.entered;
    await heldVocabularyDownload.release();

    ok(
      !(await client.attachments.isDownloaded(model)),
      "The model download is waiting for pruning."
    );

    await heldDeletion.release();
    await Promise.all([syncPromise, payloadPromise]);

    ok(
      await client.attachments.isDownloaded(model),
      "The model download completed."
    );

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: { pruned_count: 1, pruned_bytes: 2 },
      }
    );
  } finally {
    heldDeletion.restore();
    heldVocabularyDownload.restore();
    await client.db.saveAttachment(model.id, null);
    await cleanup();
  }
});

/**
 * This test case ensures that pruning waits for a download before reading
 * the cached version and keeps the newly stored attachment.
 */
add_task(async function test_prune_during_attachment_download() {
  const { remoteClients, cleanup } = await setupActorTest({
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const records = await client.get();
  const model = records.find(record => record.fileType === "model");
  const sandbox = translationsSinon.createSandbox();
  const writeStarted = Promise.withResolvers();
  const finishWrite = Promise.withResolvers();
  const blob = new Blob(["abc"]);
  let heldOrphanCleanup;

  try {
    await client.db.saveAttachment(model.id, {
      record: { ...model, version: "1.0" },
      blob,
    });

    sandbox
      .stub(client.attachments, "isDownloaded")
      .callsFake(async record => record.id !== model.id);
    const readCache = sandbox
      .stub(client.attachments, "get")
      .callsFake(async record => ({
        record,
        buffer: await blob.arrayBuffer(),
      }));
    const downloadAttachment = sandbox
      .stub(client.attachments, "download")
      .resolves({ buffer: await blob.arrayBuffer() });

    const saveAttachment = client.db.saveAttachment.bind(client.db);
    sandbox
      .stub(client.db, "saveAttachment")
      .callsFake(async (id, attachment) => {
        is(id, model.id, "Only the newly downloaded model needs a write.");
        writeStarted.resolve();
        await finishWrite.promise;
        await saveAttachment(id, attachment);
      });

    const payloadPromise = TranslationsParent.getTranslationModelPayload(
      "en",
      "es"
    );
    await writeStarted.promise;

    ok(
      !readCache.calledWith(translationsSinon.match({ id: model.id })),
      "Skipped reading the outdated model."
    );
    ok(
      downloadAttachment.calledOnceWith(
        translationsSinon.match({ id: model.id }),
        {
          cacheResult: false,
        }
      ),
      "Downloaded the replacement without a background cache write."
    );

    const getAttachment = sandbox.spy(client.db, "getAttachment");
    const deleteDownloaded = sandbox.spy(
      client.attachments,
      "deleteDownloaded"
    );
    const getRecords = client.get.bind(client);
    sandbox
      .stub(client, "get")
      .callsFake(getRecords)
      .withArgs(translationsSinon.match({ syncIfEmpty: false }))
      .resolves([model]);

    heldOrphanCleanup = holdNextAsyncResult(client.attachments, "prune");

    const syncPromise = modifyRemoteSettingsRecords(client, {});
    await heldOrphanCleanup.entered;
    await heldOrphanCleanup.release();

    ok(
      !getAttachment.calledWith(model.id),
      "Pruning has not read the stale model."
    );

    finishWrite.resolve();
    await Promise.all([syncPromise, payloadPromise]);

    ok(
      getAttachment.calledWith(model.id),
      "Pruning checked the completed download."
    );
    ok(!deleteDownloaded.called, "Pruning kept the replacement.");
    is(
      (await client.db.getAttachment(model.id)).record.version,
      model.version,
      "The updated model is on disk."
    );
  } finally {
    finishWrite.resolve();
    heldOrphanCleanup?.restore();
    sandbox.restore();
    await client.db.saveAttachment(model.id, null);
    await cleanup();
  }
});
