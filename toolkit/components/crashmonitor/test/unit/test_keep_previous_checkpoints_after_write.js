/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Keeping the previous checkpoints after the first write replaces what this
 * run wrote.
 */
add_task(async function test_keep_previous_checkpoints_after_write() {
  let previousRun = {
    "final-ui-startup": true,
    "sessionstore-windows-restored": true,
    "sessionstore-final-state-write-complete": true,
  };
  await IOUtils.writeJSON(sessionCheckpointsPath, previousRun);

  CrashMonitor.init();
  Services.obs.notifyObservers(null, "final-ui-startup");
  await waitForCheckpoints(c => !c["sessionstore-windows-restored"]);

  CrashMonitor.keepPreviousCheckpoints({
    mark: "test-run",
    until: "test-until",
  });

  Assert.deepEqual(
    await waitForCheckpoints(c => c["test-run"]),
    { ...previousRun, "test-run": true },
    "The checkpoints this run wrote are replaced"
  );
});
