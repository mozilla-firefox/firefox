/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const META_KEY_REMOVE_SHADOWED_RELATIONS = "favicons/remove_shadowed_relations";

add_task(async function setup() {
  let path = await setupPlacesDatabase("places_v89.sqlite");
  let db = await Sqlite.openConnection({ path });
  Assert.equal(
    await db.getSchemaVersion(),
    89,
    "The fixture should be at schema version 89"
  );
  let rows = await db.execute("SELECT 1 FROM moz_meta WHERE key = :key", {
    key: META_KEY_REMOVE_SHADOWED_RELATIONS,
  });
  Assert.equal(rows.length, 0, "The key should not exist before migration");
  await db.close();
});

add_task(async function database_is_valid() {
  // Accessing the database for the first time triggers migration.
  Assert.equal(
    PlacesUtils.history.databaseStatus,
    PlacesUtils.history.DATABASE_STATUS_UPGRADED
  );
  // Check before the background removal has a chance to run and clear it.
  Assert.equal(
    await PlacesUtils.metadata.get(META_KEY_REMOVE_SHADOWED_RELATIONS, 0),
    1,
    "The migration should request removing shadowed relations"
  );

  const db = await PlacesUtils.promiseDBConnection();
  Assert.equal(await db.getSchemaVersion(), CURRENT_SCHEMA_VERSION);
});
