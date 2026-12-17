/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Keeping the previous checkpoints replaces the marks of an earlier run.
 */
add_task(async function test_keep_previous_checkpoints_marks() {
  let previousRun = {
    "final-ui-startup": true,
    "sessionstore-windows-restored": true,
    "sessionstore-final-state-write-complete": true,
  };
  await IOUtils.writeJSON(sessionCheckpointsPath, {
    ...previousRun,
    "test-run": true,
    "test-run-quit": true,
  });

  CrashMonitor.init();
  CrashMonitor.keepPreviousCheckpoints({
    mark: "test-run",
    until: "test-until",
  });
  Assert.throws(
    () =>
      CrashMonitor.keepPreviousCheckpoints({ mark: "other", until: "other" }),
    /only be called once/,
    "Calling it twice in the same run throws"
  );
  Services.obs.notifyObservers(null, "final-ui-startup");

  Assert.deepEqual(
    await waitForCheckpoints(c => !c["test-run-quit"]),
    { ...previousRun, "test-run": true },
    "The marks of the previous run that kept the checkpoints are replaced"
  );

  Services.startup.advanceShutdownPhase(
    Services.startup.SHUTDOWN_PHASE_APPSHUTDOWNCONFIRMED
  );
  Services.startup.advanceShutdownPhase(
    Services.startup.SHUTDOWN_PHASE_APPSHUTDOWN
  );

  Assert.deepEqual(
    await IOUtils.readJSON(sessionCheckpointsPath),
    {
      ...previousRun,
      "test-run": true,
      "test-run-quit": true,
    },
    "Reaching quit-application is recorded, and profile-before-change isn't"
  );
});
