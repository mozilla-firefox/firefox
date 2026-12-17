/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

// A normal run after a push run that reached quit-application.

"use strict";

add_task(async function test_run_after_push_run_that_quit() {
  do_get_profile();

  await promiseStartupWith({
    checkpoints: {
      "final-ui-startup": true,
      "sessionstore-windows-restored": true,
      "sessionstore-final-state-write-complete": true,
      "receive-push-messages": true,
      "receive-push-messages-quit": true,
    },
  });

  let { extra } = await promiseSessionAvailabilityEvent();
  Assert.equal(
    extra.receive_push_messages,
    undefined,
    "This run wasn't started with --receive-push-messages."
  );
  Assert.equal(
    extra.previous_push_run,
    "quit",
    "The previous push run reached quit-application."
  );
  Assert.equal(
    extra.previous_shutdown,
    "clean",
    "The marks of a push run don't change how the session before it ended."
  );
});
