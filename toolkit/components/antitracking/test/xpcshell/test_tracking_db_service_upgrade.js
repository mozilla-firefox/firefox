/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const { Sqlite } = ChromeUtils.importESModule(
  "resource://gre/modules/Sqlite.sys.mjs"
);

XPCOMUtils.defineLazyServiceGetter(
  this,
  "TrackingDBService",
  "@mozilla.org/tracking-db-service;1",
  Ci.nsITrackingDBService
);

ChromeUtils.defineLazyGetter(this, "DB_PATH", function () {
  return PathUtils.join(PathUtils.profileDir, "protections.sqlite");
});

const RETENTION_PREF =
  "browser.contentblocking.database.trackerHosts.retentionDays";

add_setup(function () {
  Services.prefs.setBoolPref("browser.contentblocking.database.enabled", true);
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("browser.contentblocking.database.enabled");
    Services.prefs.clearUserPref(RETENTION_PREF);
  });
});

add_task(async function test_upgrade_v1_to_v2() {
  let db = await Sqlite.openConnection({ path: DB_PATH });
  await db.execute(
    "CREATE TABLE events (" +
      "id INTEGER PRIMARY KEY, " +
      "type INTEGER NOT NULL, " +
      "count INTEGER NOT NULL, " +
      "timestamp DATE " +
      ");"
  );
  await db.setSchemaVersion(1);
  await db.close();

  Services.prefs.setIntPref(RETENTION_PREF, 30);

  let now = Date.now();
  let results = await TrackingDBService.getTrackerHostsByDateRange(
    now - 24 * 60 * 60 * 1000,
    now
  );
  equal(
    results.length,
    0,
    "getTrackerHostsByDateRange resolves on upgraded DB"
  );

  db = await Sqlite.openConnection({ path: DB_PATH });
  try {
    ok(await db.tableExists("tracker_hosts"), "tracker_hosts table created");
    equal(await db.getSchemaVersion(), 2, "Schema version upgraded to 2");
  } finally {
    await db.close();
  }
});
