/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Keeping the previous checkpoints doesn't create a missing file.
 */
add_task(async function test_keep_previous_checkpoints_no_previous() {
  CrashMonitor.init();
  CrashMonitor.keepPreviousCheckpoints({
    mark: "test-run",
    until: "test-until",
  });
  Services.obs.notifyObservers(null, "final-ui-startup");
  Services.startup.advanceShutdownPhase(
    Services.startup.SHUTDOWN_PHASE_APPSHUTDOWNCONFIRMED
  );

  await CrashMonitor.previousCheckpoints;
  Assert.ok(!(await IOUtils.exists(sessionCheckpointsPath)));
});
