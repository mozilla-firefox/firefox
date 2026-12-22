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
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const SQL = {
  insertTrackerHost:
    "INSERT INTO tracker_hosts (host, type, count, timestamp) " +
    "VALUES (:host, :type, :count, date(:timestamp));",

  selectAllHosts: "SELECT host, type, count, timestamp FROM tracker_hosts;",

  selectAllEvents: "SELECT type, count, timestamp FROM events;",
};

add_setup(function () {
  Services.prefs.setBoolPref("browser.contentblocking.database.enabled", true);
  Services.prefs.setBoolPref(
    "privacy.socialtracking.block_cookies.enabled",
    true
  );

  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("browser.contentblocking.database.enabled");
    Services.prefs.clearUserPref(
      "privacy.socialtracking.block_cookies.enabled"
    );
    Services.prefs.clearUserPref(RETENTION_PREF);
  });
});

add_task(async function test_prune_on_save() {
  Services.prefs.setIntPref(RETENTION_PREF, 60);
  await TrackingDBService.clearAll();

  let db = await Sqlite.openConnection({ path: DB_PATH });
  try {
    let now = Date.now();
    await db.execute(SQL.insertTrackerHost, {
      host: "old.example.com",
      type: TrackingDBService.TRACKERS_ID,
      count: 3,
      timestamp: new Date(now - 40 * MS_PER_DAY).toISOString(),
    });
    await db.execute(SQL.insertTrackerHost, {
      host: "recent.example.com",
      type: TrackingDBService.TRACKERS_ID,
      count: 2,
      timestamp: new Date(now - 10 * MS_PER_DAY).toISOString(),
    });

    // The service already pruned today, so make the next save prune again.
    Services.prefs.setIntPref(RETENTION_PREF, 30);
    await TrackingDBService.saveEvents(JSON.stringify({}));

    let rows = await db.execute(SQL.selectAllHosts);
    equal(rows.length, 1, "40-day-old row is pruned while 10-day-old stays");
    equal(rows[0].getResultByName("host"), "recent.example.com");
    equal(rows[0].getResultByName("count"), 2);
  } finally {
    await db.close();
    await TrackingDBService.clearAll();
  }
});

add_task(async function test_record_aggregate_and_normalize_hosts() {
  Services.prefs.setIntPref(RETENTION_PREF, 30);

  let log = {
    "https://stats.g.doubleclick.net": [
      [Ci.nsIWebProgressListener.STATE_COOKIES_BLOCKED_TRACKER, true, 1],
    ],
    "https://ad.doubleclick.net": [
      [Ci.nsIWebProgressListener.STATE_COOKIES_BLOCKED_TRACKER, true, 1],
    ],
    "https://192.0.2.1": [
      [Ci.nsIWebProgressListener.STATE_BLOCKED_TRACKING_CONTENT, true, 1],
    ],
    "https://tracker.example.org": [
      [Ci.nsIWebProgressListener.STATE_BLOCKED_FINGERPRINTING_CONTENT, true, 1],
    ],
  };

  await TrackingDBService.saveEvents(JSON.stringify(log));

  let now = Date.now();
  let initial = await TrackingDBService.getTrackerHostsByDateRange(
    now - MS_PER_DAY,
    now + MS_PER_DAY
  );
  let initialByKey = new Map(
    initial.map(r => [
      `${r.getResultByName("host")}:${r.getResultByName("type")}`,
      r.getResultByName("count"),
    ])
  );
  equal(
    initialByKey.get(
      `doubleclick.net:${TrackingDBService.TRACKING_COOKIES_ID}`
    ),
    2,
    "Subdomains of doubleclick.net stored as one row with count 2"
  );

  await TrackingDBService.saveEvents(
    JSON.stringify({
      "https://stats.g.doubleclick.net": [
        [Ci.nsIWebProgressListener.STATE_COOKIES_BLOCKED_TRACKER, true, 1],
      ],
      "https://tracker.example.org": [
        [
          Ci.nsIWebProgressListener.STATE_BLOCKED_FINGERPRINTING_CONTENT,
          true,
          1,
        ],
      ],
    })
  );

  let results = await TrackingDBService.getTrackerHostsByDateRange(
    now - MS_PER_DAY,
    now + MS_PER_DAY
  );
  let byKey = new Map(
    results.map(r => [
      `${r.getResultByName("host")}:${r.getResultByName("type")}`,
      r.getResultByName("count"),
    ])
  );

  equal(byKey.size, 3, "Three distinct (host, type) pairs recorded");
  equal(
    byKey.get(`doubleclick.net:${TrackingDBService.TRACKING_COOKIES_ID}`),
    3,
    "Subdomains normalized to doubleclick.net and aggregated across saves"
  );
  equal(
    byKey.get(`192.0.2.1:${TrackingDBService.TRACKERS_ID}`),
    1,
    "IP origin stored as the IP"
  );
  equal(
    byKey.get(`example.org:${TrackingDBService.FINGERPRINTERS_ID}`),
    2,
    "Registrable domain aggregated across saves"
  );

  await TrackingDBService.clearAll();
});

