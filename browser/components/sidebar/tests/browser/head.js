/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);
ChromeUtils.defineLazyGetter(this, "SidebarTestUtils", () => {
  const { SidebarTestUtils: utils } = ChromeUtils.importESModule(
    "resource://testing-common/SidebarTestUtils.sys.mjs"
  );
  utils.init(this);
  return utils;
});
ChromeUtils.defineLazyGetter(this, "BookmarksSidebarTestUtils", () => {
  const { BookmarksSidebarTestUtils: utils } = ChromeUtils.importESModule(
    "resource://testing-common/BookmarksSidebarTestUtils.sys.mjs"
  );
  return utils;
});

const imageBuffer = imageBufferFromDataURI(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg=="
);

function imageBufferFromDataURI(encodedImageData) {
  const decodedImageData = atob(encodedImageData);
  return Uint8Array.from(decodedImageData, byte => byte.charCodeAt(0)).buffer;
}

const SIDEBAR_VISIBILITY_PREF = "sidebar.visibility";
const POSITION_SETTING_PREF = "sidebar.position_start";
const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const HOVER_PREVIEW_PREF = "sidebar.openTabsPanel.hoverPreview.enabled";
const BOOKMARKS_TEST_URL = "https://example.com/";
const kPrefCustomizationState = "browser.uiCustomization.state";
const kPrefCustomizationHorizontalTabstrip =
  "browser.uiCustomization.horizontalTabstrip";
const kPrefCustomizationNavBarWhenVerticalTabs =
  "browser.uiCustomization.navBarWhenVerticalTabs";

const MODIFIED_PREFS = Object.freeze([
  kPrefCustomizationState,
  kPrefCustomizationHorizontalTabstrip,
  kPrefCustomizationNavBarWhenVerticalTabs,
  "sidebar.new-sidebar.has-used",
  "browser.engagement.home-button.has-removed",
  "browser.engagement.home-button.has-removed",
  "browser.engagement.sidebar-button.has-used",
  "browser.toolbarbuttons.introduced.sidebar-button",
  "sidebar.verticalTabs.dragToPinPromo.dismissed",
]);

function clearModifiedPrefs() {
  for (const pref of MODIFIED_PREFS) {
    Services.prefs.clearUserPref(pref);
  }
}

// Ensure we clear any previous pref values
clearModifiedPrefs();

/* global browser */
const extData = {
  manifest: {
    sidebar_action: {
      default_icon: {
        16: "icon.png",
        32: "icon@2x.png",
      },
      default_panel: "default.html",
      default_title: "Default Title",
    },
  },
  useAddonManager: "temporary",

  files: {
    "default.html": `
          <!DOCTYPE html>
          <html>
          <head><meta charset="utf-8"/>
          <script src="sidebar.js"></script>
          </head>
          <body>
          A Test Sidebar
          </body></html>
        `,
    "sidebar.js": function () {
      window.onload = () => {
        browser.test.sendMessage("sidebar");
      };
    },
    "1.html": `
          <!DOCTYPE html>
          <html>
          <head><meta charset="utf-8"/></head>
          <body>
          A Test Sidebar
          </body></html>
        `,
    "icon.png": imageBuffer,
    "icon@2x.png": imageBuffer,
    "updated-icon.png": imageBuffer,
  },

  background() {
    browser.test.onMessage.addListener(async ({ msg, data }) => {
      switch (msg) {
        case "set-icon":
          await browser.sidebarAction.setIcon({ path: data });
          break;
        case "set-panel":
          await browser.sidebarAction.setPanel({ panel: data });
          break;
        case "set-title":
          await browser.sidebarAction.setTitle({ title: data });
          break;
        case "reload-extension":
          browser.runtime.reload();
          break;
      }
      browser.test.sendMessage("done");
    });
  },
};

// Ensure each test leaves the sidebar in its initial state when it completes
SidebarTestUtils.restoreStateAtCleanup(window);

registerCleanupFunction(async () => {
  // Reset the Glean events after each test.
  Services.fog.testResetFOG();
  clearModifiedPrefs();
});

function waitForBrowserWindowActive(win) {
  // eslint-disable-next-line consistent-return
  return new Promise(resolve => {
    if (Services.focus.activeWindow == win) {
      resolve();
    } else {
      return BrowserTestUtils.waitForEvent(win, "activate");
    }
  });
}

async function openAndWaitForContextMenu(popup, button, onShown) {
  const menuShownPromise = BrowserTestUtils.waitForPopupEvent(popup, "shown");
  button.scrollIntoView();

  const eventDetails = { type: "contextmenu", button: 2 };
  EventUtils.synthesizeMouseAtCenter(
    button,
    eventDetails,
    // eslint-disable-next-line mozilla/use-documentGlobal
    button.ownerDocument.defaultView
  );
  await menuShownPromise;
  if (onShown) {
    await onShown();
  }
  return popup;
}

