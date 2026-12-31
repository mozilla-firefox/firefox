/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Records the smart actions toolbar's telemetry, and tells the history kept on
 * the device what was shown and clicked.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  actionKey,
  isLoading,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs";

const VISIBLE_PREF = "browser.smartwindow.actionsToolbar.visible";
// The settings that change what people see, by their metric or label.
const LISTS = {
  actionsToolbarBlockedActions:
    "browser.smartwindow.actionsToolbar.blockedActions",
  actionsToolbarBlockedKinds: "browser.smartwindow.actionsToolbar.blockedKinds",
  actionsToolbarDisabledActions:
    "browser.smartwindow.actionsToolbar.disabledActions",
  actionsToolbarModelTypes: "browser.smartwindow.actionsToolbar.modelTypes",
};
const SWITCHES = {
  auto_suggest: "browser.smartwindow.actionsToolbar.autoSuggest",
  continue_chat: "browser.smartwindow.actionsToolbar.continueChat",
  enabled: "browser.smartwindow.actionsToolbar.enabled",
  experimental: "browser.smartwindow.actionsToolbar.experimental",
  experimental_menu: "browser.smartwindow.actionsToolbar.experimentalMenu",
  local_actions: "browser.smartwindow.actionsToolbar.localActions",
  move_chats_to_sidebar:
    "browser.smartwindow.actionsToolbar.moveChatsToSidebar",
  open_search_in_tab: "browser.smartwindow.actionsToolbar.openSearchInTab",
  sidebar_menu: "browser.smartwindow.actionsToolbar.sidebarMenu",
  visible: VISIBLE_PREF,
};

/**
 * @import { Suggestion, SuggestionRequest } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs"
 * @import { ToolbarAction } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  errorPlace: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  generationErrorType:
    "moz-src:///browser/components/aiwindow/models/memories/Memories.sys.mjs",
  parsePrefList:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  SearchSERPTelemetry:
    "moz-src:///browser/components/search/SearchSERPTelemetry.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  SmartActionsHistory:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsHistory.sys.mjs",
});

/**
 * The buttons last recorded as shown on each of a window's surfaces, with the
 * page view they were for, when, and a promise for once they're recorded.
 *
 * @type {WeakMap<ChromeWindow, Record<string, {at: number, done: Promise<void>, names: string[], view: object}>>}
 */
const recordedShown = new WeakMap();
// How long a results page has to start loading for a click to have its id.
const RESULTS_WAIT_MS = 5000;
// Where the toolbar is changing the visible pref from, which notifies its
// observers before setBoolPref returns.
let settingSource = null;

/**
 * @param {ToolbarAction} action - The button asking for suggestions has no
 *   source or type.
 * @returns {object} The extra keys naming the action.
 */
function describeAction({ source = "suggest", type = "suggest" }) {
  return { source, type };
}

/**
 * @param {ChromeWindow} win
 * @param {Element[]} buttons - The toolbar's moz-buttons.
 * @param {string[]} names - What each was drawn for, as from actionKey.
 * @returns {Promise<?number>} How many show only a part of their label, or null
 *   when they're redrawn for others, hidden or closed before they're laid out.
 */
async function countCutOff(win, buttons, names) {
  await Promise.all(buttons.map(button => button.updateComplete));
  return win.promiseDocumentFlushed(() => {
    const labels = buttons.map(
      button =>
        button.querySelector(".smart-actions-journey-title") ??
        button.shadowRoot.querySelector("[part=moz-button-label]")
    );
    // A label can shrink to nothing. It's inline until its styles load.
    return labels.every(
      (label, i) =>
        buttons[i].getClientRects().length &&
        actionKey(buttons[i].smartAction) == names[i] &&
        win.getComputedStyle(label).display != "inline"
    )
      ? labels.filter(label => label.scrollWidth > label.clientWidth).length
      : null;
  });
}

/**
 * @param {MozBrowser} browser
 * @returns {string | undefined} The id search telemetry gave the results page
 *   it shows, if it shows one.
 */
export function impressionId(browser) {
  return lazy.SearchSERPTelemetry.findItemForBrowser(
    browser
  )?.browserTelemetryStateMap.get(browser)?.impressionId;
}

/**
 * Waits for a search's results page, which has its id once it starts loading.
 *
 * @param {MozBrowser} browser - The browser it loads in.
 * @param {string} [lastId] - The id of the results page searched from, if any.
 * @returns {Promise<?{impression_id: string}>} Null when it didn't load in time,
 *   its tab closed or search telemetry doesn't know the search engine.
 */
