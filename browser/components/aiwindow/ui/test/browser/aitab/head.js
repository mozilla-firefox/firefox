/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

function clearAITabStore() {
  return AIWindowTestUtils.clearAITabStore();
}

const AITAB_PROMPT_VERSION = promptRecordVersion("aitab");

const AITAB_GENERATION_RECORDS = [
  {
    kind: "params",
    feature: "aitab",
    model: "test-model",
    service_type: "ai",
    purpose: "aitab",
    parameters: {},
    modules: [
      { name: "system-instructions", version: AITAB_PROMPT_VERSION },
      { name: "user-data", version: AITAB_PROMPT_VERSION },
    ],
    version: AITAB_PROMPT_VERSION,
    is_default: true,
  },
  {
    kind: "module",
    feature: "aitab",
    module: "system-instructions",
    model: "test-model",
    prompts: "Create a page using these components:\n{schemas}",
    version: AITAB_PROMPT_VERSION,
  },
  {
    kind: "module",
    feature: "aitab",
    module: "user-data",
    model: "test-model",
    prompts: "Focus: {focus}\n{pageContent}",
    version: AITAB_PROMPT_VERSION,
  },
];

function makeAITabSurface(title) {
  return {
    components: [
      { id: "root", component: "Page", header: "header", children: [] },
      { id: "header", component: "Header", title },
    ],
    dataModel: {},
  };
}

/**
 * Open and visit tabs oldest first, then return to the original tab.
 *
 * @param {Window} win - The browser window to open the tabs in
 * @param {string[]} urlsOldestFirst - One URL per tab, oldest first
 * @returns {Promise<MozTabbrowserTab[]>} The new tabs, oldest first
 */
async function openTabsOldestFirst(win, urlsOldestFirst) {
  const originalTab = win.gBrowser.selectedTab;
  const tabs = urlsOldestFirst.map(url =>
    BrowserTestUtils.addTab(win.gBrowser, url)
  );
  await Promise.all(
    tabs.map((tab, i) =>
      BrowserTestUtils.browserLoaded(
        tab.linkedBrowser,
        false,
        urlsOldestFirst[i]
      )
    )
  );
  for (const tab of [...tabs, originalTab]) {
    await selectAITabTestTab(tab);
  }
  return tabs;
}

/**
 * Multiselect tabs with the newest one active, preserving their access order.
 *
 * @param {Window} win - The browser window the tabs are in
 * @param {MozTabbrowserTab[]} tabs - The tabs to select
 */
async function selectTabs(win, tabs) {
  await selectAITabTestTab(tabs.at(-1));
  for (const tab of tabs.slice(0, -1)) {
    tab.scrollIntoView({ behavior: "instant" });
    EventUtils.synthesizeMouseAtCenter(tab, { accelKey: true }, win);
  }
  Assert.deepEqual(
    win.gBrowser.selectedTabs,
    tabs,
    "The tabs are multiselected"
  );
}

/**
 * Shares one Smart Window among the tests of the enclosing `describe`, as
 * `useSharedAIWindow()` does, with AITab and its menus enabled before it opens.
 *
 * @param {object} [options] - As for `useSharedAIWindow()`.
 * @returns {AIWindowTestPage}
 */
function useSharedAITabWindow(options) {
  useFilePrefs([
    ["browser.smartwindow.aitab.enabled", true],
    ["browser.smartwindow.aitab.menus", true],
  ]);
  // The prompts head-common.js mocks lack the ones generateAITab loads.
  add_setup(() => {
    _setRemoteClientForTesting({
      get: async () => [...MOCK_RS_RECORDS, ...AITAB_GENERATION_RECORDS],
    });
    registerCleanupFunction(() =>
      _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS })
    );
  });
  return useSharedAIWindow(options);
}

async function waitForAITabHeading(tab, title) {
  await SpecialPowers.spawn(tab.linkedBrowser, [title], async expectedTitle => {
    await content.customElements.whenDefined("aitab-page");
    const page = content.document.querySelector("aitab-page");
    await page.wrappedJSObject.updateComplete;
    const findHeader = () => page.shadowRoot.querySelector("aitab-header");
    await ContentTaskUtils.waitForMutationCondition(
      page.shadowRoot,
      { childList: true, subtree: true },
      findHeader
    );
    const header = findHeader();
    await header.wrappedJSObject.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      header.shadowRoot,
      { childList: true, characterData: true, subtree: true },
      () => header.shadowRoot.querySelector("h1")?.textContent === expectedTitle
    );
  });
}

