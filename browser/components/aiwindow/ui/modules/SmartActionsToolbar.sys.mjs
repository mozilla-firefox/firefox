/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Manages page actions and suggestion requests for the suggestions toolbar.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { AIWINDOW_EVENT } from "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs";
import {
  ACTION_TYPES,
  actionKey,
  actionLabel,
  isLoading,
  suggestionTypes,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs";
import {
  dependsOnOtherTabs,
  localActions,
  offersJourneys,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsLocal.sys.mjs";
import {
  pageDocumentKey,
  pageInfo,
  pageInfoRead,
  waitingForPageInfo,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs";
import { createPreviewFavicons } from "chrome://browser/content/aiwindow/preview-favicons.mjs";

/**
 * @import { Suggestion, SuggestionRequest, SuggestionRequests } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs"
 * @import { ToolbarAction } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs"
 */

const OPTIONS_BUTTON_ID = "smart-actions-toolbar-options";
const OPTIONS_MENU_ID = "smart-actions-toolbar-menu";
const PROMPT_PREF = "browser.smartwindow.actionsToolbar.prompt";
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
const TOOLBAR_ID = "smart-actions-toolbar";

/** @type {ToolbarAction} The sidebar's own journey starter, for telemetry. */
const SIDEBAR_JOURNEY = {
  l10nId: "smart-actions-resume-journey",
  run: () => {},
  source: "local",
  type: "resume",
};

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  generateFromPrompt:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  MAX_SIDEBAR_STARTERS:
    "moz-src:///browser/components/aiwindow/ui/modules/StarterSlots.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  parsePrefList:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  skipReason:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  SmartActionsGlean:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsGlean.sys.mjs",
  SmartActionsMenu:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsMenu.sys.mjs",
  SuggestionRequests:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "SmartActionsToolbar",
      maxLogLevelPref: "browser.smartwindow.actionsToolbar.logLevel",
    }),
  getGenerationBlockedUntil: () => {
    const { getGenerationBlockedUntil, STARTER_GENERATION_BLOCKED_UNTIL_PREF } =
      ChromeUtils.importESModule(
        "moz-src:///browser/components/aiwindow/models/ConversationSuggestions.sys.mjs"
      );
    Services.prefs.addObserver(
      STARTER_GENERATION_BLOCKED_UNTIL_PREF,
      refreshAfterPause
    );
    return getGenerationBlockedUntil;
  },
  // How many buttons show in all, so their labels fit.
  actionCount: { pref: "browser.smartwindow.actionsToolbar.actionCount" },
  // Whether the toolbar asks automatically on eligible new pages.
  autoSuggest: { pref: "browser.smartwindow.actionsToolbar.autoSuggest" },
  // Action types a rollout turned off, which the user can't turn back on.
  blockedActions: {
    pref: "browser.smartwindow.actionsToolbar.blockedActions",
    transform: value => lazy.parsePrefList(value),
    onUpdate: () => refreshBarsAndSidebars(),
  },
  blockedKinds: {
    pref: "browser.smartwindow.actionsToolbar.blockedKinds",
    onUpdate: () => refreshBarsAndSidebars(),
  },
  disabledActions: {
    pref: "browser.smartwindow.actionsToolbar.disabledActions",
    transform: value => lazy.parsePrefList(value),
    onUpdate: () => refreshBarsAndSidebars(),
  },
  enabled: {
    pref: "browser.smartwindow.actionsToolbar.enabled",
    onUpdate: () => SmartActionsToolbar.updateAll(),
  },
  experimental: {
    pref: "browser.smartwindow.actionsToolbar.experimental",
    onUpdate: () => refreshBarsAndSidebars(),
  },
  modelTypes: {
    pref: "browser.smartwindow.actionsToolbar.modelTypes",
    transform: value => lazy.parsePrefList(value),
    onUpdate: () => refreshBarsAndSidebars(),
  },
  // Whether a sidebar showing its starters takes the bar's chats, or the bar
  // keeps its suggestions and the sidebar shows the ones after them.
  moveChatsToSidebar: {
    pref: "browser.smartwindow.actionsToolbar.moveChatsToSidebar",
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
  showLocalActions: {
    pref: "browser.smartwindow.actionsToolbar.localActions",
    onUpdate: forgetSuggestions,
  },
  // Whether the sidebar's menu offers where page suggestions show.
  sidebarMenu: { pref: "browser.smartwindow.actionsToolbar.sidebarMenu" },
  // Comma-separated placeholders the prompt leaves empty.
  skipPlaceholders: {
    pref: "browser.smartwindow.actionsToolbar.skipPlaceholders",
    onUpdate: forgetSuggestions,
  },
  // How many pages a window keeps suggestions for.
  suggestionCache: {
    pref: "browser.smartwindow.actionsToolbar.suggestionCache",
    onUpdate: forgetSuggestions,
  },
  toolbarKeyNav: {
    pref: "browser.toolbars.keyboard_navigation",
    onUpdate: () => SmartActionsToolbar.updateAll(),
  },
  // Off hides the toolbar and stops toolbar-initiated requests.
  visible: {
    pref: "browser.smartwindow.actionsToolbar.visible",
    onUpdate: () => refreshBarsAndSidebars(),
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
   * The page whose actions the bar last drew.
   *
   * @type {?string}
   */
  drawnPage = null;
  /**
   * The document on view, in the bar or the sidebar, with the request it had
   * when it came into view, whose suggestions were asked for earlier.
   *
   * @type {?{key: string, request: ?SuggestionRequest}}
   */
  view = null;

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
    this.onStartersVisibilityChanged = ({ detail }) => {
      if (detail.mode == "sidebar") {
        SmartActionsToolbar.update(win);
      }
    };
    win.addEventListener(AIWINDOW_EVENT.SIDEBAR_TOGGLE, this.update);
    // Takes the chats back from the sidebar when it stops showing starters, as
    // when its chat starts, and gives them to it when it shows them again.
    win.addEventListener(
      AIWINDOW_EVENT.STARTERS_VISIBILITY_CHANGED,
      this.onStartersVisibilityChanged
    );
  }

  /** @type {?SuggestionRequests} */
  #requests = null;

  /** @type {?{page: string, suggestions: Suggestion[]}} */
  #sidebarAllocation = null;

  /**
   * The window's requests for suggestions by page.
   *
   * @type {SuggestionRequests}
   */
  get requests() {
    return (this.#requests ??= new lazy.SuggestionRequests(
      () => lazy.suggestionCache,
      (page, request) => {
        SmartActionsToolbar.update(this.win);
        // Only an answer is new for the sidebar: after a skip or a failure
        // it would ask again, and be skipped or fail again.
        if (
          !lazy.visible &&
          page === contextKey(this.win.gBrowser.selectedBrowser) &&
          request?.suggestions &&
          !request.skipped &&
          !request.error
        ) {
          notifySidebar(this.win);
        }
      }
    ));
  }

  /**
   * @param {string} page
   * @param {MozBrowser} browser - The browser showing the page.
   * @returns {ToolbarWindow["view"]} The page's view, begun unless it's on.
   */
  enterView(page, browser) {
    const key = pageDocumentKey(browser);
    if (this.view?.key != key) {
      this.view = { key, request: this.requests.get(page) };
    }
    return this.view;
  }

  /**
   * @param {string} page
   * @param {Suggestion[]} suggestions - The model's suggestions available to
   *   the sidebar.
   */
  publishSidebarAllocation(page, suggestions) {
    const previous = this.#sidebarAllocation;
    if (
      previous?.page === page &&
      previous.suggestions.length === suggestions.length &&
      suggestions.every(
        (suggestion, i) => suggestion === previous.suggestions[i]
      )
    ) {
      return;
    }
    this.#sidebarAllocation = { page, suggestions };
    notifySidebar(this.win);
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
      this.#requests?.dropWaiting(null);
    }
  }

  /**
   * @param {object} [options]
   * @param {boolean} [options.keepAnswers] - Reuse completed requests when
   *   suggestions become visible again.
   */
  reset({ keepAnswers = false } = {}) {
    this.#requests?.clear({ keepAnswers });
    this.#sidebarAllocation = null;
    this.view = null;
    this.page = null;
  }

  uninit() {
    this.#requests?.clear();
    this.followNavigation(false);
    this.win.removeEventListener(AIWINDOW_EVENT.SIDEBAR_TOGGLE, this.update);
    this.win.removeEventListener(
      AIWINDOW_EVENT.STARTERS_VISIBILITY_CHANGED,
      this.onStartersVisibilityChanged
    );
  }
}

