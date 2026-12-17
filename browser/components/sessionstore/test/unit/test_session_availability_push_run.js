/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

// A push run after a push run that didn't reach quit-application.

"use strict";

const { BrowserInitState } = ChromeUtils.importESModule(
  "moz-src:///browser/components/BrowserGlue.sys.mjs"
);

add_task(async function test_push_run_after_incomplete_push_run() {
  do_get_profile();
  BrowserInitState.isReceivePushMessages = true;

  await promiseStartupWith({
    checkpoints: {
      "final-ui-startup": true,
      "sessionstore-windows-restored": true,
      "sessionstore-final-state-write-complete": true,
      "receive-push-messages": true,
    },
  });

  let { extra } = await promiseSessionAvailabilityEvent();
  Assert.equal(
    extra.receive_push_messages,
    "true",
    "This run was started with --receive-push-messages."
  );
  Assert.equal(
    extra.previous_push_run,
    "incomplete",
    "The previous push run never reached quit-application."
  );
  Assert.equal(
    extra.previous_shutdown,
    "clean",
    "The marks of a push run don't change how the session before it ended."
  );
});
