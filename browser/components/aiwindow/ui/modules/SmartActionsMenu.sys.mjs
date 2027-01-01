/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Builds the suggestions toolbar's menu items, including experimental
 * controls for trying suggestions and sharing the model's answer.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * @import { ToolbarAction } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs"
 */

const PREFS = {
  autoSuggest: "browser.smartwindow.actionsToolbar.autoSuggest",
  blockedActions: "browser.smartwindow.actionsToolbar.blockedActions",
  continueChat: "browser.smartwindow.actionsToolbar.continueChat",
  disabledActions: "browser.smartwindow.actionsToolbar.disabledActions",
  experimental: "browser.smartwindow.actionsToolbar.experimental",
  experimentalMenu: "browser.smartwindow.actionsToolbar.experimentalMenu",
  localActions: "browser.smartwindow.actionsToolbar.localActions",
  moveChatsToSidebar: "browser.smartwindow.actionsToolbar.moveChatsToSidebar",
  openSearchInTab: "browser.smartwindow.actionsToolbar.openSearchInTab",
  sidebarMenu: "browser.smartwindow.actionsToolbar.sidebarMenu",
  skipPlaceholders: "browser.smartwindow.actionsToolbar.skipPlaceholders",
  visible: "browser.smartwindow.actionsToolbar.visible",
};

const prefValues = XPCOMUtils.declareLazy(
  Object.fromEntries(
    Object.entries(PREFS).map(([name, pref]) => [name, { pref }])
  )
);

const lazy = XPCOMUtils.declareLazy({
  ClipboardHelper: {
    service: "@mozilla.org/widget/clipboardhelper;1",
    iid: Ci.nsIClipboardHelper,
  },
  loadSuggestionsPrompt:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  parsePrefList:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  readStructuredMetadata:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  SmartActionsGlean:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsGlean.sys.mjs",
  SmartActionsToolbar:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "SmartActionsMenu",
      maxLogLevelPref: "browser.smartwindow.actionsToolbar.logLevel",
    }),
});

const VISIBILITY_MARKUP = `
  <menu data-l10n-id="smart-actions-visibility">
    <menupopup>
      <menuitem data-l10n-id="smart-actions-always-show" data-visible="true" type="radio"/>
      <menuitem data-l10n-id="smart-actions-never-show" data-visible="false" type="radio"/>
    </menupopup>
  </menu>`;

const OPTIONS_MARKUP = `
  <menuitem data-command="suggestAgain" data-l10n-id="smart-actions-refresh"/>
  <menuseparator/>
  ${VISIBILITY_MARKUP}
  <menu data-l10n-id="smart-actions-customize">
    <menupopup>
      <menuitem data-action="chat" data-l10n-id="smart-actions-customize-chat"
                type="checkbox"/>
      <menuitem data-action="search" data-l10n-id="smart-actions-customize-search"
                type="checkbox"/>
      <menuitem data-action="jump" data-l10n-id="smart-actions-customize-jump"
                type="checkbox"/>
      <menuitem data-action="watch" data-l10n-id="smart-actions-customize-watch"
                type="checkbox"/>
      <menuitem data-action="smart_page" data-l10n-id="smart-actions-customize-smart-page"
                type="checkbox"/>
      <menuitem data-action="group" data-l10n-id="smart-actions-customize-group"
                type="checkbox"/>
      <menuitem data-action="back_to_results" data-l10n-id="smart-actions-customize-back"
                type="checkbox"/>
      <menuitem data-action="resume" data-l10n-id="smart-actions-customize-resume"
                type="checkbox"/>
    </menupopup>
  </menu>
  <menuitem data-l10n-id="smart-actions-experimental" data-pref="experimental"
            type="checkbox"/>`;

/**
 * Items with data-for show only for a button whose action has that source, or
 * any source for "action". Customize Suggestions controls action types.
 * The prompt submenu controls which inputs the model gets.
 */
