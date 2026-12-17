/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * After |until|, the run writes its own checkpoints.
 */
add_task(async function test_keep_previous_checkpoints_until() {
  await IOUtils.writeJSON(sessionCheckpointsPath, {
    "final-ui-startup": true,
    "sessionstore-windows-restored": true,
    "sessionstore-final-state-write-complete": true,
  });

  CrashMonitor.init();
  CrashMonitor.keepPreviousCheckpoints({
    mark: "test-run",
    until: "test-until",
  });
  Services.obs.notifyObservers(null, "final-ui-startup");
  await waitForCheckpoints(c => c["test-run"]);

  Services.obs.notifyObservers(null, "test-until");

  Assert.deepEqual(await waitForCheckpoints(c => !c["test-run"]), {
    "profile-after-change": true,
    "final-ui-startup": true,
    "test-until": true,
  });
});
