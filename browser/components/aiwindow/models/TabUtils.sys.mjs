/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {
  sanitizeUntrustedContent,
  isNewPageUrl,
} from "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs";
import { isAllowedURLProtocol } from "moz-src:///browser/components/aiwindow/models/SecurityProperties.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
});

// Important! Changing or removing this value requires a security review.
//
// Hard code a reasonable working limit for how many tabs that a language model can retrieve.
// The metadata from each tab contains untrusted text content that we limit (for instance
// with truncation) in order to treat this information as trusted.
//
// We also make this limited in a non-configurable way so that it reduces the risk
// of exfiltration for private data. While most users only have a few tabs open at a time,
// some users can have thousands of tabs open at once.
export const MAX_TABS = 30;
// Max number of tabs the mentioned tab groups expand to in total.
export const MAX_TAB_GROUP_MEMBERS = MAX_TABS;

/**
 * The kind of browser window: a Smart Window or a Classic Window.
 *
 * @typedef {"smart" | "classic"} WindowMode
 */

/**
 * Gets the open non-private windows of one kind, most recently used first,
 * leaving out pop-ups and taskbar tab windows. Smart Form Fill and chat read
 * their source tabs from these.
 *
 * @param {object} [options]
 * @param {WindowMode} [options.windowMode] The kind of window to get
 * @returns {Array<Window>}
 */
export function getTabSourceWindows({ windowMode = "smart" } = {}) {
  if (windowMode !== "smart" && windowMode !== "classic") {
    throw new Error(`Unknown window mode: ${windowMode}`);
  }
  const wantsSmartWindows = windowMode === "smart";
  return lazy.BrowserWindowTracker.getOrderedWindows({ private: false }).filter(
    win =>
      !win.closed &&
      win.toolbar.visible &&
      !win.document.documentElement.hasAttribute("taskbartab") &&
      lazy.AIWindow.isAIWindowActive(win) === wantsSmartWindows
  );
}

/**
 * Gets N amount of most recently opened tabs
 *
 * @param {number} [amount=MAX_TABS] How many tabs to get
 * @param {object} [options]
 * @param {WindowMode} [options.windowMode] The kind of window to read tabs
 *   from
 *
 * @returns {Array<TabInfo>}
 */
export function getTabList(amount = MAX_TABS, { windowMode } = {}) {
  /** @type {Array<TabInfo>} */
  const tabs = [];

  for (const win of getTabSourceWindows({ windowMode })) {
    if (win.gBrowser) {
      const windowId = lazy.SessionStore.getWindowId(win);
      for (const tab of win.gBrowser.tabs) {
        const browser = tab.linkedBrowser;
        const url = browser?.currentURI?.spec;
        const title = tab.label;

        if (isAllowedURLProtocol(url) && !isNewPageUrl(url)) {
          tabs.push({
            url,
            title: sanitizeUntrustedContent(title),
            lastAccessed: tab.lastAccessed,
            windowId,
            pinned: tab.pinned,
          });
        }
      }
    }
  }

  tabs.sort((a, b) => b.lastAccessed - a.lastAccessed);

  return tabs.slice(0, amount);
}

/**
 * Metadata about a Tab used in chat conversations.
 *
 * @typedef {object} TabInfo
 * @property {string} url - The url of the tab.
 * @property {string} title - Title of the tab.
 * @property {number} lastAccessed - When the tab was last accessed in milliseconds.
 * @property {string|null} windowId - SessionStore ID of the browser window.
 * @property {boolean} pinned - Whether the tab is pinned.
 */

/**
 * Search through all AI Windows to find the tab with the matching URL.
 *
 * @param {string} url
 * @returns {Tab | null}
 */
export function getTabWithURL(url) {
  for (const win of lazy.BrowserWindowTracker.orderedWindows) {
    if (!lazy.AIWindow.isAIWindowActive(win) || win.closed || !win.gBrowser) {
      continue;
    }

    for (const tab of win.gBrowser.tabs) {
      if (tab?.linkedBrowser?.currentURI?.spec === url) {
        return tab;
      }
    }
  }

  return null;
}