const EXPERIMENTAL_MARKUP = `
  <menuitem data-for="local" data-l10n-id="smart-actions-menu-from-local" disabled="true"
            role="note"/>
  <menuitem data-for="model" data-l10n-id="smart-actions-menu-from-model" disabled="true"
            role="note"/>
  <menuitem data-command="copyAction" data-for="action"
            data-l10n-id="smart-actions-menu-copy-action"/>
  <menuseparator data-for="action"/>
  <menuitem data-l10n-id="smart-actions-menu-auto-suggest" data-pref="autoSuggest"
            type="checkbox"/>
  <menuitem data-l10n-id="smart-actions-menu-local-actions" data-pref="localActions"
            type="checkbox"/>
  <menuitem data-l10n-id="smart-actions-menu-search-in-tab" data-pref="openSearchInTab"
            type="checkbox"/>
  <menuitem data-l10n-id="smart-actions-menu-continue-chat" data-pref="continueChat"
            type="checkbox"/>
  <menuitem data-l10n-id="smart-actions-menu-chats-to-sidebar" data-pref="moveChatsToSidebar"
            type="checkbox"/>
  <menuitem data-l10n-id="smart-actions-menu-sidebar-menu" data-pref="sidebarMenu"
            type="checkbox"/>
  <menu data-l10n-id="smart-actions-menu-prompt" hidden="true">
    <menupopup data-prompts=""/>
  </menu>
  <menuseparator/>
  <menuitem data-command="copyDetails"
            data-l10n-id="smart-actions-menu-copy-details"/>
  <menuitem data-command="copyPrompts"
            data-l10n-id="smart-actions-menu-copy-prompts"/>
  <menuseparator/>
  <menuitem data-command="hideExperimental"
            data-l10n-id="smart-actions-menu-hide-experimental"/>`;

/**
 * @param {object} value
 */
function copyJSON(value) {
  lazy.ClipboardHelper.copyString(JSON.stringify(value, null, 2));
}

const COMMANDS = {
  copyAction: (_win, { action, label }) =>
    copyJSON({
      source: action.source,
      ...(action.suggestion ?? { label, type: action.type }),
    }),
  copyDetails: async win =>
    copyJSON({
      ...lazy.SmartActionsToolbar.debugDetails(win),
      // What the page declares now, which pageInfo can be out of date with.
      metadata: await lazy.readStructuredMetadata(win.gBrowser.selectedBrowser),
    }),
  copyPrompts: win => copyJSON(lazy.SmartActionsToolbar.sentPrompts(win)),
  hideExperimental: () =>
    Services.prefs.setBoolPref(PREFS.experimentalMenu, false),
  suggestAgain: win => lazy.SmartActionsToolbar.suggestAgain(win),
};

/**
 * Adds a checkbox for each optional input in the prompt.
 *
 * @param {XULPopupElement} popup - The prompt submenu.
 */