/** @type {WeakMap<ChromeWindow, ToolbarWindow>} */
const windowStates = new WeakMap();

/**
 * Lets the window's sidebar show the bar's share of the suggestions again.
 *
 * @param {ChromeWindow} win
 */
function notifySidebar(win) {
  Services.obs.notifyObservers(win, "smartwindow-actions-changed");
}

function refreshBarsAndSidebars() {
  SmartActionsToolbar.updateAll();
  for (const win of ChromeUtils.nondeterministicGetWeakMapKeys(windowStates)) {
    notifySidebar(win);
  }
}
let pauseTimer = null;

function refreshAfterPause() {
  lazy.clearTimeout(pauseTimer);
  pauseTimer = null;
  SmartActionsToolbar.updateAll();
}

/**
 * Drops every window's suggestions, for a change to what asking would send
 * or to how many pages they are kept for.
 */
function forgetSuggestions() {
  for (const win of ChromeUtils.nondeterministicGetWeakMapKeys(windowStates)) {
    windowStates.get(win).reset();
  }
  SmartActionsToolbar.updateAll();
}

/**
 * @returns {Set<string>} The action types the user or a rollout turned off.
 */
function turnedOffTypes() {
  return lazy.disabledActions.union(lazy.blockedActions);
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
    SmartActionsToolbar.update(win, { keepFocused: true });
  }
}

/**
 * @param {MozBrowser} browser
 * @returns {ToolbarAction[]} The local actions for the browser's page, unless
 *   they're turned off.
 */
function shownLocalActions(browser) {
  if (!lazy.showLocalActions) {
    return [];
  }
  const turnedOff = turnedOffTypes();
  // The sidebar matches the page's journey itself while the bar is hidden.
  if (!lazy.visible) {
    turnedOff.add("resume");
  }
  return localActions(browser, redrawWindow, turnedOff);
}

/**
 * @param {ChromeWindow} win
 * @returns {boolean} Whether it's an active Smart Window, where the bar shows
 *   when enabled.
 */