/**
 * Right-click a sidebar element to open the current sidebar context menu, then
 * activate a menu item (or run a custom callback). Resolves once the command
 * has fired and the menu has fully closed.
 *
 * @param {Element} triggerEl
 *   The element to right-click.
 * @param {string} menuItemId
 *   The id of the `<menuitem>` to activate. Ignored if `callback` is provided.
 * @param {(contextMenu: Element) => any} [callback]
 *   Custom handler invoked to dispatch a command once the context menu is
 *   shown. Receives the context menu popup element.
 */
async function activateContextMenuItem(triggerEl, menuItemId, callback) {
  const contextMenu = SidebarController.currentContextMenu;
  const promiseHidden = BrowserTestUtils.waitForPopupEvent(
    contextMenu,
    "hidden"
  );
  await openAndWaitForContextMenu(contextMenu, triggerEl, async () => {
    const promiseCommand = BrowserTestUtils.waitForEvent(
      contextMenu,
      "command"
    );
    if (callback) {
      await callback(contextMenu);
    } else {
      contextMenu.activateItem(document.getElementById(menuItemId));
    }
    await promiseCommand;
  });
  await promiseHidden;
}

/**
 * Activate an "Open in New Tab" context menu item with
 * browser.tabs.loadInBackground set to true and then false, checking that the
 * new tab opens in the background and foreground respectively.
 *
 * @param {Element} triggerEl
 *   The element to right-click.
 * @param {string} menuItemId
 *   The id of the "Open in New Tab" `<menuitem>`.
 * @param {string} url
 *   The URL expected to load in the new tab.
 */
async function assertOpenInNewTabRespectsLoadInBackground(
  triggerEl,
  menuItemId,
  url
) {
  const selectedTabAtStart = gBrowser.selectedTab;
  for (const loadInBackground of [true, false]) {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.tabs.loadInBackground", loadInBackground]],
    });
    const promiseNewTab = BrowserTestUtils.waitForNewTab(gBrowser, url, true);
    await activateContextMenuItem(triggerEl, menuItemId);
    const newTab = await promiseNewTab;
    Assert.equal(
      gBrowser.selectedTab,
      loadInBackground ? selectedTabAtStart : newTab,
      `With loadInBackground=${loadInBackground}, the new tab opens in the ${
        loadInBackground ? "background" : "foreground"
      }.`
    );
    if (gBrowser.selectedTab != selectedTabAtStart) {
      await BrowserTestUtils.switchTab(gBrowser, selectedTabAtStart);
    }
    BrowserTestUtils.removeTab(newTab);
    await SpecialPowers.popPrefEnv();
  }
}

function isActiveElement(el) {
  return el.getRootNode().activeElement == el;
}

/**
 * Wait until Style and Layout information have been calculated and the paint
 * has occurred.
 *
 * @see https://firefox-source-docs.mozilla.org/performance/bestpractices.html
 */
async function waitForRepaint() {
  await SidebarController.waitUntilStable();
  return new Promise(resolve =>
    requestAnimationFrame(() => {
      Services.tm.dispatchToMainThread(resolve);
    })
  );
}

/**
 * Asserts the tooltip of a sidebar row once Fluent has translated it, so that
 * a localized title would have replaced the expected one.
 *
 * @param {SidebarTabRow} row
 * @param {string} expected
 * @param {string} message
 */
async function assertRowTooltip(row, expected, message) {
  await row.updateComplete;
  await row.ownerDocument.l10n.translateFragment(row.mainEl);
  Assert.ok(
    !row.mainEl.hasAttribute("data-l10n-id"),
    "Row link has no Fluent ID that could override its tooltip."
  );
  Assert.equal(row.mainEl.title, expected, message);
}

function cleanUpExtraTabs() {
  while (window.gBrowser.tabs.length > 1) {
    BrowserTestUtils.removeTab(window.gBrowser.tabs.at(-1));
  }
}

async function showHistorySidebar(
  win = window,
  { waitForPendingHistory = true } = {}
) {
  await win.SidebarController.promiseInitialized;
  if (win.SidebarController.currentID !== "viewHistorySidebar") {
    await SidebarTestUtils.showPanel(win, "viewHistorySidebar");
  }
  const { contentDocument, contentWindow } = win.SidebarController.browser;
  const component = contentDocument.querySelector("sidebar-history");
  if (waitForPendingHistory) {
    await TestUtils.waitForCondition(
      () => !component.controller.isHistoryPending
    );
  }
  await component.updateComplete;
  return { component, contentWindow };
}

/**
 * Insert visits for history testing.
 *
 * @returns {{ URLs: string[]; dates: Date[]; }}
 */
async function populateHistory() {
  const URLs = [
    "http://mochi.test:8888/browser/",
    "https://www.example.com/",
    "https://example.net/",
    "https://example.org/",
  ];

  const today = new Date();
  const yesterday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - 1
  );
  // Get date for the second-last day of the previous month.
  // (Do not use the last day, since that could be the same as yesterday's date.)
  const lastMonth = new Date(today.getFullYear(), today.getMonth(), -2);

  const dates = [today, yesterday, lastMonth];
  await PlacesUtils.history.clear();
  const pageInfos = URLs.flatMap((url, i) =>
    dates.map(date => ({
      url,
      title: `Example Domain ${i}`,
      visits: [{ date }],
    }))
  );
  await PlacesUtils.history.insertMany(pageInfos);
  return { URLs, dates };
}

