/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

// Ensures that a profile set to clear history on shutdown, which deletes the
// session files, is reported as such, so its missing files can be told apart
// from lost ones.

"use strict";

add_task(async function test_clean_shutdown_clearing_history() {
  do_get_profile();
  Services.prefs.setBoolPref("privacy.sanitize.sanitizeOnShutdown", true);
  Services.prefs.setBoolPref(
    "privacy.clearOnShutdown_v2.browsingHistoryAndDownloads",
    true
  );
  let checkpoints = await IOUtils.readJSON(
    do_get_file("data/sessionCheckpoints_all.json").path
  );

  await promiseStartupWith({ checkpoints });

  let { extra } = await promiseSessionAvailabilityEvent();
  Assert.equal(extra.origin, "empty", "No session could be loaded.");
  Assert.equal(
    extra.previous_shutdown,
    "clean",
    "The checkpoints show the final session write completed."
  );
  Assert.equal(
    extra.clears_history_on_shutdown,
    "true",
    "History is cleared on shutdown."
  );
  Assert.equal(
    extra.receive_push_messages,
    undefined,
    "This run wasn't started with --receive-push-messages."
  );
  Assert.equal(
    extra.previous_push_run,
    undefined,
    "The checkpoints have no marks of a push run."
  );
});
