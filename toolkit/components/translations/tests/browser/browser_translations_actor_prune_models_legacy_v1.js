/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { RemoteSettings } = ChromeUtils.importESModule(
  "resource://services-settings/remote-settings.sys.mjs"
);

/**
 * This test case ensures that a sync clears downloads from the retired
 * translations-models collection even when active records cannot be read.
 */
add_task(async function test_prune_legacy_collection_models() {
  const { remoteClients, cleanup } = await setupActorTest({
    autoDownloadFromRemoteSettings: true,
    languagePairs: LANGUAGE_PAIRS,
  });
  const client = remoteClients.translationModels.client;
  const sandbox = translationsSinon.createSandbox();
  const legacyClient = RemoteSettings("translations-models");
  const legacyDatabase = legacyClient.db;
  const record = { id: crypto.randomUUID(), attachment: { size: 3 } };
  const orphanedRecord = { id: crypto.randomUUID() };

  try {
    await legacyDatabase.saveAttachment(orphanedRecord.id, {
      record: orphanedRecord,
      blob: new Blob(["abc"]),
    });
    await legacyDatabase.create(record);
    await legacyDatabase.saveAttachment(record.id, {
      record,
      blob: new Blob(["abcdef"]),
    });

    ok(
      await legacyDatabase.getAttachment(record.id),
      "The legacy file is on disk."
    );

    const [activeRecord] = await client.get();

    await client.attachments.download(activeRecord);

    const getRecords = client.get.bind(client);
    const cleanupRecordLookup = sandbox
      .stub(client, "get")
      .callsFake(getRecords)
      .withArgs(translationsSinon.match({ syncIfEmpty: false }))
      .rejects(new Error("Failed to read active records."));

    await client.emit("sync", {
      data: { created: [], updated: [], deleted: [] },
    });

    ok(
      cleanupRecordLookup.called,
      "Cleanup attempted to read the active records."
    );
    is(
      await legacyDatabase.getAttachment(record.id),
      null,
      "The legacy file was removed."
    );
    is(
      await legacyDatabase.getAttachment(orphanedRecord.id),
      null,
      "The orphan was removed."
    );

    const hasAttachments = sandbox.spy(legacyDatabase, "hasAttachments");
    const listRecords = sandbox.spy(legacyDatabase, "list");
    const pruneOrphans = sandbox.spy(legacyClient.attachments, "prune");

    await client.emit("sync", {
      data: { created: [], updated: [], deleted: [] },
    });

    ok(hasAttachments.calledOnce, "Checked the retired cache once.");
    ok(listRecords.notCalled, "Skipped listing retired records.");
    ok(pruneOrphans.notCalled, "Skipped pruning an empty cache.");

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: legacyClient.identifier,
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: 2,
          pruned_bytes: 4,
        },
      }
    );
  } finally {
    sandbox.restore();
    await legacyDatabase.saveAttachment(record.id, null);
    await legacyDatabase.saveAttachment(orphanedRecord.id, null);
    await legacyDatabase.delete(record.id);

    await cleanup();
  }
});

/**
 * This test case ensures that removing a retired orphan is reported even
 * when deleting the remaining downloads fails.
 */
add_task(async function test_partial_legacy_cleanup() {
  const { remoteClients, cleanup } = await setupActorTest({
    languagePairs: LANGUAGE_PAIRS,
  });
  const client = remoteClients.translationModels.client;
  const legacyClient = RemoteSettings("translations-models");
  const record = { id: crypto.randomUUID(), attachment: { size: 3 } };
  const orphan = { id: crypto.randomUUID() };
  const sandbox = translationsSinon.createSandbox();

  try {
    const deleteDownloaded = sandbox
      .stub(legacyClient.attachments, "deleteDownloaded")
      .rejects(new Error("Failed to delete legacy attachments."));
    await legacyClient.db.create(record);
    await legacyClient.db.saveAttachments([
      [record.id, { record, blob: new Blob() }],
      [orphan.id, { record: orphan, blob: new Blob(["abc"]) }],
    ]);

    await modifyRemoteSettingsRecords(client, {});
    await modifyRemoteSettingsRecords(client, {});

    is(
      await legacyClient.db.getAttachment(orphan.id),
      null,
      "Removed the orphan."
    );
    ok(
      await legacyClient.db.getAttachment(record.id),
      "Kept the failed download."
    );

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: legacyClient.identifier,
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: 1,
          pruned_bytes: value => value === undefined,
        },
      }
    );

    deleteDownloaded.restore();
    await modifyRemoteSettingsRecords(client, {});

    is(
      await legacyClient.db.getAttachment(record.id),
      null,
      "The retry removed the remaining download."
    );

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 2,
        assertForMostRecentEvent: {
          identifier: legacyClient.identifier,
          pruned_count: 1,
          pruned_bytes: 0,
        },
      }
    );
  } finally {
    sandbox.restore();
    await legacyClient.db.deleteAttachments([record.id, orphan.id]);
    await legacyClient.db.delete(record.id);
    await cleanup();
  }
});
