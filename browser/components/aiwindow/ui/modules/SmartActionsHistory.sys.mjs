/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Remembers, only on the device, how much the user cares for each of the
 * suggestions toolbar's actions, as one number that clicks raise and ignoring
 * lowers.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { JSONFileStoreBase } from "moz-src:///browser/components/aiwindow/models/memories/JSONFileStoreBase.sys.mjs";
import {
  knownPageKind,
  pageDocumentKey,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs";

/**
 * @import { JSONFile } from "resource://gre/modules/JSONFile.sys.mjs"
 * @import { ToolbarAction } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs"
 */

// A share is about how many of the last pages showing an action had it clicked,
// in percent, however long ago they were, so someone who comes back once a month
// keeps what they taught it. Each page keeps this much of the last share, and a
// click adds the rest, as for moz_inputhistory's use_count.
const KEPT = 0.9;
const CLICK = 10;
// The share of an action the user hasn't seen yet.
const NEW = 10;

const lazy = XPCOMUtils.declareLazy({
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "SmartActionsHistory",
      maxLogLevelPref: "browser.smartwindow.actionsToolbar.logLevel",
    }),
  enabled: { pref: "browser.smartwindow.actionsToolbar.history" },
  // How long an action shows before it counts as seen.
  seenMs: { pref: "browser.smartwindow.actionsToolbar.historySeenMs" },
});

/**
 * What's settled for the page a browser shows. Unlike the toolbar's view, it
 * lasts while other tabs are selected.
 *
 * @typedef {object} PageState
 * @property {Map<string, boolean>} counted - Whether each action already
 *   counted here was clicked.
 * @property {string} key - The page, as from pageDocumentKey.
 * @property {Record<string, number>} timers - Each surface's, until what it shows
 *   counts as seen.
 */

/**
 * @param {ToolbarAction} action
 * @returns {boolean} Whether it's the same each time it shows, so ignoring it says
 *   something about the next time. The model words its suggestions for each page,
 *   and each journey is another.
 */
function isRepeatable({ source, type }) {
  return source == "local" && type != "resume";
}

/**
 * @param {ToolbarAction} action
 * @param {string} kind - The page's.
 * @returns {string} The Fluent id of one that's the same each time, which names
 *   the kind of page too, like smart-actions-jump-recipe, or the type and kind,
 *   like search-product.
 */
function specificKey(action, kind) {
  return isRepeatable(action) ? action.l10nId : `${action.type}-${kind}`;
}

/**
 * @returns {string} The file that keeps the shares.
 */
function historyPath() {
  return PathUtils.join(
    PathUtils.profileDir,
    "smartwindow",
    "actions-history.json.lz4"
  );
}

/**
 * The share of clicks of each action by its key.
 */
class SmartActionsHistoryStore extends JSONFileStoreBase {
  /** @type {?JSONFile} */
  #file = null;
  /** @type {?Promise<void>} */
  #loading = null;
  /** @type {WeakMap<MozBrowser, PageState>} */
  #pages = new WeakMap();

  constructor() {
    super({
      defaultPath: historyPath,
      fileOptions: { sanitizedBasename: "smartactionshistory" },
    });
  }

  /**
   * @param {JSONFile} file
   */
  async loadFile(file) {
    await file.load();
    this.#file = file;
  }

  ensureInitialized() {
    this.#loading ??= super.ensureInitialized();
    return this.#loading;
  }

  /**
   * Counts actions as ignored once the page has shown them long enough.
   *
   * @param {MozBrowser} browser
   * @param {ToolbarAction[]} actions
   * @param {"bar"|"sidebar"} surface - Where they took the place of any others.
   */
  recordShown(browser, actions, surface) {
    if (!lazy.enabled) {
      return;
    }
    const page = this.#page(browser);
    lazy.clearTimeout(page.timers[surface]);
    page.timers[surface] = lazy.setTimeout(() => {
      if (
        lazy.enabled &&
        this.#page(browser) == page &&
        browser.documentGlobal?.gBrowser.selectedBrowser == browser
      ) {
        this.#count(browser, page, actions, false);
      }
    }, lazy.seenMs);
  }

  /**
   * @param {MozBrowser} browser - The browser showing the page it was for.
   * @param {ToolbarAction} action
   */
  recordClick(browser, action) {
    if (lazy.enabled) {
      this.#count(browser, this.#page(browser), [action], true);
    }
  }

  /**
   * Forgets everything, as when the user clears their history or blocks Smart
   * Window.
   */
  async clear() {
    // Or what it's reading would be saved again.
    await this.#loading?.catch(lazy.console.error);
    this.#pages = new WeakMap();
    if (!this.#file) {
      await IOUtils.remove(historyPath());
      return;
    }
    // What this session reported can't be taken back.
    const { data } = this.#file;
    for (const key in data) {
      data[key] = NEW;
    }
    this.#report();
    this.#file.data = {};
    this.#file.saveSoon();
  }

  /**
   * Counts each action once per page, and again only if a click follows.
   *
   * @param {MozBrowser} browser
   * @param {PageState} page
   * @param {ToolbarAction[]} actions
   * @param {boolean} clicked
   */
  async #count(browser, { counted }, actions, clicked) {
    const kind = knownPageKind(browser);
    // The button asking for suggestions has no source.
    const keys = actions
      .filter(({ source }) => source)
      .flatMap(action => [action.type, specificKey(action, kind)]);
    const pages = this.#pages;
    await this.ensureInitialized().catch(lazy.console.error);
    // It can have been cleared meanwhile.
    if (!this.#file || pages != this.#pages) {
      return;
    }
    const { data } = this.#file;
    for (const key of keys) {
      const last = counted.get(key);
      if (last || last === clicked) {
        continue;
      }
      const kept = last === undefined ? KEPT : 1;
      data[key] = (data[key] ?? NEW) * kept + (clicked ? CLICK : 0);
      counted.set(key, clicked);
      this.#file.saveSoon();
    }
    this.#report();
  }

  /**
   * Has each metrics ping say the types' shares, but not the rest, whose
   * keys name the kind of page.
   */
  #report() {
    for (const [key, share] of Object.entries(this.#file.data)) {
      if (!key.includes("-")) {
        Glean.smartWindow.actionsToolbarClickShare[key].set(Math.round(share));
      }
    }
  }

  /**
   * @param {MozBrowser} browser
   * @returns {PageState} The state of the page it shows, new for each page.
   */
  #page(browser) {
    const key = pageDocumentKey(browser);
    let page = this.#pages.get(browser);
    if (page?.key != key) {
      page = { counted: new Map(), key, timers: {} };
      this.#pages.set(browser, page);
    }
    return page;
  }
}

export const SmartActionsHistory = new SmartActionsHistoryStore();
