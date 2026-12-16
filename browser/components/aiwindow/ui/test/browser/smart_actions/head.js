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
const AUTO_SUGGEST_PREF = "browser.smartwindow.actionsToolbar.autoSuggest";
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
  // Toolbar tests request suggestions explicitly by default.
  [AUTO_SUGGEST_PREF, false],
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
 * @param {ChromeWindow} win
 * @param {string} [l10nId] - Which state of the button to wait for.
 * @returns {Promise<MozButton>} The button asking for suggestions, once shown.
 */
function waitForSuggestButton(win, l10nId = "smart-actions-suggest") {
  return waitForToolbar(
    win,
    () => {
      const button = win.document.querySelector(
        `#${TOOLBAR_ID} moz-button[data-l10n-id="${l10nId}"]`
      );
      return isToolbarShown(win) && button;
    },
    `Waiting for the ${l10nId} button`
  );
}

/**
 * Asks for suggestions, answers with one and waits for it.
 *
 * @param {AIWindowTestPage} page
 * @returns {Promise<{request: object, button: MozButton}>}
 */
async function respondWithSuggestion(page) {
  const { win } = page;
  const { request, respond } = await askForSuggestions(page);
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
 * @returns {boolean} Whether the button asking for suggestions shows, which
 *   it does until the answer replaces it.
 */
function isSuggestButtonShown(win) {
  return !!win.document.querySelector(
    `#${TOOLBAR_ID} [data-l10n-id^="smart-actions-suggest"]`
  );
}

/**
 * Asks for suggestions.
 *
 * @param {AIWindowTestPage} page
 * @returns {Promise<{request: object, content: string, respond: Function}>}
 *   The chat model's request, the prompt it got, and a function answering it.
 */
async function askForSuggestions({ win, engine }) {
  (await waitForSuggestButton(win)).click();
  const { request, respond } = await engine.captureRequest({
    purpose: "chat",
  });
  const { content } = request.args.findLast(message => message.role === "user");
  return { request, content, respond };
}

/**
 * @param {ChromeWindow} win
 * @returns {MozButton[]} The buttons showing a suggestion. A button that
 *   Fluent labels can still hold the last suggestion's label until Fluent
 *   translates it, so it doesn't count.
 */
function suggestionButtons(win) {
  return [
    ...win.document.querySelectorAll(
      `#${TOOLBAR_ID} moz-button:not([data-l10n-id])`
    ),
  ];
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

const KIND_PAGE_URL =
  getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content",
    "https://example.com"
  ) + "smart_actions_page.sjs";

/**
 * @param {string} kind - What the page declares, see smart_actions_page.sjs.
 * @returns {string}
 */
function kindUrl(kind) {
  return `${KIND_PAGE_URL}?kind=${kind}`;
}
