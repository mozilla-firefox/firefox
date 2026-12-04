/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

function createCmdLine(tag, action, state) {
  return Cu.createCommandLine(
    [
      "--notification-windowsTag",
      tag,
      "--notification-windowsAction",
      JSON.stringify(action),
    ],
    null,
    state
  );
}

function runCmdLine(cmdLine) {
  let cmdLineHandler = Cc["@mozilla.org/browser/final-clh;1"].getService(
    Ci.nsICommandLineHandler
  );
  cmdLineHandler.handle(cmdLine);
}

function simulateNotificationClickWithExistingWindow(action) {
  let cmdLine = createCmdLine(
    "dummyTag",
    action,
    Ci.nsICommandLine.STATE_REMOTE_AUTO
  );
  runCmdLine(cmdLine);
}

function simulateNotificationClickWithNewWindow(action) {
  let cmdLine = createCmdLine(
    "dummyTag",
    action,
    Ci.nsICommandLine.STATE_INITIAL_LAUNCH
  );
  runCmdLine(cmdLine);
}

function assertClickTelemetry(action, appState) {
  let clicked = Glean.webNotification.clicked.testGetValue();
  is(clicked?.length, 1, "One click should be recorded.");
  is(clicked[0].extra.action, action, "The action should be recorded.");
  is(
    clicked[0].extra.app_state_before_click,
    appState,
    "The application state should be recorded."
  );
}

add_task(async function test_basic() {
  Services.fog.testResetFOG();

  let newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    "https://example.com/"
  );

  simulateNotificationClickWithExistingWindow({
    action: "",
    origin: "https://example.com",
  });

  let newTab = await newTabPromise;
  ok(newTab, "New tab should be opened.");
  BrowserTestUtils.removeTab(newTab);

  assertClickTelemetry("body", "unknown");
});

add_task(async function test_action_button() {
  Services.fog.testResetFOG();

  let newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    "https://example.com/"
  );

  simulateNotificationClickWithExistingWindow({
    action: "foo",
    origin: "https://example.com",
  });

  let newTab = await newTabPromise;
  ok(newTab, "New tab should be opened.");
  BrowserTestUtils.removeTab(newTab);

  assertClickTelemetry("action-button", "unknown");
});

add_task(async function test_site_action_named_snooze() {
  Services.fog.testResetFOG();

  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );
  Services.perms.addFromPrincipal(
    principal,
    "desktop-notification",
    Services.perms.ALLOW_ACTION
  );
  registerCleanupFunction(() =>
    Services.perms.removeFromPrincipal(principal, "desktop-notification")
  );

  let newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    "https://example.com/"
  );

  simulateNotificationClickWithExistingWindow({
    action: "snooze",
    origin: "https://example.com",
  });

  let newTab = await newTabPromise;
  ok(newTab, "The site tab should be opened.");
  BrowserTestUtils.removeTab(newTab);

  is(
    Services.perms.testPermissionFromPrincipal(
      principal,
      "desktop-notification"
    ),
    Services.perms.ALLOW_ACTION,
    "The notification permission should not change."
  );

  assertClickTelemetry("action-button", "unknown");
});

add_task(async function test_site_action_named_disable_when_closed() {
  Services.fog.testResetFOG();

  let stub = await stubHelperStopAndEnable();

  let newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    "https://example.com/"
  );

  simulateNotificationClickWithExistingWindow({
    action: "disableWhenClosed",
    origin: "https://example.com",
  });

  let newTab = await newTabPromise;
  ok(newTab, "The site tab should be opened.");
  BrowserTestUtils.removeTab(newTab);

  ok(Services.prefs.getBoolPref(ENABLED_PREF), "The pref should stay on.");
  ok(!stub.called, "The helper should not be stopped.");

  assertClickTelemetry("action-button", "unknown");

  stub.restore();
  await SpecialPowers.popPrefEnv();
});

// launchUrl was used pre-140, we can remove it when we are confident enough
// that there's no old notification with launchUrl lying around anymore
add_task(async function test_legacy_launchUrl() {
  let newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    "https://example.com/"
  );

  simulateNotificationClickWithExistingWindow({
    action: "",
    launchUrl: "https://example.com",
  });

  let newTab = await newTabPromise;
  ok(newTab, "New tab should be opened.");
  BrowserTestUtils.removeTab(newTab);
});

