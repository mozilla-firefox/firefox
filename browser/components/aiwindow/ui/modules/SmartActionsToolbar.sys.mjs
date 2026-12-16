/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Manages page actions and suggestion requests for the Suggestions Bar.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  ACTION_TYPES,
  suggestionTypes,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs";
import {
  dependsOnOtherTabs,
  localActions,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsLocal.sys.mjs";
import {
  pageInfo,
  pageInfoRead,
  waitingForPageInfo,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs";

/**
 * @import { Suggestion, SuggestionRequests } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs"
 * @import { ToolbarAction } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs"
 */

const TOOLBAR_ID = "smart-actions-toolbar";
// Tab changes that can change which tabs a page compares or groups with.
const TAB_EVENTS = [
  "TabAttrModified",
  "TabClose",
  "TabGrouped",
  "TabHide",
  "TabPinned",
  "TabShow",
  "TabUngrouped",
  "TabUnpinned",
];
const PROMPT_PREF = "browser.smartwindow.actionsToolbar.prompt";

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  generateFromPrompt:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  SuggestionRequests:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "SmartActionsToolbar",
      maxLogLevelPref: "browser.smartwindow.actionsToolbar.logLevel",
    }),
  // How many buttons show in all, so their labels fit.
  actionCount: { pref: "browser.smartwindow.actionsToolbar.actionCount" },
  // Whether the toolbar asks automatically on eligible new pages.
  autoSuggest: { pref: "browser.smartwindow.actionsToolbar.autoSuggest" },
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
  // How long a new page stays before asking on its own, so pages left right
  // away don't ask.
  refreshDelayMs: { pref: "browser.smartwindow.actionsToolbar.refreshDelayMs" },
  // How many pages a window keeps suggestions for.
  suggestionCache: {
    pref: "browser.smartwindow.actionsToolbar.suggestionCache",
    onUpdate: forgetSuggestions,
  },
});

/**
 * The toolbar's state in one window.
 */
class ToolbarWindow {
  listening = false;
  /**
   * The page the actions are for, or null when it can't have any.
   *
   * @type {?string}
   */
  page = null;

  /**
   * @param {ChromeWindow} win
   */
  constructor(win) {
    this.win = win;
    this.update = () => SmartActionsToolbar.update(win);
    // Tabbrowser also sends onLocationChange on tab switches.
    this.progressListener = {
      onLocationChange: this.update,
    };
    const updateIfComparing = () => {
      if (dependsOnOtherTabs(win.gBrowser.selectedBrowser, redrawWindow)) {
        SmartActionsToolbar.update(win);
      }
    };
    this.tabsProgressListener = {
      onLocationChange: (browser, webProgress) => {
        if (webProgress.isTopLevel && browser != win.gBrowser.selectedBrowser) {
          updateIfComparing();
        }
      },
    };
    this.onTabChange = event => {
      if (
        event.type != "TabAttrModified" ||
        event.detail.changed.includes("busy")
      ) {
        updateIfComparing();
      }
    };
  }

  /** @type {?SuggestionRequests} */
  #requests = null;

  /**
   * The window's requests for suggestions by page.
   *
   * @type {SuggestionRequests}
   */
  get requests() {
    return (this.#requests ??= new lazy.SuggestionRequests(
      () => lazy.suggestionCache,
      () => SmartActionsToolbar.update(this.win)
    ));
  }

  /**
   * @param {boolean} follow - Whether to follow navigation.
   */
  followNavigation(follow) {
    if (follow === this.listening) {
      return;
    }
    this.listening = follow;
    const { gBrowser } = this.win;
    if (follow) {
      gBrowser.addProgressListener(this.progressListener);
      gBrowser.addTabsProgressListener(this.tabsProgressListener);
      for (const event of TAB_EVENTS) {
        gBrowser.tabContainer.addEventListener(event, this.onTabChange);
      }
    } else {
      gBrowser.removeProgressListener(this.progressListener);
      gBrowser.removeTabsProgressListener(this.tabsProgressListener);
      for (const event of TAB_EVENTS) {
        gBrowser.tabContainer.removeEventListener(event, this.onTabChange);
      }
      this.#requests?.clear();
    }
  }

  /**
   * Drops the suggestions, so update treats the page as new and asks again
   * when autoSuggest is on.
   */
  forget() {
    this.#requests?.clear();
    this.page = null;
  }

  uninit() {
    this.#requests?.clear();
    this.followNavigation(false);
  }
}

