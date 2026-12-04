/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PAGE_URI =
  "https://example.com/browser/dom/notification/test/browser/empty.html";
const SETTINGS_URL = "about:preferences#permissionsData";
const ENABLED_PREF = "app.backgroundNotifications.helper.enabled";

const { MockRegistrar } = ChromeUtils.importESModule(
  "resource://testing-common/MockRegistrar.sys.mjs"
);
const { PushNotificationHelper } = ChromeUtils.importESModule(
  "resource://gre/modules/PushNotificationHelper.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

let alertCallbacks = null;

let mockAlertsService = {
  showAlertWithCallbacks(alert, callbacks) {
    alertCallbacks = callbacks;
    callbacks.onAlertShow();
  },

  closeAlert() {},

  QueryInterface: ChromeUtils.generateQI(["nsIAlertsService"]),

  createInstance(aIID) {
    return this.QueryInterface(aIID);
  },
};

add_setup(async () => {
  let mockCid = MockRegistrar.register(
    "@mozilla.org/alerts-service;1",
    mockAlertsService
  );
  let stub = sinon.stub(PushNotificationHelper, "stop");
  registerCleanupFunction(() => {
    MockRegistrar.unregister(mockCid);
    stub.restore();
  });
  await SpecialPowers.pushPrefEnv({ set: [[ENABLED_PREF, true]] });
});

add_task(async function test_disable_when_closed_from_tracked_toast() {
  Services.fog.testResetFOG();

  await BrowserTestUtils.withNewTab(PAGE_URI, async browser => {
    await SpecialPowers.spawn(browser, [], async () => {
      await SpecialPowers.pushPermissions([
        {
          type: "desktop-notification",
          allow: SpecialPowers.Services.perms.ALLOW_ACTION,
          context: content.document,
        },
      ]);
      const notification = new content.Notification("foo");
      await new Promise((resolve, reject) => {
        notification.onshow = resolve;
        notification.onerror = () => reject(new Error("onerror"));
      });
    });

    ok(alertCallbacks, "The alerts service should get the callbacks.");

    let settingsTabPromise = BrowserTestUtils.waitForNewTab(
      gBrowser,
      SETTINGS_URL
    );
    alertCallbacks.onAlertDisableWhenClosed();
    let settingsTab = await settingsTabPromise;
    ok(settingsTab, "The settings tab should open.");
    BrowserTestUtils.removeTab(settingsTab);

    ok(
      !Services.prefs.getBoolPref(ENABLED_PREF),
      "The pref should be turned off."
    );

    let principal =
      Services.scriptSecurityManager.createContentPrincipalFromOrigin(
        "https://example.com"
      );
    is(
      Services.perms.testPermissionFromPrincipal(
        principal,
        "desktop-notification"
      ),
      Services.perms.ALLOW_ACTION,
      "The notification permission should not change."
    );

    let clicked = Glean.webNotification.clicked.testGetValue();
    is(clicked?.length, 1, "One click should be recorded.");
    is(
      clicked[0].extra.action,
      "disable-when-closed",
      "The action should be recorded."
    );
  });
});
