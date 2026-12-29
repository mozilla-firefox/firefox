/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const PREF_IS_DEFAULT_WINDOW = "browser.smartwindow.isDefaultWindow";

const gTestWindows = [];

/**
 * Has closeTestWindows close a window the current test opened or made the
 * product open.
 *
 * @param {ChromeWindow} win
 * @returns {ChromeWindow} The same window.
 */
function closeAfterTest(win) {
  gTestWindows.push(win);
  return win;
}

/**
 * Closes the windows passed to closeAfterTest, newest first. Call it from
 * afterEach.
 */
async function closeTestWindows() {
  for (const win of gTestWindows.splice(0).reverse()) {
    if (!win.closed) {
      await BrowserTestUtils.closeWindow(win);
    }
  }
}

/** Sets up the window switcher and closes the windows it opens. */
function useWindowSwitcherTest() {
  // AI chat content loads Fluent strings asynchronously, which may not complete
  // before the test finishes. This is expected and doesn't affect test behavior.
  PromiseTestUtils.allowMatchingRejectionsGlobally(
    /Missing message.*smartwindow-messages-document-title/
  );

  usePrefs({
    set: [
      ["browser.smartwindow.enabled", true],
      ["sidebar.verticalTabs", false],
      ["browser.ai.control.smartWindow", "default"],
      ["browser.ai.control.default", "available"],
    ],
    clear: [["browser.startup.homepage"]],
  });
  useSkipSignIn();
  afterEach(closeTestWindows);
}

/**
 * Opens a fresh source tab for a move and closes any destination windows.
 *
 * @param {object} [options]
 * @param {boolean} [options.activeConversation] - Show the active chat UI.
 * @returns {{page: AIWindowTestPage, tab: ?MozTabbrowserTab}}
 */
function useSmartWindowTabMove({ activeConversation = false } = {}) {
  const page = useAIWindowPerTest({ engine: true });
  const source = { page, tab: null };

  beforeEach(async () => {
    const { gBrowser } = page.win;
    const tab = BrowserTestUtils.addTab(gBrowser, AIWINDOW_URL);
    await BrowserTestUtils.browserLoaded(tab.linkedBrowser, {
      wantLoad: AIWINDOW_URL,
    });
    source.tab = tab;
    if (activeConversation) {
      await BrowserTestUtils.switchTab(gBrowser, tab);
      AIWindowUI.findAiWindow(tab.linkedBrowser).classList.add("chat-active");
    }
  });

  afterEach(async () => {
    source.tab = null;
    await closeTestWindows();
  });

  return source;
}

/**
 * Moves a tab to another window.
 *
 * @param {MozTabbrowserTab} tab
 * @param {ChromeWindow} targetWin
 * @returns {Promise<MozTabbrowserTab>} The tab in `targetWin`.
 */
async function adoptTabToWindow(tab, targetWin) {
  const tabOpenPromise = BrowserTestUtils.waitForEvent(
    targetWin.gBrowser.tabContainer,
    "TabOpen"
  );
  targetWin.gBrowser.adoptTab(tab);
  const { target: adoptedTab } = await tabOpenPromise;
  return adoptedTab;
}