/** @type {WeakMap<ChromeWindow, ToolbarWindow>} */
const windowStates = new WeakMap();

/**
 * Drops every window's suggestions, for a change to what asking would send
 * or to how many pages they are kept for.
 */
function forgetSuggestions() {
  for (const win of ChromeUtils.nondeterministicGetWeakMapKeys(windowStates)) {
    windowStates.get(win).forget();
  }
  SmartActionsToolbar.updateAll();
}

/**
 * Track each tab's running actions across redraws, which replace the action
 * objects, so another click can't start the same action twice.
 *
 * @type {WeakMap<MozBrowser, Set<string>>}
 */
const runningActions = new WeakMap();

/**
 * @param {MozBrowser} browser - A browser whose page now declares more.
 */
function redrawWindow(browser) {
  const win = browser.documentGlobal;
  // Only a window following navigation shows the page's actions.
  if (windowStates.get(win)?.listening) {
    SmartActionsToolbar.update(win);
  }
}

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
 * @param {MozBrowser} browser - The browser whose page the action is for.
 * @param {ToolbarAction} action
 * @param {MouseEvent} [event] - The click that activated the action.
 * @returns {?Promise<unknown>} The action's result, if started.
 */
function runAction(browser, action, event) {
  const key = action.l10nId ?? action.label;
  if (!runningActions.has(browser)) {
    runningActions.set(browser, new Set());
  }
  const running = runningActions.get(browser);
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
 * @param {Document} doc
 * @param {ToolbarAction} action
 * @returns {Promise<string>} The button's label, even when the bar is hidden.
 */
async function actionLabel(doc, action) {
  if (action.label != null) {
    return action.label;
  }
  const [message] = await doc.l10n.formatMessages([
    { id: action.l10nId, args: action.l10nArgs },
  ]);
  return message.attributes.find(attribute => attribute.name == "label").value;
}

/**
 * @param {MozTabbrowserTab} tab - The tab whose page to ask about.
 * @param {AbortSignal} signal
 * @returns {Promise<Suggestion[]>}
 */
async function requestSuggestions(tab, signal) {
  // The prompt names the local actions, which can arrive with the page's
  // read, and reuses what that read found.
  const metadata = await pageInfoRead(tab.linkedBrowser, redrawWindow);
  signal.throwIfAborted();
  const local = localActions(tab.linkedBrowser, redrawWindow);
  return lazy.generateFromPrompt(tab, {
    count: suggestionCount(local),
    getLocalLabels: () =>
      Promise.all(local.map(action => actionLabel(tab.ownerDocument, action))),
    metadata,
    pageInfo: pageInfo(tab.linkedBrowser, redrawWindow),
    prompt: SmartActionsToolbar.prompt,
    signal,
    types: suggestionTypes(tab.documentGlobal),
  });
}

/**
 * @param {ToolbarAction[]} local - The page's local actions.
 * @returns {number} How many of the model's suggestions fit beside them, or
 *   the button asking for them: always at least one.
 */
function suggestionCount(local) {
  return Math.max(1, lazy.actionCount - local.length);
}

/**
 * Asks the model for the suggestions for a tab's page.
 *
 * @param {ToolbarWindow} state
 * @param {MozTabbrowserTab} tab
 * @param {boolean} [automatic] - Whether the request began without a click.
 */
function suggest(state, tab, automatic = false) {
  const { win } = state;
  state.requests.ask(
    contextKey(tab.linkedBrowser),
    tab,
    signal =>
      requestSuggestions(tab, signal).catch(error => {
        if (!signal.aborted) {
          lazy.console.error("Failed to suggest smart actions:", error);
        }
        throw error;
      }),
    automatic ? lazy.refreshDelayMs : 0
  );
  SmartActionsToolbar.update(win);
}

/**
 * @param {ChromeWindow} win
 * @param {Suggestion[]} [suggestions]
 * @returns {ToolbarAction[]}
 */
function modelActions(win, suggestions = []) {
  const types = suggestionTypes(win);
  // Built for the page shown now, so the title has had time to load.
  return suggestions
    .filter(({ type }) => types.includes(type))
    .map(({ type, label, detail }) =>
      ACTION_TYPES[type].build(win, label, detail?.trim() || label)
    );
}

/**
 * @param {ToolbarWindow} state
 * @param {?SuggestionRequest} request
 * @returns {ToolbarAction[]} Model actions or the request-state button.
 */
function suggestionActions(state, request) {
  const { win } = state;
  const actions = modelActions(win, request?.suggestions);
  if (actions.length) {
    return actions;
  }
  const loading = !!request?.loading;
  let l10nId = "smart-actions-suggest";
  if (loading) {
    l10nId = "smart-actions-suggest-loading";
  } else if (request?.error) {
    l10nId = "smart-actions-suggest-error";
  } else if (request?.suggestions) {
    l10nId = "smart-actions-suggest-empty";
  }
  return [
    {
      l10nId,
      iconSrc: loading
        ? undefined
        : "chrome://browser/skin/smart-window-simplified.svg",
      busy: loading,
      run: () => {
        if (!loading) {
          suggest(state, win.gBrowser.selectedTab);
        }
      },
    },
  ];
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
    runAction(doc.defaultView.gBrowser.selectedBrowser, action, event);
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
 * Updates the buttons in place, so a focused button keeps the focus through a
 * redraw, as when the first suggestion replaces the button asking for them.
 *
 * @param {ChromeWindow} win
 * @param {ToolbarAction[]} [actions] - Omitted to hide.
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
    doc.getElementById("PersonalToolbar").after(toolbar);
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
  const buttons = [...toolbar.querySelectorAll(":scope > moz-button")];
  const keyOf = action => action.l10nId ?? action.label;
  const previous = win.gReduceMotion
    ? null
    : new Set(buttons.map(button => keyOf(button.smartAction)));
  let entering = 0;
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

  const focused = buttons.find(button => button.contains(doc.activeElement));
  const focusedKey = focused && keyOf(focused.smartAction);
  actions.forEach((action, index) => {
    const button = buttons[index];
    const key = keyOf(action);
    if (button.smartAction && keyOf(button.smartAction) != key) {
      button.entranceAnimation?.cancel();
    }
    if (
      previous &&
      !previous.has(key) &&
      !action.l10nId?.startsWith("smart-actions-suggest")
    ) {
      button.entranceAnimation = button.animate(
        [
          { opacity: 0, transform: "translateY(-4px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        {
          delay: 25 * entering++,
          duration: 160,
          easing: "ease-out",
          fill: "backwards",
        }
      );
    }
    button.smartAction = action;
    button.iconSrc = action.iconSrc;
    button.ariaHasPopup = action.popup ?? null;
    button.ariaDisabled = action.busy ? "true" : null;
    if (action.l10nId) {
      doc.l10n.setAttributes(button, action.l10nId, action.l10nArgs);
    } else {
      button.removeAttribute("data-l10n-id");
      button.label = action.label;
      // The whole label, when it doesn't fit. An attribute, so that Fluent
      // replaces it when the button gets a Fluent label.
      button.setAttribute("tooltiptext", action.label);
    }
  });
  const removed = buttons.slice(actions.length);
  const hadFocus = removed.some(button => button.contains(doc.activeElement));
  removed.forEach(button => button.remove());
  if (hadFocus) {
    focusAvailableAction(win, buttons.slice(0, actions.length).reverse());
  } else if (focused && keyOf(focused.smartAction) != focusedKey) {
    // An action showing up before the focused one, like one from metadata
    // read late, moves it to the next button, and the focus follows it.
    [...toolbar.querySelectorAll(":scope > moz-button")]
      .find(button => keyOf(button.smartAction) == focusedKey)
      ?.focus();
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
    const dropped = listen && state.requests.dropStale().has(page);
    const enteredPage = page !== state.page || dropped;
    if (enteredPage) {
      state.page = page;
      if (listen) {
        state.requests.dropWaiting(page);
      }
    }
    const request = page ? state.requests.get(page) : null;
    if (
      enteredPage &&
      page &&
      lazy.autoSuggest &&
      !request?.suggestions &&
      !request?.loading
    ) {
      suggest(state, tab, true);
      return;
    }
    if (!page) {
      render(win);
      return;
    }
    const local = localActions(browser, redrawWindow);
    // Local actions the page declares come first, so until it's read only
    // the loading button follows the ones known.
    const suggested = suggestionActions(
      state,
      waitingForPageInfo(browser) ? { loading: true } : request
    );
    render(win, [...local, ...suggested.slice(0, suggestionCount(local))]);
  },
};
