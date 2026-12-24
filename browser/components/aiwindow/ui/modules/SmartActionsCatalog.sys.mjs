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
 * @property {boolean} [disabled] - Whether the button can't be clicked.
 * @property {string} [iconSrc] - Icon shown before the label.
 * @property {object} [l10nArgs] - Arguments for l10nId.
 * @property {string} [l10nId] - Fluent id for the button's text or tooltip.
 * @property {string} [label] - Text supplied by the action.
 * @property {string} [popup] - What kind of popup the button opens.
 * @property {Array<{iconSrc: string}>} [previewIcons] - Favicons to show with
 *   a journey headline.
 * @property {(event?: MouseEvent) => ?Promise<void>} run - Runs the action and
 *   defers another activation until a returned promise settles.
 * @property {"local" | "model"} [source] - Whether the browser found it on
 *   the device, from what it knows about the page, or the model suggested
 *   it. The button asking for suggestions has none.
 * @property {Suggestion} [suggestion] - What the model answered, for a model's
 *   action.
 * @property {boolean} [supportsMiddleClick] - Whether middle click runs it.
 * @property {string} [tooltipId] - Fluent id for a model's action, whose
 *   tooltip says what kind of action it is.
 * @property {string} [type] - The feature the action offers.
 */

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  MONITOR_WIDGET_ID:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowToolbarButtons.sys.mjs",
  MonitorPanel:
    "moz-src:///browser/components/aiwindow/ui/modules/MonitorPanel.sys.mjs",
  parsePrefList:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  aitabEnabled: { pref: "browser.smartwindow.aitab.enabled" },
  // Whether a chat continues the sidebar's chat, or starts a new one each
  // time.
  continueChat: { pref: "browser.smartwindow.actionsToolbar.continueChat" },
  // Lets the model suggest every type, for trying them out.
  experimental: { pref: "browser.smartwindow.actionsToolbar.experimental" },
  modelTypes: {
    pref: "browser.smartwindow.actionsToolbar.modelTypes",
    transform: value => lazy.parsePrefList(value),
  },
  // Whether a search opens in a new tab without a modifier key, rather than in
  // the current one.
  openSearchInTab: {
    pref: "browser.smartwindow.actionsToolbar.openSearchInTab",
  },
});

/**
 * Each type of action: how to build it, whether the Smart Window feature it
 * offers is available in the window, and the Fluent id for a model's
 * suggestion of it, whose tooltip says what kind of action it is, which only
 * its icon shows. Types that can run their label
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
 *     tooltipId: string,
 *   }
 * >}
 */