add_task(async function test_nothing_recorded_when_retention_zero() {
  Services.prefs.setIntPref(RETENTION_PREF, 0);

  await TrackingDBService.saveEvents(
    JSON.stringify({
      "https://tracker.example.com": [
        [Ci.nsIWebProgressListener.STATE_BLOCKED_TRACKING_CONTENT, true, 1],
      ],
    })
  );

  let db = await Sqlite.openConnection({ path: DB_PATH });
  try {
    let hostRows = await db.execute(SQL.selectAllHosts);
    equal(hostRows.length, 0, "No host rows recorded with retention 0");
    let eventRows = await db.execute(SQL.selectAllEvents);
    equal(eventRows.length, 1, "Event row still recorded with retention 0");
  } finally {
    await db.close();
    await TrackingDBService.clearAll();
  }
});

add_task(async function test_invalid_origins_record_events_only() {
  Services.prefs.setIntPref(RETENTION_PREF, 30);

  await TrackingDBService.saveEvents(
    JSON.stringify({
      null: [
        [Ci.nsIWebProgressListener.STATE_BLOCKED_TRACKING_CONTENT, true, 1],
      ],
      "": [[Ci.nsIWebProgressListener.STATE_BLOCKED_TRACKING_CONTENT, true, 1]],
    })
  );

  let db = await Sqlite.openConnection({ path: DB_PATH });
  try {
    let eventRows = await db.execute(SQL.selectAllEvents);
    equal(eventRows.length, 1, "Events row recorded for invalid origins");
    equal(eventRows[0].getResultByName("count"), 2);
    let hostRows = await db.execute(SQL.selectAllHosts);
    equal(hostRows.length, 0, "No host rows recorded for null or empty origin");
  } finally {
    await db.close();
    await TrackingDBService.clearAll();
  }
});

