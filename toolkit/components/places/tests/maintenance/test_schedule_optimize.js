/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

// Checks that the query planner statistics are refreshed after adding many
// rows, and on idle-daily.

async function getAnalyzedRowCount(table) {
  let db = await PlacesUtils.promiseDBConnection();
  let [row] = await db.execute(
    `SELECT count(*) AS count FROM sqlite_schema
     WHERE type = 'table' AND name = 'sqlite_stat1'`
  );
  if (!row.getResultByName("count")) {
    return 0;
  }
  let rows = await db.execute(
    `SELECT stat FROM sqlite_stat1 WHERE tbl = :table`,
    { table }
  );
  return Math.max(0, ...rows.map(r => parseInt(r.getResultByName("stat"))));
}

function waitForAnalyzedRowCount(table, count) {
  return TestUtils.waitForCondition(
    async () => (await getAnalyzedRowCount(table)) >= count,
    `${table} statistics are refreshed`,
    100,
    200
  );
}

add_task(async function test_insertMany() {
  Assert.equal(
    await getAnalyzedRowCount("moz_historyvisits"),
    0,
    "moz_historyvisits has no statistics yet"
  );

  let date = new Date();
  let pageInfos = [];
  for (let i = 0; i < 100; i++) {
    pageInfos.push({
      url: `https://example.com/${i}`,
      visits: Array.from({ length: 10 }, (_, j) => ({
        date: new Date(date - (i * 10 + j) * 1000),
      })),
    });
  }
  await PlacesUtils.history.insertMany(pageInfos);

  await waitForAnalyzedRowCount("moz_historyvisits", 1000);
});

add_task(async function test_insertTree() {
  let bookmarksCount = await getAnalyzedRowCount("moz_bookmarks");
  Assert.less(bookmarksCount, 100, "moz_bookmarks statistics are small");

  await PlacesUtils.bookmarks.insertTree({
    guid: PlacesUtils.bookmarks.unfiledGuid,
    children: Array.from({ length: 1000 }, (_, i) => ({
      url: `https://example.org/${i}`,
    })),
  });

  await waitForAnalyzedRowCount("moz_bookmarks", bookmarksCount + 1000);
});

add_task(async function test_idle_daily() {
  let bookmarksCount = await getAnalyzedRowCount("moz_bookmarks");
  await PlacesUtils.withConnectionWrapper("test_idle_daily", async db => {
    await db.execute(`DELETE FROM sqlite_stat1 WHERE tbl = 'moz_bookmarks'`);
    // PRAGMA optimize checks the statistics loaded in the connection, so
    // reload them.
    await db.execute("ANALYZE main.sqlite_schema");
  });
  Assert.equal(
    await getAnalyzedRowCount("moz_bookmarks"),
    0,
    "moz_bookmarks statistics were removed"
  );

  Services.prefs.setIntPref(
    "places.database.lastMaintenance",
    Math.floor(Date.now() / 1000)
  );
  Cc["@mozilla.org/places/databaseUtilsIdleMaintenance;1"]
    .getService(Ci.nsIObserver)
    .observe(null, "idle-daily", "");

  await waitForAnalyzedRowCount("moz_bookmarks", bookmarksCount);
});
