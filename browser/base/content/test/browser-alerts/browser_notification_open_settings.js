"use strict";

var notificationURL =
  "https://example.org/browser/browser/base/content/test/browser-alerts/file_dom_notifications.html";
// BrowserGlue passes "panePermissionsData-notifications" to openPreferences
// when the notifications-open-settings observer fires. The page rewrites the
// hash to the pane and opens the notifications dialog.
var expectedURL = "about:preferences#permissionsData";
var dialogURL =
  "chrome://browser/content/preferences/dialogs/sitePermissions.xhtml";

add_task(async function test_settingsOpen_observer() {
  info(
    "Opening a dummy tab so openPreferences=>switchToTabHavingURI doesn't use the blank tab."
  );
  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: "about:robots",
    },
    async function dummyTabTask() {
      // Ensure preferences is loaded before removing the tab.
      let syncPaneLoadedPromise = TestUtils.topicObserved(
        "sync-pane-loaded",
        () => true
      );
      let tabPromise = BrowserTestUtils.waitForNewTab(gBrowser, expectedURL);
      let dialogPromise = BrowserTestUtils.promiseAlertDialogOpen(
        null,
        dialogURL,
        {
          isSubDialog: true,
        }
      );
      info("simulate a notifications-open-settings notification");
      let uri = NetUtil.newURI("https://example.com");
      let principal = Services.scriptSecurityManager.createContentPrincipal(
        uri,
        {}
      );
      Services.obs.notifyObservers(principal, "notifications-open-settings");
      let tab = await tabPromise;
      ok(tab, "The notification settings tab opened");
      await syncPaneLoadedPromise;
      let dialogWin = await dialogPromise;
      is(
        dialogWin.document.documentURI,
        dialogURL,
        "The notifications dialog opened"
      );
      BrowserTestUtils.removeTab(tab);
    }
  );
});

add_task(
  { skip_if: () => AppConstants.platform == "macosx" },
  async function test_settingsOpen_observer_no_window() {
    let { BrowserWindowTracker } = ChromeUtils.importESModule(
      "resource:///modules/BrowserWindowTracker.sys.mjs"
    );
    let { sinon } = ChromeUtils.importESModule(
      "resource://testing-common/Sinon.sys.mjs"
    );
    let sandbox = sinon.createSandbox();
    let stub = sandbox.stub(BrowserWindowTracker, "getTopWindow");
    stub.returns(null);

    try {
      let windowPromise = BrowserTestUtils.waitForNewWindow();
      let dialogPromise = BrowserTestUtils.promiseAlertDialogOpen(
        null,
        dialogURL,
        {
          isSubDialog: true,
        }
      );
      let principal =
        Services.scriptSecurityManager.createContentPrincipalFromOrigin(
          "https://example.com"
        );
      info(
        "simulate a notifications-open-settings notification with no window"
      );
      Services.obs.notifyObservers(principal, "notifications-open-settings");

      let win = await windowPromise;
      ok(win, "A window opened for the notification settings");
      await TestUtils.waitForCondition(
        () => win.gBrowser.selectedBrowser.currentURI.spec == expectedURL,
        "The new window shows the notification settings"
      );
      let dialogWin = await dialogPromise;
      is(
        dialogWin.document.documentURI,
        dialogURL,
        "The notifications dialog opened"
      );
      await BrowserTestUtils.closeWindow(win);
    } finally {
      sandbox.restore();
    }
  }
);

add_task(async function test_settingsOpen_button() {
  info("Adding notification permission");
  await addNotificationPermission(notificationURL);

  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: notificationURL,
    },
    async function tabTask(aBrowser) {
      info("Waiting for notification");
      await openNotification(aBrowser, "showNotification2");

      let alertWindow = Services.wm.getMostRecentWindow("alert:alert");
      if (!alertWindow) {
        ok(true, "Notifications don't use XUL windows on all platforms.");
        await closeNotification(aBrowser);
        return;
      }

      // Ensure preferences is loaded before removing the tab.
      let syncPaneLoadedPromise = TestUtils.topicObserved(
        "sync-pane-loaded",
        () => true
      );
      let closePromise = promiseWindowClosed(alertWindow);
      let tabPromise = BrowserTestUtils.waitForNewTab(gBrowser, expectedURL);
      let dialogPromise = BrowserTestUtils.promiseAlertDialogOpen(
        null,
        dialogURL,
        {
          isSubDialog: true,
        }
      );
      let openSettingsMenuItem = alertWindow.document.getElementById(
        "openSettingsMenuItem"
      );
      openSettingsMenuItem.click();

      info("Waiting for notification settings tab");
      let tab = await tabPromise;
      ok(tab, "The notification settings tab opened");

      await syncPaneLoadedPromise;
      let dialogWin = await dialogPromise;
      is(
        dialogWin.document.documentURI,
        dialogURL,
        "The notifications dialog opened"
      );
      await closePromise;
      BrowserTestUtils.removeTab(tab);
    }
  );
});

add_task(
  { skip_if: () => !AppConstants.MOZ_PUSH_NOTIFICATION_HELPER },
  async function test_disableWhenClosed_observer() {
    let { PushNotificationHelper } = ChromeUtils.importESModule(
      "resource://gre/modules/PushNotificationHelper.sys.mjs"
    );
    let { sinon } = ChromeUtils.importESModule(
      "resource://testing-common/Sinon.sys.mjs"
    );
    let stub = sinon.stub(PushNotificationHelper, "stop");
    registerCleanupFunction(() => stub.restore());
    await SpecialPowers.pushPrefEnv({
      set: [["app.backgroundNotifications.helper.enabled", true]],
    });

    await BrowserTestUtils.withNewTab(
      {
        gBrowser,
        url: "about:robots",
      },
      async function dummyTabTask() {
        let syncPaneLoadedPromise = TestUtils.topicObserved(
          "sync-pane-loaded",
          () => true
        );
        let tabPromise = BrowserTestUtils.waitForNewTab(gBrowser, expectedURL);
        let dialogPromise = BrowserTestUtils.promiseAlertDialogOpen(
          null,
          dialogURL,
          {
            isSubDialog: true,
          }
        );
        let principal =
          Services.scriptSecurityManager.createContentPrincipalFromOrigin(
            "https://example.com"
          );
        info("simulate a notifications-disable-when-closed notification");
        Services.obs.notifyObservers(
          principal,
          "notifications-disable-when-closed"
        );
        let tab = await tabPromise;
        ok(tab, "The notification settings tab opened");
        ok(
          !Services.prefs.getBoolPref(
            "app.backgroundNotifications.helper.enabled"
          ),
          "The pref was turned off"
        );
        await syncPaneLoadedPromise;
        let dialogWin = await dialogPromise;
        is(
          dialogWin.document.documentURI,
          dialogURL,
          "The notifications dialog opened"
        );
        BrowserTestUtils.removeTab(tab);
      }
    );

    stub.restore();
    await SpecialPowers.popPrefEnv();
  }
);
