/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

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
      blob: new Blob(["abc"]),
    });

    ok(
      await legacyDatabase.getAttachment(record.id),
      "The legacy file is on disk."
    );

    const hasAttachmentsStub = sandbox
      .stub(client.db, "hasAttachments")
      .resolves(false);
    const cleanupRecordLookup = sandbox
      .spy(client, "get")
      .withArgs(translationsSinon.match({ syncIfEmpty: false }));

    await client.emit("sync", {
      data: { created: [], updated: [], deleted: [] },
    });

    ok(hasAttachmentsStub.called, "Checked the active cache for downloads.");
    ok(
      cleanupRecordLookup.notCalled,
      "An empty active cache needs no record lookup."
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

    await client.emit("sync", {
      data: { created: [], updated: [], deleted: [] },
    });

    await TestTranslationsTelemetry.assertEvent(
      Glean.translations.pruneOutdatedAttachments,
      {
        expectedEventCount: 1,
        assertForAllEvents: {
          identifier: legacyClient.identifier,
          duration_ms: value => /^\d+$/.test(value),
          pruned_count: 2,
          pruned_bytes: 2,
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
