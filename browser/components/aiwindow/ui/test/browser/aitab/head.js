/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/head.js",
  this
);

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
 * Open an AI Window for AITab tests, with AITab enabled, sign-in skipped and
 * the model engine mocked. Call the returned cleanup function to undo all of
 * it, including closing the window.
 *
 * @returns {Promise<{win: Window, mockEngineManager: MockEngineManager, cleanup: Function}>}
 */
async function openAITabTestWindow() {
  const { MockEngineManager } = ChromeUtils.importESModule(
    "resource://testing-common/AIWindowTestUtils.sys.mjs"
  );
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.aitab.enabled", true],
      ["browser.smartwindow.aitab.menus", true],
      ["ui.prefersReducedMotion", 1],
    ],
  });
  // The prompts mocked by ../head.js lack the ones generateAITab loads.
  _setRemoteClientForTesting({
    get: async () => [...MOCK_RS_RECORDS, ...AITAB_GENERATION_RECORDS],
  });
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();

  let win;
  try {
    win = await AIWindowTestUtils.openReadyAIWindow();
  } catch (error) {
    await mockEngineManager.cleanupMocks();
    restoreSignIn();
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
    await SpecialPowers.popPrefEnv();
    throw error;
  }

  return {
    win,
    mockEngineManager,
    async cleanup() {
      await BrowserTestUtils.closeWindow(win);
      await mockEngineManager.cleanupMocks();
      restoreSignIn();
      _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
      await SpecialPowers.popPrefEnv();
    },
  };
}

async function waitForAITabReadyCard(browser, title) {
  const chatBrowser = await getAichatBrowser(browser);
  return TestUtils.waitForCondition(async () => {
    return SpecialPowers.spawn(chatBrowser, [title], async expectedTitle => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const card = Array.from(
        chatContent?.shadowRoot.querySelectorAll("aitab-tool-ui") ?? []
      ).at(-1);
      if (!card) {
        return null;
      }

      await card.wrappedJSObject.updateComplete;
      if (
        card.wrappedJSObject.state !== "choose" ||
        card.wrappedJSObject.title !== expectedTitle
      ) {
        return null;
      }
      return card.wrappedJSObject.viewerURL;
    });
  }, `The generated page card shows "${title}"`);
}

async function waitForAITabPromptComplete(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    const aiWindow = content.document.querySelector("ai-window");
    const smartbar = aiWindow.shadowRoot.querySelector("#ai-window-smartbar");
    const inputCta = smartbar.querySelector("input-cta");
    await ContentTaskUtils.waitForCondition(
      () => inputCta.getAttribute("action") !== "stop",
      "The smartbar finishes processing the prompt"
    );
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
 * @param {"aitab-creating"|"aitab-ready"} value
 * @returns {?Element}
 */
function getAITabNotification(tab, value) {
  return tab.documentGlobal.gBrowser
    .getNotificationBox(tab.linkedBrowser)
    .getNotificationWithValue(value);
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
  await TestUtils.waitForCondition(
    () => getAITabNotification(tab, "aitab-creating"),
    "Wait for the selected tab to show the creating infobar"
  );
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
 * @param {MockEngineManager} mockEngineManager - Mock handling the request.
 * @returns {Promise<void>}
 */
async function assertAITabCreatedFrom(tab, urls, mockEngineManager) {
  const { AITabStore } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
  );
  const create = sinon.spy(AITabStore, "create");
  try {
    const title = "Page from tabs";
    await mockEngineManager.respondTo({
      purpose: "aitab",
      response: JSON.stringify(makeAITabSurface(title)),
    });
    const ready = await TestUtils.waitForCondition(
      () => getAITabNotification(tab, "aitab-ready"),
      "Wait for the tab to show the ready infobar"
    );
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