async function waitForAITabReadyCard(browser, title) {
  const chatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(chatBrowser, [title], async expectedTitle => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const findCard = () =>
      [...chatContent.shadowRoot.querySelectorAll("aitab-tool-ui")].at(-1);
    const matches = () => {
      const card = findCard()?.wrappedJSObject;
      return card?.state === "choose" && card.title === expectedTitle;
    };
    if (!matches()) {
      await ContentTaskUtils.waitForEvent(
        chatContent,
        "aitab-tool-ui:state-changed",
        false,
        matches,
        true
      );
    }
    const card = findCard().wrappedJSObject;
    await card.updateComplete;
    return card.viewerURL;
  });
}

async function selectAITabTestTab(tab) {
  const win = tab.documentGlobal;
  tab.scrollIntoView({ behavior: "instant" });
  await BrowserTestUtils.switchTab(win.gBrowser, () => {
    EventUtils.synthesizeMouseAtCenter(tab, {}, win);
  });
  Assert.equal(win.gBrowser.selectedTab, tab, "The clicked tab becomes active");
}

/**
 * Returns the tab's Smart Page creation infobar with the given value.
 *
 * @param {MozTabbrowserTab} tab
 * @param {"aitab-creating"|"aitab-ready"|"aitab-failed"} value
 * @returns {?Element}
 */
function getAITabNotification(tab, value) {
  return tab.documentGlobal.gBrowser
    .getNotificationBox(tab.linkedBrowser)
    .getNotificationWithValue(value);
}

/**
 * Waits for this tab's Smart Page infobar.
 *
 * @param {MozTabbrowserTab} tab
 * @param {string} value - The infobar's value.
 * @returns {Promise<Element>}
 */
function waitForAITabNotification(tab, value) {
  const box = tab.documentGlobal.gBrowser.getNotificationBox(tab.linkedBrowser);
  return BrowserTestUtils.waitForMutationCondition(
    box.stack,
    { childList: true, subtree: true, attributes: true },
    () => box.getNotificationWithValue(value),
    // Creating a page can wait 10 seconds for a thumbnail.
    { msg: `The tab shows the ${value} infobar`, timeout: 30000 }
  );
}

/**
 * Activates a Create Smart Page trigger and resolves once the selected tab
 * shows the creating infobar.
 *
 * @param {Window} win - Browser window containing the trigger.
 * @param {() => (void|Promise<void>)} activate - Activates the UI trigger.
 * @returns {Promise<MozTabbrowserTab>} The tab showing the infobar.
 */
async function activateAndWaitForAITabCreation(win, activate) {
  const tab = win.gBrowser.selectedTab;
  const tabCount = win.gBrowser.tabs.length;
  await activate();
  await waitForAITabNotification(tab, "aitab-creating");
  Assert.equal(win.gBrowser.tabs.length, tabCount, "No tab opens");
  Assert.equal(win.gBrowser.selectedTab, tab, "The tab stays selected");
  Assert.ok(
    !AIWindow.getActiveConversation(win)?.messageCount,
    "The tab's chat is left alone"
  );
  return tab;
}

/**
 * Answers the generation a Create Smart Page trigger started, then checks the
 * page was built from the expected URLs in order and the tab offers to open it.
 *
 * @param {MozTabbrowserTab} tab - Tab showing the creating infobar.
 * @param {string[]} urls - Expected source URLs, in order.
 * @param {MockEngineManager} engine - Mock handling the request.
 * @returns {Promise<void>}
 */
async function assertAITabCreatedFrom(tab, urls, engine) {
  const create = sinon.spy(AITabStore, "create");
  try {
    const title = "Page from tabs";
    await engine.respondTo({
      purpose: "aitab",
      response: JSON.stringify(makeAITabSurface(title)),
    });
    const ready = await waitForAITabNotification(tab, "aitab-ready");
    Assert.ok(
      !getAITabNotification(tab, "aitab-creating"),
      "The creating infobar is gone"
    );
    Assert.deepEqual(
      ready.messageL10nArgs,
      { title },
      "The ready infobar names the page"
    );
    Assert.deepEqual(
      create.lastCall.args[0].context.urlsUsed.map(source => source.url),
      urls,
      "The page is built from the expected URLs, in order"
    );
  } finally {
    create.restore();
  }
}