async function fillPromptMenu(popup) {
  const { system, user } = await lazy.loadSuggestionsPrompt();
  const skipped = lazy.parsePrefList(prefValues.skipPlaceholders);
  const keys = [
    ...new Set(
      Array.from((system + user).matchAll(/\{#(\w+)\}/g), ([, key]) => key)
    ),
  ]
    .filter(key => !key.startsWith("can_"))
    .sort();
  for (const key of keys) {
    const item = popup.ownerDocument.createXULElement("menuitem");
    item.setAttribute("type", "checkbox");
    // The placeholder's name, as the prompt has it, so not translated.
    item.setAttribute("label", `{${key}}`);
    item.dataset.placeholder = key;
    item.toggleAttribute("checked", !skipped.has(key));
    popup.append(item);
  }
  popup.parentNode.hidden = !keys.length;
}

/**
 * @param {ChromeWindow} win
 * @param {XULElement} item - The chosen item.
 * @param {?{ action: ToolbarAction, label: string }} shown - What the button
 *   the menu opened on showed then.
 */
function onCommand(win, item, shown) {
  const { action, command, pref, placeholder } = item.dataset;
  if (pref) {
    Services.prefs.setBoolPref(PREFS[pref], item.hasAttribute("checked"));
  } else if (action || placeholder) {
    const name = action ? "disabledActions" : "skipPlaceholders";
    const skipped = lazy.parsePrefList(prefValues[name]);
    const key = action ?? placeholder;
    if (item.hasAttribute("checked")) {
      skipped.delete(key);
    } else {
      skipped.add(key);
    }
    Services.prefs.setStringPref(PREFS[name], [...skipped].join(","));
  } else if (command) {
    COMMANDS[command](win, shown);
  }
}

/**
 * @param {DocumentFragment} items - Includes the Suggestions Toolbar submenu.
 * @param {string} source - Where the visibility choice was made.
 */
function setupVisibility(items, source) {
  for (const item of items.querySelectorAll("[data-visible]")) {
    const visible = item.dataset.visible == "true";
    item.toggleAttribute("checked", prefValues.visible == visible);
    item.addEventListener("command", () =>
      lazy.SmartActionsGlean.setVisible(visible, source)
    );
  }
}

export const SmartActionsMenu = {
  /**
   * @param {ChromeWindow} win
   * @returns {XULElement} The visibility submenu for the toolbar context menu.
   */
  createVisibilityMenu(win) {
    const items = win.MozXULElement.parseXULToFragment(VISIBILITY_MARKUP);
    setupVisibility(items, "toolbar_menu");
    const menu = items.firstElementChild;
    menu.addEventListener("popupshowing", () =>
      lazy.SmartActionsGlean.recordMenuShown("toolbar_menu", {
        experimental: false,
      })
    );
    menu.addEventListener("command", event =>
      lazy.SmartActionsGlean.recordMenuCommand(event.target, "toolbar_menu")
    );
    return menu;
  },

  /**
   * Builds the bar's options and any experimental items.
   *
   * @param {XULPopupElement} popup - The bar's menu, opened on the bar.
   * @param {"options_button"|"context"} menu - What opened it, for telemetry.
   * @returns {DocumentFragment} The menu items.
   */
  createOptionsItems(popup, menu) {
    const win = popup.documentGlobal;
    const items = win.MozXULElement.parseXULToFragment(OPTIONS_MARKUP);
    setupVisibility(items, "options_menu");
    items.querySelector("[data-pref=experimental]").hidden =
      !prefValues.experimentalMenu;
    if (prefValues.experimental && prefValues.experimentalMenu) {
      items.append(
        popup.ownerDocument.createXULElement("menuseparator"),
        win.MozXULElement.parseXULToFragment(EXPERIMENTAL_MARKUP)
      );
    }
    const button = popup.triggerNode?.closest("moz-button");
    // Read now, since the button's action can change while the menu is open.
    const shown = button && {
      action: button.smartAction,
      label: button.label ?? button.smartAction.label,
    };
    const source = shown?.action.source;
    for (const item of items.querySelectorAll("[data-for]")) {
      const { for: shownFor } = item.dataset;
      item.hidden = !source || (shownFor != "action" && shownFor != source);
    }
    for (const item of items.querySelectorAll("[data-pref]")) {
      item.toggleAttribute("checked", prefValues[item.dataset.pref]);
    }
    const disabled = lazy.parsePrefList(prefValues.disabledActions);
    const blocked = lazy.parsePrefList(prefValues.blockedActions);
    for (const item of items.querySelectorAll("[data-action]")) {
      item.toggleAttribute("checked", !disabled.has(item.dataset.action));
      item.hidden = blocked.has(item.dataset.action);
    }
    const customize = items.querySelector(
      '[data-l10n-id="smart-actions-customize"]'
    );
    customize.hidden = !customize.querySelector("[data-action]:not([hidden])");
    lazy.SmartActionsGlean.recordMenuShown(menu, {
      experimental: prefValues.experimental && prefValues.experimentalMenu,
      on: shown?.action,
    });
    const prompts = items.querySelector("[data-prompts]");
    if (prompts) {
      fillPromptMenu(prompts).catch(error =>
        lazy.console.error("Failed to load the prompt menu:", error)
      );
    }
    for (const item of items.children) {
      item.addEventListener("command", event => {
        lazy.SmartActionsGlean.recordMenuCommand(event.target, menu);
        onCommand(win, event.target, shown);
      });
    }
    return items;
  },
};
