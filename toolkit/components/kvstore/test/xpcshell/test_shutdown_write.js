/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// A write issued from a profileBeforeChange blocker is legitimate: the
// kvstore shutdown blocker only runs in later phases.

add_task(async function write_from_profile_before_change_blocker() {
  const dir = await IOUtils.createUniqueDirectory(
    PathUtils.profileDir,
    "shutdown-write"
  );
  const database = await SQLiteKeyValueService.getOrCreate(dir, "db");
  await database.put("before", 1);

  // xpcshell advances profile-before-change after the test body and its
  // cleanup functions, so the outcome can only be reported from inside
  // the blocker. A rejection here means the kvstore blocker closed the
  // store too early.
  AsyncShutdown.profileBeforeChange.addBlocker(
    "kvstore test: write during profileBeforeChange",
    async () => {
      try {
        await database.put("during-shutdown", 2);
        Assert.equal(await database.get("during-shutdown"), 2);
      } catch (e) {
        Assert.ok(false, `write during profileBeforeChange rejected: ${e}`);
      }
    }
  );
});
