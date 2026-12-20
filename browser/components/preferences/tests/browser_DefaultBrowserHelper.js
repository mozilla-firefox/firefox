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

add_task(async function test_poll_notifies_on_change() {
  let sandbox = sinon.createSandbox();
  let controller = new AbortController();
  let check = sandbox
    .stub(ShellService, "isDefaultBrowserAsync")
    .resolves(false);
  let onChange = sandbox.spy();
  let timers = stubPollTimers(sandbox);
  try {
    await DefaultBrowserHelper.pollForDefaultChanges(
      onChange,
      controller.signal
    );
    ok(
      onChange.calledOnceWith(false),
      "The initial result notifies the setting"
    );
    onChange.resetHistory();
    ok(timers.timer.calledOnce, "The initial timer is armed");
    check.resolves(true);
    await timers.tick();
    ok(onChange.calledOnceWith(true), "A changed result notifies the setting");
    await timers.tick();
    ok(onChange.calledOnce, "An unchanged result does not notify again");
    controller.abort();
    ok(timers.clear.calledOnce, "Teardown clears the outstanding timer");
  } finally {
    controller.abort();
    sandbox.restore();
  }
});

add_task(async function test_poll_ignores_stale_idle_callback() {
  let sandbox = sinon.createSandbox();
  let first = new AbortController();
  let second = new AbortController();
  let check = sandbox
    .stub(ShellService, "isDefaultBrowserAsync")
    .resolves(false);
  let staleChange = sandbox.spy();
  let timers = stubPollTimers(sandbox);
  try {
    await DefaultBrowserHelper.pollForDefaultChanges(staleChange, first.signal);
    const stalePoll = timers.fireTimer();
    first.abort();
    await DefaultBrowserHelper.pollForDefaultChanges(() => {}, second.signal);

    staleChange.resetHistory();
    check.resetHistory();
    timers.timer.resetHistory();
    await stalePoll();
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

add_task(async function test_teardown_during_notification() {
  let sandbox = sinon.createSandbox();
  let controller = new AbortController();
  let check = sandbox
    .stub(ShellService, "isDefaultBrowserAsync")
    .resolves(false);
  let timers = stubPollTimers(sandbox);
  try {
    await DefaultBrowserHelper.pollForDefaultChanges(isDefault => {
      if (isDefault) {
        controller.abort();
      }
    }, controller.signal);
    check.resolves(true);
    await timers.tick();
    ok(controller.signal.aborted, "The listener ran and stopped polling");
    ok(timers.timer.calledOnce, "The idle callback did not rearm the timer");
  } finally {
    controller.abort();
    sandbox.restore();
  }
});

add_task(async function test_external_change_on_home_pane() {
  let isDefault = false;
  const initial = Promise.withResolvers();
  let check = sinon
    .stub(ShellService, "isDefaultBrowserAsync")
    .returns(initial.promise);
  let tab;
  try {
    tab = await openPrefsTab("home");
    let win = tab.linkedBrowser.contentWindow;
    // The default-browser controls also render on other panes.
    let pane = await settingControlRendersInGroup(
      "defaultBrowserHome",
      "isDefaultPane",
      win
    );
    let notDefault = await settingControlRendersInGroup(
      "defaultBrowserHome",
      "isNotDefaultPane",
      win
    );
    ok(
      pane.hidden && notDefault.hidden,
      "Neither result is displayed while the initial OS check is pending"
    );
    check.callsFake(async () => isDefault);
    initial.resolve(false);
    await waitForElementVisible(notDefault);
    ok(
      BrowserTestUtils.isVisible(notDefault),
      "The initial false result is displayed"
    );

    // Change the OS result without navigating or explicitly refreshing the UI.
    isDefault = true;
    await waitForElementVisible(pane);
    ok(BrowserTestUtils.isVisible(pane), "Firefox is now the default browser");
    is(win.location.hash, "#home", "The Home pane is still selected");
  } finally {
    initial.resolve(false);
    if (tab) {
      BrowserTestUtils.removeTab(tab);
    }
    check.restore();
  }
});

add_task(async function test_set_default_refreshes_the_shared_result() {
  const sandbox = sinon.createSandbox();
  const controller = new AbortController();
  const check = sandbox
    .stub(ShellService, "isDefaultBrowserAsync")
    .resolves(false);
  sandbox.stub(ShellService, "setDefaultBrowser").resolves();
  const onChange = sandbox.spy();
  try {
    await DefaultBrowserHelper.pollForDefaultChanges(
      onChange,
      controller.signal
    );
    onChange.resetHistory();
    await DefaultBrowserHelper.setDefaultBrowser();
    ok(
      onChange.notCalled,
      "Opening an OS chooser doesn't make Firefox default"
    );
    check.resolves(true);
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

add_task(async function test_restart_discards_pending_default_check() {
  const sandbox = sinon.createSandbox();
  const first = new AbortController();
  const second = new AbortController();
  const oldCheck = Promise.withResolvers();
  const check = sandbox
    .stub(ShellService, "isDefaultBrowserAsync")
    .resolves(true);
  check.onFirstCall().returns(oldCheck.promise);
  const staleChange = sandbox.spy();
  const freshChange = sandbox.spy();
  const timers = stubPollTimers(sandbox);
  try {
    const started = DefaultBrowserHelper.pollForDefaultChanges(
      staleChange,
      first.signal
    );
    const queued = DefaultBrowserHelper.refreshDefaultBrowser();
    first.abort();
    await DefaultBrowserHelper.pollForDefaultChanges(
      freshChange,
      second.signal
    );
    oldCheck.resolve(false);
    await Promise.all([started, queued]);

    ok(
      freshChange.calledOnceWith(true),
      "The restarted session reports its own result"
    );
    ok(
      staleChange.notCalled,
      "Teardown during the initial read prevented notification"
    );
    ok(
      check.calledTwice,
      "The queued refresh in the old session did not read the OS"
    );
    ok(timers.timer.calledOnce, "Only the new session scheduled an idle poll");
  } finally {
    oldCheck.resolve(false);
    first.abort();
    second.abort();
    sandbox.restore();
  }
});

add_task(async function test_set_default_during_pending_poll() {
  const sandbox = sinon.createSandbox();
  const controller = new AbortController();
  const oldCheck = Promise.withResolvers();
  const check = sandbox
    .stub(ShellService, "isDefaultBrowserAsync")
    .resolves(false);
  check.onSecondCall().returns(oldCheck.promise);
  check.onThirdCall().resolves(true);
  sandbox.stub(ShellService, "setDefaultBrowser").resolves();
  const onChange = sandbox.spy();
  const timers = stubPollTimers(sandbox);
  try {
    await DefaultBrowserHelper.pollForDefaultChanges(
      onChange,
      controller.signal
    );
    const poll = timers.tick();
    ok(check.calledTwice, "The older poll is waiting for the OS");
    const settingDefault = DefaultBrowserHelper.setDefaultBrowser();
    oldCheck.resolve(false);
    await Promise.all([poll, settingDefault]);
    ok(check.calledThrice, "The set-default action took a fresh sample");
    is(onChange.lastCall.args[0], true, "The old sample did not win");
  } finally {
    oldCheck.resolve(false);
    controller.abort();
    sandbox.restore();
  }
});

add_task(async function test_poll_recovers_from_failed_check() {
  const sandbox = sinon.createSandbox();
  const controller = new AbortController();
  const error = new Error("simulated default-browser check failure");
  const check = sandbox
    .stub(ShellService, "isDefaultBrowserAsync")
    .resolves(false);
  check.onSecondCall().rejects(error);
  const onChange = sandbox.spy();
  const timers = stubPollTimers(sandbox);
  try {
    await DefaultBrowserHelper.pollForDefaultChanges(
      onChange,
      controller.signal
    );
    onChange.resetHistory();
    await timers.tick();
    ok(onChange.notCalled, "A failed read leaves the setting's result alone");
    ok(timers.timer.calledTwice, "A failed check does not stop polling");
    check.resolves(true);
    await timers.tick();
    ok(
      onChange.calledOnceWith(true),
      "A later successful read updates the setting"
    );
  } finally {
    controller.abort();
    sandbox.restore();
  }
});
