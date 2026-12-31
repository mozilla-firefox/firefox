/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test case ensures that a failed replacement preserves the previous
 * download until an ordinary download successfully replaces it.
 */
add_task(async function test_failed_attachment_replacement() {
  const { remoteClients, cleanup } = await setupActorTest({
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const sandbox = translationsSinon.createSandbox();
  const records = await client.get();
  const model = records.find(record => record.fileType === "model");
  const updatedRecords = records.map(record => ({
    ...record,
    version: `${TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MAX}.1`,
  }));
  const updatedModel = updatedRecords.find(record => record.id === model.id);

  try {
    await client.db.saveAttachment(model.id, {
      record: model,
      blob: new Blob(["original"]),
    });

    await client.db.importChanges({}, Date.now(), updatedRecords);

    sandbox.stub(client.attachments, "isDownloaded").resolves(true);
    const download = sandbox.stub(client.attachments, "download");
    download.onFirstCall().rejects(new Error("Download failed"));
    download.onSecondCall().resolves({ buffer: new ArrayBuffer(3) });
    const saveAttachment = sandbox
      .stub(client.db, "saveAttachment")
      .rejects(new Error("Write failed"));
    const update = {
      data: {
        created: [],
        updated: [{ old: model, new: updatedModel }],
        deleted: [],
      },
    };

    await client.emit("sync", update);

    const afterDownloadFailure = await client.db.getAttachment(model.id);
    is(
      await afterDownloadFailure.blob.text(),
      "original",
      "Kept the download after the network failure."
    );

    await client.emit("sync", update);

    const afterWriteFailure = await client.db.getAttachment(model.id);
    is(
      await afterWriteFailure.blob.text(),
      "original",
      "Kept the download after the write failure."
    );
    is(download.callCount, 2, "Retried the replacement.");
    is(
      saveAttachment.callCount,
      1,
      "Only attempted to write a complete download."
    );

    saveAttachment.restore();
    download.resolves({
      buffer: new TextEncoder().encode("replacement").buffer,
    });

    await TranslationsParent.getTranslationModelPayload("en", "es");

    const afterRetry = await client.db.getAttachment(model.id);
    is(
      afterRetry.record.version,
      updatedModel.version,
      "Cached the updated model without another sync."
    );
    is(
      await afterRetry.blob.text(),
      "replacement",
      "Replaced the previous download."
    );
  } finally {
    sandbox.restore();

    for (const record of updatedRecords) {
      await client.db.saveAttachment(record.id, null);
    }

    await cleanup();
  }
});

/**
 * This test case ensures that a corrupt cached model is replaced and the
 * repaired model is reused without another download or cache write.
 */
add_task(async function test_repair_corrupt_cached_model() {
  const { remoteClients, cleanup } = await setupActorTest({
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const sandbox = translationsSinon.createSandbox();
  const model = (await client.get()).find(
    record => record.fileType === "model"
  );
  const buffer = new TextEncoder().encode("abc").buffer;

  try {
    model.attachment.size = buffer.byteLength;
    model.attachment.hash =
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    await client.db.importChanges({}, Date.now(), [model]);
    await modifyRemoteSettingsRecords(client, {});
    await client.db.saveAttachment(model.id, {
      record: model,
      blob: new Blob(["bad"]),
    });

    sandbox.stub(client.attachments, "isDownloaded").resolves(true);
    const getAttachment = Object.getPrototypeOf(client.attachments).get;
    sandbox.stub(client.attachments, "get").callsFake(async record => {
      if (record.id === model.id) {
        return getAttachment.call(client.attachments, record);
      }

      return { record, buffer };
    });
    const download = sandbox
      .stub(client.attachments, "download")
      .resolves({ buffer });
    const saveAttachment = sandbox.spy(client.db, "saveAttachment");

    for (let attempt = 0; attempt < 2; attempt++) {
      const files = await TranslationsParent.getTranslationModelPayload(
        "en",
        "es"
      );
      is(
        await files.languageModelFiles.model.blob.text(),
        "abc",
        "Received the correct model."
      );
    }

    is(download.callCount, 1, "Downloaded the model once.");
    is(saveAttachment.callCount, 1, "Replaced the corrupt model once.");
  } finally {
    sandbox.restore();
    await client.db.saveAttachment(model.id, null);
    await cleanup();
  }
});

/**
 * This test case ensures that a cache write failure does not prevent
 * translation or cause an explicit download to fail.
 */
add_task(async function test_download_with_failed_cache_writes() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const sandbox = translationsSinon.createSandbox();

  try {
    const saveModel = sandbox
      .stub(remoteClients.translationModels.client.db, "saveAttachment")
      .rejects(new Error("Failed to cache model."));
    const saveWasm = sandbox
      .stub(remoteClients.translationsWasm.client.db, "saveAttachment")
      .rejects(new Error("Failed to cache Bergamot."));

    const { bergamotWasmBlob, translationModelPayloads } =
      await TranslationsParent.getTranslationsEnginePayload({
        sourceLanguage: "en",
        targetLanguage: "es",
      });

    ok(saveModel.called, "Attempted to cache the model files.");
    ok(saveWasm.called, "Attempted to cache Bergamot.");
    ok(bergamotWasmBlob.size, "Received the Bergamot binary.");
    ok(
      translationModelPayloads[0].languageModelFiles.model.blob.size,
      "Received the language model."
    );

    sandbox.resetHistory();
    await TranslationsParent.downloadAllFiles();

    ok(saveModel.called, "Download All attempted to cache the model files.");
    ok(saveWasm.called, "Download All attempted to cache Bergamot.");
  } finally {
    sandbox.restore();
    await cleanup();
  }
});

/**
 * This test case ensures that Download All replaces both the in-flight
 * download and the queued files when a new model release arrives.
 */
add_task(async function test_sync_during_download_all() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const sandbox = translationsSinon.createSandbox();
  const heldDownload = holdNextAsyncResult(client.attachments, "download");

  try {
    sandbox.stub(TranslationsParent, "MAX_CONCURRENT_DOWNLOADS").value(1);

    const originalRecords = await client.get();
    const replacementRecords = createRecordsForLanguagePair({
      sourceLanguage: "en",
      targetLanguage: "es",
      minorVersion: 1,
    });
    const downloadPromise = TranslationsParent.downloadAllFiles();

    await heldDownload.entered;

    const remainingDownloads = sandbox.spy(client.attachments, "download");

    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: replacementRecords,
      expectedCreatedRecordsCount: replacementRecords.length,
    });

    await heldDownload.release();
    await downloadPromise;

    for (const record of originalRecords) {
      ok(
        !remainingDownloads.calledWithMatch({ id: record.id }),
        `Skipped the queued ${record.name}.`
      );
      is(await client.db.getAttachment(record.id), null, "No stale write.");
    }

    const currentModelRecords =
      await TranslationsParent.getRecordsForTranslatingToAndFromPair(
        "en",
        "es",
        true
      );

    is(
      remainingDownloads.callCount,
      currentModelRecords.size,
      "Downloaded the complete release."
    );

    for (const record of currentModelRecords) {
      ok(
        await client.attachments.isDownloaded(record),
        `Cached ${record.name}.`
      );
    }
  } finally {
    heldDownload.restore();
    sandbox.restore();
    await cleanup();
  }
});

