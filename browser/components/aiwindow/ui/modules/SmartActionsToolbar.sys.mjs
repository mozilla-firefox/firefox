/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Manages page actions and suggestion requests for the Suggestions Bar.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { ACTION_TYPES } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs";

/**
 * @import { Suggestion } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs"
 * @import { ToolbarAction } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs"
 */

const TOOLBAR_ID = "smart-actions-toolbar";
const PROMPT_PREF = "browser.smartwindow.actionsToolbar.prompt";

/**
 * @typedef {object} SuggestionRequest
 * @property {Suggestion[]} [suggestions] - Absent when the request failed.
 */

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  generateFromPrompt:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "SmartActionsToolbar",
      maxLogLevelPref: "browser.smartwindow.actionsToolbar.logLevel",
    }),
  // How many buttons show in all, so their labels fit.
  actionCount: { pref: "browser.smartwindow.actionsToolbar.actionCount" },
  enabled: {
    pref: "browser.smartwindow.actionsToolbar.enabled",
    onUpdate: () => SmartActionsToolbar.updateAll(),
  },
  // Template for the selected chat model, which answers with JSON actions that
  // each have a type, a label and an optional detail.
  // TODO: Bug 2093449 - review the page content the default prompt includes
  prompt: {
    pref: PROMPT_PREF,
    onUpdate: forgetSuggestions,
  },
  // How long a new page stays before asking, so pages left right away don't
  // ask.
  refreshDelayMs: { pref: "browser.smartwindow.actionsToolbar.refreshDelayMs" },
});

/**
 * The toolbar's state in one window.
 */
class ToolbarWindow {
  /** @type {?AbortController} */
  controller = null;
  listening = false;
  /**
   * The page the actions are for, or null when it can't have any.
   *
   * @type {?string}
   */
  page = null;
  // TODO: Bug 2092109 - proper cache including titles to reuse actions
  /**
   * The last request for suggestions for the page.
   *
   * @type {?SuggestionRequest}
   */
  request = null;
  /** @type {?string} */
  loadingPage = null;

  /**
   * @param {ChromeWindow} win
   */
  constructor(win) {
    this.win = win;
    // Tabbrowser also sends onLocationChange on tab switches.
    this.progressListener = {
      onLocationChange: () => SmartActionsToolbar.update(win),
    };
  }

  /**
   * @param {boolean} follow - Whether to follow navigation.
   */
  followNavigation(follow) {
    if (follow === this.listening) {
      return;
    }
    this.listening = follow;
    if (follow) {
      this.win.gBrowser.addProgressListener(this.progressListener);
    } else {
      this.win.gBrowser.removeProgressListener(this.progressListener);
    }
  }

  /**
   * Drops the page's suggestions, so update treats the page as new and asks
   * again.
   */
  forget() {
    this.request = null;
    this.page = null;
  }

  uninit() {
    this.controller?.abort();
    this.followNavigation(false);
  }
}

/** @type {WeakMap<ChromeWindow, ToolbarWindow>} */
const windowStates = new WeakMap();

/**
 * Drops every window's suggestions, for a change to what asking would send.
 */
function forgetSuggestions() {
  for (const win of ChromeUtils.nondeterministicGetWeakMapKeys(windowStates)) {
    windowStates.get(win).forget();
  }
  SmartActionsToolbar.updateAll();
}

/**
 * What each window's buttons are running, by what they do rather than by
 * action, since a redraw rebuilds the actions. A click doesn't start one of
 * these again.
 *
 * @type {WeakMap<Document, Set<string>>}
 */
const runningActions = new WeakMap();

/**
 * @param {ChromeWindow} win
 * @returns {boolean} Whether this window is eligible for the bar. Consent is
 *   checked per page, since granting it doesn't call update.
 */
function canShow(win) {
  return (
    lazy.enabled &&
    lazy.AIWindow.isAIWindowEnabled() &&
    lazy.AIWindow.isAIWindowActive(win)
  );
}

/**
 * @param {ChromeWindow} win
 * @returns {boolean} Whether the toolbar follows navigation in this window.
 */
function isActive(win) {
  return canShow(win);
}

/**
 * @param {Document} doc
 * @param {ToolbarAction} action
 * @param {MouseEvent} [event] - The click that activated the action.
 * @returns {?Promise<unknown>} The action's result, if started.
 */
function runAction(doc, action, event) {
  const key = action.label;
  if (!runningActions.has(doc)) {
    runningActions.set(doc, new Set());
  }
  const running = runningActions.get(doc);
  if (running.has(key)) {
    return null;
  }
  running.add(key);
  return (async () => action.run(event))().finally(() => running.delete(key));
}

