/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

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

    const [originalRecord] = await client.get();
    const replacementRecord = createWasmRecord();
    const futureRecord = createWasmRecord();
    const unrelatedWasmRecord = { ...createWasmRecord(), name: "other-engine" };

    futureRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION + 1}.0`;

    replacementRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;

    ok(
      await client.attachments.isDownloaded(originalRecord),
      "The original file is downloaded."
    );

    await client.attachments.download(futureRecord);
    await client.attachments.download(unrelatedWasmRecord);

    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: [replacementRecord, futureRecord, unrelatedWasmRecord],
      expectedCreatedRecordsCount: 3,
    });

    ok(
      !(await client.attachments.isDownloaded(originalRecord)),
      "The original file was removed."
    );
    ok(
      !(await client.attachments.isDownloaded(replacementRecord)),
      "The replacement was not downloaded."
    );

    ok(
      await client.attachments.isDownloaded(futureRecord),
      "Kept the incompatible future binary."
    );

    ok(
      await client.attachments.isDownloaded(unrelatedWasmRecord),
      "Kept the unrelated WASM download."
    );

    await modifyRemoteSettingsRecords(client, {});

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
    await cleanup();
  }
});

/**
 * This test case ensures that only Download All fetches a replacement
 * binary when a sync supersedes an in-flight Bergamot download.
 */
add_task(async function test_sync_during_bergamot_download() {
  for (const isDownloadingAllFiles of [false, true]) {
    const { remoteClients, cleanup } = await setupActorTest({
      autoDownloadFromRemoteSettings: true,
      languagePairs: [{ fromLang: "en", toLang: "es" }],
    });
    const client = remoteClients.translationsWasm.client;
    const heldDownload = holdNextAsyncResult(client.attachments, "download");

    try {
      const [originalRecord] = await client.get();
      const replacementRecord = createWasmRecord();
      replacementRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;

      const downloadPromise = isDownloadingAllFiles
        ? TranslationsParent.downloadAllFiles()
        : TranslationsParent.getTranslationsEnginePayload({
            sourceLanguage: "en",
            targetLanguage: "es",
          });

      await heldDownload.entered;
      await modifyRemoteSettingsRecords(client, {
        recordsToCreate: [replacementRecord],
        expectedCreatedRecordsCount: 1,
      });
      await heldDownload.release();

      const payload = await downloadPromise;

      if (!isDownloadingAllFiles) {
        ok(payload.bergamotWasmBlob.size, "Received the selected binary.");
      }

      is(
        await client.db.getAttachment(originalRecord.id),
        null,
        "Skipped the outdated binary."
      );
      is(
        await client.attachments.isDownloaded(replacementRecord),
        isDownloadingAllFiles,
        "Only Download All cached the new binary."
      );
    } finally {
      heldDownload.restore();
      await cleanup();
    }
  }
});

/**
 * This test case ensures that Download All refreshes Bergamot if a new
 * release arrives after the binary finishes downloading but before the models do.
 */
add_task(async function test_bergamot_update_while_finishing_download_all() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationsWasm.client;
  const heldModelDownload = holdNextAsyncResult(
    remoteClients.translationModels.client.attachments,
    "download",
    (_, [record]) => record.fileType === "model"
  );
  const heldWasmWrite = holdNextAsyncResult(client.db, "saveAttachment");

  try {
    const [originalRecord] = await client.get();
    const replacementRecord = createWasmRecord();
    replacementRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;

    const downloadPromise = TranslationsParent.downloadAllFiles();

    await heldModelDownload.entered;
    await heldWasmWrite.entered;
    await heldWasmWrite.release();

    ok(
      await client.attachments.isDownloaded(originalRecord),
      "Bergamot finished downloading before the update."
    );

    await modifyRemoteSettingsRecords(client, {
      recordsToCreate: [replacementRecord],
      expectedCreatedRecordsCount: 1,
    });

    await heldModelDownload.release();
    await downloadPromise;

    ok(
      await client.attachments.isDownloaded(replacementRecord),
      "Download All cached the new Bergamot release."
    );
  } finally {
    heldModelDownload.restore();
    heldWasmWrite.restore();
    await cleanup();
  }
});

/**
 * This test case ensures that Download All fetches the current binary if
 * the previous binary fails to download after a Bergamot update.
 */
add_task(async function test_failed_download_of_superseded_bergamot() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: [{ fromLang: "en", toLang: "es" }],
  });
  const client = remoteClients.translationsWasm.client;
  const replacementRecord = createWasmRecord();
  replacementRecord.version = `${TranslationsParent.BERGAMOT_MAJOR_VERSION}.1`;
  const download = translationsSinon.stub(client.attachments, "download");
  download.callThrough();

  try {
    download.onFirstCall().callsFake(async () => {
      await modifyRemoteSettingsRecords(client, {
        recordsToCreate: [replacementRecord],
        expectedCreatedRecordsCount: 1,
      });

      throw new Error("The previous Bergamot binary is no longer available.");
    });

    await TranslationsParent.downloadAllFiles();

    ok(
      await client.attachments.isDownloaded(replacementRecord),
      "Download All cached the replacement binary."
    );
  } finally {
    download.restore();
    await cleanup();
  }
});
