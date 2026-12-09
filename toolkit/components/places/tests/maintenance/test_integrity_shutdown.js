/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

// Tests that the integrity check stops on shutdown, and that being interrupted
// is not reported as a corruption.

add_task(async function test_shutdown_during_check() {
  await setupPlacesDatabase("corruptPayload.sqlite");

  let promise = PlacesDBUtils.checkIntegrity();
  Services.startup.advanceShutdownPhase(
    Ci.nsIAppStartup.SHUTDOWN_PHASE_APPSHUTDOWNCONFIRMED
  );

  await Assert.rejects(
    promise,
    /Unable to check places.sqlite integrity/,
    "Should reject without reporting a corruption"
  );
  Assert.ok(
    !Services.prefs.prefHasUserValue(
      "places.database.replaceDatabaseOnStartup"
    ),
    "Should not replace the database on next startup"
  );
});

add_task(async function test_after_shutdown() {
  await Assert.rejects(
    PlacesDBUtils.checkIntegrity(),
    /Shutting down, will not check places.sqlite/,
    "Should not check integrity after shutdown"
  );

  let tasksStatusMap = await PlacesDBUtils.runTasks([
    PlacesDBUtils.checkIntegrity,
  ]);
  Assert.deepEqual(
    tasksStatusMap.get("checkIntegrity"),
    {
      succeeded: false,
      logs: ["Shutting down, will not schedule the task."],
    },
    "Should not run tasks after shutdown"
  );
  Assert.ok(
    !Services.prefs.prefHasUserValue(
      "places.database.replaceDatabaseOnStartup"
    ),
    "Should not replace the database on next startup"
  );
});
