/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

/**
 * Shares one Smart Window among the tests of the enclosing `describe`, with
 * the sidebar opening by default. Each test starts on a fresh Smart Window tab.
 *
 * @param {object} [options] - As for `useSharedAIWindow()`.
 * @returns {AIWindowTestPage}
 */
function useSidebarTestWindow(options) {
  useFilePrefs([["browser.smartwindow.sidebar.openByDefault", true]]);
  return useSharedAIWindow(options);
}

/**
 * Chats in the selected Smart Window full page, then browses away and waits
 * for the sidebar policy to run for that navigation.
 *
 * @param {ChromeWindow} win
 * @param {MockEngineManager} mockEngine
 * @param {string} url - The page to browse to, with a trailing slash.
 * @returns {Promise<CustomEvent>} The sidebar policy result.
 */
async function chatAndBrowseAway(win, mockEngine, url) {
  const tab = win.gBrowser.selectedTab;
  const browser = tab.linkedBrowser;
  const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  await typeInSmartbar(browser, "hello");
  const finished = promiseChatTurnFinished(aiWindow);
  await submitSmartbar(browser);
  await mockEngine.respondTo({ purpose: "chat", response: "Mock" });
  const { detail } = await finished;
  Assert.equal(detail.outcome, "completed", "The chat was answered");
  const policyApplied = promiseSidebarPolicyApplied(
    tab,
    "location-change",
    url
  );
  await promiseNavigateAndLoad(browser, url);
  return policyApplied;
}

/**
 * Waits for the sidebar to decide its visibility for a tab.
 *
 * @param {MozTabbrowserTab} tab - The tab whose policy will run.
 * @param {"tab-select"|"location-change"} source - What triggers the decision.
 * @param {string} [pageUrl] - The expected URL, defaulting to the tab's current one.
 * @returns {Promise<CustomEvent>} The matching sidebar visibility decision.
 */
function promiseSidebarPolicyApplied(
  tab,
  source,
  pageUrl = tab.linkedBrowser.currentURI.spec
) {
  return BrowserTestUtils.waitForEvent(
    tab.documentGlobal,
    AIWINDOW_EVENT.SIDEBAR_POLICY_APPLIED,
    false,
    ({ detail }) =>
      detail.tab === tab &&
      detail.source === source &&
      detail.pageUrl === pageUrl
  );
}

/**
 * @param {ChromeWindow} win
 * @returns {Promise<MozTabbrowserTab>} A new Smart Window full page tab.
 */
function openAIWindowPageTab(win) {
  return BrowserTestUtils.openNewForegroundTab(win.gBrowser, AIWINDOW_URL);
}

/**
 * @param {ChromeWindow} win
 * @returns {Promise<Element>} The sidebar's ai-window element.
 */
function waitForSidebarAIWindow(win) {
  const sidebarBrowser = win.document.getElementById(AIWindowUI.BROWSER_ID);
  return AIWindowUI.waitForAiWindowReady(sidebarBrowser);
}
