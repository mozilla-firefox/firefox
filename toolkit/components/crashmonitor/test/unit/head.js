/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

var { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);

var sessionCheckpointsPath;
var CrashMonitor;

const { TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/TestUtils.sys.mjs"
);

/**
 * Resolves with the checkpoints in the file once |condition| accepts them.
 *
 * @param {Function} condition Called with the checkpoints.
 */
function waitForCheckpoints(condition) {
  return TestUtils.waitForCondition(async () => {
    if (!(await IOUtils.exists(sessionCheckpointsPath))) {
      return false;
    }
    let checkpoints = await IOUtils.readJSON(sessionCheckpointsPath);
    return condition(checkpoints) && checkpoints;
  });
}

/**
 * Start the tasks of the different tests
 */
function run_test() {
  do_get_profile();
  sessionCheckpointsPath = PathUtils.join(
    PathUtils.profileDir,
    "sessionCheckpoints.json"
  );
  ({ CrashMonitor } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/crashmonitor/CrashMonitor.sys.mjs"
  ));
  run_next_test();
}