/**
 * Opens a tab's context menu with a right-click and waits until it is shown.
 *
 * @param {Window} win - Browser window containing the tab.
 * @param {MozTabbrowserTab} tab - Tab whose context menu to open.
 * @returns {Promise<XULPopupElement>} The open tab context menu.
 */
async function openTabContextMenu(win, tab) {
  tab.scrollIntoView({ behavior: "instant" });
  const menu = win.document.getElementById("tabContextMenu");
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  EventUtils.synthesizeMouseAtCenter(
    tab,
    { type: "contextmenu", button: 2 },
    win
  );
  await shown;
  return menu;
}

/**
 * Runs a menu item's action and waits for its popup to close.
 *
 * @param {XULPopupElement} menu - Open popup containing the item.
 * @param {Element} item - Menu item whose action to run.
 * @returns {Promise<void>}
 */
async function activateItemAndWait(menu, item) {
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  menu.activateItem(item);
  await hidden;
}

/**
 * Hides a popup and waits until it is hidden.
 *
 * @param {XULPopupElement} menu - Open popup to hide.
 * @returns {Promise<void>}
 */
async function hidePopupAndWait(menu) {
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  menu.hidePopup();
  await hidden;
}

/**
 * Waits for the delete confirmation to open in the tab of `browser`.
 *
 * @param {MozBrowser} browser - Browser showing the page.
 * @returns {Promise<Window>} The dialog's window, once it is ready.
 */
async function waitForDeleteDialog(browser) {
  const manager = browser.documentGlobal.gBrowser
    .getTabDialogBox(browser)
    .getContentDialogManager();
  await TestUtils.waitForCondition(
    () => manager._dialogs.length == 1,
    "The delete confirmation opens"
  );
  const dialog = manager._dialogs[0];
  await dialog._dialogReady;
  const dialogWindow = dialog._frame.contentWindow;
  await TestUtils.waitForCondition(
    () => !dialogWindow.windowUtils.paintingSuppressed,
    "The delete confirmation can be clicked"
  );
  return dialogWindow;
}

/**
 * Answers the delete confirmation in the tab of `browser` and waits for it to
 * close.
 *
 * @param {MozBrowser} browser - Browser showing the page.
 * @param {object} options
 * @param {boolean} options.confirm - Whether to click Delete or Cancel.
 */
async function answerDeleteDialog(browser, { confirm }) {
  const dialogWindow = await waitForDeleteDialog(browser);
  const button = dialogWindow.document.querySelector(
    confirm ? ".aitab-delete-confirm" : ".aitab-delete-cancel"
  );
  EventUtils.synthesizeMouseAtCenter(button, {}, dialogWindow);
  const manager = browser.documentGlobal.gBrowser
    .getTabDialogBox(browser)
    .getContentDialogManager();
  await TestUtils.waitForCondition(
    () => !manager._dialogs.length,
    "The delete confirmation closes"
  );
}

/**
 * Asks the page's parent actor to delete the page.
 *
 * @param {MozBrowser} browser - Browser showing the page.
 * @param {object} [data] - Message payload.
 * @returns {Promise<object>} The actor's response.
 */
async function deletePageThroughActor(browser, data) {
  const actor = browser.browsingContext.currentWindowGlobal.getActor("AITab");
  const deleting = actor.receiveMessage({ name: "AITab:DeletePage", data });
  await answerDeleteDialog(browser, { confirm: true });
  return deleting;
}

/**
 * Observes the existing view message processing in the parent actor.
 *
 * @returns {Function} Waits for the view to be recorded for a browser.
 */
function observeAITabView() {
  const { AITabParent } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/actors/AITabParent.sys.mjs"
  );
  const views = new Map();
  const viewFor = id => {
    if (!views.has(id)) {
      views.set(id, Promise.withResolvers());
    }
    return views.get(id);
  };
  const receiveMessage = AITabParent.prototype.receiveMessage;
  const spy = sinon
    .stub(AITabParent.prototype, "receiveMessage")
    .callsFake(function (message) {
      const result = receiveMessage.call(this, message);
      if (message.name === "AITab:RecordView") {
        viewFor(this.browsingContext.id).resolve(result);
      }
      return result;
    });
  onTestFinished(() => spy.restore());
  return browser => viewFor(browser.browsingContext.id).promise;
}