/**
 * @param {MozBrowser} browser
 * @returns {?string} What the actions depend on, or null when the page can't
 *   have any. Fragment changes keep the same actions.
 */
function contextKey(browser) {
  const uri = browser.currentURI;
  if (
    !lazy.AIWindow.isEnabled ||
    (!uri.schemeIs("http") && !uri.schemeIs("https"))
  ) {
    return null;
  }
  return uri.specIgnoringRef;
}

/**
 * @param {MozTabbrowserTab} tab - The tab whose page to ask about.
 * @param {AbortSignal} signal
 * @returns {Promise<Suggestion[]>}
 */
async function requestSuggestions(tab, signal) {
  return lazy.generateFromPrompt(
    tab,
    SmartActionsToolbar.prompt,
    Object.keys(ACTION_TYPES),
    lazy.actionCount,
    signal
  );
}

/**
 * Asks the model for the suggestions for a tab's page.
 *
 * @param {ToolbarWindow} state
 * @param {MozTabbrowserTab} tab
 * @param {number} [delayMs] - How long to wait before asking.
 */
async function suggest(state, tab, delayMs = 0) {
  const { win } = state;
  const { page } = state;
  state.controller = new AbortController();
  const { signal } = state.controller;
  state.loadingPage = page;
  SmartActionsToolbar.update(win);
  if (delayMs) {
    await new Promise(resolve => win.setTimeout(resolve, delayMs));
    if (signal.aborted) {
      return;
    }
  }
  /** @type {SuggestionRequest} */
  const request = {};
  try {
    request.suggestions = await requestSuggestions(tab, signal);
  } catch (error) {
    if (!signal.aborted) {
      lazy.console.error("Failed to suggest smart actions:", error);
    }
  }
  if (signal.aborted) {
    return;
  }
  state.loadingPage = null;
  state.request = request;
  SmartActionsToolbar.update(win);
}

/**
 * @param {ChromeWindow} win
 * @param {Suggestion[]} [suggestions]
 * @returns {ToolbarAction[]}
 */
function modelActions(win, suggestions = []) {
  // Built for the page shown now, so the title has had time to load.
  return suggestions.map(({ type, label, detail }) =>
    ACTION_TYPES[type].build(win, label, detail?.trim() || label)
  );
}

/**
 * @param {ToolbarWindow} state
 * @returns {?ToolbarAction[]} The suggestions for the page, or null while they
 *   load.
 */
function suggestionActions(state) {
  const { win } = state;
  if (state.loadingPage == state.page) {
    return null;
  }
  return modelActions(win, state.request?.suggestions);
}

/**
 * @param {Document} doc
 * @returns {MozButton} A toolbar button running its current action.
 */
function createButton(doc) {
  const button = doc.createElement("moz-button");
  button.type = "toolbar";
  button.size = "small";
  // Disabling the button while its action runs would drop the focus.
  const onClick = event => {
    const action = button.smartAction;
    if (
      event.type == "auxclick" &&
      (event.button != 1 || !action.supportsMiddleClick)
    ) {
      return;
    }
    runAction(doc, action, event);
  };
  button.addEventListener("click", onClick);
  button.addEventListener("auxclick", onClick);
  return button;
}

/**
 * @param {ChromeWindow} win
 * @param {MozButton[]} buttons - In focus order.
 */
function focusAvailableAction(win, buttons) {
  const available = buttons.find(button => !button.disabled);
  (available ?? win.gBrowser.selectedBrowser).focus();
}

/** @type {WeakMap<Element, number>} How often each toolbar was drawn. */
const draws = new WeakMap();

/**
 * Updates the buttons in place, so a redraw keeps the focus and the labels.
 *
 * @param {ChromeWindow} win
 * @param {?ToolbarAction[]} [actions] - Omitted to hide, null while loading.
 * @returns {boolean} Whether this draw was applied.
 */