add_task(async function test_pref_zero_and_lower_retention_prune() {
  Services.prefs.setIntPref(RETENTION_PREF, 30);

  await TrackingDBService.saveEvents(
    JSON.stringify({
      "https://today.example.com": [
        [Ci.nsIWebProgressListener.STATE_BLOCKED_TRACKING_CONTENT, true, 1],
      ],
    })
  );

  let db = await Sqlite.openConnection({ path: DB_PATH });
  try {
    let now = Date.now();
    await db.execute(SQL.insertTrackerHost, {
      host: "ten-days-ago.example.com",
      type: TrackingDBService.TRACKERS_ID,
      count: 1,
      timestamp: new Date(now - 10 * MS_PER_DAY).toISOString(),
    });

    Services.prefs.setIntPref(RETENTION_PREF, 7);
    await TestUtils.waitForCondition(async () => {
      let rows = await db.execute(SQL.selectAllHosts);
      return rows.length === 1;
    }, "Lowering retention from 30 to 7 removes 10-day-old row");

    let remaining = await db.execute(SQL.selectAllHosts);
    equal(remaining[0].getResultByName("host"), "example.com");

    Services.prefs.setIntPref(RETENTION_PREF, 0);
    await TestUtils.waitForCondition(async () => {
      let rows = await db.execute(SQL.selectAllHosts);
      return rows.length === 0;
    }, "Setting retention to 0 empties tracker_hosts");

    await db.execute(SQL.insertTrackerHost, {
      host: "leftover.example.com",
      type: TrackingDBService.TRACKERS_ID,
      count: 1,
      timestamp: new Date(now).toISOString(),
    });

    let results = await TrackingDBService.getTrackerHostsByDateRange(
      now - 30 * MS_PER_DAY,
      now + MS_PER_DAY
    );
    equal(results.length, 0, "getTrackerHostsByDateRange returns [] at 0");
  } finally {
    await db.close();
    await TrackingDBService.clearAll();
  }
});

add_task(async function test_huge_retention_allows_save() {
  Services.prefs.setIntPref(RETENTION_PREF, 2147483647);

  await TrackingDBService.saveEvents(
    JSON.stringify({
      "https://huge.example.com": [
        [Ci.nsIWebProgressListener.STATE_BLOCKED_TRACKING_CONTENT, true, 1],
      ],
    })
  );

  let now = Date.now();
  let results = await TrackingDBService.getTrackerHostsByDateRange(
    now - MS_PER_DAY,
    now + MS_PER_DAY
  );
  equal(results.length, 1, "Host recorded with max int32 retention");
  equal(results[0].getResultByName("host"), "example.com");

  await TrackingDBService.clearAll();
});

add_task(async function test_getTrackerHostsByDateRange_and_clear() {
  Services.prefs.setIntPref(RETENTION_PREF, 30);

  let db = await Sqlite.openConnection({ path: DB_PATH });
  try {
    let now = Date.now();
    let d1 = new Date(now - 2 * MS_PER_DAY).toISOString();
    let d2 = new Date(now - 5 * MS_PER_DAY).toISOString();
    let d3 = new Date(now - 15 * MS_PER_DAY).toISOString();

    await db.execute(SQL.insertTrackerHost, {
      host: "alpha.example",
      type: TrackingDBService.TRACKERS_ID,
      count: 2,
      timestamp: d1,
    });
    await db.execute(SQL.insertTrackerHost, {
      host: "alpha.example",
      type: TrackingDBService.TRACKERS_ID,
      count: 3,
      timestamp: d2,
    });
    await db.execute(SQL.insertTrackerHost, {
      host: "alpha.example",
      type: TrackingDBService.TRACKING_COOKIES_ID,
      count: 4,
      timestamp: d2,
    });
    await db.execute(SQL.insertTrackerHost, {
      host: "old.example",
      type: TrackingDBService.TRACKERS_ID,
      count: 7,
      timestamp: d3,
    });

    let results = await TrackingDBService.getTrackerHostsByDateRange(
      now - 7 * MS_PER_DAY,
      now
    );
    let byKey = new Map(
      results.map(r => [
        `${r.getResultByName("host")}:${r.getResultByName("type")}`,
        r.getResultByName("count"),
      ])
    );
    equal(
      byKey.size,
      2,
      "Out-of-range row excluded and per-(host,type) summed"
    );
    equal(byKey.get(`alpha.example:${TrackingDBService.TRACKERS_ID}`), 5);
    equal(
      byKey.get(`alpha.example:${TrackingDBService.TRACKING_COOKIES_ID}`),
      4
    );

    await TrackingDBService.clearSince(now - 3 * MS_PER_DAY);
    let afterClearSince = await db.execute(SQL.selectAllHosts);
    equal(
      afterClearSince.length,
      3,
      "clearSince removes only rows on or after date"
    );

    await TrackingDBService.clearAll();
    let afterClearAll = await db.execute(SQL.selectAllHosts);
    equal(afterClearAll.length, 0, "clearAll removes all tracker_hosts rows");
  } finally {
    await db.close();
  }
});

