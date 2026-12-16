/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

const { DefaultBrowserHelper } = ChromeUtils.importESModule(
  "chrome://browser/content/preferences/DefaultBrowserHelper.mjs",
  { global: "current" }
);

// Fire the timeout and the idle callback separately so teardown can occur
// between them. No real timer or idle dispatch is needed.
function stubPollTimers(sandbox) {
  const timer = sandbox.stub(window, "setTimeout").returns(1);
  const clear = sandbox.stub(window, "clearTimeout");
  const idle = sandbox.stub(window, "requestIdleCallback");
  return {
    timer,
    clear,
    fireTimer() {
      timer.lastCall.args[0]();
      return idle.lastCall.args[0];
    },
    tick() {
      const poll = this.fireTimer();
      return poll();
    },
  };
}

add_setup(async function () {
  await SimpleTest.promiseFocus(window);
});

add_task(function test_poll_notifies_on_change() {
  let sandbox = sinon.createSandbox();
  let controller = new AbortController();
  let check = sandbox.stub(ShellService, "isDefaultBrowser").returns(false);
  let onChange = sandbox.spy();
  let timers = stubPollTimers(sandbox);
  try {
    DefaultBrowserHelper.pollForDefaultChanges(onChange, controller.signal);
    ok(
      onChange.calledOnceWith(false),
      "The initial result notifies the setting"
    );
    onChange.resetHistory();
    ok(timers.timer.calledOnce, "The initial timer is armed");
    check.returns(true);
    timers.tick();
    ok(onChange.calledOnceWith(true), "A changed result notifies the setting");
    timers.tick();
    ok(onChange.calledOnce, "An unchanged result does not notify again");
    controller.abort();
    ok(timers.clear.calledOnce, "Teardown clears the outstanding timer");
  } finally {
    controller.abort();
    sandbox.restore();
  }
});

add_task(function test_poll_ignores_stale_idle_callback() {
  let sandbox = sinon.createSandbox();
  let first = new AbortController();
  let second = new AbortController();
  let check = sandbox.stub(ShellService, "isDefaultBrowser").returns(false);
  let staleChange = sandbox.spy();
  let timers = stubPollTimers(sandbox);
  try {
    DefaultBrowserHelper.pollForDefaultChanges(staleChange, first.signal);
    const stalePoll = timers.fireTimer();
    first.abort();
    DefaultBrowserHelper.pollForDefaultChanges(() => {}, second.signal);

    staleChange.resetHistory();
    check.resetHistory();
    timers.timer.resetHistory();
    stalePoll();
    ok(check.notCalled, "The stopped session does not check the OS");
    ok(staleChange.notCalled, "The stopped session does not notify");
    ok(
      timers.timer.notCalled,
      "The stopped session does not start another loop"
    );
  } finally {
    first.abort();
    second.abort();
    sandbox.restore();
  }
});

add_task(function test_teardown_during_notification() {
  let sandbox = sinon.createSandbox();
  let controller = new AbortController();
  let check = sandbox.stub(ShellService, "isDefaultBrowser").returns(false);
  let timers = stubPollTimers(sandbox);
  try {
    DefaultBrowserHelper.pollForDefaultChanges(isDefault => {
      if (isDefault) {
        controller.abort();
      }
    }, controller.signal);
    check.returns(true);
    timers.tick();
    ok(controller.signal.aborted, "The listener ran and stopped polling");
    ok(timers.timer.calledOnce, "The idle callback did not rearm the timer");
  } finally {
    controller.abort();
    sandbox.restore();
  }
});

add_task(async function test_external_change_on_home_pane() {
  let isDefault = false;
  let check = sinon
    .stub(ShellService, "isDefaultBrowser")
    .callsFake(() => isDefault);
  let tab;
  try {
    tab = await openPrefsTab("home");
    let win = tab.linkedBrowser.contentWindow;
    let pane = await settingControlRenders("isDefaultPane", win);
    BrowserTestUtils.isHidden(pane, "Firefox is not the default initially");

    // Change the OS result without navigating or explicitly refreshing the UI.
    isDefault = true;
    await BrowserTestUtils.waitForMutationCondition(
      pane,
      { attributeFilter: ["hidden"] },
      () => !pane.hidden
    );
    BrowserTestUtils.isVisible(pane, "Firefox is now the default browser");
    is(win.location.hash, "#home", "The Home pane is still selected");
  } finally {
    if (tab) {
      BrowserTestUtils.removeTab(tab);
    }
    check.restore();
  }
});

add_task(async function test_set_default_refreshes_the_shared_result() {
  const sandbox = sinon.createSandbox();
  const controller = new AbortController();
  const check = sandbox.stub(ShellService, "isDefaultBrowser").returns(false);
  sandbox.stub(ShellService, "setDefaultBrowser").resolves();
  const onChange = sandbox.spy();
  try {
    DefaultBrowserHelper.pollForDefaultChanges(onChange, controller.signal);
    onChange.resetHistory();
    await DefaultBrowserHelper.setDefaultBrowser();
    ok(
      onChange.notCalled,
      "Opening an OS chooser doesn't make Firefox default"
    );
    check.returns(true);
    await DefaultBrowserHelper.setDefaultBrowser();
    ok(
      onChange.calledOnceWith(true),
      "The action publishes the actual OS result"
    );
  } finally {
    controller.abort();
    sandbox.restore();
  }
});