function isSmartWindow(win) {
  return (
    lazy.AIWindow.isAIWindowEnabled() && lazy.AIWindow.isAIWindowActive(win)
  );
}

/**
 * @param {ChromeWindow} win
 * @returns {boolean} Whether this window is eligible for the bar. Consent is
 *   checked per page, since granting it doesn't call update.
 */
function canShow(win) {
  return lazy.enabled && isSmartWindow(win);
}

/**
 * @param {MozBrowser} browser - The browser whose page the action is for.
 * @param {ToolbarAction} action
 * @param {MouseEvent} [event] - The click that activated the action.
 * @returns {?Promise<unknown>} The action's result, if started.
 */
function runAction(browser, action, event) {
  if (action.busy) {
    return null;
  }
  const key = actionKey(action);
  if (!runningActions.has(browser)) {
    runningActions.set(browser, new Set());
  }
  const running = runningActions.get(browser);
  if (running.has(key)) {
    return null;
  }
  running.add(key);
  const run = (async () => action.run(event))().finally(() =>
    running.delete(key)
  );
  run.catch(error =>
    lazy.console.error("Failed to run a smart action:", error)
  );
  return run;
}

/**
 * Adds the button at the end of the bar that opens its options menu, which a
 * right-click on the bar opens too, as the bookmarks toolbar has its own.
 *
 * @param {Document} doc
 */
function addOptions(doc) {
  const popup = doc.createXULElement("menupopup");
  popup.id = OPTIONS_MENU_ID;
  const button = doc.createXULElement("toolbarbutton");
  // Only the button's menu, not the one a right-click opens.
  const setOpen = open => {
    button.setAttribute("aria-expanded", open);
    button.toggleAttribute("open", open);
  };
  popup.addEventListener("popupshowing", event => {
    if (event.target == popup) {
      const fromButton = popup.anchorNode == button;
      popup.replaceChildren(
        lazy.SmartActionsMenu.createOptionsItems(
          popup,
          fromButton ? "options_button" : "context"
        )
      );
      setOpen(fromButton);
    }
  });
  popup.addEventListener("popuphidden", event => {
    if (event.target == popup) {
      setOpen(false);
    }
  });
  doc.getElementById("mainPopupSet").append(popup);
  button.id = OPTIONS_BUTTON_ID;
  button.className = "toolbarbutton-1";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  doc.l10n.setAttributes(button, "smart-actions-options");
  button.addEventListener("command", () =>
    popup.openPopup(button, "after_end")
  );
  const toolbar = doc.getElementById(TOOLBAR_ID);
  toolbar.setAttribute("context", OPTIONS_MENU_ID);
  toolbar.append(button);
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
    (!uri?.schemeIs("http") && !uri?.schemeIs("https"))
  ) {
    return null;
  }
  return uri.specIgnoringRef;
}

/**
 * @param {MozTabbrowserTab} tab - The tab whose page to ask about.
 * @param {AbortSignal} signal
 * @param {SuggestionRequest} request - Records what was sent and answered.
 * @returns {Promise<Suggestion[]>}
 */
async function requestSuggestions(tab, signal, request) {
  request.step = "page_info";
  // The prompt names the local actions, which can arrive with the page's
  // read, and reuses what that read found.
  const metadata = lazy.showLocalActions
    ? await pageInfoRead(tab.linkedBrowser, redrawWindow)
    : null;
  signal.throwIfAborted();
  const local = shownLocalActions(tab.linkedBrowser);
  const info = lazy.showLocalActions
    ? pageInfo(tab.linkedBrowser, redrawWindow)
    : null;
  request.pageKind = info?.kind;
  return lazy.generateFromPrompt(tab, {
    // Enough to refill the bar when an open sidebar takes its chats.
    count:
      suggestionCount(local) +
      (lazy.visible && lazy.moveChatsToSidebar ? lazy.MAX_SIDEBAR_STARTERS : 0),
    getLocalLabels: () =>
      Promise.all(local.map(action => actionLabel(tab.ownerDocument, action))),
    metadata,
    pageInfo: info,
    prompt: SmartActionsToolbar.prompt,
    request,
    signal,
    skipped: lazy.parsePrefList(lazy.skipPlaceholders),
    types: askableTypes(tab.documentGlobal),
  });
}

/**
 * @param {ChromeWindow} win
 * @returns {string[]} The types the model can suggest with the user's
 *   choices, none when there's nothing to ask for.
 */
function askableTypes(win) {
  const skipped = lazy.parsePrefList(lazy.skipPlaceholders);
  // A jump needs a section link or the page text to say where it goes.
  const canJump = !skipped.has("page_anchors") || !skipped.has("page_text");
  return suggestionTypes(win, turnedOffTypes()).filter(
    type => type != "jump" || canJump
  );
}

/**
 * @param {MozBrowser} browser
 * @param {?SuggestionRequest} request - The request for its page.
 * @returns {boolean} Whether the page asks again, since the answer lacks a type
 *   the model can suggest now, as after one is turned on, or the page took the
 *   place of an error page, as once it passes a check for bots.
 */
