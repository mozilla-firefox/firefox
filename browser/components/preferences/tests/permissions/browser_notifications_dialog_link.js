/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PERMISSIONS_URL =
  "chrome://browser/content/preferences/dialogs/sitePermissions.xhtml";
const SECTION_PREF = "browser.preferences.notifications-section.enabled";

function getPermissionsDialogs(browser) {
  return (
    browser.contentWindow?.gSubDialog?._dialogs.filter(
      dialog =>
        dialog._frame.contentWindow?.location.toString() == PERMISSIONS_URL
    ) ?? []
  );
}

async function waitForPermissionsDialog(browser, permissionType) {
  let dialog;
  await TestUtils.waitForCondition(() => {
    dialog = getPermissionsDialogs(browser).find(
      d =>
        d._frame.contentWindow.gSitePermissionsManager?._type == permissionType
    );
    return dialog;
  }, `Waiting for the ${permissionType} site permissions dialog`);
  await dialog._frame.contentDocument.mozSubdialogReady;
  return dialog;
}

function getOpenDialogCount(browser) {
  return browser.contentWindow?.gSubDialog?._dialogs.length ?? 0;
}

add_task(async function test_hash_opens_dialog() {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:preferences#permissionsData-notifications"
  );
  await waitForPermissionsDialog(tab.linkedBrowser, "desktop-notification");
  is(
    tab.linkedBrowser.contentWindow.location.hash,
    "#permissionsData",
    "The hash no longer has the subcategory"
  );
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_openPreferences_opens_dialog() {
  await openPermissionsPane({ leaveOpen: true });
  let tab = gBrowser.selectedTab;
  is(getOpenDialogCount(tab.linkedBrowser), 0, "No dialog is open yet");

  openPreferences("panePermissionsData-notifications");
  await waitForPermissionsDialog(tab.linkedBrowser, "desktop-notification");
  is(gBrowser.selectedTab, tab, "The existing preferences tab was reused");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_open_dialog_is_replaced() {
  await openPermissionsPane({ leaveOpen: true });
  let tab = gBrowser.selectedTab;
  tab.linkedBrowser.contentWindow.gSubDialog.open(
    PERMISSIONS_URL,
    { features: "resizable=yes" },
    { permissionType: "geo" }
  );
  await waitForPermissionsDialog(tab.linkedBrowser, "geo");

  openPreferences("panePermissionsData-notifications");
  await waitForPermissionsDialog(tab.linkedBrowser, "desktop-notification");
  await TestUtils.waitForCondition(
    () => getOpenDialogCount(tab.linkedBrowser) == 1,
    "Waiting for the location dialog to close"
  );
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_plain_hash_opens_no_dialog() {
  let tab = await openPrefsTab("permissionsData");
  is(getOpenDialogCount(tab.linkedBrowser), 0, "No dialog is open");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_section_pref_goes_to_notifications_pane() {
  await SpecialPowers.pushPrefEnv({ set: [[SECTION_PREF, true]] });
  let tab = await openPrefsTab("permissionsData-notifications");
  let win = tab.linkedBrowser.contentWindow;
  await TestUtils.waitForCondition(
    () => win.location.hash == "#notifications",
    "Waiting for the notifications pane"
  );
  is(getOpenDialogCount(tab.linkedBrowser), 0, "No dialog is open");
  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

async function openPrefsFromPage(hash) {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "https://example.com/"
  );
  let initialized = BrowserTestUtils.waitForEvent(
    tab.linkedBrowser,
    "Initialized",
    true
  );
  BrowserTestUtils.startLoadingURIString(
    tab.linkedBrowser,
    "about:preferences#" + hash
  );
  await initialized;
  return tab;
}

async function goBackAndCheckPage(tab) {
  let win = tab.linkedBrowser.contentWindow;
  let loaded = BrowserTestUtils.waitForLocationChange(
    gBrowser,
    "https://example.com/"
  );
  win.history.back();
  await loaded;
  is(
    tab.linkedBrowser.currentURI.spec,
    "https://example.com/",
    "Back goes to the page before preferences"
  );
}

add_task(async function test_section_pref_hash_adds_no_extra_history_entry() {
  await SpecialPowers.pushPrefEnv({ set: [[SECTION_PREF, true]] });
  let tab = await openPrefsFromPage("permissionsData-notifications");
  let win = tab.linkedBrowser.contentWindow;
  await TestUtils.waitForCondition(
    () => win.location.hash == "#notifications",
    "Waiting for the notifications pane"
  );
  await goBackAndCheckPage(tab);
  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});
