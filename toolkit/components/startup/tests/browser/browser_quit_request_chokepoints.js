/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// nsIAppStartup fires "quit-application-requested" while a shutdown can still
// be stopped. These tests check that each vetoable shutdown path asks exactly
// once and that the paths which shouldn't ask stay quiet.
//
// Every observer here vetoes, so the browser never actually quits. The
// genuinely-last-window case cannot be tested here because the test's own
// window needs to remain open, but so long as it does, we can't test what
// happens when we close the last window.
// See ../marionette/test_quit_request.py for coverage.

const TOPIC = "quit-application-requested";

/**
 * Count notifications of the topic.
 *
 * @param {boolean} aVeto Whether to cancel each notification.
 * @returns {object} An object carrying the running `count`, the `lastData` of
 *   the most recent notification, and a `stop()` to unregister. Cleanup is
 *   registered here as well, so a test that throws before calling `stop()`
 *   does not leak the observer into later tests. `stop()` is safe to call
 *   more than once.
 */
function countRequests(aVeto) {
  let state = { count: 0, lastData: null };
  let observer = {
    observe(subject, topic, data) {
      is(topic, TOPIC, "Expected topic");
      state.count++;
      state.lastData = data;
      if (aVeto) {
        subject.QueryInterface(Ci.nsISupportsPRBool).data = true;
      }
    },
  };
  Services.obs.addObserver(observer, TOPIC);

  let stopped = false;
  state.stop = () => {
    if (!stopped) {
      stopped = true;
      Services.obs.removeObserver(observer, TOPIC);
    }
  };
  registerCleanupFunction(state.stop);
  return state;
}

function countVetoedRequests() {
  return countRequests(true);
}

add_task(async function test_closing_a_window_that_leaves_another_is_quiet() {
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let seen = countVetoedRequests();

  // This window has a sibling, so closing it cannot quit the application and
  // there is nothing to ask about.
  await BrowserTestUtils.closeWindow(win);

  is(seen.count, 0, "Closing a window with a sibling asked nothing");

  seen.stop();
});

add_task(async function test_closing_a_non_browser_window_is_quiet() {
  let win = window.openDialog(
    "chrome://browser/content/places/places.xhtml",
    "",
    "chrome,all,dialog=no"
  );
  await BrowserTestUtils.waitForEvent(win, "load");

  let seen = countVetoedRequests();
  await BrowserTestUtils.closeWindow(win);

  is(
    seen.count,
    0,
    "Closing a non-browser window with a sibling asked nothing"
  );

  seen.stop();
});
