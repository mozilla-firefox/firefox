/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
  KeyValueImporter: "moz-src:///toolkit/components/kvstore/kvstore.sys.mjs",
  KeyValueService: "moz-src:///toolkit/components/kvstore/kvstore.sys.mjs",
  SQLiteKeyValueService:
    "moz-src:///toolkit/components/kvstore/kvstore.sys.mjs",
  Sqlite: "resource://gre/modules/Sqlite.sys.mjs",
});

do_get_profile();
Services.fog.initializeFOG();

/**
 * Asserts the values of a labeled counter since the last call, and resets all
 * metrics.
 *
 * @param {object} metric The labeled counter.
 * @param {string[]} labels All labels of the counter.
 * @param {{[label: string]: number}} expected The expected count of each label;
 *   labels missing from it are expected unset.
 */
function assertLabeledCounts(metric, labels, expected) {
  for (const label of labels) {
    Assert.equal(
      metric[label].testGetValue(),
      expected[label] ?? null,
      `Counted ${label}`
    );
  }
  Services.fog.testResetFOG();
}