async function addBookmark({
  url = BOOKMARKS_TEST_URL,
  title = "Test Bookmark",
  parentGuid,
} = {}) {
  return PlacesUtils.bookmarks.insert({
    url,
    title,
    parentGuid: parentGuid ?? PlacesUtils.bookmarks.toolbarGuid,
  });
}

async function addFolder(title = "Test Folder", parentGuid) {
  return PlacesUtils.bookmarks.insert({
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title,
    parentGuid: parentGuid ?? PlacesUtils.bookmarks.toolbarGuid,
  });
}

/**
 * Opens a bookmark's ancestor folders and returns its containing list.
 *
 * @param {SidebarBookmarkList} tabList - The sidebar's root bookmark list.
 * @param {string} parentGuid - The GUID of the containing Places folder.
 * @returns {SidebarBookmarkList} The list containing the requested bookmark or folder.
 */
async function getBookmarkList(tabList, parentGuid) {
  const path = [];
  while (parentGuid !== PlacesUtils.bookmarks.rootGuid) {
    path.unshift(parentGuid);
    parentGuid = (await PlacesUtils.bookmarks.fetch(parentGuid)).parentGuid;
  }

  let list = tabList;
  for (const guid of path) {
    const folder = await BookmarksSidebarTestUtils.findBookmarkItemByGuid(
      list,
      "folderEls",
      guid
    );
    await BookmarksSidebarTestUtils.openFolder(folder);
    list = folder.querySelector("sidebar-bookmark-list");
  }
  return list;
}

/**
 * Finds a bookmark row, expanding its ancestor folders as needed.
 *
 * @param {SidebarBookmarkList} tabList - The sidebar's root bookmark list.
 * @param {object} bookmark - The bookmark returned by Places insertion.
 * @returns {SidebarBookmarkRow} The matching rendered bookmark row.
 */
async function getBookmarkRow(tabList, bookmark) {
  const list = await getBookmarkList(tabList, bookmark.parentGuid);
  return BookmarksSidebarTestUtils.findBookmarkItemByGuid(
    list,
    "rowEls",
    bookmark.guid
  );
}

/**
 * Finds a bookmark folder, expanding its ancestor folders as needed.
 *
 * @param {SidebarBookmarkList} tabList - The sidebar's root bookmark list.
 * @param {object} folder - The folder returned by Places insertion.
 * @returns {HTMLDetailsElement} The matching rendered folder.
 */
async function getBookmarkFolder(tabList, folder) {
  const list = await getBookmarkList(tabList, folder.parentGuid);
  return BookmarksSidebarTestUtils.findBookmarkItemByGuid(
    list,
    "folderEls",
    folder.guid
  );
}

async function expandToolbarFolder(tabList) {
  await BrowserTestUtils.waitForMutationCondition(
    tabList.shadowRoot,
    { childList: true, subtree: true },
    () => tabList.folderEls[0]
  );
  const toolbarFolder = [...tabList.folderEls].find(
    ({ guid }) => guid === PlacesUtils.bookmarks.toolbarGuid
  );
  Assert.ok(toolbarFolder, "Toolbar folder is rendered.");
  if (!toolbarFolder.open) {
    toolbarFolder.querySelector("summary").click();
    await BrowserTestUtils.waitForMutationCondition(
      toolbarFolder,
      { attributes: true },
      () => toolbarFolder.open
    );
  }
  return toolbarFolder.querySelector("sidebar-bookmark-list");
}

/**
 * Synthesize a key press and wait for an element to be focused.
 *
 * @param {Element} element
 * @param {string} keyCode
 * @param {ChromeWindow} contentWindow
 */
async function focusWithKeyboard(element, keyCode, contentWindow) {
  await SimpleTest.promiseFocus(contentWindow);
  const focused = BrowserTestUtils.waitForEvent(
    element,
    "focus",
    contentWindow
  );
  EventUtils.synthesizeKey(keyCode, {}, contentWindow);
  await focused;
}

async function waitForElementHidden(elem, hidden = true) {
  info(`waitForElementHidden, expected: ${hidden}, current: ${elem.hidden}`);
  await BrowserTestUtils.waitForMutationCondition(
    elem,
    { attributes: true, attributeFilter: ["hidden"] },
    () => elem.hidden === hidden,
    { msg: `Element hidden should be ${hidden}` }
  );
}

/**
 * Perform a task function and wait for a specific URL to load.
 *
 * @param {Function} pageLoadTask
 * @param {string} expectedUrl
 */
async function waitForPageLoadTask(pageLoadTask, expectedUrl) {
  const promiseTabOpen = BrowserTestUtils.waitForEvent(
    window.gBrowser.tabContainer,
    "TabOpen"
  );
  await pageLoadTask();
  await promiseTabOpen;
  await BrowserTestUtils.browserLoaded(window.gBrowser, false, expectedUrl);
  info(`Navigated to ${expectedUrl}.`);
}
