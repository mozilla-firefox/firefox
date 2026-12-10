/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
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

async function waitForAITabReadyCard(browser, title) {
  const chatBrowser = await getAichatBrowser(browser);
  // A debug build can take over 5 seconds to generate the page.
  return SpecialPowers.spawn(chatBrowser, [title], expectedTitle =>
    ContentTaskUtils.waitForCondition(
      async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const card = Array.from(
          chatContent?.shadowRoot?.querySelectorAll("aitab-tool-ui") ?? []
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
      },
      `The generated page card shows "${expectedTitle}"`,
      100,
      300
    )
  );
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
    // A debug build can take over 5 seconds to generate the page.
    const ready = await TestUtils.waitForCondition(
      () => getAITabNotification(tab, "aitab-ready"),
      "Wait for the tab to show the ready infobar",
      100,
      300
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
