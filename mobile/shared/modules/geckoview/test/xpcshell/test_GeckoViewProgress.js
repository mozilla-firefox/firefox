/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

const { ProgressTracker } = ChromeUtils.importESModule(
  "resource://gre/modules/GeckoViewProgress.sys.mjs"
);

const URI = "https://example.com/";

function startTracker(aCompletion) {
  Services.prefs.setIntPref("page_load.progressbar_completion", aCompletion);
  const progress = [];
  const tracker = new ProgressTracker({
    eventDispatcher: {
      sendRequest(aEvent, aData) {
        if (aEvent == "GeckoView:ProgressChanged") {
          progress.push(aData.progress);
        }
      },
    },
  });
  tracker.start(URI);
  const send = aName =>
    tracker.handleEvent({ name: aName, data: { uri: URI } });
  return { tracker, progress, send };
}

registerCleanupFunction(() => {
  Services.prefs.clearUserPref("page_load.progressbar_completion");
});

add_task(function test_complete_at_DOMContentLoaded() {
  const { progress, send } = startTracker(1);
  deepEqual(progress, [15]);
  send("MozAfterPaint");
  deepEqual(progress, [15, 80]);
  send("DOMContentLoaded");
  deepEqual(progress, [15, 80, 100]);
});

add_task(function test_complete_at_MozAfterPaint_after_DOMContentLoaded() {
  const { progress, send } = startTracker(2);
  deepEqual(progress, [15]);
  send("DOMContentLoaded");
  deepEqual(progress, [15, 55]);
  send("MozAfterPaint");
  deepEqual(progress, [15, 55, 100]);
});

add_task(function test_not_complete_at_MozAfterPaint_before_DOMContentLoaded() {
  const { progress, send } = startTracker(2);
  deepEqual(progress, [15]);
  send("MozAfterPaint");
  deepEqual(progress, [15, 80]);
  send("MozAfterPaint");
  deepEqual(progress, [15, 80]);
  send("DOMContentLoaded");
  deepEqual(progress, [15, 80]);
  send("MozAfterPaint");
  deepEqual(progress, [15, 80, 100]);
});
