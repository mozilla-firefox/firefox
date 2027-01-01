/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const { MonitorPanel } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/MonitorPanel.sys.mjs"
);
const AUTO_SUGGEST_PREF = "browser.smartwindow.actionsToolbar.autoSuggest";
const CONSENT_PREF = "browser.smartwindow.tos.consentTime";
const OTHER_URL = "https://example.org/";
const PAGE_URL = "https://example.com/";
const PROMPT_PREF = "browser.smartwindow.customPrompts";
const SUGGESTION = "What is this page about";
const TOOLBAR_ID = "smart-actions-toolbar";
const TOOLBAR_PREF = "browser.smartwindow.actionsToolbar.enabled";

// The toolbar's records for the mocked Remote Settings, with default prompts
// holding each section the tests read, so published prompt changes don't
// change them.
MOCK_RS_RECORDS.push(
  {
    feature: "smart-actions",
    is_default: true,
    kind: "params",
    model: "generic",
    modules: [
      { name: "system-instructions", version: "1.0" },
      { name: "user-data", version: "1.0" },
    ],
    parameters: {},
    service_type: "ai",
    version: promptRecordVersion("smart-actions"),
  },
  {
    feature: "smart-actions",
    kind: "module",
    model: "generic",
    module: "system-instructions",
    prompts: [
      "Suggest up to {n} in {locale}.",
      "{#can_watch}- watch: changes{/can_watch}",
      "{#can_smart_page}- smart_page: a page of its own{/can_smart_page}",
      "{#can_chat}- chat: answers{/can_chat}",
      "{#can_search}- search: results{/can_search}",
      "{#can_jump}- jump: sections{#page_anchors} by link{/page_anchors}{/can_jump}",
    ].join("\n"),
    version: "1.0",
  },
  {
    feature: "smart-actions",
    kind: "module",
    model: "generic",
    module: "user-data",
    prompts: [
      "{#local_actions}Offered: {local_actions}{/local_actions}",
      "{#time}Now: {time}{/time}",
      "Title: {title}",
      "URL: {url}{#page_text}",
      "Text: {page_text|2000}{/page_text}{#page_anchors}",
      "Links: {page_anchors|10}{/page_anchors}{#page_facts}",
      "Facts: {page_facts}{/page_facts}{#page_metadata}",
      "Metadata: {page_metadata|4000}{/page_metadata}{#open_tabs}",
      "Tabs: {open_tabs|5}{/open_tabs}",
    ].join("\n"),
    version: "1.0",
  }
);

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
  return [PROMPT_PREF, JSON.stringify({ "smart-actions": template })];
}