export async function resultsPage(browser, lastId) {
  const { gBrowser } = browser.documentGlobal;
  const tab = gBrowser.getTabForBrowser(browser);
  const read = () => {
    const id = impressionId(browser);
    return id && id != lastId ? { impression_id: id } : null;
  };
  // It can have loaded already.
  if (tab && !read()) {
    const { promise, resolve } = Promise.withResolvers();
    const listener = {
      onLocationChange(target, webProgress, _request, uri, flags) {
        if (
          target == browser &&
          webProgress.isTopLevel &&
          !(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT) &&
          /^https?$/.test(uri.scheme)
        ) {
          resolve();
        }
      },
    };
    const timer = lazy.setTimeout(resolve, RESULTS_WAIT_MS);
    gBrowser.addTabsProgressListener(listener);
    tab.addEventListener("TabClose", resolve);
    await promise;
    lazy.clearTimeout(timer);
    gBrowser.removeTabsProgressListener(listener);
    tab.removeEventListener("TabClose", resolve);
  }
  return read();
}

let observingSettings = false;

function updateSettings() {
  const metrics = Glean.smartWindow;
  for (const [metric, pref] of Object.entries(LISTS)) {
    const list = Services.prefs.getStringPref(pref, "");
    metrics[metric].set([...lazy.parsePrefList(list)]);
  }
  for (const [label, pref] of Object.entries(SWITCHES)) {
    metrics.actionsToolbarSettings[label].set(
      Services.prefs.getBoolPref(pref, false)
    );
  }
}

function onSettingChanged(_subject, _topic, pref) {
  if (pref == VISIBLE_PREF) {
    Glean.smartWindow.actionsToolbarVisibility.record({
      source: settingSource ?? "other",
      visible: Services.prefs.getBoolPref(VISIBLE_PREF),
    });
  }
  updateSettings();
}

