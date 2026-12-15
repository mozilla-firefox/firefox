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
const SUGGESTION = "What is this page about";

/**
 * @param {...string} labels
 * @returns {string} The model's answer suggesting chats with these labels.
 */
function chatActions(...labels) {
  return JSON.stringify({
    actions: labels.map(label => ({ type: "chat", label })),
  });
}

/**
 * @param {string} template
 * @returns {Array} The prompt override preference and value, for usePrefs.
 */
function customPrompt(template) {
  return [PROMPT_PREF, template];
}

useFilePrefs([
  [TOOLBAR_PREF, true],
  ["browser.smartwindow.actionsToolbar.actionCount", 3],
  [CONSENT_PREF, 1],
  // Short, so tests read only what they’re about.
  customPrompt("Suggest for {url}"),
  ["browser.smartwindow.sidebar.openByDefault", false],
]);

/**
 * Shares one Smart Window among the tests of the enclosing `describe`, opened
 * before the file's tests with its model requests mocked, and gives each test
 * a mock engine. The tests load pages in the window's first tab and open
 * others with `page.openTab`. After each test, its menus and sidebar close.
 *
 * @returns {AIWindowTestPage & {tab: ?MozTabbrowserTab}} The running test's
 *   page, whose `tab` is the one the tests load pages in.
 */
function useToolbarWindow() {
  const page = new AIWindowTestPage(useMockEngine());
  page.tab = null;

  add_setup(async () => {
    page.win = await withMockedEngines(openSharedAIWindow);
    page.tab = page.win.gBrowser.selectedTab;
  });

  afterEach(async () => {
    await closeOpenPopups(page.win);
    if (AIWindowUI.isSidebarOpen(page.win)) {
      AIWindowUI.closeSidebar(page.win);
    }
  });

  return page;
}

let pageCount = 0;

/**
 * @returns {string} A page the toolbar has no suggestions for yet.
 */
function newPageUrl() {
  return `${PAGE_URL}?${++pageCount}`;
}

function isToolbarShown(win) {
  const toolbar = win.document.getElementById(TOOLBAR_ID);
  return !!toolbar && !toolbar.hidden;
}

/**
 * Answers the toolbar's request and waits for the suggestion button.
 *
 * @param {AIWindowTestPage} page
 * @returns {Promise<{request: object, button: MozButton}>}
 */
async function respondWithSuggestion({ win, engine }) {
  const { request, respond } = await engine.captureRequest({
    purpose: "chat",
  });
  respond(chatActions(SUGGESTION));
  const button = await waitForToolbar(
    win,
    () =>
      suggestionButtons(win).find(candidate => candidate.label === SUGGESTION),
    "Waiting for the suggestion to render"
  );
  return { request, button };
}

/**
 * Waits for the toolbar to change until `condition` holds. The toolbar must
 * already be in the window.
 *
 * @param {ChromeWindow} win
 * @param {Function} condition
 * @param {string} msg - What the wait is for.
 * @returns {Promise<any>} The value `condition` returned.
 */
function waitForToolbar(win, condition, msg) {
  return waitForChange(win.document.getElementById(TOOLBAR_ID), condition, msg);
}

/**
 * @param {ChromeWindow} win
 * @returns {MozButton[]} The buttons showing a suggestion.
 */
function suggestionButtons(win) {
  return [...win.document.querySelectorAll(`#${TOOLBAR_ID} moz-button`)];
}

function suggestionLabels(win) {
  return suggestionButtons(win).map(button => button.label);
}

function loadInTab(tab, uriString) {
  return BrowserTestUtils.loadURIString({
    browser: tab.linkedBrowser,
    uriString,
  });
}