add_task(async function test_invalid_origin_with_path() {
  let newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    "https://example.com/"
  );

  simulateNotificationClickWithExistingWindow({
    action: "",
    origin: "https://example.com/example/",
  });

  let newTab = await newTabPromise;
  ok(newTab, "New tab should be opened.");
  BrowserTestUtils.removeTab(newTab);
});

add_task(async function test_user_context() {
  let newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    "https://example.com/"
  );

  simulateNotificationClickWithExistingWindow({
    action: "",
    origin: "https://example.com^userContextId=1",
  });

  let newTab = await newTabPromise;
  registerCleanupFunction(() => BrowserTestUtils.removeTab(newTab));
  ok(newTab, "New tab should be opened.");

  is(newTab.userContextId, 1, "The correct user context ID is used.");
});

add_task(async function test_basic_initial_load() {
  Services.fog.testResetFOG();

  let controller = new AbortController();
  let { signal } = controller;

  BrowserTestUtils.concealWindow(window, { signal });

  // (Cannot use "url" here because the first tab will be a new tab page)
  let newWinPromise = BrowserTestUtils.waitForNewWindow();

  // This will open a new browser window and then a tab
  simulateNotificationClickWithNewWindow({
    action: "",
    origin: "https://example.com",
  });

  let newWin = await newWinPromise;
  ok(newWin, "New window should be opened.");

  // In case the tab is already opened...
  let newTab = newWin.gBrowser.tabs.find(
    tab => tab.linkedBrowser.currentURI.spec === "https://example.com/"
  );

  // If not let's wait for one
  if (!newTab) {
    newTab = await BrowserTestUtils.waitForLocationChange(
      newWin.gBrowser,
      "https://example.com/"
    );
  }

  ok(newTab, "New tab should be opened.");
  BrowserTestUtils.closeWindow(newWin);

  controller.abort();

  assertClickTelemetry("body", "closed");
});

const SETTINGS_URL = "about:preferences#permissionsData";

function findTab(win, url) {
  return win.gBrowser.tabs.find(
    tab => tab.linkedBrowser.currentURI.spec === url
  );
}

add_task(async function test_settings() {
  Services.fog.testResetFOG();

  let tabCount = gBrowser.tabs.length;
  let settingsTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    SETTINGS_URL
  );

  simulateNotificationClickWithExistingWindow({
    menuAction: "settings",
    origin: "https://example.com",
  });

  let settingsTab = await settingsTabPromise;
  ok(settingsTab, "Settings tab should be opened.");
  is(gBrowser.tabs.length, tabCount + 1, "Only the settings tab should open.");
  BrowserTestUtils.removeTab(settingsTab);

  assertClickTelemetry("settings", "unknown");
});

add_task(async function test_disable() {
  Services.fog.testResetFOG();

  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );
  Services.perms.addFromPrincipal(
    principal,
    "desktop-notification",
    Services.perms.ALLOW_ACTION
  );
  registerCleanupFunction(() =>
    Services.perms.removeFromPrincipal(principal, "desktop-notification")
  );

  let tabCount = gBrowser.tabs.length;
  let settingsTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    SETTINGS_URL
  );

  simulateNotificationClickWithExistingWindow({
    menuAction: "snooze",
    origin: "https://example.com",
  });

  let settingsTab = await settingsTabPromise;
  ok(settingsTab, "Settings tab should be opened.");
  is(gBrowser.tabs.length, tabCount + 1, "Only the settings tab should open.");
  BrowserTestUtils.removeTab(settingsTab);

  is(
    Services.perms.testPermissionFromPrincipal(
      principal,
      "desktop-notification"
    ),
    Services.perms.UNKNOWN_ACTION,
    "The notification permission should be removed."
  );

  assertClickTelemetry("disable", "unknown");
});

add_task(async function test_settings_initial_load() {
  Services.fog.testResetFOG();

  let controller = new AbortController();
  let { signal } = controller;

  BrowserTestUtils.concealWindow(window, { signal });

  let newWinPromise = BrowserTestUtils.waitForNewWindow();

  simulateNotificationClickWithNewWindow({
    menuAction: "settings",
    origin: "https://example.com",
  });

  let newWin = await newWinPromise;
  ok(newWin, "New window should be opened.");

  await TestUtils.waitForCondition(
    () => findTab(newWin, SETTINGS_URL),
    "Settings page should be opened in the new window."
  );
  ok(!findTab(newWin, "https://example.com/"), "No site tab should open.");
  await BrowserTestUtils.closeWindow(newWin);

  controller.abort();

  assertClickTelemetry("settings", "closed");
});