add_task(async function test_only_list_based_types_record_hosts() {
  Services.prefs.setIntPref(RETENTION_PREF, 30);
  const fppPref = "privacy.fingerprintingProtection";
  try {
    Services.prefs.setBoolPref(fppPref, true);

    const state = Ci.nsIWebProgressListener;
    let log = {
      "https://tracker.example": [
        [state.STATE_BLOCKED_TRACKING_CONTENT, true, 1],
      ],
      "https://cookie.example": [
        [state.STATE_COOKIES_BLOCKED_TRACKER, true, 1],
      ],
      "https://social.example": [
        [state.STATE_BLOCKED_SOCIALTRACKING_CONTENT, true, 1],
      ],
      "https://fingerprinter.example": [
        [state.STATE_BLOCKED_FINGERPRINTING_CONTENT, true, 1],
      ],
      "https://miner.example": [
        [state.STATE_BLOCKED_CRYPTOMINING_CONTENT, true, 1],
      ],
      "https://bounce.example": [[state.STATE_PURGED_BOUNCETRACKER, true, 1]],
      "https://suspicious.example": [
        [state.STATE_BLOCKED_SUSPICIOUS_FINGERPRINTING, true, 1],
      ],
      "https://other.example": [[state.STATE_COOKIES_BLOCKED_ALL, true, 1]],
      "https://flagged.example": [
        [state.STATE_COOKIES_BLOCKED_ALL, true, 1],
        [state.STATE_LOADED_LEVEL_1_TRACKING_CONTENT, false, 1],
      ],
    };
    await TrackingDBService.saveEvents(JSON.stringify(log));

    let now = Date.now();
    let hosts = await TrackingDBService.getTrackerHostsByDateRange(
      now - MS_PER_DAY,
      now + MS_PER_DAY
    );
    let expectedHosts = [
      ["cookie.example", TrackingDBService.TRACKING_COOKIES_ID],
      ["fingerprinter.example", TrackingDBService.FINGERPRINTERS_ID],
      ["flagged.example", TrackingDBService.TRACKING_COOKIES_ID],
      ["miner.example", TrackingDBService.CRYPTOMINERS_ID],
      ["social.example", TrackingDBService.SOCIAL_ID],
      ["tracker.example", TrackingDBService.TRACKERS_ID],
    ];
    Assert.deepEqual(
      hosts
        .map(r => [r.getResultByName("host"), r.getResultByName("type")])
        .sort(),
      expectedHosts,
      "Only list-based types record hosts"
    );

    let db = await Sqlite.openConnection({ path: DB_PATH });
    try {
      let rows = await db.execute(SQL.selectAllHosts);
      Assert.deepEqual(
        rows
          .map(r => [r.getResultByName("host"), r.getResultByName("type")])
          .sort(),
        expectedHosts,
        "Only list-based types are stored"
      );
    } finally {
      await db.close();
    }

    let events = await TrackingDBService.getEventsByDateRange(
      now - MS_PER_DAY,
      now + MS_PER_DAY
    );
    Assert.deepEqual(
      events.map(r => r.getResultByName("type")).sort(),
      [
        TrackingDBService.TRACKERS_ID,
        TrackingDBService.TRACKING_COOKIES_ID,
        TrackingDBService.CRYPTOMINERS_ID,
        TrackingDBService.FINGERPRINTERS_ID,
        TrackingDBService.SOCIAL_ID,
        TrackingDBService.SUSPICIOUS_FINGERPRINTERS_ID,
        TrackingDBService.BOUNCETRACKERS_ID,
      ].sort(),
      "Events include heuristic types and exclude non-tracking cookies"
    );
  } finally {
    Services.prefs.clearUserPref(fppPref);
    await TrackingDBService.clearAll();
  }
});
