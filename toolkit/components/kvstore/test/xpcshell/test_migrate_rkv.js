/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Opens skv stores in directories that hold a legacy rkv data.safe.bin, and
// expects its data to be imported once, without overwriting existing values,
// before the legacy file is deleted.

async function makeDir(name) {
  const dir = PathUtils.join(PathUtils.profileDir, name);
  await IOUtils.makeDirectory(dir);
  return dir;
}

async function restoreLegacyFile(dir) {
  await IOUtils.copy(
    do_get_file("data/rkv-foo-bar.bin").path,
    PathUtils.join(dir, "data.safe.bin")
  );
}

add_task(async function ordinaryOpenMigratesLegacyStores() {
  const dir = await makeDir("ordinary-open");
  await restoreLegacyFile(dir);
  const [foo, bar] = await Promise.all([
    SQLiteKeyValueService.getOrCreate(dir, "foo"),
    SQLiteKeyValueService.getOrCreate(dir, "bar"),
  ]);
  Assert.equal(await foo.get("bool-key"), true);
  Assert.equal(await foo.get("double-key"), 56.78);
  Assert.equal(await bar.get("int-key"), 1234);
  Assert.equal(await bar.get("string-key"), "Héllo, wőrld!");
  Assert.ok(!(await IOUtils.exists(PathUtils.join(dir, "data.safe.bin"))));
  await foo.close();
  await bar.close();
});

add_task(async function existingSqliteValuesWin() {
  const dir = await makeDir("existing-values");
  let foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  await foo.put("bool-key", false);
  await foo.close();
  await restoreLegacyFile(dir);
  foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  Assert.equal(await foo.get("bool-key"), false);
  Assert.equal(await foo.get("double-key"), 56.78);
  await foo.close();
});

add_task(async function completedMigrationDoesNotResurrectData() {
  const dir = await makeDir("retry-cleanup");
  await restoreLegacyFile(dir);
  let foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  await foo.delete("bool-key");
  await foo.put("double-key", 99);
  await foo.close();
  // Recreate the state of an interrupted cleanup after a committed migration.
  await restoreLegacyFile(dir);
  foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  Assert.equal(await foo.get("bool-key"), null);
  Assert.equal(await foo.get("double-key"), 99);
  Assert.ok(!(await IOUtils.exists(PathUtils.join(dir, "data.safe.bin"))));
  await foo.close();
});

add_task(async function failedMigrationOpensAndRetries() {
  const dir = await makeDir("retry-import");
  const path = PathUtils.join(dir, "kvstore.sqlite");
  let foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  await foo.put("temporary", true);
  await foo.clear();
  await foo.close();
  let sql = await Sqlite.openConnection({ path });
  await sql.execute(
    "CREATE TRIGGER fail_import BEFORE INSERT ON data WHEN NEW.key = 'string-key' BEGIN SELECT RAISE(ABORT, 'migration test failure'); END"
  );
  await sql.close();
  await restoreLegacyFile(dir);
  foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  Assert.equal(await foo.get("bool-key"), null);
  await foo.put("double-key", 1);
  await foo.close();
  Assert.ok(await IOUtils.exists(PathUtils.join(dir, "data.safe.bin")));
  sql = await Sqlite.openConnection({ path });
  Assert.equal(
    (
      await sql.execute(
        "SELECT count(*) AS n FROM meta WHERE key = 'rkv-imported'"
      )
    )[0].getResultByName("n"),
    0
  );
  await sql.execute("DROP TRIGGER fail_import");
  await sql.close();
  foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  Assert.equal(await foo.get("bool-key"), true);
  Assert.equal(
    await foo.get("double-key"),
    1,
    "The retry keeps a value written after the failed migration"
  );
  await foo.close();
  Assert.ok(!(await IOUtils.exists(PathUtils.join(dir, "data.safe.bin"))));
});

add_task(async function incompleteCheckpointKeepsLegacyFileUntilNextOpen() {
  const dir = await makeDir("busy-checkpoint");
  const path = PathUtils.join(dir, "kvstore.sqlite");
  let foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  await foo.put("existing", 1);
  await foo.close();
  const sql = await Sqlite.openConnection({ path });
  let release;
  const reading = new Promise(resolve => {
    sql.executeTransaction(async () => {
      await sql.execute("SELECT count(*) FROM data");
      resolve();
      await new Promise(done => (release = done));
    });
  });
  await reading;
  await restoreLegacyFile(dir);
  // The reader's older snapshot keeps the checkpoint from copying the whole
  // WAL.
  foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  Assert.equal(await foo.get("existing"), 1);
  Assert.equal(await foo.get("bool-key"), true);
  Assert.ok(await IOUtils.exists(PathUtils.join(dir, "data.safe.bin")));
  await foo.delete("bool-key");
  await foo.close();
  release();
  await sql.close();
  foo = await SQLiteKeyValueService.getOrCreate(dir, "foo");
  Assert.equal(await foo.get("bool-key"), null);
  Assert.ok(!(await IOUtils.exists(PathUtils.join(dir, "data.safe.bin"))));
  await foo.close();
});
