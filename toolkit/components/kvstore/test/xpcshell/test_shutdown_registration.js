/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Uses kvstore for the first time after the sendTelemetry shutdown phase has
// finished, when the shutdown blocker can no longer be registered. Expects the
// open to reject without creating a database file.

add_task(async function firstUseAfterShutdownRejects() {
  Services.prefs.setBoolPref("toolkit.asyncshutdown.testing", true);
  const dir = PathUtils.join(PathUtils.profileDir, "late-registration");
  await IOUtils.makeDirectory(dir);
  AsyncShutdown.profileBeforeChange._trigger();
  AsyncShutdown.sendTelemetry._trigger();
  await Assert.rejects(SQLiteKeyValueService.getOrCreate(dir, "db"), /abort/i);
  // IOUtils refuses I/O once its shutdown blockers have run.
  Assert.ok(
    !new FileUtils.File(PathUtils.join(dir, "kvstore.sqlite")).exists()
  );
});