/**
 * This test case ensures that a translation uses a consistent release
 * when an attachment changes in place during a download.
 */
add_task(async function test_sync_during_model_payload_download() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationModels.client;
  const heldDownload = holdNextAsyncResult(
    client.attachments,
    "download",
    (_, [record]) => record.fileType === "model"
  );

  try {
    const records = await client.get();
    const updatedRecords = records.map(record => ({
      ...record,
      last_modified: record.last_modified + 1,
      attachment: { ...record.attachment, hash: crypto.randomUUID() },
    }));
    const payloadPromise = TranslationsParent.getTranslationModelPayload(
      "en",
      "es"
    );

    await heldDownload.entered;
    await client.db.importChanges({}, Date.now(), updatedRecords);

    const syncPromise = client.emit("sync", {
      data: {
        created: [],
        updated: records.map((record, index) => ({
          old: record,
          new: updatedRecords[index],
        })),
        deleted: [],
      },
    });

    await heldDownload.release();

    const { languageModelFiles } = await payloadPromise;
    await syncPromise;

    for (const { record } of Object.values(languageModelFiles)) {
      const originalRecord = records.find(({ id }) => id === record.id);
      is(
        record.attachment.hash,
        originalRecord.attachment.hash,
        `Finished translating with the selected ${record.name}.`
      );
    }

    const { model } = languageModelFiles;
    is(
      await client.db.getAttachment(model.record.id),
      null,
      "Skipped the stale model write."
    );
  } finally {
    heldDownload.restore();
    await cleanup();
  }
});
