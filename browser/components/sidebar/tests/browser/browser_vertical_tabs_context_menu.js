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

async function setSidebarPosition(positionStart) {
  await SpecialPowers.pushPrefEnv({
    set: [[POSITION_SETTING_PREF, positionStart]],
  });
  const { sidebarContainer } = SidebarController;
  await BrowserTestUtils.waitForMutationCondition(
    sidebarContainer,
    { attributes: true, attributeFilter: ["style"] },
    () => sidebarContainer.style.order === (positionStart ? "1" : "7")
  );
  await SidebarController.waitUntilStable();
}

async function pinAndUnpinFromContextMenu(tabs, pinItemId, unpinItemId) {
  const pinnedTabsContainer = document.getElementById("pinned-tabs-container");

  info("Pin from the tab context menu.");
  const promisePinned = Promise.all(
    tabs.map(tab => BrowserTestUtils.waitForEvent(tab, "TabPinned"))
  );
  await activateTabContextMenuItem(tabs[0], pinItemId);
  await promisePinned;
  for (const tab of tabs) {
    ok(tab.pinned, "The tab is pinned.");
    ok(pinnedTabsContainer.contains(tab), "The tab is with the pinned tabs.");
  }

  info("Unpin from the tab context menu.");
  const promiseUnpinned = Promise.all(
    tabs.map(tab => BrowserTestUtils.waitForEvent(tab, "TabUnpinned"))
  );
  await activateTabContextMenuItem(tabs[0], unpinItemId);
  await promiseUnpinned;
  for (const tab of tabs) {
    ok(!tab.pinned, "The tab is unpinned.");
    ok(!pinnedTabsContainer.contains(tab), "The tab left the pinned tabs.");
  }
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

add_task(async function test_close_tab_with_middle_click() {
  const tabToClose = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_URL
  );
  const otherTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    OTHER_TEST_URL
  );

  info("Middle-click a background tab.");
  const promiseClosed = BrowserTestUtils.waitForTabClosing(tabToClose);
  EventUtils.synthesizeMouseAtCenter(tabToClose, { button: 1 });
  await promiseClosed;

  ok(!gBrowser.openTabs.includes(tabToClose), "The clicked tab was closed.");
  ok(gBrowser.openTabs.includes(otherTab), "The other tab is still open.");
  Assert.equal(gBrowser.selectedTab, otherTab, "The other tab is selected.");

  cleanUpExtraTabs();
});

add_task(async function test_pin_unpin_with_expand_on_hover() {
  await SidebarController.toggleExpandOnHover(true);
  await SidebarController.waitUntilStable();
  ok(
    document.documentElement.hasAttribute("sidebar-expand-on-hover"),
    "Expand on hover is enabled."
  );
  const tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TEST_URL);

  for (const positionStart of [true, false]) {
    await setSidebarPosition(positionStart);
    await pinAndUnpinFromContextMenu(
      [tab],
      "context_pinTab",
      "context_unpinTab"
    );
    await SpecialPowers.popPrefEnv();
  }

  cleanUpExtraTabs();
  await SidebarController.toggleExpandOnHover(false);
  await SidebarController.waitUntilStable();
});

add_task(async function test_pin_unpin_selected_tabs_with_sidebar_at_end() {
  await setSidebarPosition(false);
  const tab1 = await BrowserTestUtils.openNewForegroundTab(gBrowser, TEST_URL);
  const tab2 = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    OTHER_TEST_URL
  );

  info("Select both tabs.");
  EventUtils.synthesizeMouseAtCenter(tab1, { accelKey: true });
  Assert.deepEqual(
    gBrowser.selectedTabs,
    [tab1, tab2],
    "Both tabs are selected."
  );

  await pinAndUnpinFromContextMenu(
    [tab1, tab2],
    "context_pinSelectedTabs",
    "context_unpinSelectedTabs"
  );

  gBrowser.clearMultiSelectedTabs();
  cleanUpExtraTabs();
  await SpecialPowers.popPrefEnv();
});
