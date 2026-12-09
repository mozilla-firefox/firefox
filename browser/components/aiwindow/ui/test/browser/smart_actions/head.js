/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const TOOLBAR_PREF = "browser.smartwindow.actionsToolbar.enabled";
const PROMPT_PREF = "browser.smartwindow.actionsToolbar.prompt";
const CONSENT_PREF = "browser.smartwindow.tos.consentTime";
const TOOLBAR_ID = "smart-actions-toolbar";
const PAGE_URL = "https://example.com/";
const OTHER_URL = "https://example.org/";
const STARTER = "What is this page about";
const STARTER_PURPOSE = "convo-starters-sidebar";

useFilePrefs([
  [TOOLBAR_PREF, true],
  ["browser.smartwindow.actionsToolbar.actionCount", 3],
  [CONSENT_PREF, 1],
  [PROMPT_PREF, ""],
  // The sidebar's own starter requests would share the mocked purpose.
  ["browser.smartwindow.sidebar.openByDefault", false],
]);

/**
 * Opens a Smart Window, closed after the file's tests.
 *
 * @returns {Promise<{win: ChromeWindow, tab: MozTabbrowserTab}>}
 */
async function openToolbarWindow() {
  const win = await withMockedEngines(async () => {
    const opened = await BrowserTestUtils.openNewBrowserWindow();
    AIWindow.toggleAIWindow(opened, true);
    return opened;
  });
  registerCleanupFunction(() => BrowserTestUtils.closeWindow(win));
  return { win, tab: win.gBrowser.selectedTab };
}

let pageCount = 0;

/**
 * @returns {string} A page the toolbar hasn't loaded actions for, so it
 *   requests them.
 */
function newPageUrl() {
  return `${PAGE_URL}?${++pageCount}`;
}

function isToolbarShown(win) {
  const toolbar = win.document.getElementById(TOOLBAR_ID);
  return !!toolbar && !toolbar.hidden;
}

/**
 * Answers the toolbar's starter request and waits for the starter button.
 *
 * @param {ChromeWindow} win
 * @param {MockEngineManager} mockEngine
 * @returns {Promise<{request: object, button: MozButton}>}
 */
async function respondWithStarter(win, mockEngine) {
  const { request, respond } = await mockEngine.captureRequest({
    purpose: STARTER_PURPOSE,
  });
  respond(STARTER);
  const button = await waitForToolbar(
    win,
    () => {
      const found = win.document.querySelector(`#${TOOLBAR_ID} moz-button`);
      return (
        isToolbarShown(win) &&
        found?.label === STARTER &&
        !found.disabled &&
        found
      );
    },
    "Waiting for the starter to render"
  );
  return { request, button };
}

/**
 * Waits for the toolbar's buttons or visibility to change until `condition`
 * holds. The toolbar must already be in the window.
 *
 * @param {ChromeWindow} win
 * @param {Function} condition
 * @param {string} msg - What the wait is for.
 * @returns {Promise<any>} The value `condition` returned.
 */
function waitForToolbar(win, condition, msg) {
  return BrowserTestUtils.waitForMutationCondition(
    win.document.getElementById(TOOLBAR_ID),
    {
      attributes: true,
      attributeFilter: ["hidden", "label", "disabled"],
      childList: true,
      subtree: true,
    },
    condition,
    { msg }
  );
}

function toolbarLabels(win) {
  return [...win.document.querySelectorAll(`#${TOOLBAR_ID} moz-button`)].map(
    button => button.label
  );
}

function loadInTab(tab, uriString) {
  return BrowserTestUtils.loadURIString({
    browser: tab.linkedBrowser,
    uriString,
  });
}
