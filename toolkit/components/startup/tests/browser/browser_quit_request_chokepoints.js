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

const BEFOREUNLOAD_URL =
  "https://example.com/browser/toolkit/components/startup/tests/browser/beforeunload.html";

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

function countAllowedRequests() {
  return countRequests(false);
}

add_task(async function test_attempt_quit_asks_once() {
  let seen = countVetoedRequests();

  Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);

  is(seen.count, 1, "quit() asked exactly once");
  ok(!Services.startup.shuttingDown, "The veto stopped the shutdown");

  seen.stop();
});

add_task(async function test_consider_quit_does_not_ask() {
  let seen = countVetoedRequests();

  // Verify that calling quit with ferocity eConsiderQuit doesn't fire the
  // quit-application-requested signal. (See comment in nsAppStartup::Quit)
  Services.startup.quit(Ci.nsIAppStartup.eConsiderQuit);

  is(seen.count, 0, "eConsiderQuit did not ask");
  ok(!Services.startup.shuttingDown, "Still running");

  seen.stop();
});

add_task(async function test_a_refused_ask_does_not_silence_a_later_quit() {
  let seen = countVetoedRequests();

  ok(!Services.startup.canQuit(), "canQuit() reported the veto");
  is(seen.count, 1, "canQuit() asked once");

  // After a quit request is vetoed, any future attempt to quit will ask again
  Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
  is(seen.count, 2, "quit() fired quit-application-requested again");
  ok(!Services.startup.shuttingDown, "Still running");

  seen.stop();
});

add_task(async function test_restart_reason_reaches_observers() {
  let seen = countVetoedRequests();

  Services.startup.quit(
    Ci.nsIAppStartup.eRestart | Ci.nsIAppStartup.eAttemptQuit
  );

  is(seen.count, 1, "Asked once");
  is(seen.lastData, "restart", "Observers can tell this is a restart");
  ok(!Services.startup.shuttingDown, "Still running");

  seen.stop();
});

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

add_task(async function test_the_quit_command_asks_once() {
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let seen = countVetoedRequests();

  win.document.getElementById("cmd_quitApplication").doCommand();

  is(seen.count, 1, "The quit command asked exactly once");
  ok(!Services.startup.shuttingDown, "The veto stopped the shutdown");

  seen.stop();
  await BrowserTestUtils.closeWindow(win);
});

add_task(async function test_an_approved_ask_does_not_silence_a_later_quit() {
  // A caller may receive permission to quit from canQuit but then end up not
  // actually quitting. A future call to quit or canQuit should cause the
  // quit-application-requested signal to fire again, regardless of the earlier
  // caller's having received approval.

  let allowed = countAllowedRequests();
  ok(Services.startup.canQuit("restart"), "Approved");
  is(allowed.count, 1, "canQuit() asked once");
  is(allowed.lastData, "restart", "Reason passed through");
  allowed.stop();

  let quiet = countVetoedRequests();
  Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
  is(quiet.count, 1, "The later quit asked for itself");
  ok(!Services.startup.shuttingDown, "Still running");

  quiet.stop();
});

add_task(async function test_can_quit_asks_during_a_beforeunload_prompt() {
  // Quit() suppresses duplicate quit requests as it calls CanClose on each
  // window, and those CanClose calls could cause a nested event loop for a
  // beforeunload prompt. Any independent canQuit() that arrives during that
  // prompt should not have its quit request suppressed.
  await SpecialPowers.pushPrefEnv({
    set: [["dom.require_user_interaction_for_beforeunload", false]],
  });

  // A sibling window that we never prompt for and can be walked
  let other = await BrowserTestUtils.openNewBrowserWindow();
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    BEFOREUNLOAD_URL
  );

  // An observer that will allow the initial Quit() request, so Quit will call
  // CanClose on our windows
  let seen = countAllowedRequests();
  let sawDialog = false;
  let askedDuringPrompt = null;

  waitForOnBeforeUnloadDialog(tab.linkedBrowser, (btnLeave, btnStay) => {
    sawDialog = true;
    let before = seen.count;
    Services.startup.canQuit();
    askedDuringPrompt = seen.count - before;
    // Keep the page and stop this quit attempt.
    btnStay.click();
  });

  Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);

  ok(sawDialog, "The beforeunload prompt opened during the quit attempt");
  is(askedDuringPrompt, 1, "canQuit() during the prompt asked for itself");
  ok(!Services.startup.shuttingDown, "Keeping the page stopped the shutdown");
  ok(!other.closed, "The sibling window is still open");

  seen.stop();
  BrowserTestUtils.removeTab(tab, { skipPermitUnload: true });
  await BrowserTestUtils.closeWindow(other);
  await SpecialPowers.popPrefEnv();
});
