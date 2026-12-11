/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

// Ensures that a first run, with no session files and no checkpoints, is
// reported as a new profile with no checkpoints.

"use strict";

add_task(async function test_new_profile_without_checkpoints() {
  do_get_profile();

  await promiseStartupWith({});

  let { extra } = await promiseSessionAvailabilityEvent();
  Assert.equal(extra.origin, "empty", "No session could be loaded.");
  Assert.equal(extra.clean, "absent", "There was no clean session file.");
  Assert.equal(
    extra.previous_shutdown,
    "no_checkpoints",
    "There was no checkpoints file to tell how the last session ended."
  );
  Assert.equal(extra.new_profile, "true", "This is the profile's first run.");
  Assert.equal(
    extra.clears_history_on_shutdown,
    "false",
    "History is not cleared on shutdown by default."
  );
});
