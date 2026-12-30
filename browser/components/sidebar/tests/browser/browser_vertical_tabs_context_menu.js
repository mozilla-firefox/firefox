/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PlacesTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PlacesTestUtils.sys.mjs"
);

const TEST_URL = "https://example.com/";
const OTHER_TEST_URL = "https://example.org/";
const BOOKMARK_DIALOG_URL =
  "chrome://browser/content/places/bookmarkProperties.xhtml";

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [
      [VERTICAL_TABS_PREF, true],
      ["browser.tabs.hoverPreview.enabled", false],
    ],
  });
  await SidebarTestUtils.waitForTabstripOrientation(window, "vertical");
});

registerCleanupFunction(async () => {
  cleanUpExtraTabs();
  await PlacesUtils.bookmarks.eraseEverything();
});

async function activateTabContextMenuItem(tab, menuItemId) {
  const contextMenu = document.getElementById("tabContextMenu");
  await openAndWaitForContextMenu(contextMenu, tab);
  const promiseHidden = BrowserTestUtils.waitForPopupEvent(
    contextMenu,
    "hidden"
  );
  contextMenu.activateItem(document.getElementById(menuItemId));
  await promiseHidden;
}

add_task(async function test_reopen_closed_tab() {
  const tabToClose = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_URL
  );
  const otherTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    OTHER_TEST_URL
  );
  const originalIndex = gBrowser.tabs.indexOf(tabToClose);

  info("Close a tab from its context menu.");
  const promiseClosed = BrowserTestUtils.waitForTabClosing(tabToClose);
  const promiseSessionUpdated =
    BrowserTestUtils.waitForSessionStoreUpdate(tabToClose);
  await activateTabContextMenuItem(tabToClose, "context_closeTab");
  await Promise.all([promiseClosed, promiseSessionUpdated]);

  info("Reopen it from the context menu of another tab.");
  const promiseRestored = BrowserTestUtils.waitForEvent(
    gBrowser.tabContainer,
    "SSTabRestored"
  );
  await activateTabContextMenuItem(otherTab, "context_undoCloseTab");
  const { target: reopenedTab } = await promiseRestored;

  Assert.equal(
    reopenedTab.linkedBrowser.currentURI.spec,
    TEST_URL,
    "The closed tab was reopened."
  );
  Assert.equal(
    gBrowser.tabs.indexOf(reopenedTab),
    originalIndex,
    "The tab was reopened in its original position."
  );

  cleanUpExtraTabs();
});

add_task(async function test_bookmark_tab() {
  const tabToBookmark = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_URL
  );
  await BrowserTestUtils.openNewForegroundTab(gBrowser, OTHER_TEST_URL);

  info("Bookmark a background tab from its context menu.");
  const promiseBookmarkAdded =
    PlacesTestUtils.waitForNotification("bookmark-added");
  const promiseDialog = BrowserTestUtils.promiseAlertDialog(
    null,
    BOOKMARK_DIALOG_URL,
    {
      isSubDialog: true,
      callback: async dialog => {
        await dialog.document.mozSubdialogReady;
        dialog.document.querySelector("dialog").getButton("accept").click();
      },
    }
  );
  await activateTabContextMenuItem(tabToBookmark, "context_bookmarkTab");
  await promiseDialog;
  const [{ url }] = await promiseBookmarkAdded;

  Assert.equal(url, TEST_URL, "The tab was bookmarked.");

  cleanUpExtraTabs();
});
