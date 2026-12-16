/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The catalog of actions the smart actions toolbar can show: how each type
 * runs and when it's available, whether the model suggested it or the toolbar
 * found it on the device.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * @typedef {object} ToolbarAction
 * @property {boolean} [busy] - Whether clicking it does nothing until its
 *   work finishes. The button keeps the focus, unlike a disabled one.
 * @property {string} [iconSrc] - Icon shown before the label.
 * @property {string} [l10nId] - Fluent id for the button's text or tooltip.
 * @property {string} [label] - Text supplied by the action.
 * @property {(event?: MouseEvent) => ?Promise<void>} run - Runs the action and
 *   defers another activation until a returned promise settles.
 * @property {boolean} [supportsMiddleClick] - Whether middle click runs it.
 */

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  // Whether a chat continues the sidebar's chat, or starts a new one each
  // time.
  continueChat: { pref: "browser.smartwindow.actionsToolbar.continueChat" },
  // Whether a search opens in a new tab without a modifier key, rather than in
  // the current one.
  openSearchInTab: {
    pref: "browser.smartwindow.actionsToolbar.openSearchInTab",
  },
});

/**
 * Each type of action: how to build it, and whether the Smart Window feature
 * it offers is available in the window. Types that can run their label
 * ignore the detail, so a generated detail can't make a button do something
 * other than what it says.
 *
 * @type {Record<
 *   string,
 *   {
 *     build: (
 *       win: ChromeWindow,
 *       label: string,
 *       detail: string
 *     ) => ToolbarAction,
 *     available?: (win: ChromeWindow) => boolean,
 *   }
 * >}
 */
export const ACTION_TYPES = {
  chat: { build: chatAction },
  jump: { build: jumpAction },
  search: { build: searchAction },
};

/**
 * @param {ChromeWindow} win
 * @param {string} label - Button text, also the message sent.
 * @returns {ToolbarAction} Asks about this page in the sidebar's chat, or
 *   scrolls to where it already asked.
 */
function chatAction(win, label) {
  const url = win.gBrowser.currentURI.spec;
  return {
    label,
    iconSrc: "chrome://browser/content/aiwindow/assets/ask-icon.svg",
    run: () =>
      lazy.AIWindowUI.submitToSidebarChat(
        win,
        {
          text: label,
          submitType: "toolbar",
          contextMentions: [
            { type: "currentTab", url, label: win.gBrowser.selectedTab.label },
          ],
          contextPageUrl: URL.parse(url),
        },
        { continueChat: lazy.continueChat }
      ),
  };
}

/**
 * @param {ChromeWindow} win
 * @param {string} label - Button text.
 * @param {string} text - The #id of a section the page links to, or text on
 *   the page to scroll to and highlight.
 * @returns {ToolbarAction} Scrolls to that part of the page.
 */
function jumpAction(win, label, text) {
  const fragment = text.startsWith("#")
    ? text
    : `#:~:text=${encodeURIComponent(text.replace(/\s+/g, " ")).replace(/-/g, "%2D")}`;
  return {
    label,
    iconSrc: "chrome://global/skin/icons/arrow-down.svg",
    run: () => {
      const browser = win.gBrowser.selectedBrowser;
      browser.loadURI(
        Services.io.newURI(win.gBrowser.currentURI.specIgnoringRef + fragment),
        { triggeringPrincipal: browser.contentPrincipal }
      );
      // Like a skip link, so keyboard and screen reader users continue there.
      browser.focus();
    },
  };
}

/**
 * @param {ChromeWindow} win
 * @param {string} label - Button text, also the search terms.
 * @returns {ToolbarAction} Searches with the default engine.
 */
function searchAction(win, label) {
  return {
    label,
    iconSrc: "chrome://global/skin/icons/search-glass.svg",
    supportsMiddleClick: true,
    run: event => {
      let where = lazy.BrowserUtils.whereToOpenLink(event, false, true);
      let inBackground = null;
      // A middle click keeps the browser's middle-click destination.
      if (where == "current" && event?.button != 1 && lazy.openSearchInTab) {
        where = "tab";
        inBackground = false;
      }
      return lazy.AIWindow.performSearch(label, win, null, {
        sapSource: "smartwindow_actions",
        where,
        inBackground,
      });
    },
  };
}