function render(win, actions) {
  const doc = win.document;
  let toolbar = doc.getElementById(TOOLBAR_ID);
  if (!toolbar) {
    if (actions === undefined) {
      return false;
    }
    // TODO: Bug 2092110 - proper toolbar instead of inserting it
    win.windowUtils.loadSheetUsingURIString(
      "chrome://browser/content/aiwindow/smart-actions-toolbar.css",
      Ci.nsIDOMWindowUtils.AUTHOR_SHEET
    );
    toolbar = doc.createXULElement("toolbar");
    toolbar.id = TOOLBAR_ID;
    toolbar.className = "browser-toolbar";
    toolbar.setAttribute("fullscreentoolbar", "true");
    doc.l10n.setAttributes(toolbar, "smart-actions-toolbar");
    doc.getElementById("nav-bar").after(toolbar);
  }

  const draw = (draws.get(toolbar) ?? 0) + 1;
  draws.set(toolbar, draw);
  if (actions === undefined) {
    const hadFocus = toolbar.contains(doc.activeElement);
    toolbar.hidden = true;
    if (hadFocus) {
      win.gBrowser.selectedBrowser.focus();
    }
    return draws.get(toolbar) === draw;
  }
  if (!actions) {
    const buttons = [...toolbar.querySelectorAll(":scope > moz-button")];
    if (buttons.some(button => button.contains(doc.activeElement))) {
      win.gBrowser.selectedBrowser.focus();
    }
    buttons.forEach(button => button.remove());
    if (!toolbar.querySelector(".smart-actions-loading")) {
      const loading = doc.createElement("span");
      loading.className = "smart-actions-loading";
      doc.l10n.setAttributes(loading, "smart-actions-loading");
      toolbar.append(loading);
    }
    toolbar.hidden = false;
    return true;
  }
  const buttons = [...toolbar.querySelectorAll(":scope > moz-button")];
  // Creating a window's first moz-button imports its module, which runs
  // pending promise jobs, so a newer draw can run meanwhile and wins.
  const created = Array.from(
    { length: Math.max(0, actions.length - buttons.length) },
    () => createButton(doc)
  );
  if (draws.get(toolbar) !== draw) {
    return false;
  }
  toolbar.append(...created);
  buttons.push(...created);
  toolbar.hidden = !actions.length;

  toolbar.querySelector(".smart-actions-loading")?.remove();
  actions.forEach((action, index) => {
    const button = buttons[index];
    button.smartAction = action;
    button.iconSrc = action.iconSrc;
    button.label = action.label;
    // The whole label, when it doesn't fit.
    button.setAttribute("tooltiptext", action.label);
  });
  const removed = buttons.slice(actions.length);
  const hadFocus = removed.some(button => button.contains(doc.activeElement));
  removed.forEach(button => button.remove());
  if (hadFocus) {
    focusAvailableAction(win, buttons.slice(0, actions.length).reverse());
  }
  return draws.get(toolbar) === draw;
}

export const SmartActionsToolbar = {
  /**
   * @returns {string} The prompt template, using the default for an empty
   *   override.
   */
  get prompt() {
    return (
      lazy.prompt ||
      Services.prefs.getDefaultBranch("").getStringPref(PROMPT_PREF)
    );
  },

  /**
   * @param {ChromeWindow} win
   */
  init(win) {
    windowStates.set(win, new ToolbarWindow(win));
    this.update(win);
  },

  /**
   * @param {ChromeWindow} win
   */
  uninit(win) {
    windowStates.get(win)?.uninit();
    windowStates.delete(win);
  },

  /**
   * Adds Suggestions Bar entries when available. The menu removes items tagged
   * with toolbarId before rebuilding.
   *
   * @param {XULPopupElement} _popup - The toolbar menu, or another menu
   *   listing the toolbars.
   * @param {Element} _before - The item the toolbars' items go before.
   */
  fillToolbarMenu(_popup, _before) {},

  updateAll() {
    for (const win of ChromeUtils.nondeterministicGetWeakMapKeys(
      windowStates
    )) {
      if (!win.closed) {
        this.update(win);
      }
    }
  },

  /**
   * Follows navigation only while the toolbar can show, and shows the actions
   * for the page, or hides the toolbar when it has none.
   *
   * @param {ChromeWindow} win
   */
  update(win) {
    const state = windowStates.get(win);
    if (!state) {
      return;
    }
    const tab = win.gBrowser.selectedTab;
    const browser = tab.linkedBrowser;
    const listen = isActive(win);
    state.followNavigation(listen);
    const page = listen ? contextKey(browser) : null;
    if (page !== state.page) {
      state.page = page;
      state.controller?.abort();
      state.loadingPage = null;
      state.request = null;
      if (page) {
        suggest(state, tab, lazy.refreshDelayMs);
        return;
      }
    }
    if (!page) {
      render(win);
      return;
    }
    render(win, suggestionActions(state)?.slice(0, lazy.actionCount) ?? null);
  },
};