const ENABLED_PREF = "app.backgroundNotifications.helper.enabled";

async function stubHelperStopAndEnable() {
  let { PushNotificationHelper } = ChromeUtils.importESModule(
    "resource://gre/modules/PushNotificationHelper.sys.mjs"
  );
  let { sinon } = ChromeUtils.importESModule(
    "resource://testing-common/Sinon.sys.mjs"
  );
  let stub = sinon.stub(PushNotificationHelper, "stop");
  registerCleanupFunction(() => stub.restore());
  await SpecialPowers.pushPrefEnv({ set: [[ENABLED_PREF, true]] });
  // Turning the pref on can stop the helper when an earlier run already set
  // up the pref observer, so only count calls made after this point
  stub.resetHistory();
  return stub;
}

add_task(async function test_disable_when_closed() {
  Services.fog.testResetFOG();

  let stub = await stubHelperStopAndEnable();

  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );
  Services.perms.addFromPrincipal(
    principal,
    "desktop-notification",
    Services.perms.ALLOW_ACTION
  );
  registerCleanupFunction(() =>
    Services.perms.removeFromPrincipal(principal, "desktop-notification")
  );

  let tabCount = gBrowser.tabs.length;
  let settingsTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    SETTINGS_URL
  );

  simulateNotificationClickWithExistingWindow({
    menuAction: "disableWhenClosed",
    origin: "https://example.com",
  });

  let settingsTab = await settingsTabPromise;
  ok(settingsTab, "Settings tab should be opened.");
  is(gBrowser.tabs.length, tabCount + 1, "Only the settings tab should open.");
  BrowserTestUtils.removeTab(settingsTab);

  ok(
    !Services.prefs.getBoolPref(ENABLED_PREF),
    "The pref should be turned off."
  );
  is(
    Services.perms.testPermissionFromPrincipal(
      principal,
      "desktop-notification"
    ),
    Services.perms.ALLOW_ACTION,
    "The notification permission should not change."
  );

  assertClickTelemetry("disable-when-closed", "unknown");

  stub.restore();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_disable_when_closed_initial_load() {
  Services.fog.testResetFOG();

  let stub = await stubHelperStopAndEnable();

  let controller = new AbortController();
  let { signal } = controller;

  BrowserTestUtils.concealWindow(window, { signal });

  let newWinPromise = BrowserTestUtils.waitForNewWindow();

  simulateNotificationClickWithNewWindow({
    menuAction: "disableWhenClosed",
    origin: "https://example.com",
  });

  let newWin = await newWinPromise;
  ok(newWin, "New window should be opened.");

  await TestUtils.waitForCondition(
    () => findTab(newWin, SETTINGS_URL),
    "Settings page should be opened in the new window."
  );
  ok(!findTab(newWin, "https://example.com/"), "No site tab should open.");
  ok(
    !Services.prefs.getBoolPref(ENABLED_PREF),
    "The pref should be turned off."
  );
  await BrowserTestUtils.closeWindow(newWin);

  controller.abort();

  assertClickTelemetry("disable-when-closed", "closed");

  stub.restore();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_disable_initial_load() {
  Services.fog.testResetFOG();

  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );
  Services.perms.addFromPrincipal(
    principal,
    "desktop-notification",
    Services.perms.ALLOW_ACTION
  );
  registerCleanupFunction(() =>
    Services.perms.removeFromPrincipal(principal, "desktop-notification")
  );

  let controller = new AbortController();
  let { signal } = controller;

  BrowserTestUtils.concealWindow(window, { signal });

  let newWinPromise = BrowserTestUtils.waitForNewWindow();

  simulateNotificationClickWithNewWindow({
    menuAction: "snooze",
    origin: "https://example.com",
  });

  let newWin = await newWinPromise;
  ok(newWin, "New window should be opened.");

  await TestUtils.waitForCondition(
    () => findTab(newWin, SETTINGS_URL),
    "Settings page should be opened in the new window."
  );
  ok(!findTab(newWin, "https://example.com/"), "No site tab should open.");
  await BrowserTestUtils.closeWindow(newWin);

  controller.abort();

  is(
    Services.perms.testPermissionFromPrincipal(
      principal,
      "desktop-notification"
    ),
    Services.perms.UNKNOWN_ACTION,
    "The notification permission should be removed."
  );

  assertClickTelemetry("disable", "closed");
});
