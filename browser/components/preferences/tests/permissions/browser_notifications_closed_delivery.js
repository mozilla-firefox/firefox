/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const AVAILABLE_PREF = "app.backgroundNotifications.helper.available";
const ENABLED_PREF = "app.backgroundNotifications.helper.enabled";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.preferences.notifications-section.enabled", true]],
  });

  let sinonModule = ChromeUtils.importESModule(
    "resource://testing-common/Sinon.sys.mjs"
  );
  let helperModule = ChromeUtils.importESModule(
    "resource://gre/modules/PushNotificationHelper.sys.mjs"
  );
  let sandbox = sinonModule.sinon.createSandbox();
  // Keep the real helper process from launching when both prefs are true.
  sandbox.stub(helperModule.PushNotificationHelper, "start");
  sandbox.stub(helperModule.PushNotificationHelper, "stop");

  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(AVAILABLE_PREF);
    Services.prefs.clearUserPref(ENABLED_PREF);
    sandbox.restore();
  });
});

add_task(async function test_closed_delivery_checkbox() {
  let tab = await openPrefsTab("notifications");
  let win = tab.linkedBrowser.contentWindow;
  let control = await settingControlRenders("closedBrowserNotifications", win);
  ok(control.hidden, "Hidden when unavailable");

  Services.prefs.setBoolPref(AVAILABLE_PREF, true);
  await TestUtils.waitForCondition(
    () => !control.hidden,
    "Shown when available"
  );

  let checkbox = control.controlEl;
  ok(!checkbox.checked, "Unchecked by default");
  synthesizeClick(checkbox);
  await TestUtils.waitForCondition(
    () => Services.prefs.getBoolPref(ENABLED_PREF, false),
    "Click turns the pref on"
  );

  Services.prefs.setBoolPref(ENABLED_PREF, false);
  await TestUtils.waitForCondition(
    () => !checkbox.checked,
    "Unchecks when the pref turns off"
  );

  Services.prefs.setBoolPref(AVAILABLE_PREF, false);
  await TestUtils.waitForCondition(
    () => control.hidden,
    "Hidden when no longer available"
  );

  BrowserTestUtils.removeTab(tab);
});