function isOutdated(browser, request) {
  return (
    !!request?.types &&
    (askableTypes(browser.documentGlobal).some(
      type => !request.types.includes(type)
    ) ||
      (request.skipped == "error_page" &&
        request.windowId != browser.innerWindowID))
  );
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
 * @param {ToolbarAction[]} actions
 * @returns {ToolbarAction[]} The sidebar's actions with chats first.
 */
function chatsFirst(actions) {
  return [
    ...actions.filter(isChat),
    ...actions.filter(action => !isChat(action)),
  ];
}

/**
 * Allocate the current page's suggestions to the bar and sidebar. Fill the
 * sidebar's starter slots with chats first, then the bar's overflow.
 * With moveChatsToSidebar off, chats can appear in both places.
 *
 * @param {MozBrowser} browser
 * @param {SuggestionRequest} [request]
 * @returns {{local: ToolbarAction[], bar: Suggestion[], sidebar: Suggestion[]}}
 */
function allocateSuggestions(browser, request) {
  const win = browser.documentGlobal;
  const local = shownLocalActions(browser);
  const types = suggestionTypes(win, turnedOffTypes());
  // The model didn't know of these when the page declared its kind late.
  const lateTypes = request?.pageKind ? [] : local.map(({ type }) => type);
  const suggestions =
    request?.suggestions?.filter(
      ({ type }) => types.includes(type) && !lateTypes.includes(type)
    ) ?? [];
  if (!lazy.visible) {
    return { bar: [], local, sidebar: suggestions };
  }
  const slots = suggestionCount(local);
  const maxStarters = lazy.MAX_SIDEBAR_STARTERS;
  const moveChats = lazy.moveChatsToSidebar;
  const bar = [];
  const chats = [];
  const overflow = [];
  for (const suggestion of suggestions) {
    const chat = suggestion.type == "chat" && chats.length < maxStarters;
    if (chat) {
      chats.push(suggestion);
      if (moveChats) {
        continue;
      }
    }
    if (bar.length < slots) {
      bar.push(suggestion);
    } else if (!chat) {
      overflow.push(suggestion);
    }
  }
  return {
    bar: lazy.AIWindowUI.sidebarShowsStarters(win)
      ? bar
      : suggestions.slice(0, slots),
    local,
    sidebar: [...chats, ...overflow.slice(0, maxStarters - chats.length)],
  };
}

/**
 * @param {ToolbarAction} action
 * @returns {boolean} Whether it's a model's chat, which the sidebar can start.
 */
function isChat(action) {
  return action.suggestion?.type == "chat";
}

/**
 * Asks the model for the suggestions for a tab's page.
 *
 * @param {ToolbarWindow} state
 * @param {MozTabbrowserTab} tab
 * @param {boolean} [automatic] - Whether the request began without a click.
 * @param {number} [delayMs] - How long to wait before asking, so that a page
 *   left right away isn't asked about.
 */
function suggest(
  state,
  tab,
  automatic = false,
  delayMs = automatic ? lazy.refreshDelayMs : 0
) {
  const { win } = state;
  const asked = state.requests.ask(
    contextKey(tab.linkedBrowser),
    tab,
    async (signal, request) => {
      const browser = tab.linkedBrowser;
      request.types = askableTypes(win);
      request.windowId = browser.innerWindowID;
      request.skipped = await lazy.skipReason(browser, automatic);
      if (request.skipped) {
        lazy.console.debug("Not asking the model:", request.skipped);
        lazy.SmartActionsGlean.recordRequest(request, {
          aborted: signal.aborted,
          automatic,
        });
        return [];
      }
      const start = ChromeUtils.now();
      let failure;
      let suggestions;
      try {
        suggestions = await requestSuggestions(tab, signal, request);
        return suggestions;
      } catch (error) {
        failure = error;
        if (!signal.aborted) {
          lazy.console.error("Failed to suggest smart actions:", error);
        }
        throw error;
      } finally {
        request.durationMs = Math.round(ChromeUtils.now() - start);
        lazy.SmartActionsGlean.recordRequest(request, {
          // A tab that closes or moves on doesn't always cancel its request.
          aborted:
            signal.aborted ||
            tab.linkedBrowser?.innerWindowID != request.windowId,
          automatic,
          error: failure,
          suggestions,
        });
      }
    },
    delayMs
  );
  SmartActionsToolbar.update(win);
  return asked;
}

/**
 * @param {ChromeWindow} win
 * @param {Suggestion[]} suggestions
 * @param {?SuggestionRequest} request - The one that got them, if any.
 * @returns {ToolbarAction[]}
 */
function modelActions(win, suggestions, request) {
  // Built for the page shown now, so the title has had time to load.
  return suggestions.map(suggestion => ({
    ...ACTION_TYPES[suggestion.type].build(
      win,
      suggestion.label,
      suggestion.detail?.trim() || suggestion.label
    ),
    source: "model",
    suggestion,
    telemetry: { flow_id: request.flowId, model: request.model },
    tooltipId: ACTION_TYPES[suggestion.type].tooltipId,
  }));
}

/**
 * @param {ToolbarWindow} state
 * @param {?SuggestionRequest} request
 * @returns {ToolbarAction} The button for the current request state.
 */
function requestAction(state, request) {
  const { win } = state;
  const loading = !!request?.loading;
  const pauseDelay = loading
    ? 0
    : lazy.getGenerationBlockedUntil() - Date.now();
  if (pauseDelay > 0) {
    if (pauseTimer === null) {
      pauseTimer = lazy.setTimeout(
        refreshAfterPause,
        Math.min(pauseDelay, 0x7fffffff)
      );
    }
    // Busy rather than disabled, so keyboard users can still reach it.
    return {
      busy: true,
      iconSrc: "chrome://browser/skin/smart-window-simplified.svg",
      l10nId: "smart-actions-suggest-paused",
      run: () => {},
    };
  }
  let l10nId = "smart-actions-suggest";
  if (loading) {
    l10nId = "smart-actions-suggest-loading";
  } else if (request?.error) {
    l10nId = "smart-actions-suggest-error";
  } else if (request?.skipped == "sensitive") {
    l10nId = "smart-actions-suggest-sensitive";
  } else if (request?.suggestions && !request.skipped) {
    l10nId = "smart-actions-suggest-empty";
  }
  return {
    busy: loading,
    iconSrc: loading
      ? undefined
      : "chrome://browser/skin/smart-window-simplified.svg",
    l10nId,
    run: () => {
      suggest(state, win.gBrowser.selectedTab);
    },
  };
}

/**
 * @param {MouseEvent} event - A click on a moz-button.
 * @returns {"keyboard"|"pointer"} How it was clicked, since a keyboard
 *   activation's click has no detail.
 */
function clickInput(event) {
  return event.detail ? "pointer" : "keyboard";
}

/**
 * Runs an action for a click and records both.
 *
 * @param {MozBrowser} browser - The browser whose page the action is for.
 * @param {ToolbarAction} action
 * @param {MouseEvent} event - The click.
 * @param {object} click
 * @param {number} [click.count] - How many actions show, when known.
 * @param {number} [click.position] - The action's position, from 1, when known.
 * @param {"bar"|"sidebar"} click.surface - Where it was clicked.
 * @returns {?Promise<unknown>} The action's result, if started.
 */
function clickAction(browser, action, event, { count, position, surface }) {
  // The sidebar's starters run their action as a plain click.
  const run = runAction(browser, action, surface == "bar" ? event : undefined);
  // Not while it's busy or still running from the last click.
  if (run) {
    lazy.SmartActionsGlean.recordClick(
      action,
      {
        browser,
        count,
        input: clickInput(event),
        position,
        surface,
      },
      run
    );
  }
  return run;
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
    const buttons = [
      ...button.parentNode.querySelectorAll(":scope > moz-button"),
    ].filter(({ smartAction }) => !isLoading(smartAction));
    clickAction(doc.defaultView.gBrowser.selectedBrowser, action, event, {
      count: buttons.length,
      position: buttons.indexOf(button) + 1,
      surface: "bar",
    });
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
  (
    buttons.find(button => !button.disabled) ??
    win.document.getElementById(OPTIONS_BUTTON_ID)
  ).focus();
}

/**
 * @param {MozButton} button
 * @param {ToolbarAction} action
 */
function updateJourneyPreview(button, action) {
  if (button.smartAction?.previewIcons === action.previewIcons) {
    return;
  }
  if (!action.previewIcons) {
    button.replaceChildren();
    return;
  }

  const doc = button.ownerDocument;
  const preview = doc.createElement("span");
  preview.className = "smart-actions-journey-preview";
  const favicons = createPreviewFavicons(doc, action.previewIcons);
  if (favicons) {
    preview.append(favicons);
  }
  const title = doc.createElement("span");
  title.className = "smart-actions-journey-title";
  title.textContent = action.label;
  preview.append(title);
  button.label = undefined;
  button.replaceChildren(preview);
}

/**
 * @param {Document} doc
 * @param {ToolbarAction[]} actions
 * @returns {Promise<Array<{label: ?string, tooltip: string}>>} Each action's
 *   label and tooltip, translated before drawing, so a reused button never
 *   shows the last action's while Fluent catches up.
 */
async function actionTexts(doc, actions) {
  const requests = actions.map(action => {
    if (action.l10nId) {
      return { args: action.l10nArgs, id: action.l10nId };
    }
    return (
      action.tooltipId && {
        args: { label: action.label },
        id: action.tooltipId,
      }
    );
  });
  const messages = await doc.l10n.formatMessages(requests.filter(Boolean));
  let next = 0;
  return actions.map((action, index) => {
    if (!requests[index]) {
      return { label: action.label, tooltip: action.label };
    }
    const attributes = Object.fromEntries(
      messages[next++].attributes.map(({ name, value }) => [name, value])
    );
    return {
      label: action.label ?? attributes.label,
      tooltip: attributes.tooltiptext ?? action.label,
    };
  });
}

/** @type {WeakMap<Element, number>} How often each toolbar was drawn. */
const draws = new WeakMap();

/**
 * @param {FocusEvent} event - The focus leaving a button of a toolbar that
 *   waits to redraw.
 */
function redrawOnceLeft({ currentTarget: toolbar, relatedTarget }) {
  // The button is still the active element while another window has the focus.
  if (
    !toolbar.contains(relatedTarget) &&
    !toolbar.contains(toolbar.ownerDocument.activeElement)
  ) {
    toolbar.removeEventListener("focusout", redrawOnceLeft);
    SmartActionsToolbar.update(toolbar.documentGlobal);
  }
}

/**
 * Updates the buttons in place, so a focused button keeps the focus through a
 * redraw, as when the first suggestion replaces the button asking for them.
 *
 * @param {ChromeWindow} win
 * @param {ToolbarAction[]} [actions] - Omitted to hide.
 * @param {object} [options]
 * @param {boolean} [options.keepFocused] - Whether to wait for the focus to
 *   leave the toolbar when the suggestion that has it would go.
 * @returns {Promise<boolean>} Whether this draw was applied.
 */
async function render(win, actions, { keepFocused = false } = {}) {
  const doc = win.document;
  const toolbar = doc.getElementById(TOOLBAR_ID);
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
  const texts = await actionTexts(doc, actions);
  if (draws.get(toolbar) !== draw) {
    return false;
  }
  const buttons = [...toolbar.querySelectorAll(":scope > moz-button")];
  const kept =
    keepFocused &&
    buttons.find(button => button.contains(doc.activeElement))?.smartAction;
  if (
    kept?.suggestion &&
    !actions.some(action => actionKey(action) == actionKey(kept))
  ) {
    toolbar.addEventListener("focusout", redrawOnceLeft);
    return false;
  }
  const previous = win.gReduceMotion
    ? null
    : new Set(buttons.map(button => actionKey(button.smartAction)));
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
  const options = doc.getElementById(OPTIONS_BUTTON_ID);
  options.before(...created);
  buttons.push(...created);
  toolbar.hidden = !actions.length;
  // Like the actions, so focus can fall back to it.
  options.tabIndex = lazy.toolbarKeyNav ? -1 : 0;
  if (toolbar.hidden && toolbar.contains(doc.activeElement)) {
    win.gBrowser.selectedBrowser.focus();
  }

  const focused = buttons.find(button => button.contains(doc.activeElement));
  const focusedKey = focused && actionKey(focused.smartAction);
  actions.forEach((action, index) => {
    const button = buttons[index];
    button.tabIndex = lazy.toolbarKeyNav ? -1 : 0;
    updateJourneyPreview(button, action);
    const key = actionKey(action);
    if (button.smartAction && actionKey(button.smartAction) != key) {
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
    button.iconSrc = action.previewIcons?.length ? undefined : action.iconSrc;
    button.ariaHasPopup = action.popup ?? null;
    button.ariaDisabled = action.busy ? "true" : null;
    button.disabled = !!action.disabled;
    // Set before Fluent translates, so a reused button never shows the last
    // action's meanwhile. Fluent still applies every attribute the message
    // has, and translates again when the language changes. The journey's
    // preview shows its title instead of a label.
    if (!action.previewIcons) {
      button.label = texts[index].label;
    }
    // The whole label, when it doesn't fit.
    button.setAttribute("tooltiptext", texts[index].tooltip);
    if (action.l10nId) {
      doc.l10n.setAttributes(button, action.l10nId, action.l10nArgs);
    } else if (action.tooltipId) {
      doc.l10n.setAttributes(button, action.tooltipId, {
        label: action.label,
      });
    } else {
      button.removeAttribute("data-l10n-id");
    }
  });
  const removed = buttons.slice(actions.length);
  const hadFocus = removed.some(button => button.contains(doc.activeElement));
  removed.forEach(button => button.remove());
  if (focused?.disabled) {
    focusAvailableAction(win, [
      ...toolbar.querySelectorAll(":scope > moz-button"),
    ]);
  } else if (hadFocus) {
    focusAvailableAction(win, buttons.slice(0, actions.length).reverse());
  } else if (focused && actionKey(focused.smartAction) != focusedKey) {
    // An action showing up before the focused one, like one from metadata
    // read late, moves it to the next button, and the focus follows it.
    const replacement = [
      ...toolbar.querySelectorAll(":scope > moz-button"),
    ].find(button => actionKey(button.smartAction) == focusedKey);
    replacement?.updateComplete.then(() => {
      if (
        doc.activeElement === focused &&
        actionKey(replacement.smartAction) === focusedKey
      ) {
        replacement.focus();
      }
    });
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
    // Read for their onUpdate, which observes each pref once read.
    lazy.blockedKinds;
    lazy.experimental;
    lazy.modelTypes;
    lazy.SmartActionsGlean.observeSettings();
    windowStates.set(win, new ToolbarWindow(win));
    addOptions(win.document);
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
   * Adds the suggestions toolbar's entries when available. The menu removes
   * items tagged with toolbarId before rebuilding.
   *
   * @param {XULPopupElement} popup - The toolbar menu, or another menu
   *   listing the toolbars.
   * @param {Element} before - The item the toolbars' items go before.
   */
  fillToolbarMenu(popup, before) {
    const win = popup.documentGlobal;
    // Not before consent, which the toolbar needs to show.
    if (canShow(win) && lazy.AIWindow.isEnabled) {
      const menu = lazy.SmartActionsMenu.createVisibilityMenu(win);
      menu.id = `toggle_${TOOLBAR_ID}`;
      menu.setAttribute("toolbarId", TOOLBAR_ID);
      popup.insertBefore(menu, before);
    }
  },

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
   * @param {object} [options]
   * @param {boolean} [options.keepFocused] - As for render.
   */
  async update(win, { keepFocused = false } = {}) {
    const state = windowStates.get(win);
    if (!state) {
      return;
    }
    const tab = win.gBrowser.selectedTab;
    const browser = tab.linkedBrowser;
    if (isSmartWindow(win)) {
      lazy.NimbusFeatures.smartActionsToolbar.recordExposureEvent({
        once: true,
      });
    }
    const mode = this.suggestionsMode(win);
    const listen = mode == "toolbar";
    state.followNavigation(listen);
    if (!mode || !lazy.AIWindow.isEnabled) {
      state.reset({ keepAnswers: lazy.enabled && lazy.AIWindow.isEnabled });
      render(win);
      return;
    }
    const page = listen ? contextKey(browser) : null;
    const outdated = listen && isOutdated(browser, state.requests.get(page));
    if (outdated) {
      state.requests.forget(page);
    }
    const dropped =
      listen && (state.requests.dropStale().has(page) || outdated);
    const enteredPage = page !== state.page || dropped;
    if (enteredPage) {
      state.page = page;
      if (listen) {
        state.requests.dropWaiting(page);
      }
    }
    if (!page) {
      // While the bar is hidden, only the sidebar follows what's on view.
      if (listen || !lazy.AIWindowUI.isSidebarOpen(win)) {
        state.view = null;
      }
      render(win);
      return;
    }
    const request = state.requests.get(page);
    const view = state.enterView(page, browser);
    // A page left waiting by a pause asks once the pause ends.
    if (
      lazy.autoSuggest &&
      (enteredPage
        ? (!request?.suggestions || request.skipped) && !request?.loading
        : request?.skipped == "rate_limited" &&
          lazy.getGenerationBlockedUntil() <= Date.now()) &&
      askableTypes(win).length
    ) {
      suggest(state, tab, true);
      return;
    }
    const { local, bar, sidebar } = allocateSuggestions(browser, request);
    if (lazy.showLocalActions && waitingForPageInfo(browser)) {
      // Local actions the page declares come first, so until it's read only
      // the loading button follows the ones known.
      render(
        win,
        askableTypes(win).length
          ? [...local, requestAction(state, { loading: true })]
          : local
      );
      return;
    }
    const actions = [...local, ...modelActions(win, bar, request)];
    if (!bar.length && !sidebar.length && askableTypes(win).length) {
      actions.push(requestAction(state, request));
    }
    // Only the page's own, not those of one just left.
    keepFocused &&= state.drawnPage === page;
    if (!(await render(win, actions, { keepFocused }))) {
      return;
    }
    state.drawnPage = page;
    lazy.SmartActionsGlean.recordShown(win, view, actions, {
      buttons: [
        ...win.document.querySelectorAll(`#${TOOLBAR_ID} > moz-button`),
      ],
    });
    if (request?.suggestions && !request.skipped && !request.error) {
      state.publishSidebarAllocation(page, sidebar);
    }
  },

  /**
   * @param {ChromeWindow} win
   * @returns {?("toolbar"|"sidebar")} Where page suggestions appear, for the
   *   sidebar's menu to offer, or null to leave the choice out.
   */
  sidebarMenuMode(win) {
    return lazy.sidebarMenu ? this.suggestionsMode(win) : null;
  },

  /**
   * @param {ChromeWindow} win
   * @returns {?("toolbar"|"sidebar")} Where page suggestions appear, or
   *   null when the sidebar uses its own starters.
   */
  suggestionsMode(win) {
    if (!windowStates.has(win) || !canShow(win)) {
      return null;
    }
    return lazy.visible ? "toolbar" : "sidebar";
  },

  /**
   * Records a click on the sidebar's own journey starter, which stands in for
   * the bar's journey while page suggestions show in the sidebar.
   *
   * @param {ChromeWindow} win
   * @param {string} [chatId] - The chat it continues in.
   */
  recordSidebarJourneyClick(win, chatId) {
    const browser = win.gBrowser.selectedBrowser;
    if (this.suggestionsMode(win) == "sidebar" && contextKey(browser)) {
      lazy.SmartActionsGlean.recordClick(
        { ...SIDEBAR_JOURNEY, telemetry: { chat_id: chatId } },
        { browser, surface: "sidebar" }
      );
    }
  },

  /**
   * Records the starters the sidebar drew for the selected tab, or that it
   * switched to one without any for its page.
   *
   * @param {ChromeWindow} win
   * @param {object[]} starters - From startersForSidebar, and its own.
   */
  recordSidebarShown(win, starters) {
    const state = windowStates.get(win);
    const browser = win.gBrowser.selectedBrowser;
    const page = contextKey(browser);
    if (!state || !lazy.AIWindowUI.isSidebarOpen(win)) {
      return;
    }
    if (!page) {
      state.view = null;
      return;
    }
    const view = state.enterView(page, browser);
    const countsJourney = this.suggestionsMode(win) == "sidebar";
    const actions = starters.flatMap(({ shown, type }) =>
      type == "resume" && countsJourney ? SIDEBAR_JOURNEY : (shown ?? [])
    );
    lazy.SmartActionsGlean.recordShown(win, view, actions, {
      surface: "sidebar",
    });
  },

  /**
   * @param {"toolbar"|"sidebar"} mode - Where to show page suggestions.
   */
  setSuggestionsMode(mode) {
    lazy.SmartActionsGlean.setVisible(mode == "toolbar", "sidebar_menu");
  },

  /**
   * @returns {boolean} Whether the bar can take the sidebar's journey slot.
   */
  get offersJourneys() {
    return (
      lazy.showLocalActions &&
      !turnedOffTypes().has("resume") &&
      offersJourneys()
    );
  },

  /**
   * @param {ChromeWindow} win
   * @param {MozTabbrowserTab} tab
   * @returns {Promise<object[]>} The sidebar starters for the page, with the
   *   actions they run when picked.
   */
  async startersForSidebar(win, tab) {
    const state = windowStates.get(win);
    if (!state) {
      return [];
    }
    const browser = tab.linkedBrowser;
    const page = contextKey(browser);
    if (!page) {
      state.view = null;
      return [];
    }
    const windowId = browser.innerWindowID;
    state.requests.dropStale();
    if (isOutdated(browser, state.requests.get(page))) {
      state.requests.forget(page);
    }
    const request = state.requests.get(page);
    const view = state.enterView(page, browser);
    if (request?.loading) {
      await state.requests.settled(page);
    } else if (
      (!request?.suggestions || request.skipped) &&
      askableTypes(win).length
    ) {
      // Opening the sidebar asks about the page right away.
      await suggest(state, tab, true, 0);
    }
    if (contextKey(browser) !== page || browser.innerWindowID !== windowId) {
      return [];
    }
    if (tab != win.gBrowser.selectedTab && state.view === view) {
      state.view = null;
    }
    const answered = state.requests.get(page);
    const { local, sidebar } = allocateSuggestions(browser, answered);
    const model = modelActions(win, sidebar, answered);
    // The sidebar renders its own journey starter.
    const actions = lazy.visible
      ? model
      : chatsFirst([
          ...local.filter(({ type }) => type != "resume"),
          ...model,
        ]).slice(0, lazy.MAX_SIDEBAR_STARTERS);
    // Only chats, which look like the sidebar's own starters without icons.
    const allChats = actions.every(isChat);
    const { document } = win;
    return Promise.all(
      actions.map(async action => ({
        iconSrc: allChats ? undefined : action.iconSrc,
        popup: action.popup,
        run: (/** @type {MouseEvent} */ event) =>
          clickAction(browser, action, event, { surface: "sidebar" }),
        shown: action,
        text: await actionLabel(document, action),
        type: "action",
      }))
    );
  },

  /**
   * Asks the model for the page's suggestions again, even while it answers.
   *
   * @param {ChromeWindow} win
   */
  suggestAgain(win) {
    const state = windowStates.get(win);
    if (state?.page && askableTypes(win).length) {
      suggest(state, win.gBrowser.selectedTab);
    }
  },

  /**
   * @param {ChromeWindow} win
   * @returns {object} What the toolbar shows for the page and why, to share
   *   when trying out suggestions, without the page text the prompt read.
   *   Changing the prompt or what it leaves out drops the requests, so the
   *   prompt and skipped placeholders are the ones the request used.
   */
  debugDetails(win) {
    const state = windowStates.get(win);
    const toolbar = win.document.getElementById(TOOLBAR_ID);
    const request = state?.requests.get(state.page);
    return {
      actions: [...toolbar.querySelectorAll(":scope > moz-button")].map(
        button => ({
          label: button.label ?? button.smartAction.label,
          source: button.smartAction.source,
          type: button.smartAction.type,
        })
      ),
      page: state?.page,
      pageInfo: pageInfo(win.gBrowser.selectedBrowser, redrawWindow),
      prefs: {
        actionCount: lazy.actionCount,
        autoSuggest: lazy.autoSuggest,
        blockedActions: [...lazy.blockedActions],
        disabledActions: [...lazy.disabledActions],
        localActions: lazy.showLocalActions,
        prompt:
          lazy.prompt && Services.prefs.prefHasUserValue(PROMPT_PREF)
            ? lazy.prompt
            : "default",
        skipPlaceholders: lazy.skipPlaceholders,
      },
      // A prompt's answer has the suggestions.
      request: request && {
        ...request,
        sent: undefined,
        suggestions: "answer" in request ? undefined : request.suggestions,
      },
    };
  },

  /**
   * @param {ChromeWindow} win
   * @returns {object} What the window's finished requests sent the model, page
   *   content included, and what came back, least recently shown first, for
   *   asking again with a changed prompt, with the build that filled them in.
   *   What the latest request shares with others, like the template, is beside
   *   the requests, which have their own only when it differs. Filling in a
   *   template with a request's values gives what it sent.
   */
  sentPrompts(win) {
    const finished = [
      ...(windowStates.get(win)?.requests.entries() ?? []),
    ].filter(([, request]) => request.sent && !request.loading);
    const shared = { ...finished.at(-1)?.[1].sent, values: undefined };
    const differs = ([key, value]) =>
      JSON.stringify(value) != JSON.stringify(shared[key]);
    return {
      build: {
        buildID: Services.appinfo.appBuildID,
        version: Services.appinfo.version,
      },
      ...shared,
      requests: finished.map(([page, request]) => ({
        ...request,
        ...Object.fromEntries(Object.entries(request.sent).filter(differs)),
        loading: undefined,
        page,
        sent: undefined,
        // Only requests that weren't skipped have something sent.
        skipped: undefined,
        // The answer has them.
        suggestions: undefined,
        // The values have them.
        types: undefined,
      })),
    };
  },
};