export const SmartActionsGlean = {
  /**
   * Records the settings, now and whenever one changes.
   */
  observeSettings() {
    if (!observingSettings) {
      observingSettings = true;
      Services.prefs.addObserver(
        "browser.smartwindow.actionsToolbar.",
        onSettingChanged
      );
      updateSettings();
    }
  },

  /**
   * @param {SuggestionRequest} request
   * @param {object} options
   * @param {boolean} options.aborted - Whether cancellation interrupted the request.
   * @param {boolean} options.automatic - Whether the request began without a click.
   * @param {Error} [options.error] - What the request failed with, if it did.
   * @param {Suggestion[]} [options.suggestions] - The accepted suggestions, if answered.
   */
  recordRequest(request, { aborted, automatic, error, suggestions }) {
    let result;
    if (request.skipped) {
      result = "skipped";
    } else if (suggestions) {
      result = suggestions.length ? "suggested" : "empty";
    } else {
      result = aborted ? "aborted" : "error";
    }
    const failed = result == "error";
    const { filename, lineno } = failed ? lazy.errorPlace(error) : {};
    const { usage } = request;
    Glean.smartWindow.actionsToolbarRequest.record({
      answered: request.answered,
      automatic,
      cached_input_tokens: usage?.prompt_tokens_details?.cached_tokens,
      duration_ms: request.durationMs ?? 0,
      error: failed ? error?.name : null,
      error_type: failed ? lazy.generationErrorType(error) : null,
      failed_step: failed ? request.step : null,
      filename,
      flow_id: request.flowId,
      http_status: failed ? error?.status : null,
      input_tokens: usage?.prompt_tokens,
      lineno,
      model: request.model,
      output_tokens: usage?.completion_tokens,
      prompt_version: request.promptVersion ?? "",
      result,
      skip_reason: request.skipped,
      suggestions: suggestions?.length ?? 0,
    });
  },

  /**
   * Records the buttons shown in a view of a page when they differ from the
   * ones last recorded there in that view, leaving out the button waiting for
   * an answer.
   *
   * @param {ChromeWindow} win
   * @param {{request: ?SuggestionRequest}} view - The view of the page the
   *   actions are for, the same object until the user leaves it or suggestions
   *   start over, with the request it began with.
   * @param {ToolbarAction[]} actions
   * @param {object} [options]
   * @param {Element[]} [options.buttons] - The bar's buttons, just drawn.
   * @param {"bar"|"sidebar"} [options.surface] - Where they show.
   */
  async recordShown(win, view, actions, { buttons, surface = "bar" } = {}) {
    const loading = actions.some(isLoading);
    actions = actions.filter(action => !isLoading(action));
    if (!actions.length) {
      return;
    }
    const names = actions.map(actionKey);
    if (!recordedShown.has(win)) {
      recordedShown.set(win, {});
    }
    const recorded = recordedShown.get(win);
    const last = recorded[surface];
    const samePage = last?.view === view;
    // Asking again only takes away suggestions until the answer.
    if (
      samePage &&
      (loading
        ? names.every(name => last.names.includes(name))
        : last.names.join() == names.join())
    ) {
      return;
    }
    const done = Promise.withResolvers();
    recorded[surface] = {
      at: ChromeUtils.now(),
      done: done.promise,
      names,
      view,
    };
    const browser = win.gBrowser.selectedBrowser;
    lazy.SmartActionsHistory.recordShown(browser, actions, surface);
    const described = actions.map(describeAction);
    const { flow_id: flowId, model } =
      actions.find(({ source }) => source == "model")?.telemetry ?? {};
    const extra = {
      cached: !!flowId && view.request?.flowId == flowId,
      count: actions.length,
      flow_id: flowId,
      lengths:
        flowId &&
        actions.map(({ suggestion }) => suggestion?.label.length).join(","),
      model,
      same_page: samePage,
      sources: described.map(({ source }) => source).join(","),
      surface,
      types: described.map(({ type }) => type).join(","),
    };
    if (buttons) {
      extra.cut_off = await countCutOff(
        win,
        buttons.filter(({ smartAction }) => !isLoading(smartAction)),
        names
      ).catch(() => null);
    }
    Glean.smartWindow.actionsToolbarShown.record(extra);
    done.resolve();
  },

  /**
   * Records a click once what it ran says how it went, then what it made, if
   * anything, or that it failed.
   *
   * @param {ToolbarAction} action - What was clicked.
   * @param {object} click
   * @param {MozBrowser} click.browser - The browser whose page it was for.
   * @param {number} [click.count] - How many buttons show. Otherwise, it and
   *   the position are from the ones last recorded there.
   * @param {"keyboard"|"pointer"} [click.input] - How it was clicked, when
   *   known.
   * @param {number} [click.position] - The button's position, from 1.
   * @param {"bar"|"sidebar"} click.surface - Where it was clicked.
   * @param {?Promise<?object|void>} [run] - The action running, when the
   *   click ran it.
   */
  async recordClick(action, { browser, count, input, position, surface }, run) {
    lazy.SmartActionsHistory.recordClick(browser, action);
    const win = browser.documentGlobal;
    const shown = recordedShown.get(win)?.[surface];
    const extra = {
      ...describeAction(action),
      ...action.telemetry,
      count: count ?? shown?.names.length,
      input,
      length: action.suggestion?.label.length,
      position:
        position ?? (shown && shown.names.indexOf(actionKey(action)) + 1),
      shown_ms: shown && Math.round(ChromeUtils.now() - shown.at),
      surface,
    };
    const result = run?.catch(error => {
      Glean.smartWindow.actionsToolbarClickFailed.record({
        error: error?.name,
        ...lazy.errorPlace(error),
        source: extra.source,
        surface,
        type: extra.type,
      });
      return null;
    });
    // A Smart Page's run resolves only once it's made.
    let { created, measured, ...done } =
      (extra.type != "smart_page" && (await result)) || {};
    Object.assign(extra, done, await measured);
    await shown?.done;
    Glean.smartWindow.actionsToolbarClick.record(extra);

    created ??= (await result)?.created;
    const made = await created;
    if (made) {
      Glean.smartWindow.actionsToolbarCreated.record({
        ...made,
        flow_id: extra.flow_id,
        source: extra.source,
        surface,
        type: extra.type,
      });
    }
  },

  /**
   * @param {XULElement} item - The chosen menu item.
   * @param {string} menu - Which menu, as in actions_toolbar_menu_shown.
   */
  recordMenuCommand(item, menu) {
    const { l10nId, placeholder } = item.dataset;
    const type = item.getAttribute("type");
    Glean.smartWindow.actionsToolbarMenuCommand.record({
      ...((type == "checkbox" || type == "radio") && {
        checked: item.hasAttribute("checked"),
      }),
      id: l10nId ?? `placeholder:${placeholder}`,
      menu,
    });
  },

  /**
   * @param {string} menu - options_button, context or toolbar_menu.
   * @param {object} options
   * @param {boolean} options.experimental - Whether it has experimental items.
   * @param {?ToolbarAction} [options.on] - The action of the button it was
   *   opened on.
   */
  recordMenuShown(menu, { experimental, on }) {
    Glean.smartWindow.actionsToolbarMenuShown.record({
      button: on ? describeAction(on).source : "none",
      experimental,
      menu,
    });
  },

  /**
   * Sets whether the toolbar always shows, from one of its own controls.
   *
   * @param {boolean} visible
   * @param {string} source - Which control, like toolbar_menu, recorded in
   *   actions_toolbar_visibility.
   */
  setVisible(visible, source) {
    settingSource = source;
    try {
      Services.prefs.setBoolPref(VISIBLE_PREF, visible);
    } finally {
      settingSource = null;
    }
  },
};