useFilePrefs([
  [TOOLBAR_PREF, true],
  // Toolbar tests request suggestions explicitly by default.
  [AUTO_SUGGEST_PREF, false],
  ["browser.smartwindow.actionsToolbar.actionCount", 3],
  // Only its own test keeps one, or others would see what earlier ones clicked.
  ["browser.smartwindow.actionsToolbar.history", false],
  // Every action type and menu item, which tests without them turn off.
  ["browser.smartwindow.actionsToolbar.experimental", true],
  ["browser.smartwindow.actionsToolbar.experimentalMenu", true],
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
  return !win.document.getElementById(TOOLBAR_ID).hidden;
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
      return isToolbarShown(win) && actionButton(win, l10nId);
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
 * @returns {Promise<{
 *   content: string,
 *   instructions: string | undefined,
 *   request: object,
 *   respond: Function,
 * }>} The user message the chat model got, its system message, which a custom
 *   prompt doesn't have, its request, and a function answering it.
 */
async function askForSuggestions({ win, engine }) {
  (await waitForSuggestButton(win)).click();
  const { request, respond } = await engine.captureRequest({
    purpose: "chat",
  });
  const { content } = request.args.findLast(message => message.role === "user");
  const instructions = request.args.find(
    message => message.role === "system"
  )?.content;
  return { content, instructions, request, respond };
}

/**
 * Asks for suggestions and answers with these.
 *
 * @param {AIWindowTestPage} page
 * @param {Array<object>} actions - What the model answers.
 * @returns {Promise<MozButton>} The first suggestion's button.
 */
async function suggestActions(page, actions) {
  const { respond } = await askForSuggestions(page);
  respond(JSON.stringify({ actions }));
  return waitForToolbar(
    page.win,
    () => suggestionButtons(page.win)[0],
    "Waiting for the suggestions"
  );
}

/**
 * @param {ChromeWindow} win
 * @returns {MozButton[]} The buttons showing a model's suggestion, whose
 *   Fluent tooltips take the label they already show. A button that Fluent
 *   labels can still hold the last suggestion's label until Fluent translates
 *   it, so it doesn't count.
 */
function suggestionButtons(win) {
  return [
    ...win.document.querySelectorAll(
      `#${TOOLBAR_ID} moz-button:is(:not([data-l10n-id]), [data-l10n-id^="smart-actions-model-"])`
    ),
  ];
}

function suggestionLabels(win) {
  return suggestionButtons(win).map(button => button.label);
}

/**
 * @param {string} name - The smart_window event, like actionsToolbarShown.
 * @returns {object[]} Its recorded extras.
 */
function recorded(name) {
  return (
    Glean.smartWindow[name].testGetValue()?.map(({ extra }) => extra) ?? []
  );
}

/**
 * @param {string} type - The clicked button's type.
 * @returns {Promise<object>} The extras of its last click, once recorded.
 */
function waitForClick(type) {
  return TestUtils.waitForCondition(
    () => recorded("actionsToolbarClick").findLast(click => click.type == type),
    `Waiting for the ${type} click to be recorded`
  );
}

/**
 * @param {string} types - The types of the buttons, in order.
 * @returns {Promise<object>} The extras of the last set recorded as shown, once
 *   it's of these. The bar measures its buttons first.
 */
function waitForShown(types) {
  return TestUtils.waitForCondition(() => {
    const shown = recorded("actionsToolbarShown").at(-1);
    return shown?.types == types && shown;
  }, `Waiting for ${types} to be recorded as shown`);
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
const SUGGEST = ["smart-actions-suggest"];

/**
 * Shares one Smart Window as `useToolbarWindow()` does, with the Smart Window
 * features the toolbar can offer enabled before it opens.
 *
 * @returns {AIWindowTestPage} As for `useToolbarWindow()`.
 */
function useFeaturesWindow() {
  useFilePrefs([
    ["browser.smartwindow.aitab.enabled", true],
    ["browser.smartwindow.agent.enabled", true],
    ["browser.smartwindow.agent.toolbar.enabled", true],
    [
      "browser.smartwindow.agent.supportedRegions",
      JSON.stringify([["US", ["en-*"]]]),
    ],
  ]);
  const page = useToolbarWindow();
  // Watch actions need the Tasks button, which depends on the region.
  useHomeRegion("US");
  beforeEach(() => {
    AIWindowToolbarButtons.updateMonitorRegistration();
  });
  add_setup(() => {
    registerCleanupFunction(() => {
      AIWindowToolbarButtons.updateMonitorRegistration();
    });
  });
  return page;
}

/**
 * @param {string} kind - What the page declares, see smart_actions_page.sjs.
 * @returns {string}
 */
function kindUrl(kind) {
  return `${KIND_PAGE_URL}?kind=${kind}`;
}

/**
 * @param {ChromeWindow} win
 * @returns {Array<string|Array>} The Fluent id of each button, with its
 *   arguments when it has any.
 */
function toolbarIds(win) {
  return [...win.document.querySelectorAll(`#${TOOLBAR_ID} moz-button`)].map(
    button => {
      const { id, args } = win.document.l10n.getAttributes(button);
      return args ? [id, args] : id;
    }
  );
}

/**
 * Waits for the toolbar to show these actions in this order, among any
 * others, so a test names only the actions it's about.
 *
 * @param {ChromeWindow} win
 * @param {Array<string|Array>} ids - Fluent ids, with arguments where the
 *   action has any.
 */
async function waitForLocalActions(win, ids) {
  const expected = ids.map(id => JSON.stringify(id));
  const shown = () => {
    let next = 0;
    for (const id of toolbarIds(win)) {
      if (JSON.stringify(id) == expected[next]) {
        next++;
      }
    }
    return next == expected.length;
  };
  await waitForToolbar(win, shown, `Waiting for ${expected}`).catch(error => {
    Assert.deepEqual(toolbarIds(win), ids, "The toolbar shows the actions");
    throw error;
  });
}

/**
 * @param {ChromeWindow} win
 * @param {string} l10nId
 * @returns {boolean} Whether the toolbar shows the action.
 */
function hasLocalAction(win, l10nId) {
  return toolbarIds(win).some(id => [id].flat()[0] == l10nId);
}

/**
 * Reads the page's metadata after the toolbar has, since reads wait for the
 * page in the order they are asked for.
 *
 * @param {MozTabbrowserTab} tab
 */
async function readMetadata(tab) {
  await tab.linkedBrowser.browsingContext.currentWindowGlobal
    .getActor("PageExtractor")
    .getStructuredMetadata();
}

/**
 * @param {ChromeWindow} win
 * @param {string} l10nId
 * @returns {?MozButton} The toolbar's button for the action.
 */
function actionButton(win, l10nId) {
  return win.document.querySelector(
    `#${TOOLBAR_ID} moz-button[data-l10n-id="${l10nId}"]`
  );
}

/**
 * @param {ChromeWindow} win
 * @param {string} l10nId - Which action's button to click.
 */
function clickAction(win, l10nId) {
  actionButton(win, l10nId).click();
}

/**
 * @returns {string} A part for an address no earlier test used. It has no
 *   digits, since some look like a phone number, and pages with a sensitive
 *   address aren't asked about on their own.
 */
function uniqueName() {
  return crypto.randomUUID().replace(/\d/g, "x");
}

/**
 * Declares a product on the page a tab shows, after it loaded.
 *
 * @param {MozTabbrowserTab} tab
 * @param {string} [brand]
 */
async function declareProduct(tab, brand) {
  await SpecialPowers.spawn(tab.linkedBrowser, [brand], name => {
    content.document.getElementById("declared").textContent = JSON.stringify({
      "@type": "Product",
      brand: name,
      name: "Pan",
    });
  });
}

/**
 * Opens the sidebar, and closes it once the test ends.
 *
 * @param {ChromeWindow} win
 * @returns {Promise<Element>} The sidebar's ai-window.
 */
async function openSidebar(win) {
  await AIWindowUI.openSidebar(win);
  onTestFinished(() => AIWindowUI.closeSidebar(win));
  const aiWindow = await AIWindowUI.waitForAiWindow(
    win.document.getElementById(AIWindowUI.BROWSER_ID)
  );
  await waitForSidebarOpen(win);
  return aiWindow;
}

/**
 * @param {Element} aiWindow
 * @param {string} label
 * @returns {?Element} The sidebar starter with the label, once shown.
 */
function sidebarPrompt(aiWindow, label) {
  return [
    ...(aiWindow.shadowRoot
      .querySelector("smartwindow-prompts")
      ?.shadowRoot.querySelectorAll(".sw-prompt-button") ?? []),
  ].find(button => button.ariaLabel == label);
}

/**
 * @param {ChromeWindow} win
 * @param {Element} target - Where to open the menu.
 * @returns {Promise<XULPopupElement>} The menu a right-click on the toolbar
 *   opens, once open.
 */
async function openMenu(win, target) {
  const menu = win.document.getElementById(
    win.document.getElementById(TOOLBAR_ID).getAttribute("context")
  );
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  EventUtils.synthesizeMouseAtCenter(target, { type: "contextmenu" }, win);
  await shown;
  return menu;
}

/**
 * @param {XULPopupElement} menu - The bar's open menu.
 * @returns {Promise<XULPopupElement>} The open Customize Suggestions submenu.
 */
async function openCustomizeMenu(menu) {
  const item = menu.querySelector('[data-l10n-id="smart-actions-customize"]');
  const shown = BrowserTestUtils.waitForPopupEvent(item.menupopup, "shown");
  item.openMenu(true);
  await shown;
  return item.menupopup;
}

/**
 * @param {XULPopupElement} menu
 * @param {XULPopupElement} submenu - One of its submenus, open.
 * @param {string} selector - The submenu item to choose.
 */
async function chooseSubmenuItem(menu, submenu, selector) {
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  submenu.activateItem(submenu.querySelector(selector));
  await hidden;
}

/**
 * @param {XULPopupElement} menu
 * @param {string} l10nId - The item to choose.
 */
async function chooseItem(menu, l10nId) {
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  menu.activateItem(menu.querySelector(`[data-l10n-id="${l10nId}"]`));
  await hidden;
}

/**
 * @param {ChromeWindow} win
 * @param {Element} options - The bar's options button.
 * @returns {Promise<XULPopupElement>} Its menu, once open.
 */
async function openOptions(win, options) {
  const menu = win.document.getElementById("smart-actions-toolbar-menu");
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  EventUtils.synthesizeMouseAtCenter(options, {}, win);
  await shown;
  return menu;
}