export const ACTION_TYPES = {
  chat: { build: chatAction, tooltipId: "smart-actions-model-chat" },
  jump: { build: jumpAction, tooltipId: "smart-actions-model-jump" },
  search: { build: searchAction, tooltipId: "smart-actions-model-search" },
  smart_page: {
    available: () => lazy.aitabEnabled,
    build: (win, label) => smartPageSuggestion(win, { label }),
    tooltipId: "smart-actions-model-smart-page",
  },
  watch: {
    // Monitors open from the Tasks button, so there is none without it.
    available: win => !!win.document.getElementById(lazy.MONITOR_WIDGET_ID),
    build: (win, label, condition) =>
      watchSuggestion(win, { condition, label }),
    tooltipId: "smart-actions-model-watch",
  },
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
    iconSrc: "chrome://browser/content/aiwindow/assets/ask-icon.svg",
    label,
    run: () =>
      lazy.AIWindowUI.submitToSidebarChat(
        win,
        {
          contextMentions: [
            { label: win.gBrowser.selectedTab.label, type: "currentTab", url },
          ],
          contextPageUrl: URL.parse(url),
          // The model wrote the label from what the page and other tabs say.
          privateData: true,
          submitType: "toolbar",
          text: label,
          untrustedInput: true,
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
export function jumpAction(win, label, text) {
  const fragment = text.startsWith("#")
    ? text
    : `#:~:text=${encodeURIComponent(text.replace(/\s+/g, " ")).replace(/-/g, "%2D")}`;
  return {
    iconSrc: "chrome://global/skin/icons/arrow-down.svg",
    label,
    run: () => {
      const browser = win.gBrowser.selectedBrowser;
      browser.loadURI(
        Services.io.newURI(win.gBrowser.currentURI.specIgnoringRef + fragment),
        { triggeringPrincipal: browser.contentPrincipal }
      );
      // Like a skip link, so keyboard and screen reader users continue there.
      browser.focus();
    },
    type: "jump",
  };
}

/**
 * @param {ChromeWindow} win
 * @param {string} label - Button text, also the search terms.
 * @returns {ToolbarAction} Searches with the default engine.
 */
function searchAction(win, label) {
  return {
    iconSrc: "chrome://global/skin/icons/search-glass.svg",
    label,
    run: event => {
      let where = lazy.BrowserUtils.whereToOpenLink(event, false, true);
      let inBackground = null;
      // A middle click keeps the browser's middle-click destination.
      if (where == "current" && event?.button != 1 && lazy.openSearchInTab) {
        where = "tab";
        inBackground = false;
      }
      return lazy.AIWindow.performSearch(label, win, null, {
        inBackground,
        sapSource: "smartwindow_actions",
        where,
      });
    },
    supportsMiddleClick: true,
  };
}

/**
 * @param {ChromeWindow} win
 * @param {Set<string>} disabled - Action types the user turned off.
 * @returns {string[]} Available action types the model can suggest: those
 *   in modelTypes, or any while experimental.
 */
export function suggestionTypes(win, disabled) {
  return Object.keys(ACTION_TYPES).filter(
    type =>
      (lazy.experimental || lazy.modelTypes.has(type)) &&
      !disabled.has(type) &&
      (ACTION_TYPES[type].available?.(win) ?? true)
  );
}

/**
 * @param {ChromeWindow} win
 * @param {object} options
 * @param {string} [options.condition] - The model's suggested condition.
 * @param {string} [options.conditionId] - Fluent id for the local action's condition.
 * @param {object} [options.l10nArgs] - Arguments for the label and condition.
 * @param {string} [options.l10nId] - The local action's label.
 * @param {string} [options.label] - The model's button text.
 * @returns {ToolbarAction} Opens the monitor create form for this page.
 */
export function watchSuggestion(
  win,
  { condition, conditionId, l10nArgs, l10nId, label }
) {
  return {
    iconSrc: "chrome://browser/content/aiwindow/assets/agent-watch.svg",
    l10nArgs,
    l10nId,
    label,
    popup: "dialog",
    run: async () =>
      lazy.MonitorPanel.showCreateForm(win, {
        condition:
          condition ??
          (await win.document.l10n.formatValue(conditionId, l10nArgs)),
      }),
    type: "watch",
  };
}

export const SMART_PAGE_ACTION = {
  iconSrc: "chrome://browser/content/aiwindow/assets/smart-page-16.svg",
  type: "smart_page",
};

/**
 * @param {ChromeWindow} win
 * @param {object} options
 * @param {string} [options.focusId] - Fluent id for the local action's focus.
 * @param {object} [options.l10nArgs] - Arguments for the label and focus.
 * @param {string} [options.l10nId] - The local action's label.
 * @param {string} [options.label] - The model's button text and page focus.
 * @returns {ToolbarAction} Makes a Smart Page from this page.
 */
export function smartPageSuggestion(win, { focusId, l10nArgs, l10nId, label }) {
  const url = win.gBrowser.currentURI.specIgnoringRef;
  return {
    ...SMART_PAGE_ACTION,
    label,
    l10nId,
    l10nArgs,
    // Keep the promise pending until creation finishes or stops so another
    // click can't start a second Smart Page.
    run: async () =>
      lazy.AIWindow.createAITab(
        win,
        [url],
        "toolbar",
        label ?? (await win.document.l10n.formatValue(focusId, l10nArgs))
      ),
  };
}
