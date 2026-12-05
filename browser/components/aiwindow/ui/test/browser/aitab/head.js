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
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();

  let win;
  try {
    win = await AIWindowTestUtils.openReadyAIWindow();
  } catch (error) {
    await mockEngineManager.cleanupMocks();
    restoreSignIn();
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
 * Returns the conversation associated with the tab's ai-window element,
 * or undefined if unavailable.
 *
 * @param {MozTabbrowserTab} tab - Tab hosting the chat.
 * @returns {ChatConversation|undefined} The tab's conversation, if available.
 */
function getTabConversation(tab) {
  return tab.linkedBrowser.contentDocument?.querySelector("ai-window")
    ?.conversation;
}

/**
 * Activates the trigger and resolves with the tab it opened once that tab's
 * chat carries the user turn.
 *
 * @param {Window} win - Browser window containing the trigger.
 * @param {() => (void|Promise<void>)} activate - Activates the UI trigger.
 * @param {object} [options] - Assertions for the existing chat.
 * @param {boolean} [options.expectCurrentChatUntouched=true] - Whether to
 *   assert that the current chat has no messages.
 * @returns {Promise<MozTabbrowserTab>} The new background chat tab.
 */
async function activateAndWaitForAITab(
  win,
  activate,
  { expectCurrentChatUntouched = true } = {}
) {
  const selectedTab = win.gBrowser.selectedTab;
  const tabOpened = BrowserTestUtils.waitForEvent(
    win.gBrowser.tabContainer,
    "TabOpen"
  );
  await activate();
  const tab = (await tabOpened).target;

  let conversation;
  try {
    // Building the engine and system prompt comes before the user turn, which
    // can outlast the default timeout on a slow run.
    await TestUtils.waitForCondition(
      () => {
        conversation = getTabConversation(tab);
        return conversation?.messages.some(m => m.role === MESSAGE_ROLE.USER);
      },
      "Wait for the new tab's chat to submit its conversation",
      100,
      150
    );
  } catch (e) {
    throw new Error(
      `${e.message ?? e} | url=${tab.linkedBrowser.currentURI.spec}` +
        ` conversation=${conversation?.id} messages=${conversation?.messageCount}`
    );
  }

  Assert.equal(
    tab.linkedBrowser.currentURI.spec,
    AIWINDOW_URL,
    "The new tab is a full page chat"
  );
  Assert.equal(
    win.gBrowser.selectedTab,
    selectedTab,
    "The new tab opened in the background"
  );
  if (expectCurrentChatUntouched) {
    Assert.ok(
      !AIWindow.getActiveConversation(win)?.messageCount,
      "The current tab's chat is left alone"
    );
  }
  return tab;
}

/**
 * Checks that the user message contains the localized AITab creation prompt
 * followed by the expected URLs in the given order, then answers the pending
 * model request so nothing is left dangling.
 *
 * @param {MozTabbrowserTab} tab - Tab hosting the submitted conversation.
 * @param {string[]} urls - Expected context URLs, in prompt order.
 * @param {MockEngineManager} mockEngineManager - Mock handling the chat request.
 * @returns {Promise<void>}
 */
async function assertAITabCreationPrompt(tab, urls, mockEngineManager) {
  const l10n = new Localization(["preview/aiWindow.ftl"]);
  const userMessages = getTabConversation(tab).messages.filter(
    m => m.role === MESSAGE_ROLE.USER
  );
  Assert.equal(userMessages.length, 1, "The conversation has one user turn");
  const prompt = await l10n.formatValue("ai-tab-create-page-prompt", {
    tabCount: urls.length,
  });
  Assert.equal(
    userMessages[0].content.body,
    [prompt, ...urls].join("\n"),
    "The user turn is the localized prompt followed by the tab URLs"
  );
  Assert.ok(
    !userMessages[0].content.contextPageUrl,
    "The user turn carries no page context besides the listed URLs"
  );
  const { request, respond } = await mockEngineManager.captureRequest({
    purpose: "chat",
  });
  Assert.ok(request, "The submitted conversation requested a model response");
  respond("Mock AI Tab reply.");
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
