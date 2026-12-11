/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

// Ensures that when the only session file can't be loaded, how the previous
// session ended is still reported, from the checkpoints alone.

"use strict";

add_task(async function test_unloadable_session_after_unclean_shutdown() {
  do_get_profile();
  Services.prefs.setCharPref(
    "browser.startup.homepage_override.mstone",
    "150.0"
  );
  let checkpoints = await IOUtils.readJSON(
    do_get_file("data/sessionCheckpoints_all.json").path
  );
  delete checkpoints["sessionstore-final-state-write-complete"];

  await promiseStartupWith({ session: "{ this is not json", checkpoints });

  let { extra } = await promiseSessionAvailabilityEvent();
  Assert.equal(extra.origin, "empty", "No session could be loaded.");
  Assert.equal(extra.clean, "present", "The clean session file was there.");
  Assert.equal(
    extra.previous_shutdown,
    "final_state_write_incomplete",
    "The checkpoints show the final session write never completed."
  );
  Assert.equal(
    extra.new_profile,
    "false",
    "A profile that has run before is not new."
  );
});
