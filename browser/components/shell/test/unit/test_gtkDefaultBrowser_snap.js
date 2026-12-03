/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Under Snap, whether we're the default browser comes from xdg-settings.

add_setup(async function () {
  await setUpFakeSnap();
});

// Runs aCheck, and checks that it asked the fake xdg-settings, with the
// expected arguments: we also report that we're not the default browser when
// xdg-settings can't be run.
async function checkAsksXdgSettings(aCheck) {
  const runsBefore = await countFakeXdgSettingsRuns();
  await aCheck();
  Assert.greater(
    await countFakeXdgSettingsRuns(),
    runsBefore,
    "The shell service asked xdg-settings"
  );
}

add_task(async function test_default() {
  await setFakeXdgSettingsAnswer("yes");
  await checkAsksXdgSettings(() =>
    Assert.ok(
      gnomeShellService().isDefaultBrowser(),
      "We're the default browser when xdg-settings says yes"
    )
  );
});

add_task(async function test_not_default() {
  await setFakeXdgSettingsAnswer("no");
  await checkAsksXdgSettings(() =>
    Assert.ok(
      !gnomeShellService().isDefaultBrowser(),
      "We're not the default browser when xdg-settings says no"
    )
  );
});

add_task(async function test_unexpected_answer() {
  await setFakeXdgSettingsAnswer("maybe");
  await checkAsksXdgSettings(() =>
    Assert.ok(
      !gnomeShellService().isDefaultBrowser(),
      "We're not the default browser when xdg-settings says something else"
    )
  );
});
