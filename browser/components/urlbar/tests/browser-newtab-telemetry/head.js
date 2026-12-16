/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Globals of a `NewtabSearchbarTestUtils.spawn` task. The eslint rule that
// declares the sandbox's own globals only fires on a literal
// `SpecialPowers.spawn` call.
/* global NewtabSearchbarContentTestUtils, ContentTaskUtils */

Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/urlbar/tests/browser/head-common.js",
  this
);

ChromeUtils.defineLazyGetter(this, "NewtabSearchbarTestUtils", () => {
  const { NewtabSearchbarTestUtils: module } = ChromeUtils.importESModule(
    "resource://testing-common/NewtabSearchbarTestUtils.sys.mjs"
  );
  module.init(this, window);
  return module;
});

const SKIP_PRIVATE_NEWTAB = [false];

let privateWin;
add_setup(async () => {
  // The bookmarks toolbar messes with the window size,
  // causing the search mode switcher popup to close.
  await SpecialPowers.pushPrefEnv({
    set: [["browser.toolbars.bookmarks.visibility", "never"]],
  });
  privateWin = await BrowserTestUtils.openNewBrowserWindow({ private: true });
});

registerCleanupFunction(async () => {
  await NewtabSearchbarTestUtils.formHistory.clear();
  await BrowserTestUtils.closeWindow(privateWin);
});

/**
 * Adds a task that runs against about:newtab and about:privatebrowsing, with
 * the telemetry, history and form history recorded so far cleared and the tab
 * closed afterwards. The task takes the browser the page is in, and seeds the
 * profile itself, after the page is open and before it queries.
 *
 * @param {(browser: MozBrowser, privateMode: boolean) => Promise<void>} taskFn
 *   The task.
 * @param {boolean[]} [modes]
 *   The values of `privateMode` to run the task with.
 */
function add_telemetry_task(taskFn, modes = [false, true]) {
  for (let privateMode of modes) {
    let func = async () => {
      TelemetryTestUtils.getAndClearKeyedHistogram("SEARCH_COUNTS");
      await Services.fog.testFlushAllChildren();
      Services.fog.testResetFOG();
      await PlacesUtils.history.clear();
      await NewtabSearchbarTestUtils.formHistory.clear();

      let tab = privateMode
        ? await NewtabSearchbarTestUtils.openPrivateBrowsingPage(privateWin)
        : // Opens in the window passed to init().
          await NewtabSearchbarTestUtils.openNewTabPage();
      try {
        await taskFn(tab.linkedBrowser, privateMode);
      } finally {
        // A task closing the tab itself is what it set out to test.
        if (tab.isConnected) {
          BrowserTestUtils.removeTab(tab);
        }
      }
    };
    let name = privateMode ? taskFn.name + "_private" : taskFn.name;
    Object.defineProperty(func, "name", { value: name });
    add_task(func);
  }
}

function getSapName(privateMode) {
  return privateMode ? "private_newtab_searchbar" : "newtab_searchbar";
}

/**
 * Starts a session in the bar and waits for its results.
 *
 * @param {MozBrowser} browser
 *   The browser the page is in.
 * @param {string} [value]
 *   The string to search for.
 */
function doSearch(browser, value = "x") {
  return NewtabSearchbarTestUtils.promiseAutocompleteResultPopup({
    browser,
    value,
  });
}

/**
 * Picks the selected result with the keyboard and waits for the load it starts.
 *
 * @param {MozBrowser} browser
 *   The browser the page is in.
 */
async function doEnter(browser) {
  let loaded = BrowserTestUtils.browserLoaded(browser);
  await BrowserTestUtils.synthesizeKey("KEY_Enter", {}, browser);
  await loaded;
}

/**
 * Opens the selected result in a new tab using the keyboard and waits for it
 * to load.
 *
 * @param {MozBrowser} browser
 *   The browser the page is in.
 * @returns {Promise<MozTabbrowserTab>}
 *   The first tab that opened after selecting the result.
 */
async function doAltEnter(browser) {
  let newTabPromise = BrowserTestUtils.waitForNewTab(
    browser.documentGlobal.gBrowser,
    undefined,
    true
  );
  await BrowserTestUtils.synthesizeKey("KEY_Enter", { altKey: true }, browser);
  return newTabPromise;
}

/**
 * Waits for the newtab visit id of the page a browser is showing.
 *
 * @param {MozBrowser} browser
 *   The browser showing the newtab page.
 * @returns {Promise<string|null>}
 *   The newtab visit id or null for about:privatebrowsing.
 */
async function promiseVisitId(browser) {
  if (browser.currentURI.spec == "about:privatebrowsing") {
    return null;
  }
  return TestUtils.waitForCondition(
    () => AboutNewTab.getVisitId(browser),
    "Waiting for the page's newtab visit id"
  );
}
