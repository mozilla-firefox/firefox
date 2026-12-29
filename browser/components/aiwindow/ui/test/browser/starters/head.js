/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

useSidebarStarters();

// Turns memories off for the file, so resume cards only load where a test
// turns memories on.
const MEMORIES_OFF_PREFS = [
  ["browser.smartwindow.memories.generateFromConversation", false],
  ["browser.smartwindow.memories.generateFromHistory", false],
];

const MEMORIES_ON_PREFS = [
  ["browser.smartwindow.memories.generateFromConversation", true],
  ["browser.smartwindow.memories.generateFromHistory", true],
];

function getSidebarPromptButtons(win) {
  const sidebarBrowser = win.document.getElementById("ai-window-browser");
  const aiWindowEl = AIWindowUI.findAiWindow(sidebarBrowser);
  const promptsEl = aiWindowEl?.shadowRoot?.querySelector(
    "smartwindow-prompts"
  );
  if (!promptsEl) {
    return [];
  }
  const buttons = promptsEl.shadowRoot.querySelectorAll(".sw-prompt-button");
  return Array.from(buttons).map(b => b.textContent.trim());
}

async function navigateTo(url, window) {
  const parentBrowser = window.gBrowser.selectedBrowser;
  const loaded = BrowserTestUtils.browserLoaded(parentBrowser);
  BrowserTestUtils.startLoadingURIString(parentBrowser, url);
  await loaded;
}

/**
 * @param {string} url - The URL to load in the current tab.
 * @param {ChromeWindow} win - The window hosting the sidebar.
 * @returns {Promise<string[]>} The rendered starter labels after navigation.
 */
async function navigateToSidebarStarters(url, win) {
  const selectedTab = win.gBrowser.selectedTab;
  const expectedUrl = new URL(url).href;
  const settled = promiseSidebarStarters(
    win,
    ({ tab, pageUrl, outcome }) =>
      tab === selectedTab && pageUrl === expectedUrl && outcome === "published"
  );
  await navigateTo(url, win);
  await settled;
  const sidebarBrowser = win.document.getElementById("ai-window-browser");
  const aiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
  await aiWindow.updateComplete;
  await aiWindow.shadowRoot.querySelector("smartwindow-prompts")
    ?.updateComplete;
  return getSidebarPromptButtons(win);
}
