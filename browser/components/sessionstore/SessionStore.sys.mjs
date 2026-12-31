/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @typedef {string} WindowID
 *   ID SessionStore assigns to a window, unique within the session.
 */

/**
 * @typedef {object} WindowStateData
 *   State of a window, validated in the session file by the `openWindow` and
 *   `closedWindow` definitions in `session.schema.json`.
 * @property {TabStateData[]} tabs
 *   State of the window's tabs.
 * @property {number} [selected]
 *   1-based index of the selected tab in `tabs`.
 * @property {TabGroupStateData[]} [groups]
 *   State of the window's tab groups.
 * @property {TabSplitViewStateData[]} [splitViews]
 *   State of the window's split views.
 * @property {ClosedTabStateData[]} [_closedTabs]
 *   Tabs closed in this window, most recently closed first.
 * @property {ClosedTabGroupStateData[]} [closedGroups]
 *   Tab groups closed in this window, most recently closed first.
 * @property {number} [_lastClosedTabGroupCount]
 *   Number of tabs the most recent close closed at once, -1 if it closed a
 *   single tab. Despite the name, this counts tabs, not tab groups; the name
 *   predates the Tab Groups feature.
 * @property {TabGroupId} [lastClosedTabGroupId]
 *   Tab group the most recently closed tab was closed with, null if it wasn't
 *   closed with one.
 * @property {number} [closedId]
 *   ID identifying the window once it has closed, unique across windows.
 * @property {number} [closedAt]
 *   Timestamp from `Date.now()` of when the window closed.
 * @property {boolean} [isPrivate]
 *   Whether this is a private window. Private windows aren't written to the
 *   session file.
 * @property {boolean} [isPopup]
 *   Whether the window is a popup, i.e. one without browser chrome.
 * @property {boolean} [isTaskbarTab]
 *   Whether the window is a taskbar tab.
 * @property {boolean} [isMiniWindow]
 *   Whether the window is a mini window. Mini windows are ephemeral, so they
 *   aren't written to the session file or kept as closed windows.
 * @property {boolean} [isAIWindow]
 *   Whether the window is an AI window.
 * @property {string} [title]
 *   Title of the window's selected tab.
 * @property {WindowArgumentsState} [args]
 *   Window creation arguments necessary to recreate this window.
 * @property {"normal"|"maximized"|"minimized"|"fullscreen"} [sizemode]
 *   Size mode of the window.
 * @property {"normal"|"maximized"|"minimized"|"fullscreen"} [sizemodeBeforeMinimized]
 *   Size mode to return to when the window is unminimized.
 * @property {number} [width]
 *   Outer width of the window in CSS pixels.
 * @property {number} [height]
 *   Outer height of the window in CSS pixels.
 * @property {number} [screenX]
 *   Distance of the window's left edge from the left edge of the screen, in
 *   CSS pixels.
 * @property {number} [screenY]
 *   Distance of the window's top edge from the top edge of the screen, in CSS
 *   pixels.
 * @property {number} [zIndex]
 *   Position of the window in the most-recently-used order, starting at 1.
 * @property {number} [chromeFlags]
 *   `nsIWebBrowserChrome` flags the window was opened with.
 * @property {string} [workspaceID]
 *   Virtual desktop the window is on.
 * @property {object} [sidebar]
 *   State of the window's sidebar, matching the schema's `sidebar` definition.
 * @property {object[]} [cookies]
 *   Cookies of the window's tabs, kept for closed windows so that restoring
 *   one restores its cookies.
 * @property {Record<string, string>} [extData]
 *   Values set through `SessionStore.setCustomWindowValue`.
 * @property {boolean} [busy]
 *   Whether the window is still restoring tabs.
 * @property {boolean} [_restoring]
 *   Whether the window's state is still waiting to be restored into it,
 *   which leaves the window out of session saves.
 * @property {WindowID} [__lastSessionWindowID]
 *   ID the window had in the session being restored, used to map that
 *   session's windows onto the windows they are restored into.
 * @property {boolean} [_shouldRestore]
 *   Whether the closed window is to be reopened when the session is restored.
 * @property {boolean} [_maybeDontRestoreTabs]
 *   Whether the window's tabs are to be left out when the session is restored.
 */

/**
 * @typedef {BrowserWindow|{private: boolean}} PrivacyFilter
 *   Selects private or non-private windows: a window, selecting the windows
 *   that share its privateness, or an object with a `private` flag.
 */

/**
 * @typedef {object} ClosedTabsOptions
 *   Selects the windows to include closed tabs from.
 * @property {BrowserWindow} [sourceWindow]
 *   The window to include closed tabs from when the
 *   `browser.sessionstore.closedTabsFromAllWindows` pref is false. Its
 *   privateness selects private or non-private windows. Defaults to the top
 *   window.
 * @property {boolean} [closedTabsFromClosedWindows]
 *   Overrides the `browser.sessionstore.closedTabsFromClosedWindows` pref.
 */

/**
 * @typedef {object} ClosedDataSourceOptions
 *   Identifies the window a closed tab or tab group was closed in.
 * @property {BrowserWindow} [sourceWindow]
 *   The open window where the tab or tab group was closed.
 * @property {WindowID} [sourceWindowId]
 *   The SessionStore ID of the open window where the tab or tab group was
 *   closed.
 * @property {number} [sourceClosedId]
 *   The `closedId` of the window where the tab or tab group was closed, for a
 *   window that has since been closed itself. Its closed tabs and tab groups
 *   stay with its closed-window state.
 */

/**
 * @typedef {BrowserWindow|ClosedDataSourceOptions} ClosedDataSource
 *   The window a closed tab or tab group was closed in: the window itself, or
 *   a `ClosedDataSourceOptions` object identifying it.
 */

/**
 * @typedef {object} RestoreOptions
 *   Options for restoring session state into windows.
 * @property {boolean} [overwriteTabs]
 *   Whether to overwrite existing tabs with the restored ones.
 * @property {boolean} [firstWindow]
 *   Whether this is the first non-private window restored in this session,
 *   which might open an external link as well.
 * @property {string} [restoreSource]
 *   What started the restore, recorded as the `entry_point` of the
 *   `windowFeaturesMismatchIgnored` telemetry event.
 * @property {string} [trigger]
 *   The reason recorded when the restore opens a Smart Window.
 */

/**
 * @typedef {object} RestoreHistoryOptions
 *   What a tab's history restore needs, kept until its content restore.
 * @property {TabStateData} tabData
 *   The tab state to restore.
 * @property {number} epoch
 *   The browser's restore epoch, which discards updates from earlier ones.
 * @property {object} [loadArguments]
 *   Arguments for loading a URI after the history restore.
 */

/**
 * @typedef {Omit<ClosedTabStateData, "closedId" | "sourceWindowId"> & Partial<Pick<ClosedTabStateData, "closedId" | "sourceWindowId">>} UnsavedClosedTabStateData
 *   A closed tab before `#saveClosedTabData` assigns its `closedId`. Tabs
 *   saved into state that is about to be restored have no `sourceWindowId`
 *   until `#resetClosedTabIds` assigns it.
 */

// Current version of the format used by Session Restore.
const FORMAT_VERSION = 1;

const PERSIST_SESSIONS = Services.prefs.getBoolPref(
  "browser.sessionstore.persist_closed_tabs_between_sessions",
  true
);
const TAB_CUSTOM_VALUES = new WeakMap();
const TAB_LAZY_STATES = new WeakMap();
const TAB_STATE_NEEDS_RESTORE = 1;
const TAB_STATE_RESTORING = 2;
const TAB_STATE_FOR_BROWSER = new WeakMap();
const WINDOW_RESTORE_IDS = new WeakMap();
const WINDOW_RESTORE_ZINDICES = new WeakMap();
const WINDOW_SHOWING_PROMISES = new Map();
const WINDOW_FLUSHING_PROMISES = new Map();

// A new window has just been restored. At this stage, tabs are generally
// not restored.
const NOTIFY_SINGLE_WINDOW_RESTORED = "sessionstore-single-window-restored";
const NOTIFY_WINDOWS_RESTORED = "sessionstore-windows-restored";
const NOTIFY_BROWSER_STATE_RESTORED = "sessionstore-browser-state-restored";
const NOTIFY_LAST_SESSION_CLEARED = "sessionstore-last-session-cleared";
const NOTIFY_LAST_SESSION_RE_ENABLED = "sessionstore-last-session-re-enable";
const NOTIFY_RESTORING_ON_STARTUP = "sessionstore-restoring-on-startup";
const NOTIFY_INITIATING_MANUAL_RESTORE =
  "sessionstore-initiating-manual-restore";
const NOTIFY_CLOSED_OBJECTS_CHANGED = "sessionstore-closed-objects-changed";
const NOTIFY_SAVED_TAB_GROUPS_CHANGED = "sessionstore-saved-tab-groups-changed";

const NOTIFY_TAB_RESTORED = "sessionstore-debug-tab-restored"; // WARNING: debug-only
const NOTIFY_DOMWINDOWCLOSED_HANDLED =
  "sessionstore-debug-domwindowclosed-handled"; // WARNING: debug-only

const NOTIFY_BROWSER_SHUTDOWN_FLUSH = "sessionstore-browser-shutdown-flush";

// Maximum number of tabs to restore simultaneously. Previously controlled by
// the browser.sessionstore.max_concurrent_tabs pref.
const MAX_CONCURRENT_TAB_RESTORES = 3;

// Minimum amount (in CSS px) by which we allow window edges to be off-screen
// when restoring a window, before we override the saved position to pull the
// window back within the available screen area.
const MIN_SCREEN_EDGE_SLOP = 8;

// global notifications observed
const OBSERVING = [
  "browser-window-before-show",
  "domwindowclosed",
  "quit-application-granted",
  "browser-lastwindow-close-granted",
  "quit-application",
  "browser:purge-session-history",
  "browser:purge-session-history-for-domain",
  "idle-daily",
  "clear-origin-attributes-data",
  "browsing-context-did-set-embedder",
  "browsing-context-discarded",
  "browser-shutdown-tabstate-updated",
];

// XUL Window properties to (re)store
// Restored in restoreDimensions()
const WINDOW_ATTRIBUTES = ["width", "height", "screenX", "screenY", "sizemode"];

/**
 * Chrome flags to the window feature to pass when the flag is set, and
 * optionally the one to pass when it is unset.
 *
 * @type {[number, string, string?][]}
 */
const CHROME_FLAGS_MAP = [
  [Ci.nsIWebBrowserChrome.CHROME_TITLEBAR, "titlebar"],
  [Ci.nsIWebBrowserChrome.CHROME_TOOLBAR, "toolbar"],
  [Ci.nsIWebBrowserChrome.CHROME_WINDOW_RESIZE, "resizable"],
  [Ci.nsIWebBrowserChrome.CHROME_WINDOW_MINIMIZE, "minimizable"],
  [Ci.nsIWebBrowserChrome.CHROME_PRIVATE_WINDOW, "private"],
  [Ci.nsIWebBrowserChrome.CHROME_NON_PRIVATE_WINDOW, "non-private"],
  // Do not inherit remoteness and fissionness from the previous session.
  //[Ci.nsIWebBrowserChrome.CHROME_REMOTE_WINDOW, "remote", "non-remote"],
  //[Ci.nsIWebBrowserChrome.CHROME_FISSION_WINDOW, "fission", "non-fission"],
  // "chrome" and "suppressanimation" are always set.
  //[Ci.nsIWebBrowserChrome.CHROME_SUPPRESS_ANIMATION, "suppressanimation"],
  [Ci.nsIWebBrowserChrome.CHROME_ALWAYS_ON_TOP, "alwaysontop"],
  //[Ci.nsIWebBrowserChrome.CHROME_OPENAS_CHROME, "chrome", "chrome=0"],
  [Ci.nsIWebBrowserChrome.CHROME_CENTER_SCREEN, "centerscreen"],
  [Ci.nsIWebBrowserChrome.CHROME_DEPENDENT, "dependent"],
  [Ci.nsIWebBrowserChrome.CHROME_MODAL, "modal"],
  [Ci.nsIWebBrowserChrome.CHROME_OPENAS_DIALOG, "dialog", "dialog=0"],
];

/** Whether a window is a popup specifically opened by a WebExtension. */
const ARG_WEB_EXTENSION_POPUP_WINDOW = "web-extension-popup-window";
/** Whether a window should be displayed with minimal chrome UI. */
const ARG_CHROMELESS_WINDOW = "chromeless-window";

/** @typedef {"web-extension-popup-window"|"chromeless-window"} WindowArgument */

/**
 * @typedef {Partial<Record<WindowArgument, true>>} WindowArgumentsState
 *   Arguments for {@link nsIWindowWatcher.openWindow} that are not managed
 *   by other modules (e.g. AI Window/Smart Window and Taskbar Tabs manage
 *   their own window arguments). Serializes to/from {@link nsIPropertyBag2}.
 */

// These are tab events that we listen to.
const TAB_EVENTS = [
  "TabOpen",
  "TabBrowserInserted",
  "TabClose",
  "TabSelect",
  "TabShow",
  "TabHide",
  "TabPinned",
  "TabUnpinned",
  "TabGroupCreate",
  "TabGroupRemoveRequested",
  "TabGroupRemoved",
  "TabGrouped",
  "TabUngrouped",
  "TabGroupCollapse",
  "TabGroupExpand",
  "TabSplitViewActivate",
  "SplitViewRemoved",
  "SplitViewCreated",
];

const XUL_NS = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";

/**
 * When calling restoreTabContent, we can supply a reason why
 * the content is being restored. These are those reasons.
 */
const RESTORE_TAB_CONTENT_REASON = {
  /**
   * SET_STATE:
   * We're restoring this tab's content because we're setting
   * state inside this browser tab, probably because the user
   * has asked us to restore a tab (or window, or entire session).
   */
  SET_STATE: 0,
  /**
   * NAVIGATE_AND_RESTORE:
   * We're restoring this tab's content because a navigation caused
   * us to do a remoteness-flip.
   */
  NAVIGATE_AND_RESTORE: 1,
};

// 'browser.startup.page' preference value to resume the previous session.
const BROWSER_STARTUP_RESUME_SESSION = 3;

// Used by SessionHistoryListener.
const kNoIndex = Number.MAX_SAFE_INTEGER;
const kLastIndex = Number.MAX_SAFE_INTEGER - 1;

const WARN_LEVEL_FORGET_SAVED_GROUP_REASONS = new Set([
  "unknown",
  "deferred-session-restored",
]);

import { PrivateBrowsingUtils } from "resource://gre/modules/PrivateBrowsingUtils.sys.mjs";

import { TabMetrics } from "moz-src:///browser/components/tabbrowser/TabMetrics.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { GlobalState } from "moz-src:///browser/components/sessionstore/GlobalState.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AboutNewTab: "resource:///modules/AboutNewTab.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  DevToolsShim: "chrome://devtools-startup/content/DevToolsShim.sys.mjs",
  E10SUtils: "resource://gre/modules/E10SUtils.sys.mjs",
  getStartupSizeMode:
    "moz-src:///browser/components/BrowserContentHandler.sys.mjs",
  HomePage: "resource:///modules/HomePage.sys.mjs",
  JsonSchema: "resource://gre/modules/JsonSchema.sys.mjs",
  PrivacyFilter: "resource://gre/modules/sessionstore/PrivacyFilter.sys.mjs",
  sessionStoreLogger:
    "moz-src:///browser/components/sessionstore/SessionLogger.sys.mjs",
  RunState: "moz-src:///browser/components/sessionstore/RunState.sys.mjs",
  SessionCookies:
    "moz-src:///browser/components/sessionstore/SessionCookies.sys.mjs",
  SessionFile: "moz-src:///browser/components/sessionstore/SessionFile.sys.mjs",
  SessionHistory: "resource://gre/modules/sessionstore/SessionHistory.sys.mjs",
  SessionSaver:
    "moz-src:///browser/components/sessionstore/SessionSaver.sys.mjs",
  SessionStartup:
    "moz-src:///browser/components/sessionstore/SessionStartup.sys.mjs",
  SessionStoreHelper:
    "resource://gre/modules/sessionstore/SessionStoreHelper.sys.mjs",
  TabAttributes:
    "moz-src:///browser/components/sessionstore/TabAttributes.sys.mjs",
  TabCrashHandler: "resource:///modules/ContentCrashHandlers.sys.mjs",
  TabGroupState:
    "moz-src:///browser/components/sessionstore/TabGroupState.sys.mjs",
  TabState: "moz-src:///browser/components/sessionstore/TabState.sys.mjs",
  TabStateCache:
    "moz-src:///browser/components/sessionstore/TabStateCache.sys.mjs",
  TabStateFlusher:
    "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  blankURI: () => Services.io.newURI("about:blank"),
  gRestoreWindowsToVirtualDesktop: {
    pref: "browser.sessionstore.restore_windows_to_virtual_desktop",
  },
  gScreenManager: {
    service: "@mozilla.org/gfx/screenmanager;1",
    iid: Ci.nsIScreenManager,
  },
});

/**
 * |true| if we are in debug mode, |false| otherwise.
 * Debug mode is controlled by preference browser.sessionstore.debug
 */
var gDebuggingEnabled = false;

/**
 * Keeps track of the state of open and closed windows, tabs and tab groups,
 * and restores them across sessions.
 *
 * @alias SessionStore
 */
class _SessionStore {
  QueryInterface = ChromeUtils.generateQI([
    "nsIObserver",
    "nsISupportsWeakReference",
  ]);

  #globalState = new GlobalState();

  // A counter to be used to generate a unique ID for each closed tab or window.
  #nextClosedId = 0;

  /**
   * Resets the counter used to hand out closed tab and window IDs.
   * Only for testing purposes.
   */
  resetNextClosedId() {
    this.#nextClosedId = 0;
  }

  // During the initial restore and setBrowserState calls tracks the number of
  // windows yet to be restored
  #restoreCount = -1;

  // The number of windows in the current restore, for logging
  #restoreTotalCount = 0;

  // For each <browser> element, records the SHistoryListener.
  #browserSHistoryListener = new WeakMap();

  // Tracks the various listeners that are used throughout the restore.
  #restoreListeners = new WeakMap();

  // Records the promise created in #restoreHistory, which is used to track
  // the completion of the first phase of the restore.
  #tabStateRestorePromises = new WeakMap();

  // The history data needed to be restored in the parent.
  /** @type {WeakMap<object, RestoreHistoryOptions>} */
  #tabStateToRestore = new WeakMap();

  // The address bar value that was typed but not loaded, written to the
  // browser once its restore load finishes.
  /** @type {WeakMap<object, string>} */
  #urlbarOverrideToRestore = new WeakMap();

  // For each <browser> element, records the current epoch.
  #browserEpochs = new WeakMap();

  // Any browsers that fires the oop-browser-crashed event gets stored in
  // here - that way we know which browsers to ignore messages from (until
  // they get restored).
  #crashedBrowsers = new WeakSet();

  // A map (xul:browser -> object) that maps a browser associated with a
  // recently closed tab to all its necessary state information we need to
  // properly handle final update message.
  #closingTabMap = new WeakMap();

  // A map (xul:browser -> object) that maps a browser associated with a
  // recently closed tab due to a window closure to the tab state information
  // that is being stored in #closedWindows for that tab.
  #tabClosingByWindowMap = new WeakMap();

  // A set of window data that has the potential to be saved in the #closedWindows
  // array for the session. We will remove window data from this set whenever
  // forgetClosedWindow is called for the window, or when session history is
  // purged, so that we don't accidentally save that data after the flush has
  // completed. Closed tabs use a more complicated mechanism for this particular
  // problem. When forgetClosedTab is called, the browser is removed from the
  // #closingTabMap, so its data is not recorded. In the purge history case,
  // the closedTabs array per window is overwritten so that once the flush is
  // complete, the tab would only ever add itself to an array that SessionStore
  // no longer cares about. Bug 1230636 has been filed to make the tab case
  // work more like the window case, which is more explicit, and easier to
  // reason about.
  #saveableClosedWindowData = new WeakSet();

  // whether a setBrowserState call is in progress
  #browserSetState = false;

  // True when restore was triggered by the user's "Open previous windows and
  // tabs" setting (browser.startup.page == 3), as opposed to a crash or
  // update restore. Used after restoration completes to decide whether to
  // open a new tab for the user.
  #isUserConfiguredRestore = false;

  // True when a URL was provided on the command line at startup
  // (e.g. `firefox https://example.com`). When true, the new-tab-on-restore
  // feature is preempted since the user already has a destination.
  #cmdLineHadURLOnStartup = false;

  // time in milliseconds when the session was started (saved across sessions),
  // defaults to now if no session was restored or timestamp doesn't exist
  #sessionStartTime = Date.now();

  /**
   * states for all currently opened windows
   *
   * @type {Record<WindowID, WindowStateData>}
   */
  #windows = {};

  /**
   * IDs of the windows SessionStore tracks.
   *
   * @type {WeakMap<BrowserWindow, WindowID>}
   */
  #windowIds = new WeakMap();

  /**
   * IDs that windows restored from the last session had in that session.
   *
   * @type {WeakMap<BrowserWindow, WindowID>}
   */
  #lastSessionWindowIds = new WeakMap();

  // counter for creating unique window IDs
  #nextWindowID = 0;

  // the window to re-focus once windows have been restored
  #windowToFocus = null;

  // the active window's ID, cached since it's needed once that window is gone
  #activeWindowSSiCache;

  // counter for creating unique split view IDs
  #maxSplitViewId = 0;

  /**
   * Returns the next available split view ID and increments the counter.
   *
   * @returns {number} A unique integer ID for a split view.
   */
  getNextSplitViewId() {
    if (this.#maxSplitViewId >= Number.MAX_SAFE_INTEGER) {
      // pathological case, but let's throw rather than quietly continue
      throw new Error("Maximum _maxSplitViewId exceeded");
    }
    return ++this.#maxSplitViewId;
  }

  // states for all recently closed windows
  #closedWindows = [];

  /** @type {SavedTabGroupStateData[]} */
  #savedGroups = [];

  /**
   * States for all saved and closed tab groups.
   *
   * @type {SavedTabGroupStateData[]}
   */
  get savedGroups() {
    return this.#savedGroups;
  }

  // collection of session states yet to be restored
  #statesToRestore = {};

  // counts the number of crashes since the last clean start
  #recentCrashes = 0;

  // whether the last window was closed and should be restored
  #restoreLastWindow = false;

  // whether we should restore last session on the next launch
  // of a regular Firefox window. This scenario is triggered
  // when a user closes all regular Firefox windows but the session is not over
  #shouldRestoreLastSession = false;

  /**
   * Whether the previous session should be restored the next time a browser
   * window that is neither private nor a taskbar tab opens. Set when the last
   * such window closes while a taskbar tab keeps Firefox running and the
   * user's startup setting asks for the session to come back.
   *
   * @type {boolean}
   */
  get shouldRestoreLastSession() {
    return this.#shouldRestoreLastSession;
  }

  // whether we will potentially be restoring the session
  // more than once without Firefox restarting in between
  #restoreWithoutRestart = false;

  // number of tabs currently restoring
  #tabsRestoringCount = 0;

  /**
   * @typedef {object} CloseAction
   * @property {string} type
   *   What the close action acted upon. One of either LAST_ACTION_CLOSED_TAB or
   *   LAST_ACTION_CLOSED_WINDOW
   * @property {number} closedId
   *   The unique ID of the item that closed.
   */

  /** @type {CloseAction[]} */
  #lastClosedActions = [];

  /**
   * Removes an object from the #lastClosedActions list
   *
   * @param {string} closedAction
   *        Either LAST_ACTION_CLOSED_TAB or LAST_ACTION_CLOSED_WINDOW
   * @param {number} closedId
   *        The closedId of a tab or window
   */
  #removeClosedAction(closedAction, closedId) {
    let closedActionIndex = this.#lastClosedActions.findIndex(
      obj => obj.type == closedAction && obj.closedId == closedId
    );

    if (closedActionIndex > -1) {
      this.#lastClosedActions.splice(closedActionIndex, 1);
    }
  }

  /**
   * Add an object to the #lastClosedActions list and truncates the list if needed
   *
   * @param {string} closedAction
   *        Either LAST_ACTION_CLOSED_TAB or LAST_ACTION_CLOSED_WINDOW
   * @param {number} closedId
   *        The closedId of a tab or window
   */
  #addClosedAction(closedAction, closedId) {
    this.#lastClosedActions.push({
      type: closedAction,
      closedId,
    });
    let maxLength = this.#max_tabs_undo * this.#max_windows_undo;

    if (this.#lastClosedActions.length > maxLength) {
      this.#lastClosedActions = this.#lastClosedActions.slice(-maxLength);
    }
  }

  /**
   * An in-order stack of close actions for tabs and windows.
   *
   * @type {CloseAction[]}
   */
  get lastClosedActions() {
    return [...this.#lastClosedActions];
  }

  /**
   * Removes and returns the most recent close action. This should only be used
   * by one caller (currently restoreLastClosedTabOrWindowOrSession in
   * browser.js).
   *
   * @returns {CloseAction|undefined}
   *          The most recent close action, if there is one.
   */
  popLastClosedAction() {
    return this.#lastClosedActions.pop();
  }

  /**
   * Empties the list of close actions. Only for testing purposes.
   */
  resetLastClosedActions() {
    this.#lastClosedActions = [];
  }

  LAST_ACTION_CLOSED_TAB = "tab";

  LAST_ACTION_CLOSED_WINDOW = "window";

  #log = null;

  /**
   * The session store's logger, or null before initialization.
   *
   * @type {SessionStoreLogger|null}
   */
  get logger() {
    return this.#log;
  }

  // When starting Firefox with a single private window or web app window, this is the place
  // where we keep the session we actually wanted to restore in case the user
  // decides to later open a non-private window as well.
  #deferredInitialState = null;

  // Whether startup_session_outcome has been recorded yet.
  #sessionOutcomeRecorded = false;

  // Keeps track of whether a notification needs to be sent that closed objects have changed.
  #closedObjectsChanged = false;

  // A promise resolved once initialization is complete
  #deferredInitialized = Promise.withResolvers();

  // Whether session has been initialized
  #sessionInitialized = false;

  // Whether init() has run
  #initialized = false;

  // Whether quit-application-granted has been received
  #quitGranted = false;

  // A promise resolved once all windows are restored.
  #deferredAllWindowsRestored = Promise.withResolvers();

  /**
   * A promise fulfilled once all windows have been restored.
   *
   * @type {Promise<void>}
   */
  get promiseAllWindowsRestored() {
    return this.#deferredAllWindowsRestored.promise;
  }

  // Promise that is resolved when we're ready to initialize
  // and restore the session.
  #promiseReadyForInitialization = null;

  // Keep busy state counters per window.
  #windowBusyStates = new WeakMap();

  /**
   * A promise fulfilled once initialization is complete.
   */
  get promiseInitialized() {
    return this.#deferredInitialized.promise;
  }

  /**
   * Whether the previous session can still be restored. Assigning false
   * discards it; assigning true has no effect.
   *
   * @type {boolean}
   */
  get canRestoreLastSession() {
    return LastSession.canRestore;
  }

  set canRestoreLastSession(val) {
    if (!val) {
      LastSession.clear();
    }
  }

  /**
   * Returns a string describing the last closed object, either "tab" or "window".
   *
   * This was added to support the sessions.restore WebExtensions API.
   */
  get lastClosedObjectType() {
    if (this.#closedWindows.length) {
      // Since there are closed windows, we need to check if there's a closed tab
      // in one of the currently open windows that was closed after the
      // last-closed window.
      let tabTimestamps = [];
      for (let window of Services.wm.getEnumerator("navigator:browser")) {
        let windowState = this.#windows[this.#windowIds.get(window)];
        if (windowState && windowState._closedTabs[0]) {
          tabTimestamps.push(windowState._closedTabs[0].closedAt);
        }
      }
      if (
        !tabTimestamps.length ||
        tabTimestamps.sort((a, b) => b - a)[0] < this.#closedWindows[0].closedAt
      ) {
        return this.LAST_ACTION_CLOSED_WINDOW;
      }
    }
    return this.LAST_ACTION_CLOSED_TAB;
  }

  /**
   * Returns a boolean that determines whether the session will be automatically
   * restored upon the _next_ startup or a restart.
   */
  get willAutoRestore() {
    return (
      !PrivateBrowsingUtils.permanentPrivateBrowsing &&
      (Services.prefs.getBoolPref("browser.sessionstore.resume_session_once") ||
        Services.prefs.getIntPref("browser.startup.page") ==
          BROWSER_STARTUP_RESUME_SESSION)
    );
  }

  /**
   * Initialize the sessionstore service.
   */
  init() {
    if (this.#initialized) {
      throw new Error("SessionStore.init() must only be called once!");
    }

    Glean.sessionRestore.startupTimeline.sessionRestoreInitialized.set(
      Services.telemetry.msSinceProcessStart()
    );
    for (let topic of OBSERVING) {
      Services.obs.addObserver(this, topic, true);
    }

    this.#initPrefs();
    this.#initialized = true;

    this.promiseAllWindowsRestored.finally(() => () => {
      this.#log.debug("promiseAllWindowsRestored finalized");
    });
  }

  /**
   * Initialize the session using the state provided by SessionStartup
   */
  #initSession() {
    let timerId = Glean.sessionRestore.startupInitSession.start();
    let state;
    let ss = lazy.SessionStartup;
    let willRestore = ss.willRestore();
    // Snapshot this before we clear it further down, so we can still report
    // why we resumed.
    let resumeSessionOnce = this.#prefBranch.getBoolPref(
      "sessionstore.resume_session_once"
    );
    let decision = { action: "nothing" };

    try {
      if (willRestore || ss.sessionType == ss.DEFER_SESSION) {
        state = ss.state;
      }
      this.#log.debug(
        `initSession willRestore: ${willRestore}, SessionStartup.sessionType: ${ss.sessionType}`
      );

      if (state) {
        // Initialize the splitViewId counter and migrate any string-based splitViewIds
        this.#initSplitViewIds(state);

        try {
          // If we're doing a DEFERRED session, then we want to pull pinned tabs
          // out so they can be restored, and save any open groups so they are
          // available to the user.
          if (ss.sessionType == ss.DEFER_SESSION) {
            let [iniState, remainingState] =
              this.#prepDataForDeferredRestore(state);
            // iniState carries windows with pinned tabs to open or closed tabs
            // and groups to carry over, and/or saved groups to preserve.
            if (iniState.windows.length || iniState.savedGroups.length) {
              state = iniState;
            } else {
              state = null;
            }
            // #prepDataForDeferredRestore only puts pinned tabs in a window's
            // `tabs`; everything else it carries over is parked rather than
            // opened. Ordinary tabs are turned into closed tabs so they show
            // up in recently-closed, and grouped tabs become saved groups, in
            // both cases flagged removeAfterRestore so an explicit restore
            // later doesn't duplicate them. So a window here does not imply
            // anything will be opened.
            if (iniState.windows.some(win => win.tabs.length)) {
              decision.action = "pinned_only";
            } else if (iniState.windows.length || iniState.savedGroups.length) {
              decision.action = "deferred_only";
            }
            this.#log.debug(
              `initSession deferred restore with ${iniState.windows.length} initial windows, ${remainingState.windows.length} remaining windows`
            );

            if (remainingState.windows.length) {
              LastSession.setState(remainingState);
            }
            Glean.browserEngagement.sessionrestoreInterstitial.deferred_restore.add(
              1
            );
          } else {
            // Get the last deferred session in case the user still wants to
            // restore it
            LastSession.setState(state.lastSessionState);

            // Before the about:sessionrestore swap, so a restore from that page
            // also gets the override.
            let startupSizeMode = lazy.getStartupSizeMode();
            if (startupSizeMode) {
              for (let winData of state.windows) {
                winData.sizemode = startupSizeMode;
              }
            }

            let restoreAsCrashed = ss.willRestoreAsCrashed();
            if (restoreAsCrashed) {
              this.#recentCrashes =
                ((state.session && state.session.recentCrashes) || 0) + 1;
              this.#log.debug(
                `initSession, restoreAsCrashed, crashes: ${this.#recentCrashes}`
              );

              decision.interstitialReason = this.#needsRestorePage(
                state,
                this.#recentCrashes
              );
              if (decision.interstitialReason) {
                Glean.browserEngagement.sessionrestoreInterstitial[
                  `shown_${decision.interstitialReason}`
                ].add(1);
                decision.action = "interstitial";
                // replace the crashed session with a restore-page-only session
                let url = "about:sessionrestore";
                let formdata = {
                  id: {
                    sessionData: state,
                    showReason: decision.interstitialReason,
                  },
                  url,
                };
                let entry = {
                  url,
                  triggeringPrincipal_base64:
                    lazy.E10SUtils.SERIALIZED_SYSTEMPRINCIPAL,
                };
                state = {
                  windows: [{ tabs: [{ entries: [entry], formdata }] }],
                  savedGroups: state.savedGroups,
                };
                this.#log.debug("initSession, will show about:sessionrestore");
              } else if (
                this.#hasSingleTabWithURL(state.windows, "about:welcomeback")
              ) {
                this.#log.debug("initSession, will show about:welcomeback");
                decision.action = "welcomeback";
                Glean.browserEngagement.sessionrestoreInterstitial.shown_only_about_welcomeback.add(
                  1
                );
                // On a single about:welcomeback URL that crashed, replace about:welcomeback
                // with about:sessionrestore, to make clear to the user that we crashed.
                state.windows[0].tabs[0].entries[0].url =
                  "about:sessionrestore";
                state.windows[0].tabs[0].entries[0].triggeringPrincipal_base64 =
                  lazy.E10SUtils.SERIALIZED_SYSTEMPRINCIPAL;
              } else {
                restoreAsCrashed = false;
              }
            }

            // If we didn't use about:sessionrestore, record that:
            if (!restoreAsCrashed) {
              Glean.browserEngagement.sessionrestoreInterstitial.autorestore.add(
                1
              );
              this.#log.debug("initSession, will autorestore");
              decision.action = "restore";
              this.#removeExplicitlyClosedTabs(state);
            }

            // Update the session start time using the restored session state.
            this.#updateSessionStartTime(state);

            if (state.windows.length) {
              // We don't want to minimize and then open a window at startup.
              if (state.windows[0].sizemode == "minimized") {
                state.windows[0].sizemode = "normal";
              }
            }

            // clear any lastSessionWindowID attributes since those don't matter
            // during normal restore
            state.windows.forEach(function (aWindow) {
              delete aWindow.__lastSessionWindowID;
            });
          }

          // clear _maybeDontRestoreTabs because we have restored (or not)
          // windows and so they don't matter
          state?.windows?.forEach(win => delete win._maybeDontRestoreTabs);
          state?._closedWindows?.forEach(
            win => delete win._maybeDontRestoreTabs
          );
        } catch (ex) {
          decision.initError = ex.name;
          this.#log.error("The session file is invalid: ", ex);
        } finally {
          // Saved tab groups are independent of the windows above, and the
          // next state we write replaces sessionstore.jsonlz4, so dropping
          // them here would be permanent. Keep them regardless of how the
          // try/catch resolved.
          this.#savedGroups = state?.savedGroups ?? [];
          this.#log.debug(
            `initSession, loaded ${this.#savedGroups.length} saved groups: [${this.#savedGroups.map(g => g.id).join(", ")}]`
          );
        }
      }

      if (
        ss.sessionType == ss.RESUME_SESSION &&
        !this.#prefBranch.getBoolPref("sessionstore.resume_session_once") &&
        !ss.previousSessionCrashed
      ) {
        this.#isUserConfiguredRestore = true;
      }

      // at this point, we've as good as resumed the session, so we can
      // clear the resume_session_once flag, if it's set
      if (
        !lazy.RunState.isQuitting &&
        this.#prefBranch.getBoolPref("sessionstore.resume_session_once")
      ) {
        this.#prefBranch.setBoolPref("sessionstore.resume_session_once", false);
      }

      Glean.sessionRestore.startupInitSession.stopAndAccumulate(timerId);
      return state;
    } catch (ex) {
      decision.initError = ex.name;
      throw ex;
    } finally {
      this.#recordSessionDecision(ss, decision, resumeSessionOnce);
    }
  }

  /**
   * Report what Session Restore decided to do with the session it found. This
   * covers the decision only; whether the restore that followed succeeded is
   * not known yet at this point.
   *
   * @param {object} ss
   *        The SessionStartup module.
   * @param {object} decision
   *        What #initSession settled on: `action`, and optionally
   *        `interstitialReason` and `initError`.
   * @param {boolean} resumeSessionOnce
   *        Whether a one-off resume was pending, as found at startup.
   */
  #recordSessionDecision(ss, decision, resumeSessionOnce) {
    const SESSION_TYPES = {
      [ss.NO_SESSION]: "no_session",
      [ss.RECOVER_SESSION]: "recover",
      [ss.RESUME_SESSION]: "resume",
      [ss.DEFER_SESSION]: "defer",
    };
    let sessionType = SESSION_TYPES[ss.sessionType];

    let extra = {
      session_type: sessionType,
      action: decision.action,
      permanent_private: PrivateBrowsingUtils.permanentPrivateBrowsing,
    };

    if (sessionType == "resume") {
      if (resumeSessionOnce) {
        // A resume armed before an OS restart is only honoured if the OS
        // really did restart us; SessionStartup withdraws it otherwise.
        extra.resume_reason = Services.appinfo.restartedByOS
          ? "os_restart"
          : "resume_session_once";
      } else {
        extra.resume_reason = "startup_page";
      }
    }
    // Null when we never got as far as checking for a crash.
    if (ss.previousSessionCrashed != null) {
      extra.previous_session_crashed = ss.previousSessionCrashed;
    }
    if (decision.interstitialReason) {
      extra.interstitial_reason = decision.interstitialReason;
    }
    if (decision.initError) {
      extra.init_error = decision.initError;
    }

    Glean.sessionRestore.startupSessionDecision.record(extra);
    this.#log.debug("Session decision", extra);
  }

  /**
   * Report what came of the restore decision reported by
   * #recordSessionDecision. Only the restore at startup is reported, so the
   * first call wins. A session held back for a later window gets its outcome
   * here, not when that window eventually opens.
   *
   * @param {string} outcome
   *        One of "restored", "deferred_to_window", "no_windows" or
   *        "nothing".
   */
  #recordSessionOutcome(outcome) {
    if (this.#sessionOutcomeRecorded) {
      return;
    }
    this.#sessionOutcomeRecorded = true;
    Glean.sessionRestore.startupSessionOutcome.record({ outcome });
    this.#log.debug(
      `Session outcome: ${outcome}, ${this.#restoreTotalCount} windows`
    );
  }

  /**
   * When initializing session, if we are restoring the last session at startup,
   * close open tabs or close windows marked _maybeDontRestoreTabs (if they were closed
   * by closing remaining tabs).
   * See bug 490136
   *
   * @param {object} state
   *        The session state that is about to be restored.
   */
  #removeExplicitlyClosedTabs(state) {
    // Don't restore tabs that has been explicitly closed
    for (let i = 0; i < state.windows.length; ) {
      const winData = state.windows[i];
      if (winData._maybeDontRestoreTabs) {
        if (state.windows.length == 1) {
          // it's the last window, we just want to close tabs
          let j = 0;
          // reset close group (we don't want to append tabs to existing group close).
          winData._lastClosedTabGroupCount = -1;
          while (winData.tabs.length) {
            const tabState = winData.tabs.pop();

            // Ensure the index is in bounds.
            let activeIndex = this.historyIndex(tabState);
            activeIndex = Math.min(activeIndex, tabState.entries.length - 1);
            activeIndex = Math.max(activeIndex, 0);

            let title = "";
            if (activeIndex in tabState.entries) {
              title =
                tabState.entries[activeIndex].title ||
                tabState.entries[activeIndex].url;
            }

            const tabData = {
              state: tabState,
              title,
              image: tabState.image,
              pos: j++,
              closedAt: Date.now(),
              closedInGroup: true,
            };
            if (this.#shouldSaveTabState(tabState)) {
              this.#saveClosedTabData(winData, winData._closedTabs, tabData);
            }
          }
        } else {
          // We can remove the window since it doesn't have any
          // tabs that we should restore and it's not the only window
          if (winData.tabs.some(this.#shouldSaveTabState)) {
            winData.closedAt = Date.now();
            state._closedWindows.unshift(winData);
          }
          state.windows.splice(i, 1);
          continue; // we don't want to increment the index
        }
      }
      i++;
    }
  }

  #prefBranch;

  // Preference values kept up to date by observing their branch, see #initPrefs
  #max_tabs_undo;
  #max_windows_undo;
  #closedTabsFromAllWindowsEnabled;
  #closedTabsFromClosedWindowsEnabled;
  #restore_on_demand;

  #initPrefs() {
    this.#prefBranch = Services.prefs.getBranch("browser.");

    gDebuggingEnabled = this.#prefBranch.getBoolPref("sessionstore.debug");

    Services.prefs.addObserver("browser.sessionstore.debug", () => {
      gDebuggingEnabled = this.#prefBranch.getBoolPref("sessionstore.debug");
    });

    this.#log = lazy.sessionStoreLogger;

    this.#max_tabs_undo = this.#prefBranch.getIntPref(
      "sessionstore.max_tabs_undo"
    );
    this.#prefBranch.addObserver("sessionstore.max_tabs_undo", this, true);

    this.#closedTabsFromAllWindowsEnabled = this.#prefBranch.getBoolPref(
      "sessionstore.closedTabsFromAllWindows"
    );
    this.#prefBranch.addObserver(
      "sessionstore.closedTabsFromAllWindows",
      this,
      true
    );

    this.#closedTabsFromClosedWindowsEnabled = this.#prefBranch.getBoolPref(
      "sessionstore.closedTabsFromClosedWindows"
    );
    this.#prefBranch.addObserver(
      "sessionstore.closedTabsFromClosedWindows",
      this,
      true
    );

    this.#max_windows_undo = this.#prefBranch.getIntPref(
      "sessionstore.max_windows_undo"
    );
    this.#prefBranch.addObserver("sessionstore.max_windows_undo", this, true);

    this.#restore_on_demand = this.#prefBranch.getBoolPref(
      "sessionstore.restore_on_demand"
    );
    this.#prefBranch.addObserver("sessionstore.restore_on_demand", this, true);

    Glean.sessionRestore.newTabOnRestoreEnabled.set(
      this.#prefBranch.getBoolPref("sessionstore.newTabOnRestore", false)
    );
    this.#prefBranch.addObserver("sessionstore.newTabOnRestore", this, true);
  }

  /**
   * Called on application shutdown, after notifications:
   * quit-application-granted, quit-application
   */
  #uninit() {
    if (!this.#initialized) {
      throw new Error("SessionStore is not initialized.");
    }

    // Prepare to close the session file and write the last state.
    lazy.RunState.setClosing();

    // save all data for session resuming
    if (this.#sessionInitialized) {
      lazy.SessionSaver.run();
    }

    // clear out priority queue in case it's still holding refs
    TabRestoreQueue.reset();

    // Make sure to cancel pending saves.
    lazy.SessionSaver.cancel();
  }

  /**
   * Handle notifications
   *
   * @param {nsISupports} aSubject
   *        Subject of the notification.
   * @param {string} aTopic
   *        Topic of the notification.
   * @param {string} aData
   *        Data of the notification.
   */
  observe(aSubject, aTopic, aData) {
    switch (aTopic) {
      case "browser-window-before-show": // catch new windows
        this.#onBeforeBrowserWindowShown(
          /** @type {BrowserWindow} */ (aSubject)
        );
        break;
      case "domwindowclosed": // catch closed windows
        this.#onClose(/** @type {BrowserWindow} */ (aSubject)).then(() => {
          this.#notifyOfClosedObjectsChange();
        });
        if (gDebuggingEnabled) {
          Services.obs.notifyObservers(null, NOTIFY_DOMWINDOWCLOSED_HANDLED);
        }
        break;
      case "quit-application-granted": {
        let syncShutdown = aData == "syncShutdown";
        this.#onQuitApplicationGranted(syncShutdown);
        break;
      }
      case "browser-lastwindow-close-granted":
        this.#onLastWindowCloseGranted();
        break;
      case "quit-application":
        this.#onQuitApplication(aData);
        break;
      case "browser:purge-session-history": // catch sanitization
        this.#onPurgeSessionHistory();
        this.#notifyOfClosedObjectsChange();
        break;
      case "browser:purge-session-history-for-domain":
        this.#onPurgeDomainData(aData);
        this.#notifyOfClosedObjectsChange();
        break;
      case "nsPref:changed": // catch pref changes
        this.#onPrefChange(aData);
        this.#notifyOfClosedObjectsChange();
        break;
      case "idle-daily":
        this.#onIdleDaily();
        this.#notifyOfClosedObjectsChange();
        break;
      case "clear-origin-attributes-data": {
        let userContextId = 0;
        try {
          userContextId = JSON.parse(aData).userContextId;
        } catch (e) {}
        if (userContextId) {
          this.#forgetTabsWithUserContextId(userContextId);
        }
        break;
      }
      case "browsing-context-did-set-embedder": {
        let browsingContext = /** @type {CanonicalBrowsingContext} */ (
          aSubject
        );
        if (
          browsingContext === browsingContext.top &&
          browsingContext.isContent
        ) {
          const permanentKey = /** @type {MozBrowser} */ (
            browsingContext.embedderElement
          )?.permanentKey;
          if (permanentKey) {
            this.#maybeRecreateSHistoryListener(permanentKey, browsingContext);
          }
        }
        break;
      }
      case "browsing-context-discarded": {
        let browsingContext = /** @type {CanonicalBrowsingContext} */ (
          aSubject
        );
        let permanentKey = /** @type {MozBrowser} */ (
          browsingContext?.embedderElement
        )?.permanentKey;
        if (permanentKey) {
          this.#browserSHistoryListener.get(permanentKey)?.unregister();
        }
        break;
      }
      case "browser-shutdown-tabstate-updated":
        this.#onFinalTabStateUpdateComplete(
          /** @type {MozBrowser} */ (aSubject)
        );
        this.#notifyOfClosedObjectsChange();
        break;
    }
  }

  #getOrCreateSHistoryListener(permanentKey, browsingContext) {
    if (!permanentKey || browsingContext !== browsingContext.top) {
      return null;
    }

    const listener = this.#browserSHistoryListener.get(permanentKey);
    if (listener) {
      return listener;
    }

    return this.#createSHistoryListener(permanentKey, browsingContext, false);
  }

  /**
   * @param {object} permanentKey
   * @param {CanonicalBrowsingContext} browsingContext
   */
  #maybeRecreateSHistoryListener(permanentKey, browsingContext) {
    const listener = this.#browserSHistoryListener.get(permanentKey);
    if (!listener || listener._browserId != browsingContext.browserId) {
      listener?.unregister(permanentKey);
      this.#createSHistoryListener(permanentKey, browsingContext, true);
    }
  }

  #createSHistoryListener(permanentKey, browsingContext, collectImmediately) {
    /**
     * Forwards session history changes for a single browser to SessionStore,
     * batching them until the browser's state is collected.
     */
    class SHistoryListener {
      constructor() {
        this.QueryInterface = ChromeUtils.generateQI([
          "nsISHistoryListener",
          "nsISupportsWeakReference",
        ]);

        this._browserId = browsingContext.browserId;
        this._fromIndex = kNoIndex;
      }

      unregister() {
        let bc = /** @type {CanonicalBrowsingContext} */ (
          BrowsingContext.getCurrentTopByBrowserId(this._browserId)
        );
        bc?.sessionHistory?.removeSHistoryListener(this);
        SessionStore.#browserSHistoryListener.delete(permanentKey);
      }

      collect(
        permanentKey, // eslint-disable-line no-shadow
        browsingContext, // eslint-disable-line no-shadow
        { collectFull = true, writeToCache = false }
      ) {
        // Don't bother doing anything if we haven't seen any navigations.
        if (!collectFull && this._fromIndex === kNoIndex) {
          return null;
        }

        let timerId = Glean.sessionRestore.collectSessionHistory.start();

        let fromIndex = collectFull ? -1 : this._fromIndex;
        this._fromIndex = kNoIndex;

        let historychange = lazy.SessionHistory.collectFromParent(
          browsingContext.currentURI?.spec,
          true, // Bug 1704574
          browsingContext.sessionHistory,
          fromIndex
        );

        if (writeToCache) {
          let win =
            browsingContext.embedderElement?.documentGlobal ||
            browsingContext.currentWindowGlobal?.browsingContext?.window;

          SessionStore.#onTabStateUpdate(permanentKey, win, {
            data: { historychange },
          });
        }

        Glean.sessionRestore.collectSessionHistory.stopAndAccumulate(timerId);

        return historychange;
      }

      collectFrom(index) {
        if (this._fromIndex <= index) {
          // If we already know that we need to update history from index N we
          // can ignore any changes that happened with an element with index
          // larger than N.
          //
          // Note: initially we use kNoIndex which is MAX_SAFE_INTEGER which
          // means we don't ignore anything here, and in case of navigation in
          // the history back and forth cases we use kLastIndex which ignores
          // only the subsequent navigations, but not any new elements added.
          return;
        }

        let bc = /** @type {CanonicalBrowsingContext} */ (
          BrowsingContext.getCurrentTopByBrowserId(this._browserId)
        );
        if (bc?.embedderElement?.frameLoader) {
          this._fromIndex = index;

          // Queue a tab state update on the |browser.sessionstore.interval|
          // timer. We'll call this.collect() when we receive the update.
          bc.embedderElement.frameLoader.requestSHistoryUpdate();
        }
      }

      OnHistoryNewEntry(newURI, oldIndex) {
        // We use oldIndex - 1 to collect the current entry as well. This makes
        // sure to collect any changes that were made to the entry while the
        // document was active.
        this.collectFrom(oldIndex == -1 ? oldIndex : oldIndex - 1);
      }
      OnHistoryGotoIndex() {
        this.collectFrom(kLastIndex);
      }
      OnHistoryPurge() {
        this.collectFrom(-1);
      }
      OnHistoryReload() {
        this.collectFrom(-1);
        return true;
      }
      OnHistoryReplaceEntry() {
        this.collectFrom(-1);
      }
      OnHistoryTruncate() {}
      OnDocumentViewerEvicted() {}
      OnHistoryCommit() {}
      OnEntryUpdated() {}
    }

    let sessionHistory = browsingContext.sessionHistory;
    if (!sessionHistory) {
      return null;
    }

    const listener = new SHistoryListener();
    sessionHistory.addSHistoryListener(listener);
    this.#browserSHistoryListener.set(permanentKey, listener);

    let isAboutBlank = browsingContext.currentURI?.spec === "about:blank";

    if (collectImmediately && (!isAboutBlank || sessionHistory.count !== 0)) {
      listener.collect(permanentKey, browsingContext, { writeToCache: true });
    }

    return listener;
  }

  #onTabStateUpdate(permanentKey, win, update) {
    // Ignore messages from <browser> elements that have crashed
    // and not yet been revived.
    if (this.#crashedBrowsers.has(permanentKey)) {
      return;
    }

    lazy.TabState.update(permanentKey, update);
    this.#saveStateDelayed(win);

    // Handle any updates sent by the child after the tab was closed. This
    // might be the final update sent as the child tears down but also
    // any async update message that was sent before the child unloaded.
    let closedTab = this.#closingTabMap.get(permanentKey);
    if (closedTab) {
      // Update the closed tab's state. This will be reflected in its
      // window's list of closed tabs as that refers to the same object.
      lazy.TabState.copyFromCache(permanentKey, closedTab.tabData.state);
    }
  }

  /**
   * @param {MozBrowser} browser
   */
  #onFinalTabStateUpdateComplete(browser) {
    let permanentKey = browser.permanentKey;
    if (
      this.#closingTabMap.has(permanentKey) &&
      !this.#crashedBrowsers.has(permanentKey)
    ) {
      let { winData, closedTabs, tabData } =
        this.#closingTabMap.get(permanentKey);

      // We expect no further updates.
      this.#closingTabMap.delete(permanentKey);

      // The tab state no longer needs this reference.
      delete tabData.permanentKey;

      // Determine whether the tab state is worth saving.
      let shouldSave = this.#shouldSaveTabState(tabData.state);
      let index = closedTabs.indexOf(tabData);

      if (shouldSave && index == -1) {
        // If the tab state is worth saving and we didn't push it onto
        // the list of closed tabs when it was closed (because we deemed
        // the state not worth saving) then add it to the window's list
        // of closed tabs now.
        this.#saveClosedTabData(winData, closedTabs, tabData);
      } else if (!shouldSave && index > -1) {
        // Remove from the list of closed tabs. The update messages sent
        // after the tab was closed changed enough state so that we no
        // longer consider its data interesting enough to keep around.
        this.#removeClosedTabData(winData, closedTabs, index);
      }

      this.#cleanupOrphanedClosedGroups(winData);
    }

    // If this the final message we need to resolve all pending flush
    // requests for the given browser as they might have been sent too
    // late and will never respond. If they have been sent shortly after
    // switching a browser's remoteness there isn't too much data to skip.
    lazy.TabStateFlusher.resolveAll(browser);

    this.#browserSHistoryListener.get(permanentKey)?.unregister();
    this.#restoreListeners.get(permanentKey)?.unregister();

    Services.obs.notifyObservers(
      /** @type {nsISupports} */ (browser),
      NOTIFY_BROWSER_SHUTDOWN_FLUSH
    );
  }

  /**
   * Applies a tab data update reported by a tab listener.
   *
   * @param {MozBrowser|null} browser
   *        The browser the update is for, if it is still around.
   * @param {CanonicalBrowsingContext} browsingContext
   *        The browsing context the update was collected from.
   * @param {object} permanentKey
   *        The permanent key of the browser, used when browser is null.
   * @param {object} update
   *        The collected tab data, tagged with the epoch it belongs to.
   * @param {boolean} [forStorage]
   *        Whether the update is collected in order to save the session, in
   *        which case a non-web-controlled page that is still loading is
   *        collected as well.
   */
  updateSessionStoreFromChild(
    browser,
    browsingContext,
    permanentKey,
    update,
    forStorage = false
  ) {
    permanentKey = browser?.permanentKey ?? permanentKey;
    if (!permanentKey) {
      return;
    }

    // Ignore sessionStore update from previous epochs
    if (!this.#isCurrentEpoch(permanentKey, update.epoch)) {
      return;
    }

    if (browsingContext.isReplaced) {
      return;
    }

    let listener = this.#getOrCreateSHistoryListener(
      permanentKey,
      browsingContext
    );

    if (listener) {
      let historychange =
        // If it is not the scheduled update (tab closed, window closed etc),
        // try to store the loading non-web-controlled page first.
        (forStorage &&
          lazy.SessionHistory.collectNonWebControlledLoadingSession(
            browsingContext
          )) ||
        listener.collect(permanentKey, browsingContext, {
          collectFull: !!update.sHistoryNeeded,
          writeToCache: false,
        });

      if (historychange) {
        update.data.historychange = historychange;
      }
    }

    let win =
      browser?.documentGlobal ??
      browsingContext.currentWindowGlobal?.browsingContext?.window;

    this.#onTabStateUpdate(permanentKey, win, update);
  }

  /* ........ Window Event Handlers .............. */

  /**
   * Implement EventListener for handling various window and tab events
   *
   * @param {Event} aEvent
   *        The event to handle.
   */
  handleEvent(aEvent) {
    let win = /** @type {BrowserWindow} */ (
      /** @type {Element} */ (aEvent.currentTarget).documentGlobal
    );
    let target = aEvent.originalTarget;
    switch (aEvent.type) {
      case "TabOpen": {
        let tab = /** @type {MozTabbrowserTab} */ (target);
        let { detail } = /** @type {CustomEvent} */ (aEvent);
        this.#onTabAdd(win);
        if (detail.adoptedTab) {
          this.#moveCustomTabValue(detail.adoptedTab, tab);
        }
        break;
      }
      case "TabBrowserInserted":
        this.#onTabBrowserInserted(
          win,
          /** @type {MozTabbrowserTab} */ (target)
        );
        break;
      case "TabClose": {
        let tab = /** @type {MozTabbrowserTab} */ (target);
        let { detail } = /** @type {CustomEvent} */ (aEvent);
        // `adoptedBy` will be set if the tab was closed because it is being
        // moved to a new window.
        if (detail.adoptedBy) {
          this.#moveCustomTabValue(tab, detail.adoptedBy);
          this.#onMoveToNewWindow(tab.linkedBrowser);
        } else if (!detail.skipSessionStore) {
          // `skipSessionStore` is set by tab close callers to indicate that we
          // shouldn't record the closed tab.
          this.#onTabClose(win, tab, detail.inMultiselection);
        }
        this.#onTabRemove(win, tab);
        this.#notifyOfClosedObjectsChange();
        break;
      }
      case "TabSelect":
        this.#onTabSelect(win);
        break;
      case "TabShow":
        this.#onTabShow(win, /** @type {MozTabbrowserTab} */ (target));
        break;
      case "TabHide":
        this.#onTabHide(win, /** @type {MozTabbrowserTab} */ (target));
        break;
      case "TabPinned":
      case "TabUnpinned":
      case "SwapDocShells":
        this.#saveStateDelayed(win);
        break;
      case "TabGroupCreate":
      case "TabGroupRemoved":
      case "TabGrouped":
      case "TabUngrouped":
      case "TabGroupCollapse":
      case "TabGroupExpand":
      case "SplitViewRemoved":
      case "SplitViewCreated":
        this.#saveStateDelayed(win);
        break;
      case "TabGroupRemoveRequested":
        if (!(/** @type {CustomEvent} */ (aEvent).detail?.skipSessionStore)) {
          this.#onTabGroupRemoveRequested(
            win,
            /** @type {MozTabbrowserTabGroup} */ (target)
          );
          this.#notifyOfClosedObjectsChange();
        }
        break;
      case "TabSplitViewActivate":
        for (const tab of /** @type {CustomEvent} */ (aEvent).detail.tabs) {
          this.#maybeRestoreTabContent(tab);
        }
        this.#saveStateDelayed(win);
        break;
      // A crash isn't an interaction with the browser, but it is still
      // treated as one, so windows closed before it are not restored when the
      // browser quits.
      case "oop-browser-crashed":
      case "oop-browser-buildid-mismatch":
        if (/** @type {FrameCrashedEvent} */ (aEvent).isTopFrame) {
          this.#onBrowserCrashed(/** @type {MozBrowser} */ (target));
        }
        break;
      case "XULFrameLoaderCreated": {
        let browser = /** @type {MozBrowser} */ (target);
        if (
          browser.namespaceURI == XUL_NS &&
          browser.localName == "browser" &&
          browser.frameLoader &&
          browser.permanentKey
        ) {
          this.#resetEpoch(browser.permanentKey, browser.frameLoader);
        }
        // The preloaded new tab page gets a frame loader without the user
        // interacting with the browser.
        if (browser.getAttribute("preloadedState") == "preloaded") {
          return;
        }
        break;
      }
      default:
        throw new Error(`unhandled event ${aEvent.type}?`);
    }
    this.#clearRestoringWindows();
  }

  /**
   * Generate a unique window identifier
   *
   * @return string
   *         A unique string to identify a window
   */
  #generateWindowID() {
    return "window" + this.#nextWindowID++;
  }

  /**
   * Ensures that session store has registered and started tracking a given window.
   *
   * @param {BrowserWindow} window
   *        Window reference
   */
  ensureInitialized(window) {
    if (this.#sessionInitialized && !this.#windowIds.has(window)) {
      /*
        We need to check that the window has no ID yet so that if
        onLoad function is in the middle of executing we don't enter the function
        again and try to redeclare the ContentSessionStore script.
       */
      this.#onLoad(window);
    }
  }

  /**
   * Registers and tracks a given window.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   */
  #onLoad(aWindow) {
    // return if window has already been initialized
    if (
      aWindow &&
      this.#windowIds.get(aWindow) &&
      this.#windows[this.#windowIds.get(aWindow)]
    ) {
      return;
    }

    // ignore windows opened while shutting down
    if (lazy.RunState.isQuitting) {
      return;
    }

    // Assign the window a unique identifier we can use to reference
    // internal data about the window.
    this.#windowIds.set(aWindow, this.#generateWindowID());

    // and create its data object
    this.#windows[this.#windowIds.get(aWindow)] = {
      tabs: [],
      groups: [],
      closedGroups: [],
      selected: 0,
      _closedTabs: [],
      // NOTE: this naming refers to the number of tabs in a *multiselection*, not in a tab group.
      // This naming was chosen before the introduction of tab groups proper.
      // TODO: choose more distinct naming in bug1928424
      _lastClosedTabGroupCount: -1,
      lastClosedTabGroupId: null,
      busy: false,
      /** @type {u32} */
      chromeFlags: aWindow.docShell.treeOwner
        .QueryInterface(Ci.nsIInterfaceRequestor)
        .getInterface(Ci.nsIAppWindow).chromeFlags,
      /** @type {WindowArgumentsState} */
      args: {},
    };

    if (PrivateBrowsingUtils.isWindowPrivate(aWindow)) {
      this.#windows[this.#windowIds.get(aWindow)].isPrivate = true;
    }
    if (!this.#isWindowLoaded(aWindow)) {
      this.#windows[this.#windowIds.get(aWindow)]._restoring = true;
    }
    if (!aWindow.toolbar.visible) {
      this.#windows[this.#windowIds.get(aWindow)].isPopup = true;
    }

    if (aWindow.document.documentElement.hasAttribute("taskbartab")) {
      this.#windows[this.#windowIds.get(aWindow)].isTaskbarTab = true;
    }

    if (aWindow.document.documentElement.hasAttribute("mini-window")) {
      this.#windows[this.#windowIds.get(aWindow)].isMiniWindow = true;
    }

    if (lazy.AIWindow.isAIWindowActiveAndEnabled(aWindow)) {
      this.#windows[this.#windowIds.get(aWindow)].isAIWindow = true;
    }

    if (aWindow.document.documentElement.hasAttribute(ARG_CHROMELESS_WINDOW)) {
      this.#windows[this.#windowIds.get(aWindow)].args[ARG_CHROMELESS_WINDOW] =
        true;
    }

    if (
      aWindow.document.documentElement.hasAttribute(
        ARG_WEB_EXTENSION_POPUP_WINDOW
      )
    ) {
      this.#windows[this.#windowIds.get(aWindow)].args[
        ARG_WEB_EXTENSION_POPUP_WINDOW
      ] = true;
    }

    let tabbrowser = aWindow.gBrowser;

    // add tab change listeners to all already existing tabs
    for (let i = 0; i < tabbrowser.tabs.length; i++) {
      this.#onTabBrowserInserted(aWindow, tabbrowser.tabs[i]);
    }
    // notification of tab add/remove/selection/show/hide
    for (let event of TAB_EVENTS) {
      tabbrowser.tabContainer.addEventListener(event, this, true);
    }

    // Keep track of a browser's latest frameLoader.
    aWindow.gBrowser.addEventListener("XULFrameLoaderCreated", this);
  }

  /**
   * Initializes a given window.
   *
   * Windows are registered as soon as they are created but we need to wait for
   * the session file to load, and the initial window's delayed startup to
   * finish before initializing a window, i.e. restoring data into it.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {object} [aInitialState]
   *        The initial state to be loaded after startup
   */
  #initializeWindow(aWindow, aInitialState = null) {
    let isPrivateWindow = PrivateBrowsingUtils.isWindowPrivate(aWindow);
    let isTaskbarTab = this.#windows[this.#windowIds.get(aWindow)].isTaskbarTab;
    let isMiniWindow = this.#windows[this.#windowIds.get(aWindow)].isMiniWindow;
    // A regular window is not a private window, taskbar tab window, mini window
    // or popup window
    let isRegularWindow =
      !isPrivateWindow &&
      !isTaskbarTab &&
      !isMiniWindow &&
      aWindow.toolbar.visible;

    // perform additional initialization when the first window is loading
    if (lazy.RunState.isStopped) {
      lazy.RunState.setRunning();

      // restore a crashed session resp. resume the last session if requested
      if (aInitialState) {
        // Don't write to disk right after startup. Set the last time we wrote
        // to disk to NOW() to enforce a full interval before the next write.
        lazy.SessionSaver.updateLastSaveTime();

        if (isPrivateWindow || isTaskbarTab) {
          this.#log.debug(
            "initializeWindow, the window is private or a web app. Saving SessionStartup.state for possibly restoring later"
          );
          // We're starting with a single private window. Save the state we
          // actually wanted to restore so that we can do it later in case
          // the user opens another, non-private window.
          this.#deferredInitialState = lazy.SessionStartup.state;

          // Nothing to restore now, notify observers things are complete.
          this.#recordSessionOutcome("deferred_to_window");
          Services.obs.notifyObservers(null, NOTIFY_WINDOWS_RESTORED);
          Services.obs.notifyObservers(
            null,
            "sessionstore-one-or-no-tab-restored"
          );
          this.#deferredAllWindowsRestored.resolve();
        } else {
          Glean.sessionRestore.startupTimeline.sessionRestoreRestoring.set(
            Services.telemetry.msSinceProcessStart()
          );
          this.#beginRestoreWindowsCount(
            aInitialState.windows ? aInitialState.windows.length : 0
          );

          // global data must be restored before #restoreWindow is called so that
          // it happens before observers are notified
          this.#globalState.setFromState(aInitialState);

          // Restore session cookies before loading any tabs.
          lazy.SessionCookies.restore(aInitialState.cookies || []);

          let overwrite = this.#isCmdLineEmpty(aWindow, aInitialState);

          this.#cmdLineHadURLOnStartup = !overwrite;
          let options = {
            firstWindow: true,
            overwriteTabs: overwrite,
            restoreSource: "automatic_startup",
          };
          this.#restoreWindows(aWindow, aInitialState, options);
        }
      } else {
        // Nothing to restore, notify observers things are complete.
        this.#recordSessionOutcome("nothing");
        Services.obs.notifyObservers(null, NOTIFY_WINDOWS_RESTORED);
        Services.obs.notifyObservers(
          null,
          "sessionstore-one-or-no-tab-restored"
        );
        this.#deferredAllWindowsRestored.resolve();
      }
      // this window was opened by #openWindowWithState
    } else if (!this.#isWindowLoaded(aWindow)) {
      // We want to restore windows after all windows have opened (since bug
      // 1034036), so bail out here.
      return;
      // The user opened another window that is not a popup, private window, or web app,
      // after starting up with a single private or web app window.
      // Let's restore the session we actually wanted to restore at startup.
    } else if (this.#deferredInitialState && isRegularWindow) {
      // Only restore the deferred session if SessionStartup indicates we should
      // restore (e.g., crash recovery or user preference to restore sessions).
      // This prevents incorrect session restoration when a private window was
      // opened first followed by a normal window. See Bug 1938752.
      if (lazy.SessionStartup.willRestore()) {
        // global data must be restored before #restoreWindow is called so that
        // it happens before observers are notified
        this.#globalState.setFromState(this.#deferredInitialState);
        this.#beginRestoreWindowsCount(
          this.#deferredInitialState.windows
            ? this.#deferredInitialState.windows.length
            : 0
        );
        this.#restoreWindows(aWindow, this.#deferredInitialState, {
          firstWindow: true,
          restoreSource: "deferred_initial_state",
        });
      }
      this.#deferredInitialState = null;
    } else if (
      this.#restoreLastWindow &&
      aWindow.toolbar.visible &&
      this.#closedWindows.length &&
      !isPrivateWindow &&
      !isMiniWindow
    ) {
      // default to the most-recently closed window
      // don't use popup windows
      let closedWindowState = null;
      let closedWindowIndex;
      for (let i = 0; i < this.#closedWindows.length; i++) {
        // Take the first non-popup, point our object at it, and break out.
        if (!this.#closedWindows[i].isPopup) {
          closedWindowState = this.#closedWindows[i];
          closedWindowIndex = i;
          break;
        }
      }

      if (closedWindowState) {
        let newWindowState;
        if (
          AppConstants.platform == "macosx" ||
          !lazy.SessionStartup.willRestore()
        ) {
          // We want to split the window up into pinned tabs and unpinned tabs.
          // Pinned tabs should be restored. If there are any remaining tabs,
          // they should be added back to #closedWindows.
          // We'll cheat a little bit and reuse #prepDataForDeferredRestore
          // even though it wasn't built exactly for this.
          let [appTabsState, normalTabsState] =
            this.#prepDataForDeferredRestore({
              windows: [closedWindowState],
            });

          // These are our pinned tabs and sidebar attributes, which we should restore
          if (appTabsState.windows.length) {
            newWindowState = appTabsState.windows[0];
            delete newWindowState.__lastSessionWindowID;
          }

          // In case there were no unpinned tabs, remove the window from #closedWindows
          if (!normalTabsState.windows.length) {
            this.#removeClosedWindow(closedWindowIndex);
            // Or update #closedWindows with the modified state
          } else {
            delete normalTabsState.windows[0].__lastSessionWindowID;
            this.#closedWindows[closedWindowIndex] = normalTabsState.windows[0];
          }
        } else {
          // If we're just restoring the window, make sure it gets removed from
          // #closedWindows.
          this.#removeClosedWindow(closedWindowIndex);
          newWindowState = closedWindowState;
        }

        if (newWindowState) {
          // Ensure that the window state isn't hidden
          this.#beginRestoreWindowsCount(1);
          let state = { windows: [newWindowState] };
          let options = { overwriteTabs: this.#isCmdLineEmpty(aWindow, state) };
          this.#restoreWindow(aWindow, newWindowState, options);
          // Unlike #restoreWindowsFeaturesAndTabs, we restore into the window
          // directly, so notify here as well. Consumers such as
          // SidebarController wait for this to know that the state we handed
          // them is all they are going to get.
          Services.obs.notifyObservers(
            /** @type {nsISupports} */ (aWindow),
            NOTIFY_SINGLE_WINDOW_RESTORED
          );
        }
      }
      // we actually restored the session just now.
      this.#prefBranch.setBoolPref("sessionstore.resume_session_once", false);
    }
    // This is a taskbar-tab specific scenario. If an user closes
    // all regular Firefox windows except for taskbar tabs and has
    // auto restore on startup enabled, #shouldRestoreLastSession
    // will be set to true. We should then restore when a
    // regular Firefox window is opened.
    else if (
      Services.prefs.getBoolPref("browser.taskbarTabs.enabled", false) &&
      this.#shouldRestoreLastSession &&
      isRegularWindow
    ) {
      let lastSessionState = LastSession.getState();
      this.#globalState.setFromState(lastSessionState);
      lazy.SessionCookies.restore(lastSessionState.cookies || []);
      if (
        !Services.prefs.getBoolPref(
          "browser.sessionstore.resume_session_once",
          false
        )
      ) {
        this.#isUserConfiguredRestore = true;
      }
      this.#restoreWindows(aWindow, lastSessionState, {
        firstWindow: true,
        restoreSource: "automatic_with_taskbar_tab",
      });
      this.#shouldRestoreLastSession = false;
    }

    if (this.#restoreLastWindow && aWindow.toolbar.visible && !isMiniWindow) {
      // always reset (if not a popup window)
      // we don't want to restore a window directly after, for example,
      // undoCloseWindow was executed.
      this.#restoreLastWindow = false;
    }
  }

  /**
   * Called right before a new browser window is shown.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   */
  #onBeforeBrowserWindowShown(aWindow) {
    // Do not track Document Picture-in-Picture windows since these are
    // ephemeral and tied to a specific tab's browser document.
    if (aWindow.browsingContext.isDocumentPiP) {
      return;
    }

    // Do not track ASWebAuthenticationSession windows since these are ephemeral
    // auth flows.
    if (aWindow.document.documentElement.hasAttribute("aswebauth")) {
      return;
    }

    // Register the window.
    this.#onLoad(aWindow);

    // Some are waiting for this window to be shown, which is now, so let's resolve
    // the deferred operation.
    let deferred = WINDOW_SHOWING_PROMISES.get(aWindow);
    if (deferred) {
      deferred.resolve(aWindow);
      WINDOW_SHOWING_PROMISES.delete(aWindow);
    }

    // Just call #initializeWindow() directly if we're initialized already.
    if (this.#sessionInitialized) {
      this.#log.debug(
        "onBeforeBrowserWindowShown, session already initialized, initializing window"
      );
      this.#initializeWindow(aWindow);
      return;
    }

    // The very first window that is opened creates a promise that is then
    // re-used by all subsequent windows. The promise will be used to tell
    // when we're ready for initialization.
    if (!this.#promiseReadyForInitialization) {
      // Wait for the given window's delayed startup to be finished.
      let promise = new Promise(resolve => {
        Services.obs.addObserver(function obs(subject, topic) {
          if (aWindow == subject) {
            Services.obs.removeObserver(obs, topic);
            resolve();
          }
        }, "browser-delayed-startup-finished");
      });

      // We are ready for initialization as soon as the session file has been
      // read from disk and the initial window's delayed startup has finished.
      this.#promiseReadyForInitialization = Promise.all([
        promise,
        lazy.SessionStartup.onceInitialized,
      ]);
    }

    // We can't call this.#onLoad since initialization
    // hasn't completed, so we'll wait until it is done.
    // Even if additional windows are opened and wait
    // for initialization as well, the first opened
    // window should execute first, and this.#onLoad
    // will be called with the initialState.
    this.#promiseReadyForInitialization
      .then(() => {
        if (aWindow.closed) {
          this.#log.debug(
            "When _promiseReadyForInitialization resolved, the window was closed"
          );
          return;
        }

        if (this.#quitGranted) {
          this.#log.debug(
            "When _promiseReadyForInitialization resolved, quit had been granted"
          );
          return;
        }

        if (this.#sessionInitialized) {
          this.#initializeWindow(aWindow);
        } else {
          let initialState = this.#initSession();
          this.#sessionInitialized = true;

          if (initialState) {
            Services.obs.notifyObservers(null, NOTIFY_RESTORING_ON_STARTUP);
          }
          let timerId = Glean.sessionRestore.startupOnloadInitialWindow.start();
          this.#initializeWindow(aWindow, initialState);
          Glean.sessionRestore.startupOnloadInitialWindow.stopAndAccumulate(
            timerId
          );

          // Let everyone know we're done.
          this.#deferredInitialized.resolve();
        }
      })
      .catch(ex => {
        this.#log.error(
          "Exception when handling _promiseReadyForInitialization resolution:",
          ex
        );
      });
  }

  /**
   * On window close...
   * - remove event listeners from tabs
   * - save all window data
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @returns {Promise<void>}
   *          Resolves once the window's tabs have been flushed.
   */
  #onClose(aWindow) {
    let completionPromise = Promise.resolve();
    // this window was about to be restored - conserve its original data, if any
    let isFullyLoaded = this.#isWindowLoaded(aWindow);
    if (!isFullyLoaded) {
      if (!this.#windowIds.has(aWindow)) {
        this.#windowIds.set(aWindow, this.#generateWindowID());
      }

      let restoreID = WINDOW_RESTORE_IDS.get(aWindow);
      this.#windows[this.#windowIds.get(aWindow)] =
        this.#statesToRestore[restoreID].windows[0];
      delete this.#statesToRestore[restoreID];
      WINDOW_RESTORE_IDS.delete(aWindow);
    }

    // ignore windows not tracked by SessionStore
    if (
      !this.#windowIds.get(aWindow) ||
      !this.#windows[this.#windowIds.get(aWindow)]
    ) {
      return completionPromise;
    }

    // notify that the session store will stop tracking this window so that
    // extensions can store any data about this window in session store before
    // that's not possible anymore
    let event = aWindow.document.createEvent("Events");
    event.initEvent("SSWindowClosing", true, false);
    aWindow.dispatchEvent(event);

    if (this.#windowToFocus && this.#windowToFocus == aWindow) {
      this.#windowToFocus = null;
    }

    var tabbrowser = aWindow.gBrowser;

    let browsers = Array.from(tabbrowser.browsers);

    for (let event of TAB_EVENTS) {
      tabbrowser.tabContainer.removeEventListener(event, this, true);
    }

    aWindow.gBrowser.removeEventListener("XULFrameLoaderCreated", this);

    let winData = this.#windows[this.#windowIds.get(aWindow)];

    // Collect window data only when *not* closed during shutdown.
    if (lazy.RunState.isRunning) {
      // Grab the most recent window data. The tab data will be updated
      // once we finish flushing all of the messages from the tabs.
      let tabMap = this.#collectWindowData(aWindow);

      for (let [tab, tabData] of tabMap) {
        let permanentKey = tab.linkedBrowser.permanentKey;
        this.#tabClosingByWindowMap.set(permanentKey, tabData);
      }

      if (isFullyLoaded && !winData.title) {
        winData.title =
          tabbrowser.selectedBrowser.contentTitle ||
          tabbrowser.selectedTab.label;
      }

      if (AppConstants.platform != "macosx") {
        // Until we decide otherwise elsewhere, this window is part of a series
        // of closing windows to quit.
        winData._shouldRestore = true;
      }

      // Store the window's close date to figure out when each individual tab
      // was closed. This timestamp should allow re-arranging data based on how
      // recently something was closed.
      winData.closedAt = Date.now();

      // we don't want to save the busy state
      delete winData.busy;

      // When closing windows one after the other until Firefox quits, we
      // will move those closed in series back to the "open windows" bucket
      // before writing to disk. If however there is only a single window
      // with tabs we deem not worth saving then we might end up with a
      // random closed or even a pop-up window re-opened. To prevent that
      // we explicitly allow saving an "empty" window state.
      let isLastWindow = this.#isLastRestorableWindow();

      let isLastRegularWindow =
        Object.values(this.#windows).filter(
          wData =>
            !wData.isPrivate && !wData.isTaskbarTab && !wData.isMiniWindow
        ).length == 1;
      this.#log.debug(
        `onClose, closing window isLastRegularWindow? ${isLastRegularWindow}`
      );

      let taskbarTabsRemains = Object.values(this.#windows).some(
        wData => wData.isTaskbarTab
      );

      // Closing the last regular Firefox window with
      // at least one taskbar tab window still active.
      // The session is considered over and we need to restore
      // the next time a non-private, non-taskbar-tab window
      // is opened.
      if (
        Services.prefs.getBoolPref("browser.taskbarTabs.enabled", false) &&
        isLastRegularWindow &&
        !winData.isTaskbarTab &&
        !winData.isPrivate &&
        !winData.isMiniWindow &&
        taskbarTabsRemains
      ) {
        // If the setting is enabled, Firefox should auto-restore
        // the next time a regular window is opened
        if (this.willAutoRestore) {
          this.#shouldRestoreLastSession = true;
          // Otherwise, we want "restore last session" button
          // to be avaliable in the hamburger menu
        } else {
          Services.obs.notifyObservers(null, NOTIFY_LAST_SESSION_RE_ENABLED);
        }

        let savedState = this.getCurrentState(true);
        lazy.PrivacyFilter.filterPrivateWindowsAndTabs(savedState);
        LastSession.setState(savedState);
        this.#restoreWithoutRestart = true;
      }

      // clear this window from the list, since it has definitely been closed.
      delete this.#windows[this.#windowIds.get(aWindow)];

      // This window has the potential to be saved in the #closedWindows
      // array (maybeSaveClosedWindows gets the final call on that).
      this.#saveableClosedWindowData.add(winData);

      // Now we have to figure out if this window is worth saving in the #closedWindows
      // Object.
      //
      // We're about to flush the tabs from this window, but it's possible that we
      // might never hear back from the content process(es) in time before the user
      // chooses to restore the closed window. So we do the following:
      //
      // 1) Use the tab state cache to determine synchronously if the window is
      //    worth stashing in #closedWindows.
      // 2) Flush the window.
      // 3) When the flush is complete, revisit our decision to store the window
      //    in #closedWindows, and add/remove as necessary.
      if (
        !winData.isPrivate &&
        !winData.isTaskbarTab &&
        !winData.isMiniWindow
      ) {
        this.#maybeSaveClosedWindow(winData, isLastWindow);
      }

      completionPromise = lazy.TabStateFlusher.flushWindow(aWindow).then(() => {
        // At this point, aWindow is closed! You should probably not try to
        // access any DOM elements from aWindow within this callback unless
        // you're holding on to them in the closure.

        WINDOW_FLUSHING_PROMISES.delete(aWindow);

        for (let browser of browsers) {
          if (this.#tabClosingByWindowMap.has(browser.permanentKey)) {
            let tabData = this.#tabClosingByWindowMap.get(browser.permanentKey);
            lazy.TabState.copyFromCache(browser.permanentKey, tabData);
            this.#tabClosingByWindowMap.delete(browser.permanentKey);
          }
        }

        // Save non-{private, taskbar tabs, mini} windows if they have at
        // least one saveable tab or are the last window.
        if (
          !winData.isPrivate &&
          !winData.isTaskbarTab &&
          !winData.isMiniWindow
        ) {
          this.#maybeSaveClosedWindow(winData, isLastWindow);

          if (!isLastWindow && winData.closedId > -1) {
            this.#addClosedAction(
              this.LAST_ACTION_CLOSED_WINDOW,
              winData.closedId
            );
          }
        }

        // Update the tabs data now that we've got the most
        // recent information.
        this.#cleanUpWindow(aWindow, winData, browsers);

        // save the state without this window to disk
        this.#saveStateDelayed();
      });

      // Here we might override a flush already in flight, but that's fine
      // because `completionPromise` will always resolve after the old flush
      // resolves.
      WINDOW_FLUSHING_PROMISES.set(aWindow, completionPromise);
    } else {
      this.#cleanUpWindow(aWindow, winData, browsers);
    }

    for (let i = 0; i < tabbrowser.tabs.length; i++) {
      this.#onTabRemove(aWindow, tabbrowser.tabs[i], true);
    }

    return completionPromise;
  }

  /**
   * Clean up the message listeners on a window that has finally
   * gone away. Call this once you're sure you don't want to hear
   * from any of this windows tabs from here forward.
   *
   * @param {BrowserWindow} aWindow
   *        The browser window we're cleaning up.
   * @param {WindowStateData} winData
   *        The data for the window that we should hold in the
   *        DyingWindowCache in case anybody is still holding a
   *        reference to it.
   * @param {MozBrowser[]} browsers
   *        The browsers of the window's tabs, whose pending flushes need to
   *        be resolved.
   */
  #cleanUpWindow(aWindow, winData, browsers) {
    // Any leftover TabStateFlusher Promises need to be resolved now,
    // since we're about to remove the message listeners.
    for (let browser of browsers) {
      lazy.TabStateFlusher.resolveAll(browser);
    }

    // Cache the window state until it is completely gone.
    DyingWindowCache.set(aWindow, winData);

    this.#saveableClosedWindowData.delete(winData);
    this.#windowIds.delete(aWindow);
  }

  /**
   * Decides whether or not a closed window should be put into the
   * #closedWindows Object. This might be called multiple times per
   * window, and will do the right thing of moving the window data
   * in or out of #closedWindows if the winData indicates that our
   * need for saving it has changed.
   *
   * @param {WindowStateData} winData
   *        The data for the closed window that we might save.
   * @param {boolean} isLastWindow
   *        Whether or not the window being closed is the last
   *        browser window. Callers of this function should pass
   *        in the value of SessionStore.atLastWindow for
   *        this argument, and pass in the same value if they happen
   *        to call this method again asynchronously (for example, after
   *        a window flush).
   */
  #maybeSaveClosedWindow(winData, isLastWindow) {
    // Make sure SessionStore is still running, and make sure that we
    // haven't chosen to forget this window.
    if (
      lazy.RunState.isRunning &&
      this.#saveableClosedWindowData.has(winData)
    ) {
      // Determine whether the window has any tabs worth saving.
      // Note: We currently ignore the possibility of useful _closedTabs here.
      // A window with 0 worth-keeping open tabs will not have its state saved, and
      // any _closedTabs will be lost.
      let hasSaveableTabs = winData.tabs.some(this.#shouldSaveTabState);

      // Note that we might already have this window stored in
      // #closedWindows from a previous call to this function.
      let winIndex = this.#closedWindows.indexOf(winData);
      let alreadyStored = winIndex != -1;
      // If sidebar command is truthy, i.e. sidebar is open, store sidebar settings
      let shouldStore = hasSaveableTabs || isLastWindow;

      if (shouldStore && !alreadyStored) {
        let index = this.#closedWindows.findIndex(win => {
          return win.closedAt < winData.closedAt;
        });

        // If we found no window closed before our
        // window then just append it to the list.
        if (index == -1) {
          index = this.#closedWindows.length;
        }

        // About to save the closed window, add a unique ID.
        winData.closedId = this.#nextClosedId++;

        // Insert winData at the right position.
        this.#closedWindows.splice(index, 0, winData);
        this.#capClosedWindows();
        this.#saveOpenTabGroupsOnClose(winData);
        this.#closedObjectsChanged = true;
        this.#log.debug(
          `Saved closed window:${winData.closedId} with ${winData.tabs.length} open tabs, ${winData._closedTabs.length} closed tabs`
        );

        // The first time we close a window, ensure it can be restored from the
        // hidden window.
        if (
          AppConstants.platform == "macosx" &&
          this.#closedWindows.length == 1
        ) {
          // Fake a popupshowing event so shortcuts work:
          let window = /** @type {Window} */ (
            Services.appShell.hiddenDOMWindow
          );
          let historyMenu = /** @type {XULMenuElement} */ (
            window.document.getElementById("history-menu")
          );
          let evt = new window.CustomEvent("popupshowing", { bubbles: true });
          historyMenu.menupopup.dispatchEvent(evt);
        }
      } else if (!shouldStore) {
        if (
          winData._closedTabs.length &&
          this.#closedTabsFromAllWindowsEnabled
        ) {
          // we are going to lose closed tabs, so any observers should be notified
          this.#closedObjectsChanged = true;
        }
        if (alreadyStored) {
          this.#removeClosedWindow(winIndex);
          return;
        }
        this.#log.warn(
          `Discarding window:${winData.closedId} with 0 saveable tabs and ${winData._closedTabs.length} closed tabs`
        );
      }
    }
  }

  /**
   * If there are any open tab groups in this closing window, move those
   * tab groups to the list of saved tab groups so that the user doesn't
   * lose them.
   *
   * The normal API for saving a tab group is `this.addSavedTabGroup`.
   * `this.addSavedTabGroup` relies on a MozTabbrowserTabGroup DOM element
   * and relies on passing the tab group's MozTabbrowserTab DOM elements to
   * `this.#maybeSaveClosedTab`. Since this method might be dealing with a closed
   * window that has no DOM, this method has a separate but similar
   * implementation to `this.addSavedTabGroup` and `this.#maybeSaveClosedTab`.
   *
   * @param {WindowStateData} closedWinData
   * @returns {void}
   */
  #saveOpenTabGroupsOnClose(closedWinData) {
    /** @type {Map<string, SavedTabGroupStateData>} */
    let newlySavedTabGroups = new Map();
    // Convert any open tab groups into saved tab groups in place
    let savedGroups = closedWinData.groups.map(tabGroupState =>
      lazy.TabGroupState.savedInClosedWindow(
        tabGroupState,
        closedWinData.closedId
      )
    );
    closedWinData.groups = savedGroups;
    for (let tabGroupState of savedGroups) {
      if (!tabGroupState.saveOnWindowClose) {
        continue;
      }
      newlySavedTabGroups.set(tabGroupState.id, tabGroupState);
    }
    for (let tIndex = 0; tIndex < closedWinData.tabs.length; tIndex++) {
      let tabState = closedWinData.tabs[tIndex];
      if (!tabState.groupId) {
        continue;
      }
      if (!newlySavedTabGroups.has(tabState.groupId)) {
        continue;
      }

      if (this.#shouldSaveTabState(tabState)) {
        let tabData = this.formatTabStateForSavedGroup(tabState);
        if (!tabData) {
          continue;
        }
        newlySavedTabGroups.get(tabState.groupId).tabs.push(tabData);
      }
    }

    // Add saved tab group references to saved tab group state.
    for (let tabGroupToSave of newlySavedTabGroups.values()) {
      this.#recordSavedTabGroupState(tabGroupToSave);
    }
  }

  /**
   * Convert tab state into a saved group tab state. Used to convert a
   * closed tab group into a saved tab group.
   *
   * @param {Partial<TabStateData>} tabState
   *        State of the tab as it was open, of which only the session history
   *        entries and the active index are read. Session migration passes a
   *        reduced state that carries no more than those.
   * @returns {SavedGroupTabStateData|null}
   *   The saved group tab, or null if the tab has no history entry to show.
   */
  formatTabStateForSavedGroup(tabState) {
    // Ensure the index is in bounds.
    let activeIndex = tabState.index;
    activeIndex = Math.min(activeIndex, tabState.entries.length - 1);
    activeIndex = Math.max(activeIndex, 0);
    if (!(activeIndex in tabState.entries)) {
      return null;
    }
    let title =
      tabState.entries[activeIndex].title || tabState.entries[activeIndex].url;
    return {
      state: /** @type {TabStateData} */ (tabState),
      title,
      image: tabState.image,
      closedAt: Date.now(),
      closedId: this.#nextClosedId++,
    };
  }

  /**
   * On quit application granted
   *
   * @param {boolean} [syncShutdown]
   *        If true, shut down without flushing the windows, saving only the
   *        data already cached. Shutdown is too urgent to wait on the event
   *        loop for an async flush.
   */
  #onQuitApplicationGranted(syncShutdown = false) {
    this.#quitGranted = true;

    // Collect an initial snapshot of window data before we do the flush.
    let index = 0;
    for (let window of this.#orderedBrowserWindows) {
      this.#collectWindowData(window);
      this.#windows[this.#windowIds.get(window)].zIndex = ++index;
    }
    this.#log.debug(
      `onQuitApplicationGranted, shutdown of ${index} windows will be sync? ${syncShutdown}`
    );
    this.#log.debug(
      `Last session save attempt: ${Date.now() - lazy.SessionSaver.lastSaveTime}ms ago`
    );

    // Now add an AsyncShutdown blocker that'll spin the event loop
    // until the windows have all been flushed.

    // This progress object will track the state of async window flushing
    // and will help us debug things that go wrong with our AsyncShutdown
    // blocker.
    let progress = { total: -1, current: -1 };

    // We're going down! Switch state so that we treat closing windows and
    // tabs correctly.
    lazy.RunState.setQuitting();

    if (!syncShutdown) {
      // We've got some time to shut down, so let's do this properly that there
      // will be a complete session available upon next startup.
      // We use our own timer and spin the event loop ourselves, as we do not
      // want to crash on timeout and as we need to run in response to
      // "quit-application-granted", which is not yet a real shutdown phase.
      //
      // We end spinning once:
      // 1. the flush duration exceeds 10 seconds before DELAY_CRASH_MS, or
      // 2. #flushAllWindowsAsync completes (hopefully the normal case).
      //
      // A content process crash does not end the wait. The flushes of the
      // affected browsers settle, and the other browsers still flush.

      Glean.sessionRestore.shutdownType.async.add(1);

      // Ensure that the timer fires earlier than the AsyncShutdown crash timer.
      let waitTimeMaxMs = Math.max(
        0,
        lazy.AsyncShutdown.DELAY_CRASH_MS - 10000
      );
      let timer = this.#looseTimer(waitTimeMaxMs);

      let isDone = false;
      Promise.race([this.#flushAllWindowsAsync(progress), timer.promise])
        .then(() => {
          timer.reject();
        })
        .finally(() => {
          isDone = true;
        });
      Services.tm.spinEventLoopUntil(
        "Wait until SessionStore.#flushAllWindowsAsync finishes.",
        () => isDone
      );
    } else {
      Glean.sessionRestore.shutdownType.sync.add(1);
      // We have to shut down NOW, which means we only get to save whatever
      // we already had cached.
    }
  }

  /**
   * An async Task that iterates all open browser windows and flushes
   * any outstanding messages from their tabs. This will also close
   * all of the currently open windows while we wait for the flushes
   * to complete.
   *
   * @param {object} [progress]
   *        Progress object that will be updated as async
   *        window flushing progresses. flushAllWindowsSync will
   *        write to the following properties:
   *
   *        total (int):
   *          The total number of windows to be flushed.
   *        current (int):
   *          The current window that we're waiting for a flush on.
   * @returns {Promise<void>}
   *          Resolves once all windows have been flushed and closed.
   */
  async #flushAllWindowsAsync(progress = {}) {
    let windowPromises = new Map(WINDOW_FLUSHING_PROMISES);
    WINDOW_FLUSHING_PROMISES.clear();

    // We collect flush promises and close each window immediately so that
    // the user can't start changing any window state while we're waiting
    // for the flushes to finish.
    for (let window of this.#browserWindows) {
      windowPromises.set(window, lazy.TabStateFlusher.flushWindow(window));

      // We have to wait for these messages to come up from
      // each window and each browser. In the meantime, hide
      // the windows to improve perceived shutdown speed.
      let baseWin = window.docShell.treeOwner.QueryInterface(Ci.nsIBaseWindow);
      baseWin.visibility = false;
    }

    progress.total = windowPromises.size;
    progress.current = 0;

    // We'll iterate through the Promise array, yielding each one, so as to
    // provide useful progress information to AsyncShutdown.
    for (let [win, promise] of windowPromises) {
      await promise;

      // We may have already stopped tracking this window in #onClose, which is
      // fine as we would've collected window data there as well.
      if (this.#windowIds.get(win) && this.#windows[this.#windowIds.get(win)]) {
        this.#collectWindowData(win);
      }

      progress.current++;
    }

    // We must cache this because #getTopWindow will always
    // return null by the time quit-application occurs.
    var activeWindow = this.#getTopWindow();
    if (activeWindow) {
      this.#activeWindowSSiCache = this.#windowIds.get(activeWindow) || "";
    }
    DirtyWindows.clear();
    Glean.sessionRestore.shutdownFlushAllOutcomes.complete.add(1);
  }

  /**
   * On last browser window close
   */
  #onLastWindowCloseGranted() {
    // last browser window is quitting.
    // remember to restore the last window when another browser window is opened
    // do not account for pref(resume_session_once) at this point, as it might be
    // set by another observer getting this notice after us
    this.#restoreLastWindow = true;
  }

  /**
   * On quitting application
   *
   * @param {string} aData
   *        Type of quitting
   */
  #onQuitApplication(aData) {
    if (aData == "restart" || aData == "os-restart") {
      if (!PrivateBrowsingUtils.permanentPrivateBrowsing) {
        if (
          aData == "os-restart" &&
          !this.#prefBranch.getBoolPref("sessionstore.resume_session_once")
        ) {
          this.#prefBranch.setBoolPref(
            "sessionstore.resuming_after_os_restart",
            true
          );
        }
        this.#prefBranch.setBoolPref("sessionstore.resume_session_once", true);
      }

      // The browser:purge-session-history notification fires after the
      // quit-application notification so unregister the
      // browser:purge-session-history notification to prevent clearing
      // session data on disk on a restart.  It is also unnecessary to
      // perform any other sanitization processing on a restart as the
      // browser is about to exit anyway.
      Services.obs.removeObserver(this, "browser:purge-session-history");
    }

    if (aData != "restart") {
      // Throw away the previous session on shutdown without notification
      LastSession.clear(true);
    }

    this.#uninit();
  }

  /**
   * Clear session store data for a given private browsing window.
   *
   * @param {BrowserWindow} win - Open private browsing window to clear data for.
   */
  purgeDataForPrivateWindow(win) {
    // No need to clear data if already shutting down.
    if (lazy.RunState.isQuitting) {
      return;
    }

    // Check if we have data for the given window.
    let windowData = this.#windows[this.#windowIds.get(win)];
    if (!windowData) {
      return;
    }

    // Clear closed tab data.
    if (windowData._closedTabs.length) {
      // Remove all of the closed tabs data.
      // This also clears out the permenentKey-mapped data for pending state updates
      // and removes the tabs from from the #lastClosedActions list
      while (windowData._closedTabs.length) {
        this.#removeClosedTabData(windowData, windowData._closedTabs, 0);
      }
      // Reset the closed tab list.
      windowData._closedTabs = [];
      windowData._lastClosedTabGroupCount = -1;
      windowData.lastClosedTabGroupId = null;
      this.#closedObjectsChanged = true;
    }

    // Clear closed tab groups
    if (windowData.closedGroups.length) {
      for (let closedGroup of windowData.closedGroups) {
        while (closedGroup.tabs.length) {
          this.#removeClosedTabData(windowData, closedGroup.tabs, 0);
        }
      }
      windowData.closedGroups = [];
      this.#closedObjectsChanged = true;
    }
  }

  /**
   * On purge of session history
   */
  #onPurgeSessionHistory() {
    lazy.SessionFile.wipe();
    // If the browser is shutting down, simply return after clearing the
    // session data on disk as this notification fires after the
    // quit-application notification so the browser is about to exit.
    if (lazy.RunState.isQuitting) {
      return;
    }
    LastSession.clear();

    let openWindows = {};
    // Collect open windows.
    for (let window of this.#browserWindows) {
      openWindows[this.#windowIds.get(window)] = true;
    }

    // also clear all data about closed tabs and windows
    for (let ix in this.#windows) {
      if (ix in openWindows) {
        if (this.#windows[ix]._closedTabs.length) {
          this.#windows[ix]._closedTabs = [];
          this.#closedObjectsChanged = true;
        }
        if (this.#windows[ix].closedGroups.length) {
          this.#windows[ix].closedGroups = [];
          this.#closedObjectsChanged = true;
        }
      } else {
        delete this.#windows[ix];
      }
    }
    // also clear all data about closed windows
    if (this.#closedWindows.length) {
      this.#closedWindows = [];
      this.#closedObjectsChanged = true;
    }
    // give the tabbrowsers a chance to clear their histories first
    var win = this.#getTopWindow();
    if (win) {
      win.setTimeout(() => lazy.SessionSaver.run(), 0);
    } else if (lazy.RunState.isRunning) {
      lazy.SessionSaver.run();
    }

    this.#clearRestoringWindows();
    this.#saveableClosedWindowData = new WeakSet();
    this.#lastClosedActions = [];
  }

  /**
   * On purge of domain data
   *
   * @param {string} aDomain
   *        The domain we want to purge data for
   */
  #onPurgeDomainData(aDomain) {
    // does a session history entry contain a url for the given domain?
    function containsDomain(aEntry) {
      let host;
      try {
        host = Services.io.newURI(aEntry.url).host;
      } catch (e) {
        // The given URL probably doesn't have a host.
      }
      if (host && Services.eTLD.hasRootDomain(host, aDomain)) {
        return true;
      }
      return aEntry.children && aEntry.children.some(containsDomain);
    }
    // remove all closed tabs containing a reference to the given domain
    for (let ix in this.#windows) {
      let closedTabsLists = [
        this.#windows[ix]._closedTabs,
        ...this.#windows[ix].closedGroups.map(g => g.tabs),
      ];

      for (let closedTabs of closedTabsLists) {
        for (let i = closedTabs.length - 1; i >= 0; i--) {
          if (closedTabs[i].state.entries.some(containsDomain, this)) {
            closedTabs.splice(i, 1);
            this.#closedObjectsChanged = true;
          }
        }
      }
    }
    // remove all open & closed tabs containing a reference to the given
    // domain in closed windows
    for (let ix = this.#closedWindows.length - 1; ix >= 0; ix--) {
      let closedTabsLists = [
        this.#closedWindows[ix]._closedTabs,
        ...this.#closedWindows[ix].closedGroups.map(g => g.tabs),
      ];
      let openTabs = this.#closedWindows[ix].tabs;
      let openTabCount = openTabs.length;

      for (let closedTabs of closedTabsLists) {
        for (let i = closedTabs.length - 1; i >= 0; i--) {
          if (closedTabs[i].state.entries.some(containsDomain, this)) {
            closedTabs.splice(i, 1);
          }
        }
      }
      for (let j = openTabs.length - 1; j >= 0; j--) {
        if (openTabs[j].entries.some(containsDomain, this)) {
          openTabs.splice(j, 1);
          if (this.#closedWindows[ix].selected > j) {
            this.#closedWindows[ix].selected--;
          }
        }
      }
      if (!openTabs.length) {
        this.#closedWindows.splice(ix, 1);
      } else if (openTabs.length != openTabCount) {
        // Adjust the window's title if we removed an open tab
        let selectedTab = openTabs[this.#closedWindows[ix].selected - 1];
        // some duplication from restoreHistory - make sure we get the correct title
        let activeIndex = this.historyIndex(selectedTab);
        if (activeIndex >= selectedTab.entries.length) {
          activeIndex = selectedTab.entries.length - 1;
        }
        this.#closedWindows[ix].title = selectedTab.entries[activeIndex].title;
      }
    }

    if (lazy.RunState.isRunning) {
      lazy.SessionSaver.run();
    }

    this.#clearRestoringWindows();
  }

  /**
   * On preference change
   *
   * @param {string} aData
   *        Name of the preference that changed
   */
  #onPrefChange(aData) {
    switch (aData) {
      // if the user decreases the max number of closed tabs they want
      // preserved update our internal states to match that max
      case "sessionstore.max_tabs_undo":
        this.#max_tabs_undo = this.#prefBranch.getIntPref(
          "sessionstore.max_tabs_undo"
        );
        for (let ix in this.#windows) {
          if (this.#windows[ix]._closedTabs.length > this.#max_tabs_undo) {
            this.#windows[ix]._closedTabs.splice(
              this.#max_tabs_undo,
              this.#windows[ix]._closedTabs.length
            );
            this.#closedObjectsChanged = true;
          }
        }
        break;
      case "sessionstore.max_windows_undo":
        this.#max_windows_undo = this.#prefBranch.getIntPref(
          "sessionstore.max_windows_undo"
        );
        this.#capClosedWindows();
        break;
      case "sessionstore.restore_on_demand":
        this.#restore_on_demand = this.#prefBranch.getBoolPref(
          "sessionstore.restore_on_demand"
        );
        break;
      case "sessionstore.closedTabsFromAllWindows":
        this.#closedTabsFromAllWindowsEnabled = this.#prefBranch.getBoolPref(
          "sessionstore.closedTabsFromAllWindows"
        );
        this.#closedObjectsChanged = true;
        break;
      case "sessionstore.closedTabsFromClosedWindows":
        this.#closedTabsFromClosedWindowsEnabled = this.#prefBranch.getBoolPref(
          "sessionstore.closedTabsFromClosedWindows"
        );
        this.#closedObjectsChanged = true;
        break;
      case "sessionstore.newTabOnRestore":
        Glean.sessionRestore.newTabOnRestoreEnabled.set(
          this.#prefBranch.getBoolPref("sessionstore.newTabOnRestore", false)
        );
        break;
    }
  }

  /**
   * save state when new tab is added
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   */
  #onTabAdd(aWindow) {
    this.#saveStateDelayed(aWindow);
  }

  /**
   * set up listeners for a new tab
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   */
  #onTabBrowserInserted(aWindow, aTab) {
    let browser = aTab.linkedBrowser;
    browser.addEventListener("SwapDocShells", this);
    browser.addEventListener("oop-browser-crashed", this);
    browser.addEventListener("oop-browser-buildid-mismatch", this);

    // Only restore if browser has been lazy.
    if (
      TAB_LAZY_STATES.has(aTab) &&
      !TAB_STATE_FOR_BROWSER.has(browser) &&
      lazy.TabStateCache.get(browser.permanentKey)
    ) {
      let tabState = lazy.TabState.clone(aTab, TAB_CUSTOM_VALUES.get(aTab));
      this.#restoreTab(aTab, tabState);
    }

    // The browser has been inserted now, so lazy data is no longer relevant.
    TAB_LAZY_STATES.delete(aTab);
  }

  /**
   * remove listeners for a tab
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   * @param {boolean} [aNoNotification]
   *        Do not save state if we're updating an existing tab
   */
  #onTabRemove(aWindow, aTab, aNoNotification) {
    this.#cleanUpRemovedBrowser(aTab);

    if (!aNoNotification) {
      this.#saveStateDelayed(aWindow);
    }
  }

  /**
   * When a tab closes, collect its properties
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   * @param {boolean} [inMultiselection]
   *        Whether the tab closed as one of a set of tabs closed together.
   */
  #onTabClose(aWindow, aTab, inMultiselection) {
    // don't update our internal state if we don't have to
    if (this.#max_tabs_undo == 0) {
      return;
    }

    // Get the latest data for this tab (generally, from the cache)
    let tabState = lazy.TabState.collect(aTab, TAB_CUSTOM_VALUES.get(aTab));

    // Store closed-tab data for undo.
    this.#maybeSaveClosedTab(aWindow, aTab, tabState, { inMultiselection });
  }

  /**
   * @param {BrowserWindow} win
   * @param {MozTabbrowserTabGroup} tabGroup
   */
  #onTabGroupRemoveRequested(win, tabGroup) {
    // don't update our internal state if we don't have to
    if (this.#max_tabs_undo == 0) {
      return;
    }

    if (this.getSavedTabGroup(tabGroup.id)) {
      // If a tab group is being removed from the tab strip but it's already
      // saved, then this is a "save and close" action; the saved tab group
      // should be stored in global session state rather than in this window's
      // closed tab groups.
      return;
    }

    let closedGroups = this.#windows[this.#windowIds.get(win)].closedGroups;
    let tabGroupState = lazy.TabGroupState.closed(
      tabGroup,
      this.#windowIds.get(win)
    );
    tabGroupState.tabs = this.#collectClosedTabsForTabGroup(tabGroup.tabs, win);
    tabGroupState.splitViews = this.#collectSplitViewDataForTabGroup(
      tabGroup.tabs
    );

    // TODO(jswinarton) it's unclear if updating lastClosedTabGroupCount is
    // necessary when restoring tab groups — it largely depends on how we
    // decide to do the restore.
    // To address in bug1915174
    this.#windows[this.#windowIds.get(win)]._lastClosedTabGroupCount =
      tabGroupState.tabs.length;
    closedGroups.unshift(tabGroupState);
    this.#closedObjectsChanged = true;
  }

  /**
   * Collect closed tab states for a tab group that is about to be
   * saved and/or closed.
   *
   * The `TabGroupState` module is generally responsible for collecting
   * tab group state data, but the session store has additional requirements
   * for closed tabs that are currently only implemented in
   * `SessionStore.#maybeSaveClosedTab`. This method converts the tabs
   * in a tab group into the closed tab data schema format required for
   * closed or saved groups.
   *
   * @param {MozTabbrowserTab[]} tabs
   * @param {BrowserWindow} win
   * @param {object} [options]
   * @param {string} [options.updateTabGroupId]
   *         Manually set a tab group id on the the tab state for each tab.
   *         This is mainly used to add closing tabs to pre-existing
   *         saved groups.
   * @returns {ClosedTabStateData[]}
   */
  #collectClosedTabsForTabGroup(tabs, win, { updateTabGroupId } = {}) {
    let closedTabs = [];
    tabs.forEach(tab => {
      let tabState = lazy.TabState.collect(tab, TAB_CUSTOM_VALUES.get(tab));
      if (updateTabGroupId) {
        tabState.groupId = updateTabGroupId;
      }
      this.#maybeSaveClosedTab(win, tab, tabState, {
        closedTabsArray: closedTabs,
        closedInTabGroup: true,
      });
    });
    return closedTabs;
  }

  /**
   * @param {MozTabbrowserTab[]} tabs
   * @returns {TabSplitViewStateData[]}
   */
  #collectSplitViewDataForTabGroup(tabs) {
    let splitViewData = new Map();
    tabs.forEach(tab => {
      if (tab.splitview) {
        if (!splitViewData.get(tab.splitview.splitViewId)) {
          splitViewData.set(tab.splitview.splitViewId, tab.splitview.state);
        }
      }
    });
    return Array.from(splitViewData.values());
  }

  /**
   * Flush tab state when moving a tab to a new window.
   *
   * @param {MozBrowser} aFromBrowser
   *        Browser reference.
   */
  #onMoveToNewWindow(aFromBrowser) {
    lazy.TabStateFlusher.flush(aFromBrowser);
  }

  /**
   * Save a closed tab if needed.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference.
   * @param {MozTabbrowserTab} aTab
   *        Tab reference.
   * @param {TabStateData} tabState
   *        Tab state.
   * @param {object} [options]
   * @param {ClosedTabStateData[]} [options.closedTabsArray]
   *        The array of closed tabs to save to. This could be a
   *        window's _closedTabs array or the tab list of a
   *        closed tab group.
   * @param {boolean} [options.closedInTabGroup]
   *        If this tab was closed due to the closing of a tab group.
   * @param {boolean} [options.inMultiselection]
   *        If this tab was closed as one of a set of tabs closed together.
   */
  #maybeSaveClosedTab(
    aWindow,
    aTab,
    tabState,
    { closedTabsArray, closedInTabGroup, inMultiselection } = {}
  ) {
    // Don't save private tabs
    let isPrivateWindow = PrivateBrowsingUtils.isWindowPrivate(aWindow);
    if (!isPrivateWindow && tabState.isPrivate) {
      return;
    }
    if (aTab == aWindow.FirefoxViewHandler.tab) {
      return;
    }

    let permanentKey = aTab.linkedBrowser.permanentKey;

    let tabData = {
      permanentKey,
      state: tabState,
      title: aTab.label,
      image: aWindow.gBrowser.getIcon(aTab),
      pos: aTab.index,
      closedAt: Date.now(),
      closedInGroup: inMultiselection,
      closedInTabGroupId: closedInTabGroup ? tabState.groupId : null,
      sourceWindowId: this.#windowIds.get(aWindow),
    };

    let winData = this.#windows[this.#windowIds.get(aWindow)];
    let closedTabs = closedTabsArray || winData._closedTabs;

    // Determine whether the tab contains any information worth saving. Note
    // that there might be pending state changes queued in the child that
    // didn't reach the parent yet. If a tab is emptied before closing then we
    // might still remove it from the list of closed tabs later.
    if (this.#shouldSaveTabState(tabState)) {
      // Save the tab state, for now. We might push a valid tab out
      // of the list but those cases should be extremely rare and
      // do probably never occur when using the browser normally.
      // (Tests or add-ons might do weird things though.)
      this.#saveClosedTabData(winData, closedTabs, tabData);
    }

    // Remember the closed tab to properly handle any last updates that arrive
    // before "browser-shutdown-tabstate-updated".
    this.#closingTabMap.set(permanentKey, {
      winData,
      closedTabs,
      tabData,
    });
  }

  /**
   * Remove listeners which were added when browser was inserted and reset restoring state.
   * Also re-instate lazy data and basically revert tab to its lazy browser state.
   *
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   */
  resetBrowserToLazyState(aTab) {
    let browser = aTab.linkedBrowser;
    // Browser is already lazy so don't do anything.
    if (!browser.isConnected) {
      return;
    }

    this.#cleanUpRemovedBrowser(aTab);

    aTab.setAttribute("pending", "true");

    this.#crashedBrowsers.delete(browser.permanentKey);
    aTab.removeAttribute("crashed");

    let { urlbarOverrideValue = null } = browser;
    let hasStartedLoad = browser.urlbarOverrideValueLoadStarted;

    let cacheState = lazy.TabStateCache.get(browser.permanentKey);

    // Cache the browser's urlbarOverrideValue either if there is no cache state
    // at all (e.g. if it was already discarded before we got to cache its state)
    // or it may have been created but not including a urlbarOverrideValue (e.g.
    // for a private tab we will cache `isPrivate: true` as soon as the tab
    // is opened).
    //
    // But only if:
    //
    // - if there is no cache state yet (which is unfortunately required
    //   for tabs discarded immediately after creation by extensions, see
    //   Bug 1422588).
    //
    // - or the user typed value was already being loaded (otherwise the lazy
    //   tab will not be restored with the expected url once activated again,
    //   see Bug 1724205).
    let shouldUpdateCacheState =
      urlbarOverrideValue &&
      (!cacheState || (hasStartedLoad && !cacheState.urlbarOverrideValue));

    if (shouldUpdateCacheState) {
      // Discard was likely called before state can be cached.  Update
      // the persistent tab state cache with browser information so a
      // restore will be successful.  This information is necessary for
      // #restoreTabEntry to work properly. A tab discarded right after
      // opening may not have started loading its value yet, so this doesn't
      // require hasStartedLoad.
      lazy.TabStateCache.update(browser.permanentKey, {
        urlbarOverrideValue,
        urlbarOverrideLoadStarted: browser.urlbarOverride.valueLoading || null,
      });
    }

    // Restoring reuses the browser element. If there is state to restore,
    // suppress the default about:blank load that adds an extra history entry.
    if (cacheState || shouldUpdateCacheState) {
      browser.setAttribute("nodefaultsrc", "true");
    }

    TAB_LAZY_STATES.set(aTab, {
      url: browser.currentURI.spec,
      title: aTab.label,
      urlbarOverrideValue,
    });
  }

  /**
   * Check if we are dealing with a crashed browser. If so, then the corresponding
   * crashed tab was revived by navigating to a different page. Remove the browser
   * from the list of crashed browsers to stop ignoring its messages.
   *
   * @param {MozBrowser} aBrowser
   *        Browser reference
   */
  maybeExitCrashedState(aBrowser) {
    let uri = aBrowser.documentURI;
    if (uri?.spec?.startsWith("about:tabcrashed")) {
      this.#crashedBrowsers.delete(aBrowser.permanentKey);
    }
  }

  /**
   * A debugging-only function to check if a browser is in #crashedBrowsers.
   *
   * @param {MozBrowser} aBrowser
   *        Browser reference
   */
  isBrowserInCrashedSet(aBrowser) {
    if (gDebuggingEnabled) {
      return this.#crashedBrowsers.has(aBrowser.permanentKey);
    }
    throw new Error(
      "SessionStore.isBrowserInCrashedSet() should only be called in debug mode!"
    );
  }

  /**
   * When a tab is removed or suspended, remove listeners and reset restoring state.
   *
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   */
  #cleanUpRemovedBrowser(aTab) {
    let browser = aTab.linkedBrowser;

    browser.removeEventListener("SwapDocShells", this);
    browser.removeEventListener("oop-browser-crashed", this);
    browser.removeEventListener("oop-browser-buildid-mismatch", this);

    // If this tab was in the middle of restoring or still needs to be restored,
    // we need to reset that state. If the tab was restoring, we will attempt to
    // restore the next tab.
    let previousState = TAB_STATE_FOR_BROWSER.get(browser);
    if (previousState) {
      this.#resetTabRestoringState(aTab);
      if (previousState == TAB_STATE_RESTORING) {
        this.#restoreNextTab();
      }
    }
  }

  /**
   * Insert a given |tabData| object into the list of |closedTabs|. We will
   * determine the right insertion point based on the .closedAt properties of
   * all tabs already in the list. The list will be truncated to contain a
   * maximum of |this.#max_tabs_undo| entries if required.
   *
   * @param {WindowStateData} winData
   * @param {ClosedTabStateData[]} closedTabs
   *   The list of closed tabs for a window or tab group.
   * @param {UnsavedClosedTabStateData} tabData
   *   The closed tab that should be inserted into `closedTabs`
   * @param {boolean} [saveAction=true]
   *   Whether or not to add an action to the closed actions stack on save.
   */
  #saveClosedTabData(winData, closedTabs, tabData, saveAction = true) {
    // Find the index of the first tab in the list
    // of closed tabs that was closed before our tab.
    let index = tabData.closedInTabGroupId
      ? closedTabs.length
      : closedTabs.findIndex(tab => {
          return tab.closedAt < tabData.closedAt;
        });

    // If we found no tab closed before our
    // tab then just append it to the list.
    if (index == -1) {
      index = closedTabs.length;
    }

    // About to save the closed tab, add a unique ID.
    tabData.closedId = this.#nextClosedId++;

    // Insert tabData at the right position.
    closedTabs.splice(index, 0, /** @type {ClosedTabStateData} */ (tabData));
    this.#closedObjectsChanged = true;

    if (tabData.closedInGroup) {
      if (winData._lastClosedTabGroupCount < this.#max_tabs_undo) {
        if (winData._lastClosedTabGroupCount < 0) {
          winData._lastClosedTabGroupCount = 1;
        } else {
          winData._lastClosedTabGroupCount++;
        }
      }
    } else {
      winData._lastClosedTabGroupCount = -1;
    }

    winData.lastClosedTabGroupId = tabData.closedInTabGroupId || null;

    if (saveAction) {
      this.#addClosedAction(this.LAST_ACTION_CLOSED_TAB, tabData.closedId);
    }

    // Truncate the list of closed tabs, if needed. For closed tabs within tab
    // groups, always keep all closed tabs because users expect tab groups to
    // be intact.
    if (
      !tabData.closedInTabGroupId &&
      closedTabs.length > this.#max_tabs_undo
    ) {
      closedTabs.splice(this.#max_tabs_undo, closedTabs.length);
    }
  }

  /**
   * Remove the closed tab data at |index| from the list of |closedTabs|. If
   * the tab's final message is still pending we will simply discard it when
   * it arrives so that the tab doesn't reappear in the list.
   *
   * @param {Pick<WindowStateData, "_lastClosedTabGroupCount">} winData
   *        The data of the window.
   * @param {SavedGroupTabStateData[]} closedTabs
   *        The list of closed tabs for a window.
   * @param {number} index
   *        The index of the tab to remove.
   * @returns {SavedGroupTabStateData}
   */
  #removeClosedTabData(winData, closedTabs, index) {
    // Remove the given index from the list.
    let [closedTab] = closedTabs.splice(index, 1);
    this.#closedObjectsChanged = true;

    // If the tab is part of the last closed multiselected tab set,
    // we need to deduct the tab from the count.
    if (index < winData._lastClosedTabGroupCount) {
      winData._lastClosedTabGroupCount--;
    }

    // If the closed tab's state still has a .permanentKey property then we
    // haven't seen its final update message yet. Remove it from the map of
    // closed tabs so that we will simply discard its last messages and will
    // not add it back to the list of closed tabs again.
    if (closedTab.permanentKey) {
      this.#closingTabMap.delete(closedTab.permanentKey);
      this.#tabClosingByWindowMap.delete(closedTab.permanentKey);
      delete closedTab.permanentKey;
    }

    this.#removeClosedAction(this.LAST_ACTION_CLOSED_TAB, closedTab.closedId);

    return closedTab;
  }

  /**
   * When a tab is selected, save session data
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   */
  #onTabSelect(aWindow) {
    if (lazy.RunState.isRunning) {
      this.#windows[this.#windowIds.get(aWindow)].selected =
        aWindow.gBrowser.tabContainer.selectedIndex;

      let tab = aWindow.gBrowser.selectedTab;
      this.#maybeRestoreTabContent(tab);
    }
  }

  /**
   * @param {MozTabbrowserTab} tab
   */
  #maybeRestoreTabContent(tab) {
    let browser = tab.linkedBrowser;

    if (TAB_STATE_FOR_BROWSER.get(browser) == TAB_STATE_NEEDS_RESTORE) {
      // If BROWSER_STATE is still available for the browser and it is
      // If __SS_restoreState is still on the browser and it is
      // TAB_STATE_NEEDS_RESTORE, then we haven't restored this tab yet.
      //
      // It's possible that this tab was recently revived, and that
      // we've deferred showing the tab crashed page for it (if the
      // tab crashed in the background). If so, we need to re-enter
      // the crashed state, since we'll be showing the tab crashed
      // page.
      if (lazy.TabCrashHandler.willShowCrashedTab(browser)) {
        this.#enterCrashedState(browser);
      } else {
        this.#restoreTabContent(tab);
      }
    }
  }

  /**
   * @param {BrowserWindow} aWindow
   * @param {MozTabbrowserTab} aTab
   */
  #onTabShow(aWindow, aTab) {
    // If the tab hasn't been restored yet, move it into the right bucket
    if (
      TAB_STATE_FOR_BROWSER.get(aTab.linkedBrowser) == TAB_STATE_NEEDS_RESTORE
    ) {
      TabRestoreQueue.hiddenToVisible(aTab);

      // let's kick off tab restoration again to ensure this tab gets restored
      // with "restore_hidden_tabs" == false (now that it has become visible)
      this.#restoreNextTab();
    }

    // Default delay of 2 seconds gives enough time to catch multiple TabShow
    // events. This used to be due to changing groups in 'tab groups'. We
    // might be able to get rid of this now?
    this.#saveStateDelayed(aWindow);
  }

  /**
   * @param {BrowserWindow} aWindow
   * @param {MozTabbrowserTab} aTab
   */
  #onTabHide(aWindow, aTab) {
    // If the tab hasn't been restored yet, move it into the right bucket
    if (
      TAB_STATE_FOR_BROWSER.get(aTab.linkedBrowser) == TAB_STATE_NEEDS_RESTORE
    ) {
      TabRestoreQueue.visibleToHidden(aTab);
    }

    // Default delay of 2 seconds gives enough time to catch multiple TabHide
    // events. This used to be due to changing groups in 'tab groups'. We
    // might be able to get rid of this now?
    this.#saveStateDelayed(aWindow);
  }

  /**
   * Handler for the event that is fired when a <xul:browser> crashes.
   *
   * @param {MozBrowser} aBrowser
   *        The <xul:browser> that is now in the crashed state.
   */
  #onBrowserCrashed(aBrowser) {
    this.#enterCrashedState(aBrowser);
    // The browser crashed so we might never receive flush responses.
    // Resolve all pending flush requests for the crashed browser.
    lazy.TabStateFlusher.resolveAll(aBrowser);
  }

  /**
   * Called when a browser is showing or is about to show the tab
   * crashed page. This method causes SessionStore to ignore the
   * tab until it's restored.
   *
   * @param {MozBrowser} browser
   *        The <xul:browser> that is about to show the crashed page.
   */
  #enterCrashedState(browser) {
    this.#crashedBrowsers.add(browser.permanentKey);

    let win = browser.documentGlobal;

    // If we hadn't yet restored, or were still in the midst of
    // restoring this browser at the time of the crash, we need
    // to reset its state so that we can try to restore it again
    // when the user revives the tab from the crash.
    if (TAB_STATE_FOR_BROWSER.has(browser)) {
      let tab = win.gBrowser.getTabForBrowser(browser);
      if (tab) {
        this.#resetLocalTabRestoringState(tab);
      }
    }
  }

  // Clean up data that has been closed a long time ago.
  // Do not reschedule a save. This will wait for the next regular
  // save.
  #onIdleDaily() {
    // Remove old closed windows
    this.#cleanupOldData([this.#closedWindows]);

    // Remove closed tabs of closed windows
    this.#cleanupOldData(
      this.#closedWindows.map(winData => winData._closedTabs)
    );

    // Remove closed groups of closed windows
    this.#cleanupOldData(
      this.#closedWindows.map(winData => winData.closedGroups)
    );

    // Remove closed tabs of open windows
    this.#cleanupOldData(
      Object.keys(this.#windows).map(key => this.#windows[key]._closedTabs)
    );

    // Remove closed groups of open windows
    this.#cleanupOldData(
      Object.keys(this.#windows).map(key => this.#windows[key].closedGroups)
    );

    this.#notifyOfClosedObjectsChange();
  }

  // Remove "old" data from an array
  #cleanupOldData(targets) {
    const TIME_TO_LIVE = this.#prefBranch.getIntPref(
      "sessionstore.cleanup.forget_closed_after"
    );
    const now = Date.now();

    for (let array of targets) {
      for (let i = array.length - 1; i >= 0; --i) {
        let data = array[i];
        // Make sure that we have a timestamp to tell us when the target
        // has been closed. If we don't have a timestamp, default to a
        // safe timestamp: just now.
        data.closedAt = data.closedAt || now;
        if (now - data.closedAt > TIME_TO_LIVE) {
          array.splice(i, 1);
          this.#closedObjectsChanged = true;
        }
      }
    }
  }

  /* ........ nsISessionStore API .............. */

  /**
   * @returns {string}
   *          The current session state as a JSON string, without the previous
   *          session's state and without any deferred initial state.
   */
  getBrowserState() {
    let state = this.getCurrentState();

    // Don't include the last session state in getBrowserState().
    delete state.lastSessionState;

    // Don't include any deferred initial state.
    delete state.deferredInitialState;

    return JSON.stringify(state);
  }

  /**
   * Restore the browser to a given state.
   *
   * This is exclusively used for manual and automated testing purposes. It:
   * - Parses the state JSON string
   * - Initializes session-level counters (split view IDs, etc.) from given values
   * - Migrates legacy data formats in closed windows
   * - Closes all windows except the top window
   * - Restores windows, tabs, cookies, and global state
   *
   * @param {string} aState
   *        A JSON-serialized session state string
   * @throws {Components.Exception} If state is invalid or missing required properties
   */
  setBrowserState(aState) {
    this.#handleClosedWindows();

    try {
      var state = JSON.parse(aState);
    } catch (ex) {
      /* invalid state object - don't restore anything */
    }
    if (!state) {
      throw Components.Exception(
        "Invalid state string: not JSON",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    if (!state.windows) {
      throw Components.Exception("No windows", Cr.NS_ERROR_INVALID_ARG);
    }

    // Initialize counter and migrate splitViewIds from persisted given state
    this.#maxSplitViewId = 0;
    this.#initSplitViewIds(state);
    lazy.TabState.upgradeLegacyUrlbarOverrideInSession(state);

    this.#browserSetState = true;

    // Make sure the priority queue is emptied out
    this.#resetRestoringState();

    var window = this.#getTopWindow();
    if (!window) {
      this.#beginRestoreWindowsCount(1);
      this.#openWindowWithState(state);
      return;
    }

    // close all other browser windows
    for (let otherWin of this.#browserWindows) {
      if (otherWin != window) {
        otherWin.close();
        this.#onClose(otherWin);
      }
    }

    // make sure closed window data isn't kept
    if (this.#closedWindows.length) {
      this.#closedWindows = [];
      this.#closedObjectsChanged = true;
    }

    // determine how many windows are meant to be restored
    this.#beginRestoreWindowsCount(state.windows ? state.windows.length : 0);

    // global data must be restored before #restoreWindow is called so that
    // it happens before observers are notified
    this.#globalState.setFromState(state);

    // Restore session cookies.
    lazy.SessionCookies.restore(state.cookies || []);

    // restore to the given state
    this.#restoreWindows(window, state, {
      overwriteTabs: true,
      restoreSource: "set_browser_state",
    });

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @returns {{windows: WindowStateData[]}}
   */
  getWindowState(aWindow) {
    if (this.#windowIds.has(aWindow)) {
      return Cu.cloneInto(this.#getWindowState(aWindow), {});
    }

    if (DyingWindowCache.has(aWindow)) {
      let data = DyingWindowCache.get(aWindow);
      return Cu.cloneInto({ windows: [data] }, {});
    }

    throw Components.Exception(
      "Window is not tracked",
      Cr.NS_ERROR_INVALID_ARG
    );
  }

  /**
   * Restores the given state into a window.
   *
   * @param {BrowserWindow} aWindow
   *        The window to restore into.
   * @param {object|string} aState
   *        The window state, as an object or a JSON string.
   * @param {boolean} aOverwrite
   *        Whether to overwrite the window's existing tabs.
   * @throws {Components.Exception} If the window is not tracked.
   */
  setWindowState(aWindow, aState, aOverwrite) {
    if (!this.#windowIds.get(aWindow)) {
      throw Components.Exception(
        "Window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    this.#restoreWindows(aWindow, aState, {
      overwriteTabs: aOverwrite,
      restoreSource: "set_window_state",
    });

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * Collects the current state of a tab.
   *
   * @param {MozTabbrowserTab} aTab
   *        The tab to collect.
   * @returns {string}
   *          The tab state as a JSON string.
   * @throws {Components.Exception} If the tab is invalid or its window is not
   *         tracked.
   */
  getTabState(aTab) {
    if (!aTab || !aTab.documentGlobal) {
      throw Components.Exception("Need a valid tab", Cr.NS_ERROR_INVALID_ARG);
    }
    if (
      !this.#windowIds.get(/** @type {BrowserWindow} */ (aTab.documentGlobal))
    ) {
      throw Components.Exception(
        "Default view is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    let tabState = lazy.TabState.collect(aTab, TAB_CUSTOM_VALUES.get(aTab));

    return JSON.stringify(tabState);
  }

  /**
   * Restores the given state into a tab.
   *
   * @param {MozTabbrowserTab} aTab
   *        The tab to restore into.
   * @param {TabStateData|string} aState
   *        The tab state, as an object or a JSON string. It may be incomplete,
   *        in which case the rest is filled in while restoring.
   * @throws {Components.Exception} If the state is invalid or the tab's window
   *         is not tracked.
   */
  setTabState(aTab, aState) {
    // Remove the tab state from the cache.
    // Note that we cannot simply replace the contents of the cache
    // as |aState| can be an incomplete state that will be completed
    // by |#restoreTabs|.
    let tabState = aState;
    if (typeof tabState == "string") {
      tabState = JSON.parse(tabState);
    }
    if (!tabState) {
      throw Components.Exception(
        "Invalid state string: not JSON",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    if (typeof tabState != "object") {
      throw Components.Exception("Not an object", Cr.NS_ERROR_INVALID_ARG);
    }
    if (!("entries" in tabState)) {
      throw Components.Exception(
        "Invalid state object: no entries",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    lazy.TabState.upgradeLegacyUrlbarOverride(tabState);

    let window = /** @type {BrowserWindow} */ (aTab.documentGlobal);
    if (!window || !this.#windowIds.has(window)) {
      throw Components.Exception(
        "Window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    if (TAB_STATE_FOR_BROWSER.has(aTab.linkedBrowser)) {
      this.#resetTabRestoringState(aTab);
    }

    this.#ensureNoNullsInTabDataList(
      window.gBrowser.tabs,
      this.#windows[this.#windowIds.get(window)].tabs,
      aTab.index
    );
    this.#restoreTab(aTab, tabState);

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * @param {MozTabbrowserTab} aTab
   *        The tab to check.
   * @returns {boolean}
   *          Whether the tab is restoring.
   */
  isTabRestoring(aTab) {
    return TAB_STATE_FOR_BROWSER.has(aTab.linkedBrowser);
  }

  /**
   * @param {BrowserWindow|MozBrowser|MozTabbrowserTab} obj
   *        A tracked window, a browser, or a tab.
   * @returns {object|undefined}
   *          The window's session data, the browser's restoring state, or the
   *          tab's custom values.
   */
  getInternalObjectState(obj) {
    let windowId = this.#windowIds.get(/** @type {BrowserWindow} */ (obj));
    if (windowId) {
      return this.#windows[windowId];
    }
    return "loadURI" in obj
      ? TAB_STATE_FOR_BROWSER.get(obj)
      : TAB_CUSTOM_VALUES.get(obj);
  }

  /**
   * Look up the object type ("tab" or "window") for a given closedId
   *
   * @param {number} aClosedId
   */
  getObjectTypeForClosedId(aClosedId) {
    // check if matches a window first
    if (this.#getClosedWindowDataByClosedId(aClosedId)) {
      return this.LAST_ACTION_CLOSED_WINDOW;
    }
    return this.LAST_ACTION_CLOSED_TAB;
  }

  /**
   * @param {number} aClosedId
   * @returns {WindowStateData|undefined}
   */
  #getClosedWindowDataByClosedId(aClosedId) {
    return this.#closedWindows.find(
      closedData => closedData.closedId == aClosedId
    );
  }

  /**
   * Get the SessionStore-assigned identifier for a chrome window.
   *
   * The identifier is stable for the lifetime of a window (including across
   * a session restore that re-opens the same window) but is regenerated when
   * a closed window is reopened from the Recently Closed list.
   *
   * @param {BrowserWindow} aWindow
   *        A chrome window to look up.
   * @returns {string | null}
   *        The window's SessionStore id, or null if the window has not been
   *        registered with SessionStore yet.
   */
  getWindowId(aWindow) {
    return this.#windowIds.get(aWindow) ?? null;
  }

  /**
   * Look up a window tracked by SessionStore by its id
   *
   * @param {string} aSessionStoreId
   */
  getWindowById(aSessionStoreId) {
    let resultWindow;
    for (let window of this.#browserWindows) {
      if (this.#windowIds.get(window) === aSessionStoreId) {
        resultWindow = window;
        break;
      }
    }
    return resultWindow;
  }

  /**
   * Duplicates a tab, including its session history, into a window.
   *
   * @param {BrowserWindow} aWindow
   *        The window to open the duplicate in.
   * @param {MozTabbrowserTab} aTab
   *        The tab to duplicate.
   * @param {number} [aDelta]
   *        How far to move within the duplicated session history, relative to
   *        the original tab's current entry.
   * @param {boolean} [aRestoreImmediately]
   *        Whether to restore the duplicate's content right away.
   * @param {object} [options]
   *        Options for the new tab.
   * @param {boolean} [options.inBackground]
   *        Whether to leave the duplicate unselected.
   * @param {number} [options.tabIndex]
   *        Where to insert the duplicate in the tab strip.
   * @returns {MozTabbrowserTab}
   *          The duplicated tab.
   * @throws {Components.Exception} If the tab is invalid, its window is not
   *         tracked, or the target window has no gBrowser.
   */
  duplicateTab(
    aWindow,
    aTab,
    aDelta = 0,
    aRestoreImmediately = true,
    { inBackground, tabIndex } = {}
  ) {
    if (!aTab || !aTab.documentGlobal) {
      throw Components.Exception("Need a valid tab", Cr.NS_ERROR_INVALID_ARG);
    }
    if (
      !this.#windowIds.get(/** @type {BrowserWindow} */ (aTab.documentGlobal))
    ) {
      throw Components.Exception(
        "Default view is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    if (!aWindow.gBrowser) {
      throw Components.Exception(
        "Invalid window object: no gBrowser",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    // Create a new tab.
    let userContextId = aTab.getAttribute("usercontextid") || "";

    let tabOptions = {
      userContextId,
      tabIndex,
      ...(aTab == aWindow.gBrowser.selectedTab
        ? { relatedToCurrent: true, ownerTab: aTab }
        : {}),
      skipLoad: true,
      preferredRemoteType: aTab.linkedBrowser.remoteType,
      tabGroup: aTab.group,
    };
    let newTab = aWindow.gBrowser.addTrustedTab(null, tabOptions);

    // Start the throbber to pretend we're doing something while actually
    // waiting for the flush below. This throbber is disabled
    // if the URI is a local about: URI.
    let uriObj = aTab.linkedBrowser.currentURI;
    if (!uriObj || (uriObj && !uriObj.schemeIs("about"))) {
      newTab.setAttribute("busy", "true");
    }

    // Hack to ensure that the about:home, about:newtab, and about:welcome
    // favicon is loaded instantaneously, to avoid flickering and improve
    // perceived performance.
    aWindow.gBrowser.setDefaultIcon(newTab, uriObj);

    // Collect state before flushing.
    let tabState = lazy.TabState.collect(aTab, TAB_CUSTOM_VALUES.get(aTab));

    // Flush to get the latest tab state to duplicate.
    let browser = aTab.linkedBrowser;
    lazy.TabStateFlusher.flush(browser).then(() => {
      // The new tab might have been closed in the meantime.
      if (newTab.closing || !newTab.linkedBrowser) {
        return;
      }

      let window = /** @type {BrowserWindow} */ (newTab.documentGlobal);

      // The tab or its window might be gone.
      if (!window || !this.#windowIds.get(window) || window.closed) {
        return;
      }

      // Update state with flushed data. We can't use TabState.clone() here as
      // the tab to duplicate may have already been closed. In that case we
      // only have access to the <xul:browser>.
      let options = { includePrivateData: true };
      lazy.TabState.copyFromCache(browser.permanentKey, tabState, options);

      tabState.index += aDelta;
      tabState.index = Math.max(
        1,
        Math.min(tabState.index, tabState.entries.length)
      );
      tabState.pinned = false;

      if (inBackground === false) {
        aWindow.gBrowser.selectedTab = newTab;
      }

      // Restore the state into the new tab.
      this.#restoreTab(newTab, tabState, {
        restoreImmediately: aRestoreImmediately,
      });
    });

    return newTab;
  }

  /**
   * Get the collection of all matching windows tracked by SessionStore
   *
   * @param {PrivacyFilter} [aWindowOrOptions]
   *   A window, to get the windows sharing its privateness, or an object with
   *   a `private` flag saying whether to get private or non-private windows.
   *   Defaults to the top window.
   */
  getWindows(aWindowOrOptions) {
    let isPrivate;
    if (!aWindowOrOptions) {
      aWindowOrOptions = this.#getTopWindow();
    }
    if (aWindowOrOptions instanceof Ci.nsIDOMWindow) {
      isPrivate = PrivateBrowsingUtils.isWindowPrivate(aWindowOrOptions);
    } else {
      isPrivate = Boolean(aWindowOrOptions.private);
    }

    const browserWindows = Array.from(this.#browserWindows).filter(win => {
      return PrivateBrowsingUtils.isWindowPrivate(win) === isPrivate;
    });
    return browserWindows;
  }

  /**
   * Get window a given closed tab belongs to
   *
   * @param {number} aClosedId The closedId of the tab whose window we want to find
   * @param {boolean} [aIncludePrivate] Optionally include private windows when searching for the closed tab
   */
  getWindowForTabClosedId(aClosedId, aIncludePrivate) {
    // check non-private windows first, and then only check private windows if
    // aIncludePrivate was true
    const privateValues = aIncludePrivate ? [false, true] : [false];
    for (let privateness of privateValues) {
      for (let window of this.getWindows({ private: privateness })) {
        const windowState = this.#windows[this.#windowIds.get(window)];
        const closedTabs =
          this.#getStateForClosedTabsAndClosedGroupTabs(windowState);
        if (!closedTabs.length) {
          continue;
        }
        if (closedTabs.find(tab => tab.closedId === aClosedId)) {
          return window;
        }
      }
    }
    return undefined;
  }

  /**
   * How many tabs were last closed. If multiple tabs were selected and closed together,
   * we'll return that number. Normally the count is 1, or 0 if no tabs have been
   * recently closed in this window.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @returns {number}
   *          The number of tabs that were last closed.
   */
  getLastClosedTabCount(aWindow) {
    if (this.#windowIds.has(aWindow)) {
      return Math.min(
        Math.max(
          this.#windows[this.#windowIds.get(aWindow)]._lastClosedTabGroupCount,
          1
        ),
        this.getClosedTabCountForWindow(aWindow)
      );
    }

    throw (Components.returnCode = Cr.NS_ERROR_INVALID_ARG);
  }

  /**
   * Resets the count of tabs that were last closed together in a window.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @throws {nsresult} NS_ERROR_INVALID_ARG if the window is not tracked.
   */
  resetLastClosedTabCount(aWindow) {
    if (this.#windowIds.has(aWindow)) {
      this.#windows[this.#windowIds.get(aWindow)]._lastClosedTabGroupCount = -1;
      this.#windows[this.#windowIds.get(aWindow)].lastClosedTabGroupId = null;
    } else {
      throw (Components.returnCode = Cr.NS_ERROR_INVALID_ARG);
    }
  }

  /**
   * Get the number of closed tabs associated with a specific window
   *
   * @param {BrowserWindow} aWindow
   */
  getClosedTabCountForWindow(aWindow) {
    if (this.#windowIds.has(aWindow)) {
      return this.#getStateForClosedTabsAndClosedGroupTabs(
        this.#windows[this.#windowIds.get(aWindow)]
      ).length;
    }

    if (!DyingWindowCache.has(aWindow)) {
      throw Components.Exception(
        "Window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    return this.#getStateForClosedTabsAndClosedGroupTabs(
      DyingWindowCache.get(aWindow)
    ).length;
  }

  /**
   * @param {ClosedTabsOptions} [aOptions]
   * @returns {Required<ClosedTabsOptions> &
   *   {private: boolean, closedTabsFromAllWindows: boolean}}
   *   The options with every property filled in.
   */
  #prepareClosedTabOptions(aOptions = {}) {
    const sourceOptions = {
      closedTabsFromAllWindows: this.#closedTabsFromAllWindowsEnabled,
      closedTabsFromClosedWindows:
        aOptions.closedTabsFromClosedWindows ??
        this.#closedTabsFromClosedWindowsEnabled,
      sourceWindow: aOptions.sourceWindow || this.#getTopWindow(),
      private: false,
    };
    /*
    _getTopWindow may return null on MacOS when the last window has been closed.
    Since private browsing windows are irrelevant after they have been closed we
    don't need to check if it was a private browsing window.
    */
    if (sourceOptions.sourceWindow) {
      sourceOptions.private = PrivateBrowsingUtils.isWindowPrivate(
        sourceOptions.sourceWindow
      );
    }
    return sourceOptions;
  }

  /**
   * Get the number of closed tabs associated with all matching windows
   *
   * @param {ClosedTabsOptions} [aOptions]
   *   Options selecting the windows to count closed tabs from.
   */
  getClosedTabCount(aOptions) {
    const sourceOptions = this.#prepareClosedTabOptions(aOptions);
    let tabCount = 0;

    if (sourceOptions.closedTabsFromAllWindows) {
      tabCount += this.getWindows({ private: sourceOptions.private })
        .map(win => this.getClosedTabCountForWindow(win))
        .reduce((total, count) => total + count, 0);
    } else {
      tabCount += this.getClosedTabCountForWindow(sourceOptions.sourceWindow);
    }

    if (!sourceOptions.private && sourceOptions.closedTabsFromClosedWindows) {
      tabCount += this.getClosedTabCountFromClosedWindows();
    }
    return tabCount;
  }

  /**
   * Get the number of closed tabs from recently closed window
   *
   * This is normally only relevant in a non-private window context, as we don't
   * keep data from closed private windows.
   */
  getClosedTabCountFromClosedWindows() {
    const tabCount = this.#closedWindows
      .map(
        winData => this.#getStateForClosedTabsAndClosedGroupTabs(winData).length
      )
      .reduce((total, count) => total + count, 0);
    return tabCount;
  }

  /**
   * Get the closed tab data associated with this window
   *
   * @param {BrowserWindow} aWindow
   * @returns {ClosedTabStateData[]}
   *          An array of tabData for closed tabs from this window and its
   *          closed tab groups
   */
  getClosedTabDataForWindow(aWindow) {
    return this.#getClonedDataForWindow(
      aWindow,
      this.#getStateForClosedTabsAndClosedGroupTabs
    );
  }

  /**
   * Get the closed tab data associated with all matching windows
   *
   * @param {ClosedTabsOptions} [aOptions]
   *   Options selecting the windows to include closed tabs from.
   */
  getClosedTabData(aOptions) {
    const sourceOptions = this.#prepareClosedTabOptions(aOptions);
    const closedTabData = [];
    if (sourceOptions.closedTabsFromAllWindows) {
      for (let win of this.getWindows({ private: sourceOptions.private })) {
        closedTabData.push(...this.getClosedTabDataForWindow(win));
      }
    } else {
      closedTabData.push(
        ...this.getClosedTabDataForWindow(sourceOptions.sourceWindow)
      );
    }
    return closedTabData;
  }

  /**
   * Get the closed tab data associated with all closed windows
   *
   * @returns {ClosedTabStateData[]}
   *          An un-sorted array of tabData for closed tabs from closed windows
   */
  getClosedTabDataFromClosedWindows() {
    const closedTabData = [];
    for (let winData of this.#closedWindows) {
      const sourceClosedId = winData.closedId;
      const closedTabs = Cu.cloneInto(
        this.#getStateForClosedTabsAndClosedGroupTabs(winData),
        {}
      );
      // Add a property pointing back to the closed window source
      for (let tabData of closedTabs) {
        tabData.sourceClosedId = sourceClosedId;
      }
      closedTabData.push(...closedTabs);
    }
    // sorting is left to the caller
    return closedTabData;
  }

  /**
   * Get the closed tab group data associated with all matching windows
   *
   * @param {ClosedTabsOptions} [aOptions]
   *   Options selecting the windows to include closed tab groups from.
   * @returns {ClosedTabGroupStateData[]}
   */
  getClosedTabGroups(aOptions) {
    const sourceOptions = this.#prepareClosedTabOptions(aOptions);
    const closedTabGroups = [];
    if (sourceOptions.closedTabsFromAllWindows) {
      for (let win of this.getWindows({ private: sourceOptions.private })) {
        closedTabGroups.push(
          ...this.#getClonedDataForWindow(win, w => w.closedGroups ?? [])
        );
      }
    } else {
      closedTabGroups.push(
        ...this.#getClonedDataForWindow(
          sourceOptions.sourceWindow,
          w => w.closedGroups ?? []
        )
      );
    }

    if (sourceOptions.closedTabsFromClosedWindows) {
      for (let winData of this.getClosedWindowData()) {
        if (!winData.closedGroups) {
          continue;
        }
        // Add a property pointing back to the closed window source
        for (let groupData of winData.closedGroups) {
          for (let tabData of groupData.tabs) {
            tabData.sourceClosedId = winData.closedId;
          }
        }
        closedTabGroups.push(...winData.closedGroups);
      }
    }
    return closedTabGroups;
  }

  /**
   * Get the last closed tab ID associated with a specific window
   *
   * @param {BrowserWindow} aWindow
   */
  getLastClosedTabGroupId(aWindow) {
    if (this.#windowIds.has(aWindow)) {
      return this.#windows[this.#windowIds.get(aWindow)].lastClosedTabGroupId;
    }

    throw new Error("Window is not tracked");
  }

  /**
   * Returns a clone of some subset of a window's state data.
   *
   * @template D
   * @param {BrowserWindow} aWindow
   * @param {function(WindowStateData):D} selector
   *   A function that returns the desired data located within
   *   a supplied window state.
   * @returns {D}
   */
  #getClonedDataForWindow(aWindow, selector) {
    // We need to enable wrapping reflectors in order to allow the cloning of
    // objects containing FormDatas, which could be stored by
    // form-associated custom elements.
    let options = { wrapReflectors: true };
    /** @type {WindowStateData} */
    let winData;

    if (this.#windowIds.has(aWindow)) {
      winData = this.#windows[this.#windowIds.get(aWindow)];
    }

    if (!winData && !DyingWindowCache.has(aWindow)) {
      throw Components.Exception(
        "Window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    winData ??= DyingWindowCache.get(aWindow);
    let data = selector(winData);
    return Cu.cloneInto(data, {}, options);
  }

  /**
   * Returns a unified list of closed tabs from both `_closedTabs` and
   * `closedGroups`.
   *
   * This bridges the gap between callers that want a unified list of all closed tabs
   * from all contexts vs. callers that want a specific list of closed tabs from a
   * specific context (e.g. only closed tabs from a specific closed tab group).
   *
   * @param {WindowStateData} winData
   * @returns {ClosedTabStateData[]}
   */
  #getStateForClosedTabsAndClosedGroupTabs(winData) {
    const closedGroups = winData.closedGroups ?? [];
    const closedTabs = winData._closedTabs ?? [];

    // Merge tabs and groups into a single sorted array of tabs sorted by
    // closedAt
    let result = [];
    let groupIdx = 0;
    let tabIdx = 0;
    let current = 0;
    let totalLength = closedGroups.length + closedTabs.length;

    while (current < totalLength) {
      let group = closedGroups[groupIdx];
      let tab = closedTabs[tabIdx];

      if (
        groupIdx < closedGroups.length &&
        (tabIdx >= closedTabs.length || group?.closedAt > tab?.closedAt)
      ) {
        group.tabs.forEach((groupTab, idx) => {
          groupTab._originalStateIndex = idx;
          groupTab._originalGroupStateIndex = groupIdx;
          result.push(groupTab);
        });
        groupIdx++;
      } else {
        tab._originalStateIndex = tabIdx;
        result.push(tab);
        tabIdx++;
      }

      current++;
    }

    return result;
  }

  /**
   * For a given closed tab that was retrieved by `#getStateForClosedTabsAndClosedGroupTabs`,
   * returns the specific closed tab list data source and the index within that data source
   * where the closed tab can be found.
   *
   * This bridges the gap between callers that want a unified list of all closed tabs
   * from all contexts vs. callers that want a specific list of closed tabs from a
   * specific context (e.g. only closed tabs from a specific closed tab group).
   *
   * @param {WindowStateData} sourceWinData
   * @param {ClosedTabStateData} tabState
   * @returns {{closedTabSet: ClosedTabStateData[], closedTabIndex: number}}
   */
  #getClosedTabStateFromUnifiedIndex(sourceWinData, tabState) {
    let closedTabSet, closedTabIndex;
    if (tabState._originalGroupStateIndex == null) {
      closedTabSet = sourceWinData._closedTabs;
    } else {
      closedTabSet =
        sourceWinData.closedGroups[tabState._originalGroupStateIndex].tabs;
    }
    closedTabIndex = tabState._originalStateIndex;

    return { closedTabSet, closedTabIndex };
  }

  /**
   * Re-open a closed tab
   *
   * @param {ClosedDataSource} aSource
   *        The window the tab was closed in, or an object identifying it.
   * @param {number} [aIndex = 0]
   *        The index of the tab in the closedTabs array (via SessionStore.getClosedTabData), where 0 is most recent.
   * @param {BrowserWindow} [aTargetWindow = aWindow] Optional window to open the tab into, defaults to current (topWindow).
   * @returns {MozTabbrowserTab}
   *          A reference to the reopened tab.
   */
  undoCloseTab(aSource, aIndex, aTargetWindow) {
    const sourceWinData = this.#resolveClosedDataSource(aSource);
    const isPrivateSource = Boolean(sourceWinData.isPrivate);
    if (aTargetWindow && !this.#windowIds.get(aTargetWindow)) {
      throw Components.Exception(
        "Target window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    } else if (!aTargetWindow) {
      aTargetWindow = this.#getTopWindow(isPrivateSource);
    }
    if (
      isPrivateSource !== PrivateBrowsingUtils.isWindowPrivate(aTargetWindow)
    ) {
      throw Components.Exception(
        "Target window doesn't have the same privateness as the source window",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    // default to the most-recently closed tab
    aIndex = aIndex || 0;

    const closedTabState =
      this.#getStateForClosedTabsAndClosedGroupTabs(sourceWinData)[aIndex];
    if (!closedTabState) {
      throw Components.Exception(
        "Invalid index: not in the closed tabs",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    let { closedTabSet, closedTabIndex } =
      this.#getClosedTabStateFromUnifiedIndex(sourceWinData, closedTabState);

    // fetch the data of closed tab, while removing it from the array
    let { state, pos } = this.#removeClosedTabData(
      sourceWinData,
      closedTabSet,
      closedTabIndex
    );
    this.#cleanupOrphanedClosedGroups(sourceWinData);

    // Predict the remote type to use for the load to avoid unnecessary process
    // switches.
    let url;
    if (state.entries?.length) {
      let activeIndex = this.historyIndex(state);
      activeIndex = Math.min(activeIndex, state.entries.length - 1);
      activeIndex = Math.max(activeIndex, 0);
      url = state.entries[activeIndex].url;
    }
    let preferredRemoteType = this.#getPreferredRemoteType(
      url,
      aTargetWindow,
      state.userContextId
    );

    // create a new tab
    let tabbrowser = aTargetWindow.gBrowser;
    let tab = (tabbrowser.selectedTab = tabbrowser.addTrustedTab(null, {
      // Append the tab if we're opening into a different window,
      tabIndex: aSource == aTargetWindow ? pos : Infinity,
      pinned: state.pinned,
      userContextId: state.userContextId,
      skipLoad: true,
      preferredRemoteType,
      tabGroup: tabbrowser.tabGroups.find(g => g.id == state.groupId),
    }));

    // restore tab content
    this.#restoreTab(tab, state);

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();

    return tab;
  }

  /**
   * Re-open a tab from a closed window, which corresponds to the closedId
   *
   * @param {ClosedDataSource} aSource
   *        The window the tab was closed in, or an object identifying it.
   * @param {number} aClosedId
   *        The closedId of the tab or window
   * @param {BrowserWindow} [aTargetWindow = aWindow] Optional window to open the tab into, defaults to current (topWindow).
   * @returns {MozTabbrowserTab}
   *          A reference to the reopened tab.
   */
  undoClosedTabFromClosedWindow(aSource, aClosedId, aTargetWindow) {
    const sourceWinData = this.#resolveClosedDataSource(aSource);
    const closedTabs =
      this.#getStateForClosedTabsAndClosedGroupTabs(sourceWinData);
    const closedIndex = closedTabs.findIndex(
      tabData => tabData.closedId == aClosedId
    );
    if (closedIndex >= 0) {
      return this.undoCloseTab(aSource, closedIndex, aTargetWindow);
    }
    throw Components.Exception(
      "Invalid closedId: not in the closed tabs",
      Cr.NS_ERROR_INVALID_ARG
    );
  }

  #getPreferredRemoteType(url, aWindow, userContextId) {
    return ChromeUtils.predictRemoteTypeForURI(url, {
      window: aWindow,
      userContextId,
    });
  }

  /**
   * @param {ClosedDataSource} aSource
   * @returns {WindowStateData}
   */
  #resolveClosedDataSource(aSource) {
    let winData;
    let options = /** @type {ClosedDataSourceOptions} */ (aSource);
    if (aSource instanceof Ci.nsIDOMWindow) {
      winData = this.#getWindowStateData(
        /** @type {BrowserWindow} */ (aSource)
      );
    } else if (options.sourceWindow instanceof Ci.nsIDOMWindow) {
      winData = this.#getWindowStateData(options.sourceWindow);
    } else if (typeof options.sourceClosedId == "number") {
      winData = this.#getClosedWindowDataByClosedId(options.sourceClosedId);
      if (!winData) {
        throw Components.Exception(
          "No such closed window",
          Cr.NS_ERROR_INVALID_ARG
        );
      }
    } else if (typeof options.sourceWindowId == "string") {
      let win = this.getWindowById(options.sourceWindowId);
      winData = this.#getWindowStateData(win);
    } else {
      throw Components.Exception(
        "Invalid source object",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    return winData;
  }

  /**
   * Forget a closed tab associated with a given window
   * Removes the record at the given index so it cannot be un-closed or appear
   * in a list of recently-closed tabs
   *
   * @param {ClosedDataSource} aSource
   *        The window the tab was closed in, or an object identifying it.
   * @param {number} [aIndex = 0]
   *        The index into the window's list of closed tabs
   * @throws {InvalidArgumentError} if the window is not tracked by SessionStore, or index is out of bounds
   */
  forgetClosedTab(aSource, aIndex) {
    const winData = this.#resolveClosedDataSource(aSource);
    // default to the most-recently closed tab
    aIndex = aIndex || 0;
    if (!(aIndex in winData._closedTabs)) {
      throw Components.Exception(
        "Invalid index: not in the closed tabs",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    // remove closed tab from the array
    this.#removeClosedTabData(winData, winData._closedTabs, aIndex);

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * Forget a closed tab group associated with a given window
   * Removes the record at the given index so it cannot be un-closed or appear
   * in a list of recently-closed tabs
   *
   * @param {ClosedDataSource} aSource
   *        The window the tab group was closed in, or an object identifying it.
   * @param {string} tabGroupId
   *        The tab group ID of the closed tab group
   * @throws {InvalidArgumentError}
   *        if the window or tab group is not tracked by SessionStore
   */
  forgetClosedTabGroup(aSource, tabGroupId) {
    const winData = this.#resolveClosedDataSource(aSource);
    let closedGroupIndex = winData.closedGroups.findIndex(
      closedTabGroup => closedTabGroup.id == tabGroupId
    );
    // let closedTabGroup = this.#getClosedTabGroup(aSource, tabGroupId);
    if (closedGroupIndex < 0) {
      throw Components.Exception(
        "Closed tab group not found",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    let closedGroup = winData.closedGroups[closedGroupIndex];
    while (closedGroup.tabs.length) {
      this.#removeClosedTabData(winData, closedGroup.tabs, 0);
    }
    winData.closedGroups.splice(closedGroupIndex, 1);
    this.#forgetLastClosedTabGroup(winData, tabGroupId);

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * Remove a tab group from the session's saved tab group list.
   *
   * @param {string} savedTabGroupId
   *   The ID of the tab group to remove
   * @param {string} [reason]
   *   Why the group is being forgotten, for logging. For example
   *   "user-deleted" or "reopened".
   */
  forgetSavedTabGroup(savedTabGroupId, reason = "unknown") {
    let savedGroupIndex = this.#savedGroups.findIndex(
      savedTabGroup => savedTabGroup.id == savedTabGroupId
    );
    if (savedGroupIndex < 0) {
      throw Components.Exception(
        "Saved tab group not found",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    let savedGroup = this.#savedGroups[savedGroupIndex];
    const logLevel = WARN_LEVEL_FORGET_SAVED_GROUP_REASONS.has(reason)
      ? "warn"
      : "debug";
    this.#log[logLevel](
      `forgetSavedTabGroup, removing ${savedGroup.id} with ${savedGroup.tabs.length} tabs, reason: ${reason}`
    );
    while (savedGroup.tabs.length) {
      this.#removeClosedTabData({}, savedGroup.tabs, 0);
    }
    this.#savedGroups.splice(savedGroupIndex, 1);
    for (let winData of [
      ...Object.values(this.#windows),
      ...this.#closedWindows,
    ]) {
      this.#forgetLastClosedTabGroup(winData, savedTabGroupId);
    }
    this.#notifyOfSavedTabGroupsChange();

    // Notify of changes to closed objects.
    this.#closedObjectsChanged = true;
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * Forget a closed window.
   * Removes the record with this closedId so it cannot be un-closed or appear
   * in a list of recently-closed windows
   *
   * @param {number} aClosedId
   *        The closedId of the window
   * @throws {InvalidArgumentError} if the closedId doesnt match a closed window
   */
  forgetClosedWindowById(aClosedId) {
    // We don't keep any record for closed private windows so privateness is not relevant here
    let closedIndex = this.#closedWindows.findIndex(
      windowState => windowState.closedId == aClosedId
    );
    if (closedIndex < 0) {
      throw Components.Exception(
        "Invalid closedId: not in the closed windows",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    this.forgetClosedWindow(closedIndex);
  }

  /**
   * Forget a closed tab that corresponds to the closedId
   * Removes the record with this closedId so it cannot be un-closed or appear
   * in a list of recently-closed tabs
   *
   * @param {number} aClosedId
   *        The closedId of the tab
   * @param {ClosedDataSource|{includePrivate: boolean}} [aSourceOptions]
   *        The window the tab was closed in, or an object identifying it.
   *        Without either, every open window is searched, leaving out private
   *        windows when `includePrivate` is false.
   * @throws {InvalidArgumentError} if the closedId doesnt match a closed tab in any window
   */
  forgetClosedTabById(aClosedId, aSourceOptions = {}) {
    let sourceWindowsData;
    if (
      aSourceOptions instanceof Ci.nsIDOMWindow ||
      "sourceWindowId" in aSourceOptions ||
      "sourceClosedId" in aSourceOptions
    ) {
      sourceWindowsData = [
        this.#resolveClosedDataSource(
          /** @type {ClosedDataSource} */ (aSourceOptions)
        ),
      ];
    } else {
      // Get the windows we'll look for the closed tab in, filtering out private
      // windows if necessary
      let searchPrivateWindows =
        /** @type {{includePrivate?: boolean}} */ (aSourceOptions)
          .includePrivate ?? true;
      let browserWindows = Array.from(this.#browserWindows);
      sourceWindowsData = [];
      for (let win of browserWindows) {
        if (
          !searchPrivateWindows &&
          PrivateBrowsingUtils.isWindowPrivate(win)
        ) {
          continue;
        }
        sourceWindowsData.push(this.#windows[this.#windowIds.get(win)]);
      }
    }

    // See if the aClosedId matches a closed tab in any window data
    for (let winData of sourceWindowsData) {
      let closedTabs = this.#getStateForClosedTabsAndClosedGroupTabs(winData);
      let closedTabState = closedTabs.find(
        tabData => tabData.closedId == aClosedId
      );

      if (closedTabState) {
        let { closedTabSet, closedTabIndex } =
          this.#getClosedTabStateFromUnifiedIndex(winData, closedTabState);
        // remove closed tab from the array
        this.#removeClosedTabData(winData, closedTabSet, closedTabIndex);
        // Notify of changes to closed objects.
        this.#notifyOfClosedObjectsChange();
        return;
      }
    }

    throw Components.Exception(
      "Invalid closedId: not found in the closed tabs of any window",
      Cr.NS_ERROR_INVALID_ARG
    );
  }

  /**
   * @returns {number}
   *          The number of closed windows that can be reopened.
   */
  getClosedWindowCount() {
    return this.#closedWindows.length;
  }

  /**
   * @returns {WindowStateData[]}
   */
  getClosedWindowData() {
    let closedWindows = Cu.cloneInto(this.#closedWindows, {});
    for (let closedWinData of closedWindows) {
      this.#trimSavedTabGroupMetadataInClosedWindow(closedWinData);
    }
    return closedWindows;
  }

  /**
   * If a closed window has a saved tab group inside of it, the closed window's
   * `groups` array entry will be a reference to a saved tab group entry.
   * However, since saved tab groups contain a lot of extra and duplicate
   * information, like their `tabs`, we only want to surface some of the
   * metadata about the saved tab groups to outside clients.
   *
   * @param {WindowStateData} closedWinData
   * @returns {void} mutates the argument `closedWinData`
   */
  #trimSavedTabGroupMetadataInClosedWindow(closedWinData) {
    let abbreviatedGroups = closedWinData.groups?.map(tabGroup =>
      lazy.TabGroupState.abbreviated(tabGroup)
    );
    closedWinData.groups = Cu.cloneInto(abbreviatedGroups, {});
  }

  /**
   * Marks a window so that its tabs are left out when the previous session is
   * restored at startup.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   */
  maybeDontRestoreTabs(aWindow) {
    // Don't restore the tabs if we restore the session at startup
    this.#windows[this.#windowIds.get(aWindow)]._maybeDontRestoreTabs = true;
  }

  /**
   * Removes the mark that maybeDontRestoreTabs puts on a window.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   */
  clearMaybeDontRestoreTabs(aWindow) {
    delete this.#windows[this.#windowIds.get(aWindow)]._maybeDontRestoreTabs;
  }

  #isLastRestorableWindow() {
    return (
      Object.values(this.#windows).filter(
        winData => !winData.isPrivate && !winData.isMiniWindow
      ).length == 1 &&
      !this.#closedWindows.some(win => win._shouldRestore || false)
    );
  }

  /**
   * Reopens a closed window. Any saved tab groups it contains are turned back
   * into open tab groups.
   *
   * @param {number} aIndex
   *        The index of the window in the closed windows list, where 0 is the
   *        most recently closed one.
   * @returns {BrowserWindow}
   *          The reopened window.
   * @throws {Components.Exception} If the index doesn't match a closed window.
   */
  undoCloseWindow(aIndex) {
    if (!(aIndex in this.#closedWindows)) {
      throw Components.Exception(
        "Invalid index: not in the closed windows",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    // reopen the window
    let state = { windows: this.#removeClosedWindow(aIndex) };
    delete state.windows[0].closedAt; // Window is now open.

    // If any saved tab groups are in the closed window, convert the saved tab
    // groups into open tab groups in the closed window and then forget the saved
    // tab groups. This should have the effect of "moving" the saved tab groups
    // into the window that's about to be restored.
    this.#trimSavedTabGroupMetadataInClosedWindow(state.windows[0]);
    for (let tabGroup of state.windows[0].groups ?? []) {
      if (this.getSavedTabGroup(tabGroup.id)) {
        this.forgetSavedTabGroup(tabGroup.id, "closed-window-reopened");
      }
    }

    let window = this.#openWindowWithState(state);
    this.#windowToFocus = window;
    WINDOW_SHOWING_PROMISES.get(window).promise.then(win =>
      this.#restoreWindows(win, state, {
        overwriteTabs: true,
        trigger: "undo_close",
      })
    );

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();

    return window;
  }

  /**
   * Drops a closed window from the list of windows that can be reopened.
   *
   * @param {number} [aIndex]
   *        The index of the window in the closed windows list. Defaults to the
   *        most recently closed one.
   * @throws {Components.Exception} If the index doesn't match a closed window.
   */
  forgetClosedWindow(aIndex) {
    // default to the most-recently closed window
    aIndex = aIndex || 0;
    if (!(aIndex in this.#closedWindows)) {
      throw Components.Exception(
        "Invalid index: not in the closed windows",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    // remove closed window from the array
    let winData = this.#closedWindows[aIndex];
    this.#removeClosedWindow(aIndex);
    this.#saveableClosedWindowData.delete(winData);

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * @param {BrowserWindow} aWindow
   *        A tracked or recently closed window.
   * @param {string} aKey
   *        The key the value is stored under.
   * @returns {string}
   *          The stored value, or the empty string if there is none.
   * @throws {Components.Exception} If the window is not tracked.
   */
  getCustomWindowValue(aWindow, aKey) {
    if (this.#windowIds.has(aWindow)) {
      let data = this.#windows[this.#windowIds.get(aWindow)].extData || {};
      return data[aKey] || "";
    }

    if (DyingWindowCache.has(aWindow)) {
      let data = DyingWindowCache.get(aWindow).extData || {};
      return data[aKey] || "";
    }

    throw Components.Exception(
      "Window is not tracked",
      Cr.NS_ERROR_INVALID_ARG
    );
  }

  /**
   * Stores a value on a window, to be saved with the session.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {string} aKey
   *        The key to store the value under.
   * @param {string} aStringValue
   *        The value to store.
   * @throws {TypeError} If the value is not a string.
   * @throws {Components.Exception} If the window is not tracked.
   */
  setCustomWindowValue(aWindow, aKey, aStringValue) {
    if (typeof aStringValue != "string") {
      throw new TypeError("setCustomWindowValue only accepts string values");
    }

    if (!this.#windowIds.has(aWindow)) {
      throw Components.Exception(
        "Window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }
    if (!this.#windows[this.#windowIds.get(aWindow)].extData) {
      this.#windows[this.#windowIds.get(aWindow)].extData = {};
    }
    this.#windows[this.#windowIds.get(aWindow)].extData[aKey] = aStringValue;
    this.#saveStateDelayed(aWindow);
  }

  /**
   * Removes a value stored on a window.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {string} aKey
   *        The key the value is stored under.
   */
  deleteCustomWindowValue(aWindow, aKey) {
    if (
      this.#windowIds.get(aWindow) &&
      this.#windows[this.#windowIds.get(aWindow)].extData &&
      this.#windows[this.#windowIds.get(aWindow)].extData[aKey]
    ) {
      delete this.#windows[this.#windowIds.get(aWindow)].extData[aKey];
    }
    this.#saveStateDelayed(aWindow);
  }

  /**
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   * @param {string} aKey
   *        The key the value is stored under.
   * @returns {string}
   *          The stored value, or the empty string if there is none.
   */
  getCustomTabValue(aTab, aKey) {
    return (TAB_CUSTOM_VALUES.get(aTab) || {})[aKey] || "";
  }

  /**
   * Stores a value on a tab, to be saved with the session.
   *
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   * @param {string} aKey
   *        The key to store the value under.
   * @param {string} aStringValue
   *        The value to store.
   * @throws {TypeError} If the value is not a string.
   */
  setCustomTabValue(aTab, aKey, aStringValue) {
    if (typeof aStringValue != "string") {
      throw new TypeError("setCustomTabValue only accepts string values");
    }

    // If the tab hasn't been restored, then set the data there, otherwise we
    // could lose newly added data.
    if (!TAB_CUSTOM_VALUES.has(aTab)) {
      TAB_CUSTOM_VALUES.set(aTab, {});
    }

    TAB_CUSTOM_VALUES.get(aTab)[aKey] = aStringValue;
    this.#saveStateDelayed(/** @type {BrowserWindow} */ (aTab.documentGlobal));
  }

  /**
   * Removes a value stored on a tab.
   *
   * @param {MozTabbrowserTab} aTab
   *        Tab reference
   * @param {string} aKey
   *        The key the value is stored under.
   */
  deleteCustomTabValue(aTab, aKey) {
    let state = TAB_CUSTOM_VALUES.get(aTab);
    if (state && aKey in state) {
      delete state[aKey];
      this.#saveStateDelayed(
        /** @type {BrowserWindow} */ (aTab.documentGlobal)
      );
    }
  }

  /**
   * @param {MozTabbrowserTab} aFromTab
   * @param {MozTabbrowserTab} aToTab
   */
  #moveCustomTabValue(aFromTab, aToTab) {
    // Keep values on pending tabs: Tabbrowser.swapBrowsersAndCloseOther
    // copies the saved state from the old tab.
    if (aFromTab.hasAttribute("pending")) {
      return;
    }
    let state = TAB_CUSTOM_VALUES.get(aFromTab);
    if (state) {
      TAB_CUSTOM_VALUES.set(aToTab, state);
      TAB_CUSTOM_VALUES.delete(aFromTab);
      // No #saveStateDelayed calls for either window here, because the callers
      // of #moveCustomTabValue already call #saveStateDelayed for both windows
      // as needed, from #onTabAdd and #onTabRemove.
    }
  }

  /**
   * Retrieves data specific to lazy-browser tabs.  If tab is not lazy,
   * will return undefined.
   *
   * @param {MozTabbrowserTab} aTab
   *        The tabbrowser-tab the data is for.
   * @param {string} aKey
   *        The key which maps to the desired data.
   */
  getLazyTabValue(aTab, aKey) {
    return (TAB_LAZY_STATES.get(aTab) || {})[aKey];
  }

  /**
   * @param {string} aKey
   *        The key the value is stored under.
   * @returns {string}
   *          The stored value, or the empty string if there is none.
   */
  getCustomGlobalValue(aKey) {
    return this.#globalState.get(aKey);
  }

  /**
   * Stores a value in the session's global state.
   *
   * @param {string} aKey
   *        The key to store the value under.
   * @param {string} aStringValue
   *        The value to store.
   * @throws {TypeError} If the value is not a string.
   */
  setCustomGlobalValue(aKey, aStringValue) {
    if (typeof aStringValue != "string") {
      throw new TypeError("setCustomGlobalValue only accepts string values");
    }

    this.#globalState.set(aKey, aStringValue);
    this.#saveStateDelayed();
  }

  /**
   * Removes a value from the session's global state.
   *
   * @param {string} aKey
   *        The key the value is stored under.
   */
  deleteCustomGlobalValue(aKey) {
    this.#globalState.delete(aKey);
    this.#saveStateDelayed();
  }

  /**
   * Undoes the closing of a tab or window which corresponds
   * to the closedId passed in.
   *
   * @param {number} aClosedId
   *        The closedId of the tab or window
   * @param {boolean} [aIncludePrivate = true]
   *        Whether to restore private tabs or windows. Defaults to true
   * @param {BrowserWindow} [aTargetWindow]
   *        When aClosedId is for a closed tab, which window to re-open the tab into.
   *        Defaults to current (topWindow).
   *
   * @returns {MozTabbrowserTab|BrowserWindow}
   *          The reopened tab or window
   */
  undoCloseById(aClosedId, aIncludePrivate = true, aTargetWindow) {
    // Check if we are re-opening a window first.
    for (let i = 0, l = this.#closedWindows.length; i < l; i++) {
      if (this.#closedWindows[i].closedId == aClosedId) {
        return this.undoCloseWindow(i);
      }
    }

    // See if the aCloseId matches a tab in an open window
    // Check for a tab.
    for (let sourceWindow of Services.wm.getEnumerator("navigator:browser")) {
      if (
        !aIncludePrivate &&
        PrivateBrowsingUtils.isWindowPrivate(sourceWindow)
      ) {
        continue;
      }
      let windowState = this.#windows[this.#windowIds.get(sourceWindow)];
      if (windowState) {
        let closedTabs =
          this.#getStateForClosedTabsAndClosedGroupTabs(windowState);
        for (let j = 0, l = closedTabs.length; j < l; j++) {
          if (closedTabs[j].closedId == aClosedId) {
            return this.undoCloseTab(sourceWindow, j, aTargetWindow);
          }
        }
      }
    }

    // Neither a tab nor a window was found, return undefined and let the caller decide what to do about it.
    return undefined;
  }

  /**
   * Updates the label and icon for a <xul:tab> using the data from
   * tabData.
   *
   * @param {MozTabbrowserTab} tab
   *        The <xul:tab> to update.
   * @param {TabStateData} [tabData]
   *        The tabData to use to update the tab. If the argument is
   *        not supplied, the data will be retrieved from the cache.
   */
  #updateTabLabelAndIcon(tab, tabData = null) {
    if (tab.hasAttribute("customizemode")) {
      return;
    }

    let browser = tab.linkedBrowser;
    let win = browser.documentGlobal;

    if (!tabData) {
      tabData = lazy.TabState.collect(tab, TAB_CUSTOM_VALUES.get(tab));
      if (!tabData) {
        throw new Error("tabData not found for given tab");
      }
    }

    let activePageData = tabData.entries[tabData.index - 1] || null;

    // If the page has a title, set it.
    if (activePageData) {
      if (activePageData.title && activePageData.title != activePageData.url) {
        win.gBrowser.setInitialTabTitle(tab, activePageData.title, {
          isContentTitle: true,
        });
      } else {
        win.gBrowser.setInitialTabTitle(tab, activePageData.url);
      }
    }

    // Restore the tab icon.
    if ("image" in tabData) {
      // We know that about:blank is safe to load in any remote type. Since
      // SessionStore is triggered with about:blank, there must be a process
      // flip. We will ignore the first about:blank load to prevent resetting the
      // favicon that we have set earlier to avoid flickering and improve
      // perceived performance.
      if (
        !activePageData ||
        (activePageData && activePageData.url != "about:blank")
      ) {
        win.gBrowser.setIcon(tab, tabData.image);
      }
      lazy.TabStateCache.update(browser.permanentKey, {
        image: null,
      });
    }
  }

  // This method deletes all the closedTabs matching userContextId.
  #forgetTabsWithUserContextId(userContextId) {
    const clearClosedTabs = windowState => {
      // In order to remove the tabs in the correct order, we store the
      // indexes, into an array, then we reverse the array and remove closed
      // data from the last one going backward.
      let indexes = [];
      windowState._closedTabs.forEach((closedTab, index) => {
        if (closedTab.state.userContextId == userContextId) {
          indexes.push(index);
        }
      });

      for (let index of indexes.reverse()) {
        this.#removeClosedTabData(windowState, windowState._closedTabs, index);
      }
    };

    for (let window of Services.wm.getEnumerator("navigator:browser")) {
      let windowState = this.#windows[this.#windowIds.get(window)];
      if (windowState) {
        clearClosedTabs(windowState);
      }
    }

    // Also prune closed windows: remove matching _closedTabs and tabs, and
    // drop the window entirely if no tabs remain.
    for (let i = this.#closedWindows.length - 1; i >= 0; i--) {
      let windowState = this.#closedWindows[i];

      clearClosedTabs(windowState);

      windowState.tabs = windowState.tabs.filter(
        tab => tab.userContextId != userContextId
      );

      if (!windowState.tabs.length) {
        this.#removeClosedWindow(i);
        this.#saveableClosedWindowData.delete(windowState);
      }
    }

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * Restores the session state stored in LastSession. This will attempt
   * to merge data into the current session. If a window was opened at startup
   * with pinned tab(s), then the remaining data from the previous session for
   * that window will be opened into that window. Otherwise new windows will
   * be opened.
   */
  restoreLastSession() {
    // Use the public getter since it also checks PB mode
    if (!this.canRestoreLastSession) {
      throw Components.Exception("Last session can not be restored");
    }

    Services.obs.notifyObservers(null, NOTIFY_INITIATING_MANUAL_RESTORE);

    // First collect each window with its id...
    let windows = {};
    for (let window of this.#browserWindows) {
      if (this.#lastSessionWindowIds.get(window)) {
        windows[this.#lastSessionWindowIds.get(window)] = window;
      }
    }

    let lastSessionState = LastSession.getState();

    // This shouldn't ever be the case...
    if (!lastSessionState.windows.length) {
      throw Components.Exception(
        "lastSessionState has no windows",
        Cr.NS_ERROR_UNEXPECTED
      );
    }

    // We're technically doing a restore, so set things up so we send the
    // notification when we're done. We want to send "sessionstore-browser-state-restored".
    this.#beginRestoreWindowsCount(lastSessionState.windows.length);
    this.#browserSetState = true;

    // We want to re-use the last opened window instead of opening a new one in
    // the case where it's "empty" and not associated with a window in the session.
    let lastWindow = this.#getTopWindow();
    let canUseLastWindow =
      lastWindow && !this.#lastSessionWindowIds.get(lastWindow);

    // global data must be restored before #restoreWindow is called so that
    // it happens before observers are notified
    this.#globalState.setFromState(lastSessionState);

    let openWindows = [];
    let windowsToOpen = [];

    // Restore session cookies.
    lazy.SessionCookies.restore(lastSessionState.cookies || []);

    // Restore into windows or open new ones as needed.
    for (let i = 0; i < lastSessionState.windows.length; i++) {
      let winState = lastSessionState.windows[i];

      // If we're restoring multiple times without
      // Firefox restarting, we need to remove
      // the window being restored from "previously closed windows"
      if (this.#restoreWithoutRestart) {
        let restoreIndex = this.#closedWindows.findIndex(win => {
          return win.closedId == winState.closedId;
        });
        if (restoreIndex > -1) {
          this.#closedWindows.splice(restoreIndex, 1);
        }
      }

      let lastSessionWindowID = winState.__lastSessionWindowID;
      // delete lastSessionWindowID so we don't add that to the window again
      delete winState.__lastSessionWindowID;

      // See if we can use an open window. First try one that is associated with
      // the state we're trying to restore and then fallback to the last selected
      // window.
      let windowToUse = windows[lastSessionWindowID];
      let lastWindowIsAIWindow =
        lastWindow && lazy.AIWindow.isAIWindowActive(lastWindow);
      let thisWindowIsAIWindow =
        !!winState.isAIWindow && lazy.AIWindow.isAIWindowEnabled();
      if (
        !windowToUse &&
        canUseLastWindow &&
        lastWindowIsAIWindow == thisWindowIsAIWindow &&
        this.#canRestoreIntoExistingWindow(lastWindow, winState)
      ) {
        windowToUse = lastWindow;
        canUseLastWindow = false;
      }

      // If there's a window already open that we can restore into, use that
      if (windowToUse) {
        if (!PERSIST_SESSIONS) {
          // Since we're not overwriting existing tabs, we want to merge _closedTabs,
          // putting existing ones first. Then make sure we're respecting the max pref.
          if (winState._closedTabs && winState._closedTabs.length) {
            let curWinState = this.#windows[this.#windowIds.get(windowToUse)];
            curWinState._closedTabs = curWinState._closedTabs.concat(
              winState._closedTabs
            );
            curWinState._closedTabs.splice(
              this.#max_tabs_undo,
              curWinState._closedTabs.length
            );
          }
        }

        let removableTabs = this.#getRemovableHomePages(windowToUse);
        let canOverwriteTabs = false;
        if (windowToUse.gBrowser.tabs.length == removableTabs.length) {
          canOverwriteTabs = true;
        } else {
          // If we're not overwriting all of the tabs, then close the home tabs.
          while (removableTabs.length) {
            windowToUse.gBrowser.removeTab(removableTabs.pop(), {
              animate: false,
            });
          }
        }

        // We don't restore window right away, just store its data.
        // Later, these windows will be restored with newly opened windows.
        this.#updateWindowRestoreState(windowToUse, {
          windows: [winState],
          options: { overwriteTabs: canOverwriteTabs },
        });
        openWindows.push(windowToUse);
      } else {
        windowsToOpen.push(winState);
      }
    }

    // Actually restore windows in reversed z-order.
    this.#openWindows({ windows: windowsToOpen }).then(openedWindows =>
      this.#restoreWindowsInReversedZOrder(openWindows.concat(openedWindows))
    );

    if (this.#restoreWithoutRestart) {
      this.#removeDuplicateClosedWindows(lastSessionState);
    }

    // Merge closed windows from this session with ones from last session
    if (lastSessionState._closedWindows) {
      // reset window closedIds and any references to them from closed tabs
      for (let closedWindow of lastSessionState._closedWindows) {
        closedWindow.closedId = this.#nextClosedId++;
        if (closedWindow._closedTabs?.length) {
          this.#resetClosedTabIds(
            closedWindow._closedTabs,
            closedWindow.closedId
          );
        }
      }
      this.#closedWindows = this.#closedWindows.concat(
        lastSessionState._closedWindows
      );
      this.#capClosedWindows();
      this.#closedObjectsChanged = true;
    }

    lazy.DevToolsShim.restoreDevToolsSession(lastSessionState);

    // When the deferred session was created, open tab groups were converted to saved groups.
    // Only tab groups actually reopened from the last session should be removed from the saved groups list.
    let reopenedGroupIds = new Set(
      lastSessionState.windows
        .flatMap(winState => winState.groups ?? [])
        .map(group => group.id)
    );
    let groupsToRemove = this.#savedGroups.filter(
      group => group.removeAfterRestore && reopenedGroupIds.has(group.id)
    );

    for (let group of this.#savedGroups) {
      if (group.removeAfterRestore && !reopenedGroupIds.has(group.id)) {
        delete group.removeAfterRestore;
      }
    }

    for (let group of groupsToRemove) {
      this.forgetSavedTabGroup(group.id, "deferred-session-restored");
    }

    // Set data that persists between sessions
    this.#recentCrashes =
      (lastSessionState.session && lastSessionState.session.recentCrashes) || 0;

    // Update the session start time using the restored session state.
    this.#updateSessionStartTime(lastSessionState);

    LastSession.clear();

    // Notify of changes to closed objects.
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * There might be duplicates in these two arrays if we
   * restore multiple times without restarting in between.
   * We will keep the contents of the more recent #closedWindows array
   *
   * @param {object} lastSessionState
   *        An object containing information about the previous browsing session
   */
  #removeDuplicateClosedWindows(lastSessionState) {
    // A set of closedIDs for the most recent list of closed windows
    let currentClosedIds = new Set(
      this.#closedWindows.map(window => window.closedId)
    );

    // Remove closed windows that are present in both current and last session
    lastSessionState._closedWindows = lastSessionState._closedWindows.filter(
      win => !currentClosedIds.has(win.closedId)
    );
  }

  /**
   * Revive a crashed tab and restore its state from before it crashed.
   *
   * @param {MozTabbrowserTab} aTab
   *        A <xul:tab> linked to a crashed browser. This is a no-op if the
   *        browser hasn't actually crashed, or is not associated with a tab.
   *        This function will also throw if the browser happens to be remote.
   */
  reviveCrashedTab(aTab) {
    if (!aTab) {
      throw new Error(
        "SessionStore.reviveCrashedTab expected a tab, but got null."
      );
    }

    let browser = aTab.linkedBrowser;
    if (!this.#crashedBrowsers.has(browser.permanentKey)) {
      return;
    }

    // Sanity check - the browser to be revived should not be remote
    // at this point.
    if (browser.isRemoteBrowser) {
      throw new Error(
        "SessionStore.reviveCrashedTab: " +
          "Somehow a crashed browser is still remote."
      );
    }

    // We put the browser at about:blank in case the user is
    // restoring tabs on demand. This way, the user won't see
    // a flash of the about:tabcrashed page after selecting
    // the revived tab.
    aTab.removeAttribute("crashed");

    browser.loadURI(lazy.blankURI, {
      triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({
        userContextId: aTab.userContextId,
      }),
      remoteTypeOverride: lazy.E10SUtils.NOT_REMOTE,
    });

    let data = lazy.TabState.collect(aTab, TAB_CUSTOM_VALUES.get(aTab));
    this.#restoreTab(aTab, data, {
      forceOnDemand: true,
    });
  }

  /**
   * Revive all crashed tabs and reset the crashed tabs count to 0.
   */
  reviveAllCrashedTabs() {
    for (let window of Services.wm.getEnumerator("navigator:browser")) {
      for (let tab of window.gBrowser.tabs) {
        this.reviveCrashedTab(tab);
      }
    }
  }

  /**
   * Retrieves the latest session history information for a tab. The cached data
   * is returned immediately, but a callback may be provided that supplies
   * up-to-date data when or if it is available. The callback is passed a single
   * argument with data in the same format as the return value.
   *
   * @param {MozTabbrowserTab} tab
   *        Tab to retrieve the session history for.
   * @param {Function} [updatedCallback]
   *        Function to call with updated data as the single argument.
   * @returns {object}
   *          An object containing 'index' specifying the current index, and an
   *          array 'entries' containing an object for each history item.
   */
  getSessionHistory(tab, updatedCallback) {
    if (updatedCallback) {
      lazy.TabStateFlusher.flush(tab.linkedBrowser).then(() => {
        let sessionHistory = this.getSessionHistory(tab);
        if (sessionHistory) {
          updatedCallback(sessionHistory);
        }
      });
    }

    // Don't continue if the tab was closed before TabStateFlusher.flush resolves.
    if (tab.linkedBrowser) {
      let tabState = lazy.TabState.collect(tab, TAB_CUSTOM_VALUES.get(tab));
      return { index: tabState.index - 1, entries: tabState.entries };
    }
    return null;
  }

  /**
   * Whether session state of a window can be restored into the `aExisting`
   * window. This should return `false` if `aPreviousState` has any
   * characteristics that `aExisting` cannot adopt, e.g. if `aExisting` is a
   * popup window and `aPreviousState` is not.
   *
   * @param {BrowserWindow} aExisting
   *   Existing window to consider restoring a session into.
   * @param {WindowStateData} aPreviousState
   *   Session state for a window.
   * @returns {boolean}
   */
  #canRestoreIntoExistingWindow(aExisting, aPreviousState) {
    if (!aExisting) {
      return false;
    }

    let existingState = this.#getWindowStateData(aExisting);
    if (Boolean(existingState.isPopup) != Boolean(aPreviousState.isPopup)) {
      return false;
    }

    if (Boolean(existingState.isPrivate) != Boolean(aPreviousState.isPrivate)) {
      return false;
    }

    if (
      Boolean(existingState.isTaskbarTab) !=
      Boolean(aPreviousState.isTaskbarTab)
    ) {
      return false;
    }

    let existingArgs = existingState.args ?? {};
    let previousArgs = aPreviousState.args ?? {};

    if (Object.keys(existingArgs).length != Object.keys(previousArgs).length) {
      return false;
    }

    return Object.entries(existingArgs).every(
      ([key, value]) => previousArgs[key] == value
    );
  }

  /**
   * Provides a list of immutable window features for a given window state.
   * These features need to be set at window creation time.
   *
   * @param {WindowStateData} winState
   * @returns {Set<string>}
   *   Names of immutable window features (e.g. `isPopup`) present on
   *   `winState`.
   */
  #getImmutableWindowFeatures(winState) {
    const features = new Set();

    if (winState.isPrivate) {
      features.add("private");
    }

    if (winState.isPopup) {
      features.add("popup");
    }

    if (winState.isTaskbarTab) {
      features.add("taskbartab");
    }

    if (winState.args?.[ARG_CHROMELESS_WINDOW]) {
      features.add(ARG_CHROMELESS_WINDOW);
    }
    if (winState.args?.[ARG_WEB_EXTENSION_POPUP_WINDOW]) {
      features.add(ARG_WEB_EXTENSION_POPUP_WINDOW);
    }

    return features;
  }

  /**
   * Returns a list of tabs in an existing window `aWindow` that are "empty"
   * and can therefore be closed before restoring session into `aWindow`.
   *
   * @param {BrowserWindow} aWindow
   *   An existing window into which the last session will be restored
   *   on demand.
   * @returns {MozTabbrowserTab[]}
   *   Tabs in `aWindow` that can be removed before the last session is
   *   restored into `aWindow`.
   */
  #getRemovableHomePages(aWindow) {
    // Look at the open tabs in comparison to home pages. If all the tabs are
    // home pages then we'll end up overwriting all of them. Otherwise we'll
    // just close the tabs that match home pages. Tabs with the about:blank
    // URI will always be overwritten.
    let homePages = ["about:blank"];
    let removableTabs = [];
    let tabbrowser = aWindow.gBrowser;
    let startupPref = this.#prefBranch.getIntPref("startup.page");
    if (startupPref == 1) {
      homePages = homePages.concat(lazy.HomePage.get(aWindow).split("|"));
    }
    if (lazy.AIWindow.isAIWindowActiveAndEnabled(aWindow)) {
      homePages.push(lazy.AIWindow.initialStartupURL);
    }

    for (let i = tabbrowser.pinnedTabCount; i < tabbrowser.tabs.length; i++) {
      let tab = tabbrowser.tabs[i];
      if (homePages.includes(tab.linkedBrowser.currentURI.spec)) {
        removableTabs.push(tab);
      }
    }

    if (
      tabbrowser.tabs.length > tabbrowser.visibleTabs.length &&
      tabbrowser.visibleTabs.length === removableTabs.length
    ) {
      // If all the visible tabs are also removable and the selected tab is hidden or removeable, we will later remove
      // all "removable" tabs causing the browser to automatically close because the only tab left is hidden.
      // To prevent the browser from automatically closing, we will leave one other visible tab open.
      removableTabs.shift();
    }

    return removableTabs;
  }

  /* ........ Saving Functionality .............. */

  /**
   * Store window dimensions, visibility, sidebar
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   */
  #updateWindowFeatures(aWindow) {
    var winData = this.#windows[this.#windowIds.get(aWindow)];

    for (let attr of WINDOW_ATTRIBUTES) {
      winData[attr] = this.#getWindowDimension(aWindow, attr);
    }

    if (winData.sizemode != "minimized") {
      winData.sizemodeBeforeMinimized = winData.sizemode;
    }

    const sidebarUIState = aWindow.SidebarController.getUIState();
    if (sidebarUIState) {
      winData.sidebar = structuredClone(sidebarUIState);
    }

    let workspaceID = aWindow.getWorkspaceID();
    if (workspaceID) {
      winData.workspaceID = workspaceID;
    }

    winData.isAIWindow = lazy.AIWindow.isAIWindowActive(aWindow);
  }

  /**
   * gather session data as object
   *
   * @param {boolean} [aUpdateAll]
   *        Update all windows
   * @returns {object}
   *          The current session state
   */
  getCurrentState(aUpdateAll) {
    this.#handleClosedWindows().then(() => {
      this.#notifyOfClosedObjectsChange();
    });

    var activeWindow = this.#getTopWindow();

    let timerId = Glean.sessionRestore.collectAllWindowsData.start();
    if (lazy.RunState.isRunning) {
      // update the data for all windows with activities since the last save operation.
      let index = 0;
      for (let window of this.#orderedBrowserWindows) {
        if (!this.#isWindowLoaded(window)) {
          // window data is still in #statesToRestore
          continue;
        }
        if (aUpdateAll || DirtyWindows.has(window) || window == activeWindow) {
          this.#collectWindowData(window);
        } else {
          // always update the window features (whose change alone never triggers a save operation)
          this.#updateWindowFeatures(window);
        }
        this.#windows[this.#windowIds.get(window)].zIndex = ++index;
      }
      DirtyWindows.clear();
    }
    Glean.sessionRestore.collectAllWindowsData.stopAndAccumulate(timerId);

    // An array that at the end will hold all current window data.
    var total = [];
    // The ids of all windows contained in 'total' in the same order.
    var ids = [];
    // The number of window that are _not_ popups.
    var nonPopupCount = 0;
    var ix;

    // collect the data for all windows
    for (ix in this.#windows) {
      if (
        this.#windows[ix]._restoring ||
        this.#windows[ix].isTaskbarTab ||
        this.#windows[ix].isMiniWindow
      ) {
        // window data is still in #statesToRestore, or the window isn't saved
        continue;
      }
      total.push(this.#windows[ix]);
      ids.push(ix);
      if (!this.#windows[ix].isPopup) {
        nonPopupCount++;
      }
    }

    // collect the data for all windows yet to be restored
    for (ix in this.#statesToRestore) {
      for (let winData of this.#statesToRestore[ix].windows) {
        total.push(winData);
        if (!winData.isPopup) {
          nonPopupCount++;
        }
      }
    }

    // shallow copy this.#closedWindows to preserve current state
    let lastClosedWindowsCopy = this.#closedWindows.slice();

    if (AppConstants.platform != "macosx") {
      // If no non-popup browser window remains open, return the state of the last
      // closed window(s). We only want to do this when we're actually "ending"
      // the session.
      // XXXzpao We should do this for #restoreLastWindow == true, but that has
      //        its own check for popups. c.f. bug 597619
      if (
        nonPopupCount == 0 &&
        !!lastClosedWindowsCopy.length &&
        lazy.RunState.isQuitting
      ) {
        // prepend the last non-popup browser window, so that if the user loads more tabs
        // at startup we don't accidentally add them to a popup window
        do {
          // The window object is shared with #closedWindows, so copy it
          // rather than deleting the flag from SessionStore's own data.
          let winData = { ...lastClosedWindowsCopy.shift() };
          delete winData._shouldRestore;
          total.unshift(winData);
        } while (total[0].isPopup && lastClosedWindowsCopy.length);
      }
    }

    if (activeWindow) {
      this.#activeWindowSSiCache = this.#windowIds.get(activeWindow) || "";
    }
    ix = ids.indexOf(this.#activeWindowSSiCache);
    // We don't want to restore focus to a minimized window or a window which had all its
    // tabs stripped out (doesn't exist).
    if (ix != -1 && total[ix] && total[ix].sizemode == "minimized") {
      ix = -1;
    }

    let session = {
      lastUpdate: Date.now(),
      startTime: this.#sessionStartTime,
      recentCrashes: this.#recentCrashes,
    };

    let state = {
      version: ["sessionrestore", FORMAT_VERSION],
      windows: total,
      selectedWindow: ix + 1,
      _closedWindows: lastClosedWindowsCopy,
      savedGroups: this.#savedGroups,
      maxSplitViewId: this.#maxSplitViewId,
      session,
      global: this.#globalState.getState(),
    };

    // Collect and store session cookies.
    state.cookies = lazy.SessionCookies.collect();

    lazy.DevToolsShim.saveDevToolsSession(state);

    // Persist the last session if we deferred restoring it
    if (LastSession.canRestore) {
      state.lastSessionState = LastSession.getState();
    }

    // If we were called by the SessionSaver and started with only a private
    // window we want to pass the deferred initial state to not lose the
    // previous session.
    if (this.#deferredInitialState) {
      state.deferredInitialState = this.#deferredInitialState;
    }

    return state;
  }

  /**
   * serialize session data for a window
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @returns {{windows: Array<WindowStateData>}}
   */
  #getWindowState(aWindow) {
    if (!this.#isWindowLoaded(aWindow)) {
      return this.#statesToRestore[WINDOW_RESTORE_IDS.get(aWindow)];
    }

    if (lazy.RunState.isRunning) {
      this.#collectWindowData(aWindow);
    }

    return { windows: [this.#windows[this.#windowIds.get(aWindow)]] };
  }

  /**
   * Retrieves window data for an active session.
   *
   * @param {BrowserWindow} aWindow
   * @returns {WindowStateData}
   * @throws {Error} if `aWindow` is not being managed in the session store.
   */
  #getWindowStateData(aWindow) {
    if (
      !this.#windowIds.get(aWindow) ||
      !(this.#windowIds.get(aWindow) in this.#windows)
    ) {
      throw Components.Exception(
        "Window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    return this.#windows[this.#windowIds.get(aWindow)];
  }

  /**
   * Gathers data about a window and its tabs, and updates its
   * entry in this.#windows.
   *
   * @param {BrowserWindow} aWindow
   *        Window references.
   * @returns {Map<MozTabbrowserTab, TabStateData>}
   *          A Map mapping the browser tabs from aWindow to the tab
   *          entry that was put into the window data in this.#windows.
   */
  #collectWindowData(aWindow) {
    let tabMap = new Map();

    if (!this.#isWindowLoaded(aWindow)) {
      return tabMap;
    }

    let tabbrowser = aWindow.gBrowser;
    let tabs = tabbrowser.tabs;
    /** @type {WindowStateData} */
    let winData = this.#windows[this.#windowIds.get(aWindow)];
    let tabsData = (winData.tabs = []);

    // update the internal state data for this window
    for (let tab of tabs) {
      if (tab == aWindow.FirefoxViewHandler.tab) {
        continue;
      }
      let tabData = lazy.TabState.collect(tab, TAB_CUSTOM_VALUES.get(tab));
      tabMap.set(tab, tabData);
      tabsData.push(tabData);
    }

    // update tab group state for this window
    winData.groups = [];
    for (let tabGroup of aWindow.gBrowser.tabGroups) {
      let tabGroupData = lazy.TabGroupState.collect(tabGroup);
      winData.groups.push(tabGroupData);
    }
    winData.splitViews = [];
    for (let splitView of aWindow.gBrowser.splitViews) {
      let splitViewData = splitView.state;
      winData.splitViews.push(splitViewData);
    }
    let selectedIndex = tabbrowser.tabbox.selectedIndex + 1;
    // We don't store the Firefox View tab in Session Store, so if it was the last selected "tab" when
    // a window is closed, point to the first item in the tab strip instead (it will never be the Firefox View tab,
    // since it's only inserted into the tab strip after it's selected).
    if (aWindow.FirefoxViewHandler.tab?.selected) {
      selectedIndex = 1;
      winData.title = tabbrowser.tabs[0].label;
    }
    winData.selected = selectedIndex;

    this.#updateWindowFeatures(aWindow);

    // Make sure we keep the last session's window ID around for cases like entering
    // or leaving PB mode.
    if (this.#lastSessionWindowIds.get(aWindow)) {
      this.#windows[this.#windowIds.get(aWindow)].__lastSessionWindowID =
        this.#lastSessionWindowIds.get(aWindow);
    }

    DirtyWindows.remove(aWindow);
    return tabMap;
  }

  /* ........ Restoring Functionality .............. */

  /**
   * Open windows with data
   *
   * @param {object} root
   *        Windows data
   * @returns {Promise<BrowserWindow[]>}
   *          Resolved when all windows have been opened
   */
  #openWindows(root) {
    let windowsOpened = [];
    for (let winData of root.windows) {
      if (!winData || !winData.tabs || !winData.tabs[0]) {
        this.#log.debug(`_openWindows, skipping window with no tabs data`);
        this.#restoreCount--;
        this.#restoreTotalCount--;
        continue;
      }
      windowsOpened.push(this.#openWindowWithState({ windows: [winData] }));
    }
    let windowOpenedPromises = [];
    for (const openedWindow of windowsOpened) {
      let deferred = WINDOW_SHOWING_PROMISES.get(openedWindow);
      windowOpenedPromises.push(deferred.promise);
    }
    return Promise.all(windowOpenedPromises);
  }

  /**
   * Reset closedId's from previous sessions to ensure these IDs are unique
   *
   * @param {ClosedTabStateData[]} tabData
   *        an array of data to be restored
   * @param {WindowID|number} windowId
   *        The SessionStore id for the window these tabs should be associated
   *        with, or the `closedId` of the closed window they belong to
   * @returns {ClosedTabStateData[]}
   *          The updated tabData array
   */
  #resetClosedTabIds(tabData, windowId) {
    for (let entry of tabData) {
      entry.closedId = this.#nextClosedId++;
      entry.sourceWindowId = windowId;
    }
    return tabData;
  }

  #initSplitViewIds(state) {
    if (this.#maxSplitViewId > 0) {
      this.#log.error(
        `In _initSplitViewIds, _maxSplitViewId already has a value: ${this.#maxSplitViewId}`
      );
    }
    // The state object may have nested states in it for a deferred session state,
    // or the last session state. See `getCurrentState` for details
    for (let session of [
      state.deferredInitialState,
      state.lastSessionState,
      state,
    ]) {
      if (!session) {
        continue;
      }
      this.#migrateSplitViewIds(session);
      this.#maxSplitViewId = Math.max(
        this.#maxSplitViewId,
        session.maxSplitViewId
      );
    }
  }

  /**
   * Establish a maxSplitViewId and migrate invalid splitViewIds to new integer-based IDs.
   * We ensure all tabs in a splitview remain associated with an integer ID.
   *
   * @param {object} state
   *        A session state.
   */
  #migrateSplitViewIds(state) {
    // we assume a state with the maxSplitViewId property doesn't need migrating
    if (typeof state.maxSplitViewId == "number") {
      return;
    }
    let oldToNewMap = new Map();
    let windowsData = [...state.windows];
    if (state._closedWindows?.length) {
      windowsData.push.apply(windowsData, state._closedWindows);
    }
    for (let winData of windowsData) {
      if (!winData || !winData.tabs?.length) {
        continue;
      }

      // Tabs in a splitview will share a splitViewId property.
      // Identify string/invalid IDs, map them to new integer IDs and ensure
      // both tabs get the new id.
      for (let tabData of winData.tabs) {
        let idType = typeof tabData.splitViewId;
        if (idType === "undefined") {
          continue;
        }
        if (idType === "number") {
          // This id is valid, so just update our counter so we don't assign new ids
          // that would conflict with this one.
          this.#maxSplitViewId = Math.max(
            this.#maxSplitViewId,
            tabData.splitViewId
          );
          continue;
        }
        if (!oldToNewMap.has(tabData.splitViewId)) {
          oldToNewMap.set(
            tabData.splitViewId,
            SessionStore.getNextSplitViewId()
          );
          this.#log.debug(
            `Migrating splitViewId: "${tabData.splitViewId}" -> ${oldToNewMap.get(tabData.splitViewId)}`
          );
        }
        tabData.splitViewId = oldToNewMap.get(tabData.splitViewId);
      }

      if (winData.splitViews) {
        for (let splitViewData of winData.splitViews) {
          if (oldToNewMap.has(splitViewData.id)) {
            splitViewData.id = oldToNewMap.get(splitViewData.id);
          }
        }
      }
    }
    state.maxSplitViewId = this.#maxSplitViewId;
  }

  /**
   * restore features to a single window
   *
   * @param {BrowserWindow} aWindow
   *        Window reference to the window to use for restoration
   * @param {WindowStateData} winData
   *        JS object
   * @param {RestoreOptions} [aOptions]
   *        Options for the restoration
   */
  #restoreWindow(aWindow, winData, aOptions = {}) {
    let overwriteTabs = aOptions && aOptions.overwriteTabs;
    let firstWindow = aOptions && aOptions.firstWindow;

    this.#restoreSidebar(aWindow, winData.sidebar, winData.isPopup);

    // initialize window if necessary
    if (
      aWindow &&
      (!this.#windowIds.get(aWindow) ||
        !this.#windows[this.#windowIds.get(aWindow)])
    ) {
      this.#onLoad(aWindow);
    }

    let timerId = Glean.sessionRestore.restoreWindow.start();

    // We're not returning from this before we end up calling #restoreTabs
    // for this window, so make sure we send the SSWindowStateBusy event.
    this.#sendWindowRestoringNotification(aWindow);
    this.#setWindowStateBusy(aWindow);

    if (winData.workspaceID && lazy.gRestoreWindowsToVirtualDesktop) {
      this.#log.debug(`Moving window to workspace: ${winData.workspaceID}`);
      aWindow.moveToWorkspace(winData.workspaceID);
    }

    if (!winData.tabs) {
      winData.tabs = [];
      // don't restore a single blank tab when we've had an external
      // URL passed in for loading at startup (cf. bug 357419)
    } else if (
      firstWindow &&
      !overwriteTabs &&
      winData.tabs.length == 1 &&
      (!winData.tabs[0].entries || !winData.tabs[0].entries.length)
    ) {
      winData.tabs = [];
    }

    // See SessionStore.#restoreTabs for a description of what
    // selectTab represents.
    let selectTab = 0;
    if (overwriteTabs) {
      selectTab = Math.max(winData.selected || 1, 1);
      selectTab = Math.min(selectTab, winData.tabs.length);
    }

    let tabbrowser = aWindow.gBrowser;

    // disable smooth scrolling while adding, moving, removing and selecting tabs
    let arrowScrollbox = tabbrowser.tabContainer.arrowScrollbox;
    let smoothScroll = arrowScrollbox.smoothScroll;
    arrowScrollbox.smoothScroll = false;

    // We need to keep track of the initially open tabs so that they
    // can be moved to the end of the restored tabs.
    let initialTabs;
    if (!overwriteTabs && firstWindow) {
      initialTabs = Array.from(tabbrowser.tabs);
    }

    // Get rid of tabs that aren't needed anymore.
    if (overwriteTabs) {
      for (let i = tabbrowser.browsers.length - 1; i >= 0; i--) {
        if (!tabbrowser.tabs[i].selected) {
          tabbrowser.removeTab(tabbrowser.tabs[i]);
        }
      }
    }

    let restoreTabsLazily =
      this.#prefBranch.getBoolPref("sessionstore.restore_tabs_lazily") &&
      this.#restore_on_demand;

    this.#log.debug(
      `restoreWindow, will restore ${winData.tabs.length} tabs and ${
        winData.groups?.length ?? 0
      } tab groups and ${winData.splitViews?.length ?? 0} splitviews, restoreTabsLazily: ${restoreTabsLazily}`
    );
    if (winData.tabs.length) {
      var tabs = tabbrowser.createTabsForSessionRestore(
        restoreTabsLazily,
        selectTab,
        winData.tabs,
        winData.groups ?? [],
        winData.splitViews ?? []
      );
      this.#log.debug(
        `restoreWindow, createTabsForSessionRestore returned ${tabs.length} tabs`
      );
      // If restoring this window resulted in reopening any saved tab groups,
      // we no longer need to track those saved tab groups.
      const openTabGroupIdsInWindow = new Set(
        tabbrowser.tabGroups.map(group => group.id)
      );
      const savedGroupIds = new Set(this.#savedGroups.map(group => group.id));
      const savedGroupsToRemove = savedGroupIds.intersection(
        openTabGroupIdsInWindow
      );
      if (savedGroupsToRemove.size) {
        this.#log.warn(
          `restoreWindow, removing ${savedGroupsToRemove.size} saved groups that are open in this window: [${[...savedGroupsToRemove].join(", ")}]`
        );
      }
      this.#savedGroups = this.#savedGroups.filter(
        savedTabGroup => !savedGroupsToRemove.has(savedTabGroup.id)
      );
    }

    // Move the originally open tabs to the end.
    if (initialTabs) {
      let endPosition = tabbrowser.tabs.length - 1;
      for (let i = 0; i < initialTabs.length; i++) {
        tabbrowser.unpinTab(initialTabs[i]);
        tabbrowser.moveTabTo(initialTabs[i], {
          tabIndex: endPosition,
          forceUngrouped: true,
        });
      }
    }

    // We want to correlate the window with data from the last session, so
    // assign another id if we have one. Otherwise clear so we don't do
    // anything with it.
    this.#lastSessionWindowIds.delete(aWindow);
    if (winData.__lastSessionWindowID) {
      this.#lastSessionWindowIds.set(aWindow, winData.__lastSessionWindowID);
    }

    if (overwriteTabs) {
      delete this.#windows[this.#windowIds.get(aWindow)].extData;
    }

    // Restore cookies from legacy sessions, i.e. before bug 912717.
    lazy.SessionCookies.restore(winData.cookies || []);

    if (winData.extData) {
      if (!this.#windows[this.#windowIds.get(aWindow)].extData) {
        this.#windows[this.#windowIds.get(aWindow)].extData = {};
      }
      for (var key in winData.extData) {
        this.#windows[this.#windowIds.get(aWindow)].extData[key] =
          winData.extData[key];
      }
    }

    let newClosedTabsData;
    if (winData._closedTabs) {
      newClosedTabsData = winData._closedTabs;
      this.#resetClosedTabIds(newClosedTabsData, this.#windowIds.get(aWindow));
    } else {
      newClosedTabsData = [];
    }

    let newLastClosedTabGroupCount = winData._lastClosedTabGroupCount || -1;

    if (overwriteTabs || firstWindow) {
      // Overwrite existing closed tabs data when overwriteTabs=true
      // or we're the first window to be restored.
      this.#windows[this.#windowIds.get(aWindow)]._closedTabs =
        newClosedTabsData;
    } else if (this.#max_tabs_undo > 0) {
      // We preserve tabs between sessions so we just want to filter out any previously open tabs that
      // were added to the _closedTabs list prior to restoreLastSession
      if (PERSIST_SESSIONS) {
        newClosedTabsData = this.#windows[
          this.#windowIds.get(aWindow)
        ]._closedTabs.filter(tab => !tab.removeAfterRestore);
      } else {
        newClosedTabsData = newClosedTabsData.concat(
          this.#windows[this.#windowIds.get(aWindow)]._closedTabs
        );
      }

      // ... and make sure that we don't exceed the max number of closed tabs
      // we can restore.
      this.#windows[this.#windowIds.get(aWindow)]._closedTabs =
        newClosedTabsData.slice(0, this.#max_tabs_undo);
    }
    // Because newClosedTabsData are put in first, we need to
    // copy also the _lastClosedTabGroupCount.
    this.#windows[this.#windowIds.get(aWindow)]._lastClosedTabGroupCount =
      newLastClosedTabGroupCount;

    // Copy over closed tab groups from the previous session,
    // and reset closed tab ids for tabs within each group.
    let newClosedTabGroupsData = winData.closedGroups || [];
    newClosedTabGroupsData.forEach(group => {
      this.#resetClosedTabIds(group.tabs, this.#windowIds.get(aWindow));
    });
    this.#windows[this.#windowIds.get(aWindow)].closedGroups =
      newClosedTabGroupsData;
    this.#windows[this.#windowIds.get(aWindow)].lastClosedTabGroupId =
      winData.lastClosedTabGroupId || null;

    if (!this.#isWindowLoaded(aWindow)) {
      // from now on, the data will come from the actual window
      delete this.#statesToRestore[WINDOW_RESTORE_IDS.get(aWindow)];
      WINDOW_RESTORE_IDS.delete(aWindow);
      delete this.#windows[this.#windowIds.get(aWindow)]._restoring;
    }

    // Restore tabs, if any.
    if (winData.tabs.length) {
      this.#restoreTabs(aWindow, tabs, winData.tabs, selectTab);
    }

    // set smoothScroll back to the original value
    arrowScrollbox.smoothScroll = smoothScroll;

    Glean.sessionRestore.restoreWindow.stopAndAccumulate(timerId);
  }

  /**
   * Prepare connection to host beforehand.
   *
   * @param {MozTabbrowserTab} tab
   *        Tab we are loading from.
   * @param {string} url
   *        URL of a host.
   * @returns {boolean}
   *          Whether a connection has been made
   */
  #prepareConnectionToHost(tab, url) {
    if (url && !url.startsWith("about:")) {
      let browsingContext = tab.linkedBrowser.browsingContext;
      let callbacks = /** @type {nsIInterfaceRequestor} */ ({
        QueryInterface: ChromeUtils.generateQI(["nsIInterfaceRequestor"]),
        getInterface(iid) {
          if (iid.equals(Ci.nsILoadContext)) {
            // return the cached context
            return browsingContext;
          }
          throw Components.Exception("", Cr.NS_ERROR_NO_INTERFACE);
        },
      });
      try {
        let uri = Services.io.newURI(url);
        let isPrivate = PrivateBrowsingUtils.isBrowserPrivate(
          tab.linkedBrowser
        );
        Services.io.speculativeConnectWithOriginAttributes(
          uri,
          {
            userContextId: tab.userContextId,
            privateBrowsingId: isPrivate ? 1 : 0,
            // Necko doesn't add the partitionKey when given origin attributes.
            partitionKey: ChromeUtils.getPartitionKeyFromURL(url, "", false),
          },
          callbacks,
          false
        );
        return true;
      } catch (error) {
        // Can't setup speculative connection for this url.
        return false;
      }
    }
    return false;
  }

  /**
   * Make a connection to a host when users hover mouse on a tab.
   * This will also set a flag in the tab to prevent us from speculatively
   * connecting a second time.
   *
   * @param {MozTabbrowserTab} tab
   *        a tab to speculatively connect on mouse hover.
   */
  speculativeConnectOnTabHover(tab) {
    let tabState = TAB_LAZY_STATES.get(tab);
    if (tabState && !tabState.connectionPrepared) {
      let url = this.getLazyTabValue(tab, "url");
      let prepared = this.#prepareConnectionToHost(tab, url);
      // This is used to test if a connection has been made beforehand.
      if (gDebuggingEnabled) {
        Object.assign(tab, {
          __test_connection_prepared: prepared,
          __test_connection_url: url,
        });
      }
      // A flag indicate that we've prepared a connection for this tab and
      // if is called again, we shouldn't prepare another connection.
      tabState.connectionPrepared = true;
    }
  }

  /**
   * This function will restore window features and then restore window data.
   *
   * @param {BrowserWindow[]} windows
   *        ordered array of windows to restore
   */
  #restoreWindowsFeaturesAndTabs(windows) {
    // First, we restore window features, so that when users start interacting
    // with a window, we don't steal the window focus.
    let resizePromises = [];
    for (let window of windows) {
      let state = this.#statesToRestore[WINDOW_RESTORE_IDS.get(window)];
      // Wait for these promises after we've restored data into them below.
      resizePromises.push(
        this.#restoreWindowFeatures(window, state.windows[0], state.options)
      );
    }

    // Then we restore data into windows.
    for (let window of windows) {
      let state = this.#statesToRestore[WINDOW_RESTORE_IDS.get(window)];
      this.#restoreWindow(
        window,
        state.windows[0],
        state.options || { overwriteTabs: true }
      );
      WINDOW_RESTORE_ZINDICES.delete(window);
    }
    for (let resizePromise of resizePromises) {
      resizePromise.then(resizedWindow => {
        this.#setWindowStateReady(resizedWindow);

        this.#sendWindowRestoredNotification(resizedWindow);

        Services.obs.notifyObservers(
          resizedWindow,
          NOTIFY_SINGLE_WINDOW_RESTORED
        );

        this.#sendRestoreCompletedNotifications();
      });
    }
  }

  /**
   * This function will restore window in reversed z-index, so that users will
   * be presented with most recently used window first.
   *
   * @param {BrowserWindow[]} windows
   *        unordered array of windows to restore
   */
  #restoreWindowsInReversedZOrder(windows) {
    windows.sort(
      (a, b) =>
        (WINDOW_RESTORE_ZINDICES.get(a) || 0) -
        (WINDOW_RESTORE_ZINDICES.get(b) || 0)
    );

    this.#windowToFocus = windows[0];
    this.#restoreWindowsFeaturesAndTabs(windows);
  }

  /**
   * Restore multiple windows using the provided state.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference to the first window to use for restoration.
   *        Additionally required windows will be opened.
   * @param {object|string} aState
   *        JS object or JSON string
   * @param {RestoreOptions} [aOptions]
   *        Options for the restoration
   */
  #restoreWindows(aWindow, aState, aOptions = {}) {
    // initialize window if necessary
    if (
      aWindow &&
      (!this.#windowIds.get(aWindow) ||
        !this.#windows[this.#windowIds.get(aWindow)])
    ) {
      this.#onLoad(aWindow);
    }

    let root;
    try {
      root = typeof aState == "string" ? JSON.parse(aState) : aState;
    } catch (ex) {
      // invalid state object - don't restore anything
      this.#log.debug(`restoreWindows failed to parse ${typeof aState} state`);
      this.#log.error(ex);
      this.#sendRestoreCompletedNotifications();
      return;
    }
    lazy.TabState.upgradeLegacyUrlbarOverrideInSession(root);

    // Restore closed windows if any.
    if (root._closedWindows) {
      this.#closedWindows = root._closedWindows;
      // reset window closedIds and any references to them from closed tabs
      for (let closedWindow of this.#closedWindows) {
        closedWindow.closedId = this.#nextClosedId++;
        if (closedWindow._closedTabs?.length) {
          this.#resetClosedTabIds(
            closedWindow._closedTabs,
            closedWindow.closedId
          );
        }
      }
      this.#log.debug(`Restored ${this.#closedWindows.length} closed windows`);
      this.#closedObjectsChanged = true;
    }

    this.#log.debug(
      `restoreWindows will restore ${root.windows?.length} windows`
    );
    // We're done here if there are no windows.
    if (!root.windows || !root.windows.length) {
      this.#recordSessionOutcome("no_windows");
      this.#sendRestoreCompletedNotifications();
      return;
    }

    let firstWindowData = root.windows.splice(0, 1);
    let firstWindowState = firstWindowData[0];
    if (!this.#canRestoreIntoExistingWindow(aWindow, firstWindowState)) {
      try {
        let existingState = this.#getWindowStateData(aWindow);
        let existingFeatures = this.#getImmutableWindowFeatures(existingState);
        let requestedFeatures =
          this.#getImmutableWindowFeatures(firstWindowState);
        this.#log.warn(
          "SessionStore.#restoreWindows: existing window's features don't " +
            "match the state being restored into it; a window's chrome " +
            "can't change after creation, so this state can't be fully applied"
        );
        Glean.sessionRestore.windowFeaturesMismatchIgnored.record({
          entry_point: aOptions.restoreSource ?? "unknown",
          existing_features: Array.from(existingFeatures).join(","),
          requested_features: Array.from(requestedFeatures).join(","),
        });
      } catch (ex) {
        // Suppress errors if `aWindow` is undefined or not tracked.
        this.#log.warn(
          "SessionStore.#restoreWindows: failed to compare" +
            "mismatched window features: " +
            ex.message
        );
      }
    }
    // Store the restore state and restore option of the current window,
    // so that the window can be restored in reversed z-order.
    this.#updateWindowRestoreState(aWindow, {
      windows: firstWindowData,
      options: aOptions,
    });

    // Begin the restoration: First open all windows in creation order. After all
    // windows have opened, we restore states to windows in reversed z-order.
    this.#openWindows(root).then(windows => {
      // We want to add current window to opened window, so that this window will be
      // restored in reversed z-order. (We add the window to first position, in case
      // no z-indices are found, that window will be restored first.)
      windows.unshift(aWindow);

      this.#restoreWindowsInReversedZOrder(windows);
    });

    lazy.DevToolsShim.restoreDevToolsSession(aState);
  }

  /**
   * Manage history restoration for a window
   *
   * @param {BrowserWindow} aWindow
   *        Window to restore the tabs into
   * @param {MozTabbrowserTab[]} aTabs
   *        Array of tab references
   * @param {TabStateData[]} aTabData
   *        Array of tab data
   * @param {number} aSelectTab
   *        Index of the tab to select. This is a 1-based index where "1"
   *        indicates the first tab should be selected, and "0" indicates that
   *        the currently selected tab will not be changed.
   */
  #restoreTabs(aWindow, aTabs, aTabData, aSelectTab) {
    var tabbrowser = aWindow.gBrowser;

    let numTabsToRestore = aTabs.length;
    let numTabsInWindow = tabbrowser.tabs.length;
    let tabsDataArray = this.#windows[this.#windowIds.get(aWindow)].tabs;

    // Update the window state in case we shut down without being notified.
    // Individual tab states will be taken care of by #restoreTab() below.
    if (numTabsInWindow == numTabsToRestore) {
      // Remove all previous tab data.
      tabsDataArray.length = 0;
    } else {
      // Remove all previous tab data except tabs that should not be overriden.
      tabsDataArray.splice(numTabsInWindow - numTabsToRestore);
    }

    // Remove items from aTabData if there is no corresponding tab:
    if (numTabsInWindow < tabsDataArray.length) {
      tabsDataArray.length = numTabsInWindow;
    }

    // Ensure the tab data array has items for each of the tabs
    this.#ensureNoNullsInTabDataList(
      tabbrowser.tabs,
      tabsDataArray,
      numTabsInWindow - 1
    );

    if (aSelectTab > 0 && aSelectTab <= aTabs.length) {
      // Update the window state in case we shut down without being notified.
      this.#windows[this.#windowIds.get(aWindow)].selected = aSelectTab;
    }

    // If we restore the selected tab, make sure it goes first.
    let selectedIndex = aTabs.indexOf(tabbrowser.selectedTab);
    if (selectedIndex > -1) {
      try {
        this.#restoreTab(tabbrowser.selectedTab, aTabData[selectedIndex]);
      } catch (ex) {
        this.#log.error(ex);
      }
    }

    // Restore all tabs.
    for (let t = 0; t < aTabs.length; t++) {
      if (t != selectedIndex) {
        try {
          this.#restoreTab(aTabs[t], aTabData[t]);
        } catch (ex) {
          this.#log.error(ex);
        }
      }
    }
  }

  // In case we didn't collect/receive data for any tabs yet we'll have to
  // fill the array with at least empty tabData objects until |index| or
  // we'll end up with |null| entries.
  #ensureNoNullsInTabDataList(tabElements, tabDataList, changedTabPos) {
    let initialDataListLength = tabDataList.length;
    if (changedTabPos < initialDataListLength) {
      return;
    }
    // Add items to the end.
    while (tabDataList.length < changedTabPos) {
      let existingTabEl = tabElements[tabDataList.length];
      tabDataList.push({
        entries: [],
        lastAccessed: existingTabEl.lastAccessed,
      });
    }
    // Ensure the pre-existing items are non-null.
    for (let i = 0; i < initialDataListLength; i++) {
      if (!tabDataList[i]) {
        let existingTabEl = tabElements[i];
        tabDataList[i] = {
          entries: [],
          lastAccessed: existingTabEl.lastAccessed,
        };
      }
    }
  }

  // Restores the given tab state for a given tab.
  #restoreTab(tab, tabData, options = {}) {
    let browser = tab.linkedBrowser;

    if (TAB_STATE_FOR_BROWSER.has(browser)) {
      this.#log.warn("Must reset tab before calling restoreTab.");
      return;
    }

    let loadArguments = options.loadArguments;
    let window = tab.documentGlobal;
    let tabbrowser = window.gBrowser;
    let forceOnDemand = options.forceOnDemand;

    let willRestoreImmediately =
      options.restoreImmediately ||
      tabbrowser.selectedBrowser == browser ||
      (tab.splitview && tab.splitview == tabbrowser.selectedTab.splitview);
    let isBrowserInserted = browser.isConnected;

    // Every tab the tabbrowser inserts gets a position from
    // #updateTabsAfterInsert(). Check for one before the window is marked busy,
    // so that a tab that cannot be restored leaves that state untouched.
    if (tab.index === undefined) {
      throw new Error(
        "Shouldn't be trying to restore a tab that has no position"
      );
    }

    // Increase the busy state counter before modifying the tab.
    this.#setWindowStateBusy(window);

    // It's important to set the window state to dirty so that
    // we collect their data for the first time when saving state.
    DirtyWindows.add(window);

    // Update the tab state in case we shut down without being notified.
    this.#windows[this.#windowIds.get(window)].tabs[tab.index] = tabData;

    // Prepare the tab so that it can be properly restored.  We'll also attach
    // a copy of the tab's data in case we close it before it's been restored.
    // Anything that dispatches an event to external consumers must happen at
    // the end of this method, to make sure that the tab/browser object is in a
    // reliable and consistent state.

    if (tabData.lastAccessed) {
      tab.updateLastAccessed(tabData.lastAccessed);
    }

    if (!tabData.entries) {
      tabData.entries = [];
    }
    if (tabData.extData) {
      TAB_CUSTOM_VALUES.set(tab, Cu.cloneInto(tabData.extData, {}));
    } else {
      TAB_CUSTOM_VALUES.delete(tab);
    }

    // Tab is now open.
    delete tabData.closedAt;

    // Ensure the index is in bounds.
    let activeIndex = this.historyIndex(tabData);
    activeIndex = Math.min(activeIndex, tabData.entries.length - 1);
    activeIndex = Math.max(activeIndex, 0);

    // Save the index in case we updated it above.
    tabData.index = activeIndex + 1;

    tab.setAttribute("pending", "true");

    // If we're restoring this tab, it certainly shouldn't be in
    // the ignored set anymore.
    this.#crashedBrowsers.delete(browser.permanentKey);

    // If we're in the midst of performing a process flip, then we must
    // have initiated a navigation. This means that these urlbarOverride*
    // values are now out of date.
    if (
      options.restoreContentReason ==
      RESTORE_TAB_CONTENT_REASON.NAVIGATE_AND_RESTORE
    ) {
      delete tabData.urlbarOverrideValue;
      delete tabData.urlbarOverrideLoadStarted;
    }

    // Update the persistent tab state cache with |tabData| information.
    lazy.TabStateCache.update(browser.permanentKey, {
      // NOTE: Copy the entries array shallowly, so as to not screw with the
      // original tabData's history when getting history updates.
      history: { entries: [...tabData.entries], index: tabData.index },
      scroll: tabData.scroll || null,
      storage: tabData.storage || null,
      formdata: tabData.formdata || null,
      disallow: tabData.disallow || null,
      userContextId: tabData.userContextId || 0,

      // This information is only needed until the tab has finished restoring.
      // When that's done it will be removed from the cache and we always
      // collect it in TabState._collectBaseTabData().
      image: tabData.image || "",
      searchMode: tabData.searchMode || null,
      urlbarOverrideValue: tabData.urlbarOverrideValue || "",
      urlbarOverrideLoadStarted: tabData.urlbarOverrideLoadStarted || null,
    });

    // Restore tab attributes.
    if ("attributes" in tabData) {
      lazy.TabAttributes.set(tab, tabData.attributes);
    }

    if (isBrowserInserted) {
      // Start a new epoch to discard all tab state updates relating to a
      // previous epoch. All async messages that are still on their way to chrome
      // will be ignored and don't override any tab data set when restoring.
      let epoch = this.#startNextEpoch(browser.permanentKey);

      // Ensure that the tab will get properly restored in the event the tab
      // crashes while restoring.  But don't set this on lazy browsers as
      // #restoreTab will get called again when the browser is instantiated.
      TAB_STATE_FOR_BROWSER.set(browser, TAB_STATE_NEEDS_RESTORE);

      this.#sendRestoreHistory(browser, {
        tabData,
        epoch,
        loadArguments,
      });

      // This could cause us to ignore MAX_CONCURRENT_TAB_RESTORES a bit, but
      // it ensures each window will have its selected tab loaded.
      if (willRestoreImmediately) {
        this.#restoreTabContent(tab, options);
      } else if (!forceOnDemand) {
        TabRestoreQueue.add(tab);
        // Check if a tab is in queue and will be restored
        // after the currently loading tabs. If so, prepare
        // a connection to host to speed up page loading.
        if (TabRestoreQueue.willRestoreSoon(tab)) {
          if (activeIndex in tabData.entries) {
            let url = tabData.entries[activeIndex].url;
            let prepared = this.#prepareConnectionToHost(tab, url);
            if (gDebuggingEnabled) {
              Object.assign(tab, {
                __test_connection_prepared: prepared,
                __test_connection_url: url,
              });
            }
          }
        }
        this.#restoreNextTab();
      }
    } else {
      // TAB_LAZY_STATES holds data for lazy-browser tabs to proxy for
      // data unobtainable from the unbound browser.  This only applies to lazy
      // browsers and will be removed once the browser is inserted in the document.
      // This must preceed `#updateTabLabelAndIcon` call for required data to be present.
      let url = "about:blank";
      let title = "";

      if (activeIndex in tabData.entries) {
        url = tabData.entries[activeIndex].url;
        title = tabData.entries[activeIndex].title || url;
      }
      TAB_LAZY_STATES.set(tab, {
        url,
        title,
        urlbarOverrideValue: tabData.urlbarOverrideValue || "",
      });
    }

    // Most of tabData has been restored, now continue with restoring
    // attributes that may trigger external events.

    if (tabData.pinned) {
      tabbrowser.pinTab(tab);
    } else {
      tabbrowser.unpinTab(tab);
    }

    if (tabData.hidden) {
      tabbrowser.hideTab(tab);
    } else {
      tabbrowser.showTab(tab);
    }

    // Compare against browser.audioMuted even though the collected state comes
    // from tab.muted, because toggleMuteAudio picks its direction from
    // browser.audioMuted and would otherwise mute the wrong way.
    if (!!tabData.muted != browser.audioMuted) {
      tab.toggleMuteAudio(tabData.muteReason);
    }

    if (tab.hasAttribute("customizemode")) {
      window.gCustomizeMode.setTab(tab);
    }

    if (tabData.canonicalUrl) {
      tab.canonicalUrl = tabData.canonicalUrl;
    }

    // Update tab label and icon to show something
    // while we wait for the messages to be processed.
    this.#updateTabLabelAndIcon(tab, tabData);

    // Decrease the busy state counter after we're done.
    this.#setWindowStateReady(window);
  }

  /**
   * Kicks off restoring the given tab.
   *
   * @param {MozTabbrowserTab} aTab
   *        the tab to restore
   * @param {object} [aOptions]
   *        optional arguments used when performing process switch during load
   */
  #restoreTabContent(aTab, aOptions = {}) {
    let loadArguments = aOptions.loadArguments;
    if (aTab.hasAttribute("customizemode") && !loadArguments) {
      return;
    }

    let browser = aTab.linkedBrowser;
    let window = aTab.documentGlobal;
    let tabData = lazy.TabState.clone(aTab, TAB_CUSTOM_VALUES.get(aTab));
    let activeIndex = tabData.index - 1;
    let activePageData = tabData.entries[activeIndex] || null;
    let uri = activePageData ? activePageData.url || null : null;

    this.#markTabAsRestoring(aTab);

    this.#sendRestoreTabContent(browser, {
      loadArguments,
      reason:
        aOptions.restoreContentReason || RESTORE_TAB_CONTENT_REASON.SET_STATE,
    });

    // Focus the tab's content area, unless the restore is for a new tab URL.
    if (aTab.selected && !window.isBlankPageURL(uri)) {
      browser.focus();
    }
  }

  /**
   * Marks a given pending tab as restoring.
   *
   * @param {MozTabbrowserTab} aTab
   *        the pending tab to mark as restoring
   */
  #markTabAsRestoring(aTab) {
    let browser = aTab.linkedBrowser;
    if (TAB_STATE_FOR_BROWSER.get(browser) != TAB_STATE_NEEDS_RESTORE) {
      throw new Error("Given tab is not pending.");
    }

    // Make sure that this tab is removed from the priority queue.
    TabRestoreQueue.remove(aTab);

    // Increase our internal count.
    this.#tabsRestoringCount++;

    // Set this tab's state to restoring
    TAB_STATE_FOR_BROWSER.set(browser, TAB_STATE_RESTORING);
    aTab.removeAttribute("pending");
    aTab.removeAttribute("discarded");
    aTab.removeAttribute("discarded-skip-on-close");
  }

  /**
   * This _attempts_ to restore the next available tab. If the restore fails,
   * then we will attempt the next one.
   * There are conditions where this won't do anything:
   *   if we're in the process of quitting
   *   if there are no tabs to restore
   *   if we have already reached the limit for number of tabs to restore
   */
  #restoreNextTab() {
    // If we call in here while quitting, we don't actually want to do anything
    if (lazy.RunState.isQuitting) {
      return;
    }

    // Don't exceed the maximum number of concurrent tab restores.
    if (this.#tabsRestoringCount >= MAX_CONCURRENT_TAB_RESTORES) {
      return;
    }

    let tab = TabRestoreQueue.shift();
    if (tab) {
      this.#restoreTabContent(tab);
    }
  }

  /**
   * Restore visibility and dimension features to a window
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {WindowStateData} aWinData
   *        Object containing session data for the window
   * @param {RestoreOptions} [aOptions]
   *        Options for the restoration
   */
  #restoreWindowFeatures(aWindow, aWinData, aOptions = {}) {
    // A restored window keeps its saved type: Classic stays Classic and Smart
    // stays Smart, for both automatic (startup.page=3 / crash) and manual
    // "Restore previous session" restores.
    // The only exception is the new startup window when Smart Window is the user's
    // default and we are NOT auto-restoring a session.
    // aOptions.firstWindow is set only for the initial startup window (manual
    // restores don't set it), and willRestore() is true only for automatic
    // restore / crash recovery — so this forces Smart for a genuinely new
    // default startup window, never for a window restored from a saved session.
    const isNewDefaultStartupWindow =
      aOptions.firstWindow &&
      !lazy.SessionStartup.willRestore() &&
      lazy.AIWindow.shouldOpenAsSmartWindow();
    const shouldBeAIWindow =
      isNewDefaultStartupWindow ||
      (!!aWinData.isAIWindow && lazy.AIWindow.isAIWindowEnabled());

    const trigger = aOptions.trigger ?? "open_browser";

    if (lazy.AIWindow.isAIWindowActive(aWindow) !== shouldBeAIWindow) {
      lazy.AIWindow.toggleAIWindow(aWindow, shouldBeAIWindow, trigger);
    } else if (shouldBeAIWindow) {
      lazy.AIWindow.recordOpenWindowTelemetry(trigger);
    }

    let promiseParts = Promise.withResolvers();
    const wasMinimized = aWindow.windowState == aWindow.STATE_MINIMIZED;
    aWindow.setTimeout(() => {
      // A minimization that happened while this callback was pending is
      // newer than the saved window state. In particular, this avoids
      // undoing a user-initiated "show desktop" operation.
      const minimizedWhilePending =
        !wasMinimized && aWindow.windowState == aWindow.STATE_MINIMIZED;
      if (minimizedWhilePending) {
        promiseParts.resolve(aWindow);
        return;
      }

      this.#restoreDimensions(
        aWindow,
        +(aWinData.width || 0),
        +(aWinData.height || 0),
        "screenX" in aWinData ? +aWinData.screenX : NaN,
        "screenY" in aWinData ? +aWinData.screenY : NaN,
        aWinData.sizemode,
        aWinData.sizemodeBeforeMinimized
      );
      promiseParts.resolve(aWindow);
    }, 0);
    return promiseParts.promise;
  }

  /**
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {object} aSidebar
   *        Object containing command (sidebarcommand/category) and styles
   * @param {boolean} isPopup
   *        Whether the window is a popup, in which case the sidebar is not
   *        restored
   */
  #restoreSidebar(aWindow, aSidebar, isPopup) {
    if (!aSidebar || isPopup) {
      return;
    }
    aWindow.SidebarController.markSessionRestoreStateReceived();
    aWindow.SidebarController.updateUIState(aSidebar);
  }

  /**
   * Restore a window's dimensions
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {number} aWidth
   *        Window width in desktop pixels
   * @param {number} aHeight
   *        Window height in desktop pixels
   * @param {number} aLeft
   *        Window left in desktop pixels
   * @param {number} aTop
   *        Window top in desktop pixels
   * @param {WindowStateData["sizemode"]} aSizeMode
   *        Window size mode (eg: maximized)
   * @param {WindowStateData["sizemodeBeforeMinimized"]} aSizeModeBeforeMinimized
   *        Window size mode before window got minimized (eg: maximized)
   */
  #restoreDimensions(
    aWindow,
    aWidth,
    aHeight,
    aLeft,
    aTop,
    aSizeMode,
    aSizeModeBeforeMinimized
  ) {
    var win = aWindow;
    let win_ = aName => this.#getWindowDimension(win, aName);

    const dwu = win.windowUtils;
    // find available space on the screen where this window is being placed
    let screen = lazy.gScreenManager.screenForRect(
      aLeft,
      aTop,
      aWidth,
      aHeight
    );
    if (screen) {
      let left = {},
        top = {},
        width = {},
        height = {};
      screen.GetAvailRectDisplayPix(left, top, width, height);

      // We store aLeft / aTop (screenX/Y) in desktop pixels, see
      // #getWindowDimension.
      let screenLeft = left.value;
      let screenTop = top.value;
      let screenWidth = width.value;
      let screenHeight = height.value;

      let screenBottom = screenTop + screenHeight;
      let screenRight = screenLeft + screenWidth;

      // NOTE: contentsScaleFactor is the desktopToDeviceScale of the screen.
      // Naming could be more consistent here.
      let cssToDesktopScale =
        screen.defaultCSSScaleFactor / screen.contentsScaleFactor;

      let winSlopX = win.screenEdgeSlopX * cssToDesktopScale;
      let winSlopY = win.screenEdgeSlopY * cssToDesktopScale;

      let minSlop = MIN_SCREEN_EDGE_SLOP * cssToDesktopScale;
      let slopX = Math.max(minSlop, winSlopX);
      let slopY = Math.max(minSlop, winSlopY);

      // Pull the window within the screen's bounds (allowing a little slop
      // for windows that may be deliberately placed with their border off-screen
      // as when Win10 "snaps" a window to the left/right edge -- bug 1276516).
      // First, ensure the left edge is large enough...
      if (aLeft < screenLeft - slopX) {
        aLeft = screenLeft - winSlopX;
      }
      // Then check the resulting right edge, and reduce it if necessary.
      let right = aLeft + aWidth * cssToDesktopScale;
      if (right > screenRight + slopX) {
        right = screenRight + winSlopX;
        // See if we can move the left edge leftwards to maintain width.
        if (aLeft > screenLeft) {
          aLeft = Math.max(
            right - aWidth * cssToDesktopScale,
            screenLeft - winSlopX
          );
        }
      }
      // Finally, update aWidth to account for the adjusted left and right
      // edges, and convert it back to CSS pixels on the target screen.
      aWidth = (right - aLeft) / cssToDesktopScale;

      // And do the same in the vertical dimension.
      if (aTop < screenTop - slopY) {
        aTop = screenTop - winSlopY;
      }
      let bottom = aTop + aHeight * cssToDesktopScale;
      if (bottom > screenBottom + slopY) {
        bottom = screenBottom + winSlopY;
        if (aTop > screenTop) {
          aTop = Math.max(
            bottom - aHeight * cssToDesktopScale,
            screenTop - winSlopY
          );
        }
      }
      aHeight = (bottom - aTop) / cssToDesktopScale;
    }

    // Suppress animations.
    dwu.suppressAnimation(true);

    // We want to make sure users will get their animations back in case an exception is thrown.
    try {
      // only modify those aspects which aren't correct yet
      if (
        !isNaN(aLeft) &&
        !isNaN(aTop) &&
        (aLeft != win_("screenX") || aTop != win_("screenY"))
      ) {
        // aLeft and aTop are in desktop pixels. Move the widget directly rather
        // than via window.moveTo(), which takes a WebIDL `long` count of CSS
        // pixels: that both quantizes the position to whole CSS pixels and
        // truncates rather than rounds, which for a window on a non-integrally
        // scaled monitor is enough to position it incorrectly (which may
        // break positioning constraints set by window managers).
        getBaseWindow(aWindow).setPositionDesktopPix(
          Math.round(aLeft),
          Math.round(aTop)
        );
      }
      if (
        aWidth &&
        aHeight &&
        (aWidth != win_("width") || aHeight != win_("height")) &&
        !ChromeUtils.shouldResistFingerprinting("RoundWindowSize", null)
      ) {
        // Don't resize the window if it's currently maximized and we would
        // maximize it again shortly after.
        if (aSizeMode != "maximized" || win_("sizemode") != "maximized") {
          aWindow.resizeTo(aWidth, aHeight);
        }
      }
      this.#windows[this.#windowIds.get(aWindow)].sizemodeBeforeMinimized =
        aSizeModeBeforeMinimized;
      if (
        aSizeMode &&
        win_("sizemode") != aSizeMode &&
        !ChromeUtils.shouldResistFingerprinting("RoundWindowSize", null)
      ) {
        switch (aSizeMode) {
          case "maximized":
            aWindow.maximize();
            break;
          case "minimized":
            if (aSizeModeBeforeMinimized == "maximized") {
              aWindow.maximize();
            }
            aWindow.minimize();
            break;
          case "normal":
            aWindow.restore();
            break;
        }
      }
      // since resizing/moving a window brings it to the foreground,
      // we might want to re-focus the last focused window
      if (this.#windowToFocus) {
        this.#windowToFocus.focus();
      }
    } finally {
      // Enable animations.
      dwu.suppressAnimation(false);
    }
  }

  /* ........ Disk Access .............. */

  /**
   * Save the current session state to disk, after a delay.
   *
   * @param {BrowserWindow} [aWindow]
   *        Will mark the given window as dirty so that we will recollect its
   *        data before we start writing.
   */
  #saveStateDelayed(aWindow = null) {
    if (aWindow) {
      DirtyWindows.add(aWindow);
    }

    lazy.SessionSaver.runDelayed();
  }

  /* ........ Auxiliary Functions .............. */

  /**
   * Remove a closed window from the list of closed windows and indicate that
   * the change should be notified.
   *
   * @param {number} index
   *        The index of the window in this.#closedWindows.
   * @returns {WindowStateData[]}
   *          The removed closed windows.
   */
  #removeClosedWindow(index) {
    // remove all of the closed tabs from the #lastClosedActions list
    // before removing the window from it
    for (let closedTab of this.#closedWindows[index]._closedTabs) {
      this.#removeClosedAction(this.LAST_ACTION_CLOSED_TAB, closedTab.closedId);
    }
    this.#removeClosedAction(
      this.LAST_ACTION_CLOSED_WINDOW,
      this.#closedWindows[index].closedId
    );
    let windows = this.#closedWindows.splice(index, 1);
    this.#closedObjectsChanged = true;
    return windows;
  }

  /**
   * Notifies observers that the list of closed tabs and/or windows has changed.
   * Waits a tick to allow SessionStorage a chance to register the change.
   */
  #notifyOfClosedObjectsChange() {
    if (!this.#closedObjectsChanged) {
      return;
    }
    this.#closedObjectsChanged = false;
    lazy.setTimeout(() => {
      Services.obs.notifyObservers(null, NOTIFY_CLOSED_OBJECTS_CHANGED);
    }, 0);
  }

  /**
   * Notifies observers that the list of saved tab groups has changed.
   * Waits a tick to allow SessionStorage a chance to register the change.
   */
  #notifyOfSavedTabGroupsChange() {
    lazy.setTimeout(() => {
      Services.obs.notifyObservers(null, NOTIFY_SAVED_TAB_GROUPS_CHANGED);
    }, 0);
  }

  /**
   * Update the session start time and send a telemetry measurement
   * for the number of days elapsed since the session was started.
   *
   * @param {object} state
   *        The session state.
   */
  #updateSessionStartTime(state) {
    // Attempt to load the session start time from the session state
    if (state.session && state.session.startTime) {
      this.#sessionStartTime = state.session.startTime;
    }
  }

  /**
   * Iterator that yields all currently opened browser windows.
   * (Might miss the most recent one.)
   * This list is in focus order, but may include minimized windows
   * before non-minimized windows.
   */
  #browserWindows = {
    *[Symbol.iterator]() {
      for (let window of lazy.BrowserWindowTracker.orderedWindows) {
        if (SessionStore.getWindowId(window) && !window.closed) {
          yield window;
        }
      }
    },
  };

  /**
   * Iterator that yields all currently opened browser windows,
   * with minimized windows last.
   * (Might miss the most recent window.)
   */
  #orderedBrowserWindows = {
    *[Symbol.iterator]() {
      let windows = lazy.BrowserWindowTracker.orderedWindows;
      windows.sort((a, b) => {
        if (
          a.windowState == a.STATE_MINIMIZED &&
          b.windowState != b.STATE_MINIMIZED
        ) {
          return 1;
        }
        if (
          a.windowState != a.STATE_MINIMIZED &&
          b.windowState == b.STATE_MINIMIZED
        ) {
          return -1;
        }
        return 0;
      });
      for (let window of windows) {
        if (SessionStore.getWindowId(window) && !window.closed) {
          yield window;
        }
      }
    },
  };

  /**
   * Returns most recent window
   *
   * @param {boolean} [isPrivate]
   *        Optional boolean to get only non-private or private windows
   *        When omitted, we'll return whatever the top-most window is regardless of privateness
   * @returns {BrowserWindow|undefined}
   */
  #getTopWindow(isPrivate) {
    const options = { allowPopups: true };
    if (typeof isPrivate !== "undefined") {
      options.private = isPrivate;
    }
    return /** @type {BrowserWindow} */ (
      lazy.BrowserWindowTracker.getTopWindow(options)
    );
  }

  /**
   * Calls #onClose for windows that are determined to be closed but aren't
   * destroyed yet, which would otherwise cause getBrowserState and
   * setBrowserState to treat them as open windows.
   */
  #handleClosedWindows() {
    let promises = [];
    for (let window of Services.wm.getEnumerator("navigator:browser")) {
      if (window.closed) {
        promises.push(this.#onClose(window));
      }
    }
    return Promise.all(promises);
  }

  /**
   * Store a restore state of a window to this.#statesToRestore. The window
   * will be given an id that can be used to get the restore state from
   * this.#statesToRestore.
   *
   * @param {BrowserWindow} window
   *        a reference to a window that has a state to restore
   * @param {object} state
   *        an object containing session data
   */
  #updateWindowRestoreState(window, state) {
    // Store z-index, so that windows can be restored in reversed z-order.
    if ("zIndex" in state.windows[0]) {
      WINDOW_RESTORE_ZINDICES.set(window, state.windows[0].zIndex);
    }
    do {
      var ID = "window" + Math.random();
    } while (ID in this.#statesToRestore);
    WINDOW_RESTORE_IDS.set(window, ID);
    this.#statesToRestore[ID] = state;
  }

  /**
   * open a new browser window for a given session state
   * called when restoring a multi-window session
   *
   * @param {object} aState
   *        Object containing session data
   * @returns {BrowserWindow}
   */
  #openWindowWithState(aState) {
    let args = Cc["@mozilla.org/array;1"].createInstance(Ci.nsIMutableArray);

    let features = ["chrome", "suppressanimation"];
    let winState = aState.windows[0];
    if (winState.chromeFlags) {
      let chromeFlags = winState.chromeFlags;
      const allFlags = Ci.nsIWebBrowserChrome.CHROME_ALL;
      const hasAll = (chromeFlags & allFlags) == allFlags;
      if (hasAll) {
        features.push("all");
      }
      for (let [flag, onValue, offValue] of CHROME_FLAGS_MAP) {
        if (hasAll && allFlags & flag) {
          continue;
        }
        let value = chromeFlags & flag ? onValue : offValue;
        if (value) {
          features.push(value);
        }
      }
    } else {
      // `chromeFlags` is not found despite its introduction in Firefox 99
      // in bug 1728800. This code should be a one-time fallback
      features.push("dialog=no");
      if (winState.isPopup) {
        features.push("resizable");
      } else {
        features.push("all");
      }
    }
    WINDOW_ATTRIBUTES.forEach(aFeature => {
      // Use !isNaN as an easy way to ignore sizemode and check for numbers
      if (aFeature in winState && !isNaN(winState[aFeature])) {
        features.push(aFeature + "=" + winState[aFeature]);
      }
    });

    // A window CANNOT be both a Private Window and an AI Window
    if (winState.isPrivate) {
      features.push("private");
    } else if (winState.isAIWindow) {
      let tab = winState.tabs[winState.selected - 1];
      let restoreSessionURL = "";
      if (tab.entries.length) {
        // tab.index is 1-based in the session store format (0/falsy means unset).
        let activeIndex = this.historyIndex(tab);
        restoreSessionURL = tab.entries[activeIndex].url;
      }
      args = lazy.AIWindow.handleAIWindowOptions({
        openerWindow: null,
        args,
        aiWindow: winState.isAIWindow,
        restoreSessionURL,
      });
    }

    if (!args.length) {
      // Argument 0 for opening a window is the URL to open.
      // This can be a falsy value since SessionStore will restore specific
      // tabs and URLs after the window is open.
      args.appendElement(null);
    }

    // Argument 1 for opening a window is extra options.
    let extraOptions;
    try {
      extraOptions = args.queryElementAt(1, Ci.nsIWritablePropertyBag2);
    } catch (e) {
      extraOptions = Cc["@mozilla.org/hash-property-bag;1"].createInstance(
        Ci.nsIWritablePropertyBag2
      );
      args.appendElement(extraOptions);
    }

    if (winState.args?.[ARG_WEB_EXTENSION_POPUP_WINDOW]) {
      extraOptions.setPropertyAsBool(ARG_WEB_EXTENSION_POPUP_WINDOW, true);
    }
    if (winState.args?.[ARG_CHROMELESS_WINDOW]) {
      extraOptions.setPropertyAsBool(ARG_CHROMELESS_WINDOW, true);
    }

    this.#log.debug(
      `Opening window:${winState.closedId} with features: ${features.join(
        ","
      )}, extraOptions: ${JSON.stringify(this.#serializePropertyBag(extraOptions))}.`
    );
    let window = /** @type {BrowserWindow} */ (
      Services.ww.openWindow(
        null,
        AppConstants.BROWSER_CHROME_URL,
        "_blank",
        features.join(","),
        args
      )
    );

    this.#updateWindowRestoreState(window, aState);
    WINDOW_SHOWING_PROMISES.set(window, Promise.withResolvers());

    return window;
  }

  /**
   * Serialize a property bag to a plain object so that it can be output
   * for debugging purposes.
   *
   * @param {nsIPropertyBag} bag
   * @returns {Record<string, any>}
   */
  #serializePropertyBag(bag) {
    const obj = {};
    for (const { name, value } of bag.enumerator) {
      obj[name] = value;
    }
    return obj;
  }

  /**
   * whether the user wants to load any other page at startup
   * (except the homepage) - needed for determining whether to overwrite the current tabs
   * C.f.: nsBrowserContentHandler's defaultArgs implementation.
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {object} aState
   *        Object containing session data
   * @returns {boolean}
   *          Whether the command line holds no page to load
   */
  #isCmdLineEmpty(aWindow, aState) {
    var pinnedOnly =
      aState.windows &&
      aState.windows.every(win => win.tabs.every(tab => tab.pinned));

    let hasFirstArgument = aWindow.arguments && aWindow.arguments[0];
    if (!pinnedOnly) {
      let defaultArgs = Cc["@mozilla.org/browser/clh;1"].getService(
        Ci.nsIBrowserHandler
      ).defaultArgs;
      if (
        aWindow.arguments &&
        aWindow.arguments[0] &&
        aWindow.arguments[0] == defaultArgs
      ) {
        hasFirstArgument = false;
      }
    }

    return !hasFirstArgument;
  }

  /**
   * on popup windows, the AppWindow's attributes seem not to be set correctly
   * we use thus JSDOMWindow attributes for sizemode and normal window attributes
   * (and hope for reasonable values when maximized/minimized - since then
   * outerWidth/outerHeight aren't the dimensions of the restored window)
   *
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @param {string} aAttribute
   *        sizemode | width | height | other window attribute
   * @returns {string|number}
   *          The value of the attribute
   */
  #getWindowDimension(aWindow, aAttribute) {
    if (aAttribute == "sizemode") {
      switch (aWindow.windowState) {
        case aWindow.STATE_FULLSCREEN:
        case aWindow.STATE_MAXIMIZED:
          return "maximized";
        case aWindow.STATE_MINIMIZED:
          return "minimized";
        default:
          return "normal";
      }
    }

    // We want to persist the size / position in normal state, so that
    // we can restore to them even if the window is currently maximized
    // or minimized. However, attributes on window object only reflect
    // the current state of the window, so when it isn't in the normal
    // sizemode, their values aren't what we want the window to restore
    // to. In that case, try to read from the attributes of the root
    // element first instead.
    if (aWindow.windowState != aWindow.STATE_NORMAL) {
      let docElem = aWindow.document.documentElement;
      let attr = parseInt(docElem.getAttribute(aAttribute), 10);
      if (attr) {
        if (aAttribute != "width" && aAttribute != "height") {
          return attr;
        }
        // Width and height attribute report the inner size, but we want
        // to store the outer size, so add the difference.
        let appWin = aWindow.docShell.treeOwner
          .QueryInterface(Ci.nsIInterfaceRequestor)
          .getInterface(Ci.nsIAppWindow);
        let diff =
          aAttribute == "width"
            ? appWin.outerToInnerWidthDifferenceInCSSPixels
            : appWin.outerToInnerHeightDifferenceInCSSPixels;
        return attr + diff;
      }
    }

    switch (aAttribute) {
      case "width":
        return aWindow.outerWidth;
      case "height":
        return aWindow.outerHeight;
      case "screenX":
      case "screenY": {
        // We use desktop pixels rather than CSS pixels to store window
        // positions, see bug 1247335.  This allows proper multi-monitor
        // positioning in mixed-DPI situations.
        //
        // We also ask the widget for its position rather than going via
        // window.screenX/Y, since those are an integer count of *CSS* pixels,
        // so they introduce roundoff error that can affect the results.
        let baseWin = getBaseWindow(aWindow);
        let x = {},
          y = {};
        baseWin.getPosition(x, y);
        let devicePos = aAttribute == "screenX" ? x.value : y.value;
        return devicePos / baseWin.devicePixelsPerDesktopPixel;
      }
      default:
        return aAttribute in aWindow ? aWindow[aAttribute] : "";
    }
  }

  /**
   * @param {object} aState
   *        A session state
   * @param {number} aRecentCrashes
   *        The number of consecutive crashes
   * @returns {?string}
   *          Why a restore page is needed for the session state, or null if
   *          it isn't. One of "safe_mode", "many_crashes_old_session",
   *          "many_crashes" or "old_session".
   */
  #needsRestorePage(aState, aRecentCrashes) {
    const SIX_HOURS_IN_MS = 6 * 60 * 60 * 1000;

    // don't display the page when there's nothing to restore
    let winData = aState.windows || null;
    if (!winData || !winData.length) {
      return null;
    }

    // don't wrap a single about:sessionrestore page
    if (
      this.#hasSingleTabWithURL(winData, "about:sessionrestore") ||
      this.#hasSingleTabWithURL(winData, "about:welcomeback")
    ) {
      return null;
    }

    // don't automatically restore in Safe Mode
    if (Services.appinfo.inSafeMode) {
      return "safe_mode";
    }

    let max_resumed_crashes = this.#prefBranch.getIntPref(
      "sessionstore.max_resumed_crashes"
    );
    let sessionAge =
      aState.session &&
      aState.session.lastUpdate &&
      Date.now() - aState.session.lastUpdate;

    let decision =
      max_resumed_crashes != -1 &&
      (aRecentCrashes > max_resumed_crashes ||
        (sessionAge && sessionAge >= SIX_HOURS_IN_MS));
    if (!decision) {
      return null;
    }
    if (aRecentCrashes > max_resumed_crashes) {
      if (sessionAge && sessionAge >= SIX_HOURS_IN_MS) {
        return "many_crashes_old_session";
      }
      return "many_crashes";
    }
    return "old_session";
  }

  /**
   * @param {WindowStateData[]} aWinData
   *        The set of windows in session state
   * @param {string} aURL
   *        The single URL we're looking for
   * @returns {boolean}
   *          Whether the window data contains only the single URL passed
   */
  #hasSingleTabWithURL(aWinData, aURL) {
    if (
      aWinData &&
      aWinData.length == 1 &&
      aWinData[0].tabs &&
      aWinData[0].tabs.length == 1 &&
      aWinData[0].tabs[0].entries &&
      aWinData[0].tabs[0].entries.length == 1
    ) {
      return aURL == aWinData[0].tabs[0].entries[0].url;
    }
    return false;
  }

  /**
   * Determine if the tab state we're passed is something we should save. This
   * is used when closing a tab, tab group, or closing a window with a single tab
   *
   * @param {TabStateData} aTabState
   *        The current tab state
   * @returns {boolean}
   *          Whether the tab state is worth saving
   */
  #shouldSaveTabState(aTabState) {
    // If the tab has only a transient about: history entry, no other
    // session history, and no urlbarOverrideValue, then we don't actually want to
    // store this tab's data.
    const entryUrl = aTabState.entries[0]?.url;
    return (
      entryUrl &&
      !(
        aTabState.entries.length == 1 &&
        (entryUrl == "about:blank" ||
          (entryUrl == "about:home" && !aTabState.splitViewId) ||
          (entryUrl == "about:newtab" && !aTabState.splitViewId) ||
          entryUrl == "about:privatebrowsing") &&
        !aTabState.urlbarOverrideValue
      )
    );
  }

  /**
   * Determine whether a list of tabs should be considered saveable.
   * A list of tabs is considered saveable if any of the tabs in the list
   * are worth saving.
   *
   * This is used to determine if a tab group should be saved, or if any active
   * tabs in a selection are eligible to be added to an existing saved group.
   *
   * @param {MozTabbrowserTab[]} tabs - the list of tabs to check
   * @returns {boolean} true if any of the tabs are saveable.
   */
  shouldSaveTabsToGroup(tabs) {
    if (!tabs) {
      return false;
    }
    for (let tab of tabs) {
      let tabState = lazy.TabState.collect(tab);
      if (this.#shouldSaveTabState(tabState)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Determine if the tab state we're passed is something we should keep to be
   * reopened at session restore. This is used when we are saving the current
   * session state to disk. This method is very similar to #shouldSaveTabState,
   * however, "about:blank" and "about:newtab" tabs will still be saved to disk.
   *
   * @param {TabStateData} aTabState
   *        The current tab state
   * @returns {boolean}
   *          Whether the tab state is worth saving
   */
  #shouldSaveTab(aTabState) {
    // If the tab has one of the following transient about: history entry, no
    // urlbarOverrideValue, and no customizemode attribute, then we don't actually
    // want to write this tab's data to disk.
    return !!(
      aTabState.urlbarOverrideValue ||
      (aTabState.attributes && aTabState.attributes.customizemode == "true") ||
      (aTabState.entries.length &&
        aTabState.entries[0].url != "about:privatebrowsing")
    );
  }

  /**
   * Filters out not worth-saving tabs from a given browser state object.
   *
   * @param {object} aState
   *        The browser state for which we remove worth-saving tabs.
   *        The given object will be modified.
   */
  keepOnlyWorthSavingTabs(aState) {
    for (let i = aState.windows.length - 1; i >= 0; i--) {
      let win = aState.windows[i];
      for (let j = win.tabs.length - 1; j >= 0; j--) {
        let tab = win.tabs[j];
        if (!this.#shouldSaveTab(tab)) {
          win.tabs.splice(j, 1);
          if (win.selected > j) {
            win.selected--;
          }
        }
      }

      // If it's the last window (and no closedWindow that will restore), keep the window state with no tabs.
      if (
        !win.tabs.length &&
        (aState.windows.length > 1 || aState._closedWindows[0]?._shouldRestore)
      ) {
        aState.windows.splice(i, 1);
        if (aState.selectedWindow > i) {
          aState.selectedWindow--;
        }
      }
    }
  }

  /**
   * This is going to take a state as provided at startup (via
   * SessionStartup.state) and split it into 2 parts. The first part
   * (defaultState) will be a state that should still be restored at startup,
   * while the second part (state) is a state that should be saved for later.
   * defaultState is derived from a clone of startupState,
   * and will be comprised of:
   *   - windows with only pinned tabs,
   *   - window position information, and
   *   - saved groups, including groups that were open at last shutdown.
   *
   * defaultState will be restored at startup. state will be passed into
   * LastSession and will be kept in case the user explicitly wants
   * to restore the previous session (publicly exposed as restoreLastSession).
   *
   * @param {object} startupState
   *        The startupState, presumably from SessionStartup.state
   * @returns {object[]}
   *          The state to restore at startup, and the state to keep for a
   *          later explicit restore
   */
  #prepDataForDeferredRestore(startupState) {
    // Make sure that we don't modify the global state as provided by
    // SessionStartup.state.
    let state = Cu.cloneInto(startupState, {});
    let hasPinnedTabs = false;
    let defaultState = {
      windows: [],
      selectedWindow: 1,
      savedGroups: state.savedGroups || [],
    };
    state.selectedWindow = state.selectedWindow || 1;

    // Fixes bug1954488
    // This solves a case where a user had open tab groups and then quit and
    // restarted the browser at least twice. In this case the saved groups
    // would still be marked as removeAfterRestore groups even though there was
    // no longer an open group associated with them in the lastSessionState.
    // To fix this we clear this property if we see it on saved groups,
    // converting them into permanently saved groups.
    for (let group of defaultState.savedGroups) {
      delete group.removeAfterRestore;
    }

    // Look at each window, remove pinned tabs, adjust selectedindex,
    // remove window if necessary.
    for (let wIndex = 0; wIndex < state.windows.length; ) {
      let window = state.windows[wIndex];
      window.selected = window.selected || 1;
      // We're going to put the state of the window into this object, but for closedTabs
      // we want to preserve the original closedTabs since that will be saved as the lastSessionState
      let newWindowState = {
        tabs: [],
      };
      if (PERSIST_SESSIONS) {
        newWindowState._closedTabs = Cu.cloneInto(window._closedTabs, {});
        newWindowState.closedGroups = Cu.cloneInto(window.closedGroups, {});
      }

      // We want to preserve the sidebar if previously open in the window
      if (window.sidebar) {
        newWindowState.sidebar = window.sidebar;
      }

      let groupsToSave = new Map();
      for (let tIndex = 0; tIndex < window.tabs.length; ) {
        if (window.tabs[tIndex].pinned) {
          // Adjust window.selected
          if (tIndex + 1 < window.selected) {
            window.selected -= 1;
          } else if (tIndex + 1 == window.selected) {
            newWindowState.selected = newWindowState.tabs.length + 1;
          }
          // + 1 because the tab isn't actually in the array yet

          // Now add the pinned tab to our window
          newWindowState.tabs = newWindowState.tabs.concat(
            window.tabs.splice(tIndex, 1)
          );
          // We don't want to increment tIndex here.
          continue;
        } else if (window.tabs[tIndex].groupId) {
          // Convert any open groups into saved groups.
          let groupStateToSave = window.groups.find(
            groupState => groupState.id == window.tabs[tIndex].groupId
          );
          let groupToSave = groupsToSave.get(groupStateToSave.id);
          if (!groupToSave) {
            groupToSave =
              lazy.TabGroupState.savedInClosedWindow(groupStateToSave);
            // If the session is manually restored, these groups will be removed from the saved groups list
            // to prevent duplication.
            groupToSave.removeAfterRestore = true;
            groupsToSave.set(groupStateToSave.id, groupToSave);
          }
          let tabData = this.formatTabStateForSavedGroup(window.tabs[tIndex]);
          if (tabData) {
            groupToSave.tabs.push(tabData);
          }
        } else if (!window.tabs[tIndex].hidden && PERSIST_SESSIONS) {
          // Add any previously open tabs that aren't pinned or hidden to the recently closed tabs list
          // which we want to persist between sessions; if the session is manually restored, they will
          // be filtered out of the closed tabs list (due to removeAfterRestore property) and reopened
          // per expected session restore behavior.

          let tabState = window.tabs[tIndex];

          // Ensure the index is in bounds.
          let activeIndex = tabState.index;
          activeIndex = Math.min(activeIndex, tabState.entries.length - 1);
          activeIndex = Math.max(activeIndex, 0);

          if (activeIndex in tabState.entries) {
            let title =
              tabState.entries[activeIndex].title ||
              tabState.entries[activeIndex].url;

            let tabData = {
              state: tabState,
              title,
              image: tabState.image,
              pos: tIndex,
              closedAt: Date.now(),
              closedInGroup: false,
              removeAfterRestore: true,
            };

            if (this.#shouldSaveTabState(tabState)) {
              let closedTabsList = newWindowState._closedTabs;
              this.#saveClosedTabData(window, closedTabsList, tabData, false);
            }
          }
        }
        tIndex++;
      }

      // Any tab groups that were in the tab strip at the end of the last
      // session should be saved. If any tab groups were present in both
      // saved groups and open groups in the last session, set the saved
      // group's `removeAfterRestore` so that if the last session is restored,
      // the group will be opened to the tab strip and removed from the list
      // of saved tab groups.
      groupsToSave.forEach(groupState => {
        const alreadySavedGroup = defaultState.savedGroups.find(
          existingGroup => existingGroup.id == groupState.id
        );
        if (alreadySavedGroup) {
          alreadySavedGroup.removeAfterRestore = true;
        } else {
          defaultState.savedGroups.push(groupState);
        }
      });

      hasPinnedTabs ||= !!newWindowState.tabs.length;

      // Only transfer over window attributes for pinned tabs, which has
      // already been extracted into newWindowState.tabs.
      if (newWindowState.tabs.length) {
        WINDOW_ATTRIBUTES.forEach(function (attr) {
          if (attr in window) {
            newWindowState[attr] = window[attr];
            delete window[attr];
          }
        });
        // We're just copying position data into the window for pinned tabs.
        // Not copying over:
        // - extData
        // - isPopup

        // Assign a unique ID to correlate the window to be opened with the
        // remaining data
        window.__lastSessionWindowID = newWindowState.__lastSessionWindowID =
          "" + Date.now() + Math.random();
      }

      // If this newWindowState contains pinned tabs (stored in tabs) or
      // closed tabs, add it to the defaultState so they're available immediately.
      if (
        newWindowState.tabs.length ||
        (PERSIST_SESSIONS &&
          (newWindowState._closedTabs.length ||
            newWindowState.closedGroups.length))
      ) {
        defaultState.windows.push(newWindowState);
        // Remove the window from the state if it doesn't have any tabs
        if (!window.tabs.length) {
          if (wIndex + 1 <= state.selectedWindow) {
            state.selectedWindow -= 1;
          } else if (wIndex + 1 == state.selectedWindow) {
            defaultState.selectedIndex = defaultState.windows.length + 1;
          }

          state.windows.splice(wIndex, 1);
          // We don't want to increment wIndex here.
          continue;
        }
      }
      wIndex++;
    }

    if (hasPinnedTabs) {
      // Move cookies over from so that they're restored right away and pinned tabs will load correctly.
      defaultState.cookies = state.cookies;
      delete state.cookies;
    }
    // we return state here rather than startupState so as to avoid duplicating
    // pinned tabs that we add to the defaultState (when a user restores a session)
    return [defaultState, state];
  }

  /**
   * Starts counting a new restore of numWindows windows.
   *
   * @param {number} numWindows
   */
  #beginRestoreWindowsCount(numWindows) {
    this.#restoreCount = numWindows;
    this.#restoreTotalCount = numWindows;
  }

  #sendRestoreCompletedNotifications() {
    // not all windows restored, yet
    if (this.#restoreCount > 1) {
      this.#restoreCount--;
      this.#log.warn(
        `waiting on ${this.#restoreCount} windows to be restored before sending restore complete notifications.`
      );
      return;
    }

    // observers were already notified
    if (this.#restoreCount == -1) {
      return;
    }

    // This was the last window restored at startup, notify observers.
    if (!this.#browserSetState) {
      this.#recordSessionOutcome("restored");
      Services.obs.notifyObservers(null, NOTIFY_WINDOWS_RESTORED);
      this.#log.debug(`All ${this.#restoreTotalCount} windows restored`);
      this.#maybeOpenNewTabAfterRestore();
      this.#deferredAllWindowsRestored.resolve();
    } else {
      // #browserSetState is used only by tests, and it uses an alternate
      // notification in order not to retrigger startup observers that
      // are listening for NOTIFY_WINDOWS_RESTORED.
      Services.obs.notifyObservers(null, NOTIFY_BROWSER_STATE_RESTORED);
    }

    // If all windows are on other virtual desktops (on Windows), open a new
    // window on this desktop so the user isn't left wondering where their
    // session went. See bug 1812489.
    let anyWindowNotCloaked = this.#browserWindows
      [Symbol.iterator]()
      .some(window => !window.isCloaked);
    if (!anyWindowNotCloaked) {
      lazy.BrowserWindowTracker.openWindow();
    }

    this.#browserSetState = false;
    this.#restoreCount = -1;
  }

  #isNewTabURL(url) {
    return url == lazy.AboutNewTab.newTabURL;
  }

  #getActiveURLFromTabData(tabData) {
    if (!tabData?.entries?.length) {
      return null;
    }
    let activeIndex = this.historyIndex(tabData);
    activeIndex = Math.min(activeIndex, tabData.entries.length - 1);
    activeIndex = Math.max(activeIndex, 0);
    return tabData.entries[activeIndex]?.url;
  }

  #maybeOpenNewTabAfterRestore() {
    this.#log.debug("Possibly adding new tab after restore");

    if (!this.#isUserConfiguredRestore) {
      this.#log.debug("Exiting early, restore is not user configured");
      return;
    }

    lazy.NimbusFeatures.sessionRestoreNewTab.recordExposureEvent();

    let newTabOnRestore = Services.prefs.getBoolPref(
      "browser.sessionstore.newTabOnRestore",
      false
    );
    let showSetting = Services.prefs.getBoolPref(
      "browser.sessionstore.newTabOnRestore.showSetting",
      false
    );

    if (!newTabOnRestore || !showSetting) {
      this.#log.debug("Exiting early, this feature is disabled");

      Glean.sessionRestore.startupSessionAutoRestored.record({
        new_tab_action: "disabled",
      });
      return;
    }

    if (this.#cmdLineHadURLOnStartup) {
      this.#log.debug(
        "Exiting early, this window was opened with a cmdline prompt"
      );

      Glean.sessionRestore.startupSessionAutoRestored.record({
        new_tab_action: "preempted",
      });
      return;
    }

    let win = /** @type {BrowserWindow} */ (
      lazy.BrowserWindowTracker.getTopWindow()
    );
    if (!win) {
      return;
    }

    // Let's find if the right-most tab or the selected tab is already newtab
    // using the cached restore state since it's possible that the actual pages
    // haven't loaded yet (and can potentially still be about:blank)
    let windowState = this.#windows[this.#windowIds.get(win)];
    if (windowState?.tabs?.length) {
      let selectedIndex = (windowState.selected || 1) - 1;
      let selectedURL = this.#getActiveURLFromTabData(
        windowState.tabs[selectedIndex]
      );
      if (this.#isNewTabURL(selectedURL)) {
        Glean.sessionRestore.startupSessionAutoRestored.record({
          new_tab_action: "reused",
        });

        this.#log.debug(
          "Exiting early, the user is already focused on a new tab"
        );

        return;
      }

      let lastTabURL = this.#getActiveURLFromTabData(windowState.tabs.at(-1));
      if (this.#isNewTabURL(lastTabURL)) {
        win.gBrowser.selectedTab = win.gBrowser.visibleTabs.at(-1);
        Glean.sessionRestore.startupSessionAutoRestored.record({
          new_tab_action: "reused",
        });

        this.#log.debug("Exiting early, the last tab is a new tab already");

        return;
      }
    }

    // We're done validating, let's add a new tab and focus it!
    let newTab = win.gBrowser.addTrustedTab(lazy.AboutNewTab.newTabURL, {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
    win.gBrowser.selectedTab = newTab;
    Glean.sessionRestore.startupSessionAutoRestored.record({
      new_tab_action: "opened",
    });

    this.#log.debug("Successfully injected a new tab to the session");
  }

  /**
   * Set the given window's busy state
   *
   * @param {BrowserWindow} aWindow
   *        The window
   * @param {boolean} aValue
   *        The window's busy state
   */
  #setWindowStateBusyValue(aWindow, aValue) {
    this.#windows[this.#windowIds.get(aWindow)].busy = aValue;

    // Keep the to-be-restored state in sync because that is returned by
    // getWindowState() as long as the window isn't loaded, yet.
    if (!this.#isWindowLoaded(aWindow)) {
      let stateToRestore =
        this.#statesToRestore[WINDOW_RESTORE_IDS.get(aWindow)].windows[0];
      stateToRestore.busy = aValue;
    }
  }

  /**
   * Set the given window's state to 'not busy'.
   *
   * @param {BrowserWindow} aWindow
   *        The window
   */
  #setWindowStateReady(aWindow) {
    let newCount = (this.#windowBusyStates.get(aWindow) || 0) - 1;
    if (newCount < 0) {
      throw new Error("Invalid window busy state (less than zero).");
    }
    this.#windowBusyStates.set(aWindow, newCount);

    if (newCount == 0) {
      this.#setWindowStateBusyValue(aWindow, false);
      this.#sendWindowStateReadyEvent(aWindow);
    }
  }

  /**
   * Set the given window's state to 'busy'.
   *
   * @param {BrowserWindow} aWindow
   *        The window
   */
  #setWindowStateBusy(aWindow) {
    let newCount = (this.#windowBusyStates.get(aWindow) || 0) + 1;
    this.#windowBusyStates.set(aWindow, newCount);

    if (newCount == 1) {
      this.#setWindowStateBusyValue(aWindow, true);
      this.#sendWindowStateBusyEvent(aWindow);
    }
  }

  /**
   * Dispatch an SSWindowStateReady event for the given window.
   *
   * @param {BrowserWindow} aWindow
   *        The window
   */
  #sendWindowStateReadyEvent(aWindow) {
    let event = aWindow.document.createEvent("Events");
    event.initEvent("SSWindowStateReady", true, false);
    aWindow.dispatchEvent(event);
  }

  /**
   * Dispatch an SSWindowStateBusy event for the given window.
   *
   * @param {BrowserWindow} aWindow
   *        The window
   */
  #sendWindowStateBusyEvent(aWindow) {
    let event = aWindow.document.createEvent("Events");
    event.initEvent("SSWindowStateBusy", true, false);
    aWindow.dispatchEvent(event);
  }

  /**
   * Dispatch the SSWindowRestoring event for the given window.
   *
   * @param {BrowserWindow} aWindow
   *        The window which is going to be restored
   */
  #sendWindowRestoringNotification(aWindow) {
    let event = aWindow.document.createEvent("Events");
    event.initEvent("SSWindowRestoring", true, false);
    aWindow.dispatchEvent(event);
  }

  /**
   * Dispatch the SSWindowRestored event for the given window.
   *
   * @param {BrowserWindow} aWindow
   *        The window which has been restored
   */
  #sendWindowRestoredNotification(aWindow) {
    let event = aWindow.document.createEvent("Events");
    event.initEvent("SSWindowRestored", true, false);
    aWindow.dispatchEvent(event);
  }

  /**
   * Dispatch the SSTabRestored event for the given tab.
   *
   * @param {MozTabbrowserTab} aTab
   *        The tab which has been restored
   */
  #sendTabRestoredNotification(aTab) {
    let event = aTab.ownerDocument.createEvent("Events");
    event.initEvent("SSTabRestored", true, false);
    aTab.dispatchEvent(event);
  }

  /**
   * @param {BrowserWindow} aWindow
   *        Window reference
   * @returns {boolean}
   *          Whether this window's data is still cached in #statesToRestore
   *          because it's not fully loaded yet
   */
  #isWindowLoaded(aWindow) {
    return !WINDOW_RESTORE_IDS.has(aWindow);
  }

  /**
   * Resize this.#closedWindows to the value of the pref, except in the case
   * where we don't have any non-popup windows on Windows and Linux. Then we must
   * resize such that we have at least one non-popup window.
   * Windows marked _shouldRestore are part of a series of windows closing to
   * quit, so they don't count towards the limit.
   */
  #capClosedWindows() {
    let restoringCount = 0;
    while (
      restoringCount < this.#closedWindows.length &&
      this.#closedWindows[restoringCount]._shouldRestore
    ) {
      restoringCount++;
    }
    let spliceTo = restoringCount + this.#max_windows_undo;
    if (this.#closedWindows.length <= spliceTo) {
      return;
    }
    if (AppConstants.platform != "macosx") {
      let normalWindowIndex = 0;
      // try to find a non-popup window in this.#closedWindows
      while (
        normalWindowIndex < this.#closedWindows.length &&
        !!this.#closedWindows[normalWindowIndex].isPopup
      ) {
        normalWindowIndex++;
      }
      if (normalWindowIndex >= spliceTo) {
        spliceTo = normalWindowIndex + 1;
      }
    }
    if (spliceTo < this.#closedWindows.length) {
      this.#closedWindows.splice(spliceTo, this.#closedWindows.length);
      this.#closedObjectsChanged = true;
    }
  }

  /**
   * Clears the set of windows that are "resurrected" before writing to disk to
   * make closing windows one after the other until shutdown work as expected.
   *
   * This function should only be called when we are sure that there has been
   * a user action that indicates the browser is actively being used and all
   * windows that have been closed before are not part of a series of closing
   * windows.
   */
  #clearRestoringWindows() {
    for (let i = 0; i < this.#closedWindows.length; i++) {
      delete this.#closedWindows[i]._shouldRestore;
    }
    this.#capClosedWindows();
    this.#notifyOfClosedObjectsChange();
  }

  /**
   * Reset state to prepare for a new session state to be restored.
   */
  #resetRestoringState() {
    TabRestoreQueue.reset();
    this.#tabsRestoringCount = 0;
  }

  /**
   * Reset the restoring state for a particular tab. This will be called when
   * removing a tab or when a tab needs to be reset (it's being overwritten).
   *
   * @param {MozTabbrowserTab} aTab
   *        The tab that will be "reset"
   */
  #resetLocalTabRestoringState(aTab) {
    let browser = aTab.linkedBrowser;

    // Keep the tab's previous state for later in this method
    let previousState = TAB_STATE_FOR_BROWSER.get(browser);

    if (!previousState) {
      console.error("Given tab is not restoring.");
      return;
    }

    // The browser is no longer in any sort of restoring state.
    TAB_STATE_FOR_BROWSER.delete(browser);

    this.#urlbarOverrideToRestore.delete(browser.permanentKey);
    this.#restoreListeners.get(browser.permanentKey)?.unregister();
    browser.browsingContext.clearRestoreState();

    aTab.removeAttribute("pending");
    aTab.removeAttribute("discarded");
    aTab.removeAttribute("discarded-skip-on-close");

    if (previousState == TAB_STATE_RESTORING) {
      if (this.#tabsRestoringCount) {
        this.#tabsRestoringCount--;
      }
    } else if (previousState == TAB_STATE_NEEDS_RESTORE) {
      // Make sure that the tab is removed from the list of tabs to restore.
      // Again, this is normally done in #restoreTabContent, but that isn't being called
      // for this tab.
      TabRestoreQueue.remove(aTab);
    }
  }

  #resetTabRestoringState(tab) {
    let browser = tab.linkedBrowser;

    if (!TAB_STATE_FOR_BROWSER.has(browser)) {
      console.error("Given tab is not restoring.");
      return;
    }

    this.#resetLocalTabRestoringState(tab);
  }

  /**
   * Each fresh tab starts out with epoch=0. This function can be used to
   * start a next epoch by incrementing the current value. It will enables us
   * to ignore stale messages sent from previous epochs. The function returns
   * the new epoch ID for the given |browser|.
   *
   * @param {object} permanentKey
   *        The permanent key of the browser.
   */
  #startNextEpoch(permanentKey) {
    let next = this.#getCurrentEpoch(permanentKey) + 1;
    this.#browserEpochs.set(permanentKey, next);
    return next;
  }

  /**
   * Returns the current epoch for the given <browser>. If we haven't assigned
   * a new epoch this will default to zero for new tabs.
   *
   * @param {object} permanentKey
   *        The permanent key of the browser.
   */
  #getCurrentEpoch(permanentKey) {
    return this.#browserEpochs.get(permanentKey) || 0;
  }

  /**
   * Each time a <browser> element is restored, we increment its "epoch". To
   * check if a message from content-sessionStore.js is out of date, we can
   * compare the epoch received with the message to the <browser> element's
   * epoch. This function does that, and returns true if |epoch| is up-to-date
   * with respect to |browser|.
   *
   * @param {object} permanentKey
   *        The permanent key of the browser.
   * @param {number} epoch
   *        The epoch to compare against.
   */
  #isCurrentEpoch(permanentKey, epoch) {
    return this.#getCurrentEpoch(permanentKey) == epoch;
  }

  /**
   * Resets the epoch for a given <browser>. We need to this every time we
   * receive a hint that a new docShell has been loaded into the browser as
   * its session store listeners start out with epoch=0.
   *
   * @param {object} permanentKey
   *        The permanent key of the browser.
   * @param {FrameLoader} [frameLoader]
   *        The browser's frame loader, whose epoch is reset as well.
   */
  #resetEpoch(permanentKey, frameLoader = null) {
    this.#browserEpochs.delete(permanentKey);
    if (frameLoader) {
      frameLoader.requestEpochUpdate(0);
    }
  }

  /**
   * Countdown for a given duration, skipping beats if the computer is too busy,
   * sleeping or otherwise unavailable.
   *
   * @param {number} delay An approximate delay to wait in milliseconds (rounded
   * up to the closest second).
   *
   * @return Promise
   */
  #looseTimer(delay) {
    let DELAY_BEAT = 1000;
    let timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    let beats = Math.ceil(delay / DELAY_BEAT);
    let deferred = Promise.withResolvers();
    timer.initWithCallback(
      () => {
        if (beats <= 0) {
          this.#log.debug(`looseTimer of ${delay} timed out`);
          Glean.sessionRestore.shutdownFlushAllOutcomes.timed_out.add(1);
          deferred.resolve();
        }
        --beats;
      },
      DELAY_BEAT,
      Ci.nsITimer.TYPE_REPEATING_PRECISE_CAN_SKIP
    );
    // Ensure that the timer is both canceled once we are done with it
    // and not garbage-collected until then.
    deferred.promise.then(
      () => timer.cancel(),
      () => timer.cancel()
    );
    return deferred;
  }

  #waitForStateStop(browser, expectedURL = null) {
    const deferred = Promise.withResolvers();

    const listener = {
      unregister(reject = true) {
        if (reject) {
          deferred.reject();
        }

        SessionStore.#restoreListeners.delete(browser.permanentKey);

        try {
          browser.removeProgressListener(
            this,
            Ci.nsIWebProgress.NOTIFY_STATE_WINDOW
          );
        } catch {} // May have already gotten rid of the browser's webProgress.
      },

      onStateChange(webProgress, request, stateFlags) {
        if (
          webProgress.isTopLevel &&
          stateFlags & Ci.nsIWebProgressListener.STATE_IS_WINDOW &&
          stateFlags & Ci.nsIWebProgressListener.STATE_STOP
        ) {
          // FIXME: We sometimes see spurious STATE_STOP events for about:blank
          // loads, so we have to account for that here.
          let aboutBlankOK = !expectedURL || expectedURL === "about:blank";
          let url = request.QueryInterface(Ci.nsIChannel).originalURI.spec;
          if (url !== "about:blank" || aboutBlankOK) {
            this.unregister(false);
            deferred.resolve();
          }
        }
      },

      QueryInterface: ChromeUtils.generateQI([
        "nsIWebProgressListener",
        "nsISupportsWeakReference",
      ]),
    };

    this.#restoreListeners.get(browser.permanentKey)?.unregister();
    this.#restoreListeners.set(browser.permanentKey, listener);

    browser.addProgressListener(
      listener,
      Ci.nsIWebProgress.NOTIFY_STATE_WINDOW
    );

    return deferred.promise;
  }

  #listenForNavigations(browser, callbacks) {
    const listener = {
      unregister() {
        browser.browsingContext?.sessionHistory?.removeSHistoryListener(this);

        try {
          browser.removeProgressListener(
            this,
            Ci.nsIWebProgress.NOTIFY_STATE_WINDOW
          );
        } catch {} // May have already gotten rid of the browser's webProgress.

        SessionStore.#restoreListeners.delete(browser.permanentKey);
      },

      OnHistoryReload() {
        this.unregister();
        return callbacks.onHistoryReload();
      },

      OnHistoryNewEntry(newURI, oldIndex) {
        // purgeSessionHistory() re-adds the active entry before purging the
        // rest, which is bookkeeping rather than a navigation.
        let shistory = browser.browsingContext?.sessionHistory;
        let activeEntry =
          shistory && oldIndex >= 0 ? shistory.getEntryAtIndex(oldIndex) : null;
        if (activeEntry?.URI.equals(newURI)) {
          return;
        }

        this.unregister();
        // The new entry is added after this notification returns.
        Services.tm.dispatchToMainThread(callbacks.onHistoryNewEntry);
      },
      OnHistoryGotoIndex() {},
      OnHistoryTruncate() {},
      OnHistoryPurge() {},
      OnHistoryReplaceEntry() {},

      onStateChange(webProgress, request, stateFlags) {
        if (
          webProgress.isTopLevel &&
          stateFlags & Ci.nsIWebProgressListener.STATE_IS_WINDOW &&
          stateFlags & Ci.nsIWebProgressListener.STATE_START
        ) {
          this.unregister();
          callbacks.onStartRequest();
        }
      },

      QueryInterface: ChromeUtils.generateQI([
        "nsISHistoryListener",
        "nsIWebProgressListener",
        "nsISupportsWeakReference",
      ]),
    };

    this.#restoreListeners.get(browser.permanentKey)?.unregister();
    this.#restoreListeners.set(browser.permanentKey, listener);

    browser.browsingContext?.sessionHistory?.addSHistoryListener(listener);

    browser.addProgressListener(
      listener,
      Ci.nsIWebProgress.NOTIFY_STATE_WINDOW
    );
  }

  /**
   * Restores the session history of a browser from the parent process.
   *
   * @param {MozBrowser} browser
   *        The browser to restore the history for.
   * @param {RestoreHistoryOptions} data
   *        The tab data to restore.
   */
  #restoreHistory(browser, data) {
    this.#tabStateToRestore.set(browser.permanentKey, data);

    // In case about:blank isn't done yet.
    // XXX(kashav): Does this actually accomplish anything? Can we remove?
    browser.stop();

    lazy.SessionHistory.restoreFromParent(
      browser.browsingContext.sessionHistory,
      data.tabData
    );

    let url = data.tabData?.entries[data.tabData.index - 1]?.url;
    let disallow = data.tabData?.disallow;

    let promise = SessionStoreUtils.restoreDocShellState(
      browser.browsingContext,
      url,
      disallow
    );
    this.#tabStateRestorePromises.set(browser.permanentKey, promise);

    const onResolve = () => {
      if (TAB_STATE_FOR_BROWSER.get(browser) !== TAB_STATE_RESTORING) {
        this.#listenForNavigations(browser, {
          // The history entry was reloaded before we began restoring tab
          // content, just proceed as we would normally.
          onHistoryReload: () => {
            this.#restoreTabContentForBrowser(browser);
            return false;
          },

          onHistoryNewEntry: () => {
            let shistory = browser.browsingContext?.sessionHistory;
            if (
              !shistory ||
              TAB_STATE_FOR_BROWSER.get(browser) !== TAB_STATE_NEEDS_RESTORE
            ) {
              return;
            }
            this.#tabStateToRestore.delete(browser.permanentKey);
            this.#restoreTabContentForBrowser(browser);
            shistory.reloadCurrentEntry();
          },

          // Some foreign code, like an extension, loaded a new URI on the
          // browser. We no longer want to restore saved tab data, but may
          // still have browser state that needs to be restored.
          onStartRequest: () => {
            this.#tabStateToRestore.delete(browser.permanentKey);
            this.#restoreTabContentForBrowser(browser);
          },
        });
      }

      this.#tabStateRestorePromises.delete(browser.permanentKey);

      this.#restoreHistoryComplete(browser);
    };

    promise.then(onResolve).catch(() => {});
  }

  /**
   * Either load the saved typed value or restore the active history entry.
   * If neither is possible, just load an empty document.
   *
   * @param {MozBrowser} browser
   *        The browser to restore into.
   * @param {TabStateData} tabData
   *        The tab data to restore.
   */
  #restoreTabEntry(browser, tabData) {
    let shouldLoadUrlbarOverrideValue =
      tabData.urlbarOverrideValue && tabData.urlbarOverrideLoadStarted;
    // First take care of the common case where we load the history entry.
    if (!shouldLoadUrlbarOverrideValue && tabData.entries.length) {
      return SessionStoreUtils.initializeRestore(
        browser.browsingContext,
        lazy.SessionStoreHelper.buildRestoreData(
          tabData.formdata,
          tabData.scroll
        )
      );
    }
    // Here, we need to load user data or about:blank instead.
    // As it's user-typed (or blank), it gets system triggering principal:
    let triggeringPrincipal =
      Services.scriptSecurityManager.getSystemPrincipal();
    // Bypass all the fixup goop for about:blank:
    if (!shouldLoadUrlbarOverrideValue) {
      let blankPromise = this.#waitForStateStop(browser, "about:blank");
      browser.browsingContext.loadURI(lazy.blankURI, {
        triggeringPrincipal,
        loadFlags: Ci.nsIWebNavigation.LOAD_FLAGS_BYPASS_HISTORY,
      });
      return blankPromise;
    }

    // We have a user typed value, load that with fixup:
    let loadPromise = this.#waitForStateStop(
      browser,
      tabData.urlbarOverrideValue
    );
    try {
      browser.browsingContext.fixupAndLoadURIString(
        tabData.urlbarOverrideValue,
        {
          loadFlags: Ci.nsIWebNavigation.LOAD_FLAGS_ALLOW_THIRD_PARTY_FIXUP,
          triggeringPrincipal,
        }
      );
    } catch (ex) {
      // Bug 1986173: urlbarOverrideValue is the raw text that the user typed,
      // not the search URL that the address bar built from it. If the text is
      // a search term, fixup can fail if the search service, which is
      // lazy-loaded, is not ready. In this case, restore the history entry and
      // show the typed value in the address bar.
      this.#log.warn(`Could not load the typed value: ${ex}`);
      this.#restoreListeners.get(browser.permanentKey)?.unregister(false);
      let { urlbarOverrideValue } = tabData;
      return this.#restoreTabEntry(browser, {
        ...tabData,
        urlbarOverrideValue: null,
      }).then(() => {
        if (browser.urlbarOverrideValue) {
          return;
        }
        browser.urlbarOverrideValue = urlbarOverrideValue;
        let win = browser.documentGlobal;
        if (win.gBrowser.selectedBrowser == browser) {
          win.gURLBar.setURI();
        }
      });
    }

    return loadPromise;
  }

  /**
   * Restores the content of a browser from the parent process, after its
   * session history has been restored.
   *
   * @param {MozBrowser} browser
   *        The browser to restore into.
   * @param {object} [options]
   *        Options for the restoration.
   */
  #restoreTabContentForBrowser(browser, options = {}) {
    this.#restoreListeners.get(browser.permanentKey)?.unregister();

    this.#restoreTabContentStarted(browser, options);

    let state = this.#tabStateToRestore.get(browser.permanentKey);
    this.#tabStateToRestore.delete(browser.permanentKey);

    let promises = [this.#tabStateRestorePromises.get(browser.permanentKey)];

    if (state) {
      promises.push(this.#restoreTabEntry(browser, state.tabData));
    } else {
      // The browser started another load, so we decided to not restore
      // saved tab data. We should still wait for that new load to finish
      // before proceeding.
      promises.push(this.#waitForStateStop(browser));
    }

    Promise.allSettled(promises).then(() => {
      this.#restoreTabContentComplete(browser);
    });
  }

  #sendRestoreTabContent(browser, options) {
    this.#restoreTabContentForBrowser(browser, options);
  }

  #restoreHistoryComplete(browser) {
    let win = browser.documentGlobal;
    let tab = win?.gBrowser.getTabForBrowser(browser);
    if (!tab) {
      return;
    }

    // Notify the tabbrowser that the tab chrome has been restored.
    let tabData = lazy.TabState.collect(tab, TAB_CUSTOM_VALUES.get(tab));

    // Update tab label and icon again after the tab history was updated.
    this.#updateTabLabelAndIcon(tab, tabData);

    let event = win.document.createEvent("Events");
    event.initEvent("SSTabRestoring", true, false);
    tab.dispatchEvent(event);
  }

  #restoreTabContentStarted(browser, data) {
    let win = browser.documentGlobal;
    let tab = win?.gBrowser.getTabForBrowser(browser);
    if (!tab) {
      return;
    }

    this.#urlbarOverrideToRestore.delete(browser.permanentKey);

    let initiatedBySessionStore =
      TAB_STATE_FOR_BROWSER.get(browser) != TAB_STATE_NEEDS_RESTORE;
    let isNavigateAndRestore =
      data.reason == RESTORE_TAB_CONTENT_REASON.NAVIGATE_AND_RESTORE;

    // We need to be careful when restoring the urlbar's search mode because
    // we race a call to gURLBar.setURI due to the location change.  setURI
    // will exit search mode and set gURLBar.value to the restored URL,
    // clobbering any search mode and urlbarOverrideValue we restore here.  If
    // this is a typical restore -- restoring on startup or restoring a
    // closed tab for example -- then we need to restore search mode after
    // that setURI call, and so we wait until restoreTabContentComplete, at
    // which point setURI will have been called.  If this is not a typical
    // restore -- it was not initiated by session store or it's due to a
    // remoteness change -- then we do not want to restore search mode at
    // all, and so we remove it from the tab state cache.  In particular, if
    // the restore is due to a remoteness change, then the user is loading a
    // new URL and the current search mode should not be carried over to it.
    let cacheState = lazy.TabStateCache.get(browser.permanentKey);
    if (cacheState.searchMode) {
      if (!initiatedBySessionStore || isNavigateAndRestore) {
        lazy.TabStateCache.update(browser.permanentKey, {
          searchMode: null,
          urlbarOverrideValue: null,
        });
      }
      return;
    }

    if (!initiatedBySessionStore) {
      // If a load not initiated by sessionstore was started in a
      // previously pending tab. Mark the tab as no longer pending.
      this.#markTabAsRestoring(tab);
    } else if (!isNavigateAndRestore) {
      // If the user was typing into the URL bar when we crashed, but hadn't hit
      // enter yet, then we just need to write that value to the URL bar without
      // loading anything. This must happen after the load, as the load will clear
      // urlbarOverrideValue, so #restoreTabContentComplete writes it.
      //
      // Note that we only want to do that if we're restoring state for reasons
      // _other_ than a navigateAndRestore remoteness-flip, as such a flip
      // implies that the user was navigating.
      let tabData = lazy.TabState.collect(tab, TAB_CUSTOM_VALUES.get(tab));
      if (tabData.urlbarOverrideValue && !tabData.urlbarOverrideLoadStarted) {
        this.#urlbarOverrideToRestore.set(
          browser.permanentKey,
          tabData.urlbarOverrideValue
        );
      }

      // Remove state we don't need any longer.
      lazy.TabStateCache.update(browser.permanentKey, {
        urlbarOverrideValue: null,
        urlbarOverrideLoadStarted: null,
      });
    }
  }

  #restoreTabContentComplete(browser) {
    let win = browser.documentGlobal;
    let tab = win?.gBrowser.getTabForBrowser(browser);
    if (!tab) {
      return;
    }

    let urlbarOverrideValue = this.#urlbarOverrideToRestore.get(
      browser.permanentKey
    );
    this.#urlbarOverrideToRestore.delete(browser.permanentKey);
    if (urlbarOverrideValue && !browser.urlbarOverrideValue) {
      browser.urlbarOverrideValue = urlbarOverrideValue;
      if (tab.selected) {
        win.gURLBar.setURI();
      }
    }

    // Restore search mode and its search string in urlbarOverrideValue, if
    // appropriate.
    let cacheState = lazy.TabStateCache.get(browser.permanentKey);
    if (cacheState.searchMode) {
      win.gURLBar.setSearchMode(cacheState.searchMode, browser);
      browser.urlbarOverrideValue = cacheState.urlbarOverrideValue;
      if (tab.selected) {
        win.gURLBar.setURI();
      }
      lazy.TabStateCache.update(browser.permanentKey, {
        searchMode: null,
        urlbarOverrideValue: null,
      });
    }

    // This callback is used exclusively by tests that want to
    // monitor the progress of network loads.
    if (gDebuggingEnabled) {
      Services.obs.notifyObservers(browser, NOTIFY_TAB_RESTORED);
    }

    SessionStore.#resetLocalTabRestoringState(tab);
    SessionStore.#restoreNextTab();

    this.#sendTabRestoredNotification(tab);

    Services.obs.notifyObservers(null, "sessionstore-one-or-no-tab-restored");
  }

  /**
   * Send the "SessionStore:restoreHistory" message to content, triggering a
   * content restore. This method is intended to be used internally by
   * SessionStore, as it also ensures that permissions are avaliable in the
   * content process before triggering the history restore in the content
   * process.
   *
   * @param {MozBrowser} browser
   *        The browser to transmit the permissions for.
   * @param {RestoreHistoryOptions} options
   *        The options data to send to content.
   */
  #sendRestoreHistory(browser, options) {
    if (options.tabData.storage) {
      SessionStoreUtils.restoreSessionStorageFromParent(
        browser.browsingContext,
        options.tabData.storage
      );
      delete options.tabData.storage;
    }

    this.#restoreHistory(browser, options);

    if (browser && browser.frameLoader) {
      browser.frameLoader.requestEpochUpdate(options.epoch);
    }
  }

  /**
   * Add a tab group to the session's saved group list.
   *
   * @param {MozTabbrowserTabGroup} tabGroup - The group to save
   */
  addSavedTabGroup(tabGroup) {
    let win = /** @type {BrowserWindow} */ (tabGroup.documentGlobal);
    if (PrivateBrowsingUtils.isWindowPrivate(win)) {
      throw new Error("Refusing to save tab group from private window");
    }

    let tabGroupState = lazy.TabGroupState.savedInOpenWindow(
      tabGroup,
      this.#windowIds.get(win)
    );
    tabGroupState.tabs = this.#collectClosedTabsForTabGroup(tabGroup.tabs, win);
    tabGroupState.splitViews = this.#collectSplitViewDataForTabGroup(
      tabGroup.tabs
    );
    this.#recordSavedTabGroupState(tabGroupState);
  }

  /**
   * Add tabs to an existing saved tab group.
   *
   * @param {string} tabGroupId - The ID of the group to save to
   * @param {MozTabbrowserTab[]} tabs - The list of tabs to add to the group
   * @param {TabMetricsContext} [metricsContext]
   *   Optional context to record for metrics purposes.
   * @returns {SavedTabGroupStateData}
   */
  addTabsToSavedGroup(tabGroupId, tabs, metricsContext) {
    let tabGroupState = this.getSavedTabGroup(tabGroupId);
    if (!tabGroupState) {
      throw new Error(`No tab group found with id ${tabGroupId}`);
    }

    const win = /** @type {BrowserWindow} */ (tabs[0].documentGlobal);
    if (!tabs.every(tab => tab.documentGlobal === win)) {
      throw new Error(`All tabs must be part of the same window`);
    }

    if (PrivateBrowsingUtils.isWindowPrivate(win)) {
      throw new Error(
        "Refusing to add tabs from private window to a saved tab group"
      );
    }

    let newTabState = this.#collectClosedTabsForTabGroup(tabs, win, {
      updateTabGroupId: tabGroupId,
    });
    tabGroupState.tabs.push(...newTabState);
    let newSplitViewData = this.#collectSplitViewDataForTabGroup(tabs);

    tabGroupState.splitViews ??= [];
    tabGroupState.splitViews.push(...newSplitViewData);

    let closedWinWithSavedGroup = this.#closedWindows.find(winData =>
      winData.groups?.some(group => group.id == tabGroupId)
    );
    if (closedWinWithSavedGroup) {
      this.#addTabsToGroupInClosedWindow(
        closedWinWithSavedGroup,
        tabGroupId,
        newTabState,
        newSplitViewData
      );
    }

    let isVerticalMode = win.gBrowser.tabContainer.verticalMode;
    Glean.tabgroup.addTab.record({
      source:
        metricsContext?.telemetrySource || TabMetrics.METRIC_SOURCE.UNKNOWN,
      tabs: tabs.length,
      layout: isVerticalMode
        ? TabMetrics.METRIC_TABS_LAYOUT.VERTICAL
        : TabMetrics.METRIC_TABS_LAYOUT.HORIZONTAL,
      group_type: TabMetrics.METRIC_GROUP_TYPE.SAVED,
    });

    this.#notifyOfSavedTabGroupsChange();
    return tabGroupState;
  }

  /**
   * When a saved tab group also exists in a closed window, keep
   * the window's copy in sync.
   *
   * @param {WindowStateData} closedWindow
   * @param {string} tabGroupId
   * @param {ClosedTabStateData[]} closedTabs
   *   Tabs added to the saved group.
   * @param {TabSplitViewStateData[]} splitViews
   *   Split views added to the saved group.
   * @returns {void} modifies the data in argument `closedWindow`
   */
  #addTabsToGroupInClosedWindow(
    closedWindow,
    tabGroupId,
    closedTabs,
    splitViews
  ) {
    const tabStates = closedTabs.map(closedTab =>
      structuredClone(closedTab.state)
    );
    const lastGroupTabIndex = closedWindow.tabs.findLastIndex(
      tab => tab.groupId == tabGroupId
    );
    const insertAtIndex =
      lastGroupTabIndex < 0 ? closedWindow.tabs.length : lastGroupTabIndex + 1;
    closedWindow.tabs.splice(insertAtIndex, 0, ...tabStates);

    // `selected` is a 1-based index into `tabs`.
    if (closedWindow.selected > insertAtIndex) {
      closedWindow.selected += tabStates.length;
    }

    closedWindow.splitViews ??= [];
    closedWindow.splitViews.push(...structuredClone(splitViews));
    this.#closedObjectsChanged = true;
  }

  /**
   * @param {SavedTabGroupStateData} savedTabGroupState
   * @returns {void}
   */
  #recordSavedTabGroupState(savedTabGroupState) {
    if (
      !savedTabGroupState.tabs.length ||
      this.getSavedTabGroup(savedTabGroupState.id)
    ) {
      return;
    }
    this.#savedGroups.push(savedTabGroupState);
    this.#log.debug(
      `recordSavedTabGroupState, saved ${savedTabGroupState.id} with ${savedTabGroupState.tabs.length} tabs`
    );
    this.#notifyOfSavedTabGroupsChange();
  }

  /**
   * Retrieve the tab group state of a saved tab group by ID.
   *
   * @param {string} tabGroupId
   * @returns {SavedTabGroupStateData|undefined}
   */
  getSavedTabGroup(tabGroupId) {
    return this.#savedGroups.find(
      savedTabGroup => savedTabGroup.id == tabGroupId
    );
  }

  /**
   * Returns all tab groups that were saved in this session.
   *
   * @returns {SavedTabGroupStateData[]}
   */
  getSavedTabGroups() {
    return Cu.cloneInto(this.#savedGroups, {});
  }

  /**
   * @param {ClosedDataSource} source
   * @param {string} tabGroupId
   * @returns {ClosedTabGroupStateData|undefined}
   */
  #getClosedTabGroup(source, tabGroupId) {
    let winData = this.#resolveClosedDataSource(source);
    return winData?.closedGroups.find(
      closedGroup => closedGroup.id == tabGroupId
    );
  }

  /**
   * Re-open a closed tab group
   *
   * @param {ClosedDataSource} source
   *        The window the tab group was closed in, or an object identifying it.
   * @param {string} tabGroupId
   *        The unique ID of the group to restore.
   * @param {BrowserWindow} [targetWindow] defaults to the top window if not specified.
   * @returns {MozTabbrowserTabGroup}
   *   a reference to the restored tab group in a browser window.
   */
  undoCloseTabGroup(source, tabGroupId, targetWindow) {
    const sourceWinData = this.#resolveClosedDataSource(source);
    const isPrivateSource = Boolean(sourceWinData.isPrivate);
    if (targetWindow && !this.#windowIds.get(targetWindow)) {
      throw Components.Exception(
        "Target window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    } else if (!targetWindow) {
      targetWindow = this.#getTopWindow(isPrivateSource);
    }
    if (
      isPrivateSource !== PrivateBrowsingUtils.isWindowPrivate(targetWindow)
    ) {
      throw Components.Exception(
        "Target window doesn't have the same privateness as the source window",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    let tabGroupData = this.#getClosedTabGroup(source, tabGroupId);
    if (!tabGroupData) {
      throw Components.Exception(
        "Tab group not found in source",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    let group = this.#createTabsForSavedOrClosedTabGroup(
      tabGroupData,
      targetWindow
    );
    this.forgetClosedTabGroup(source, tabGroupId);

    Glean.tabgroup.groupInteractions.open_recent.add(1);

    let isVerticalMode = targetWindow.gBrowser.tabContainer.verticalMode;
    Glean.tabgroup.reopen.record({
      id: tabGroupId,
      source: TabMetrics.METRIC_SOURCE.RECENT_TABS,
      type: TabMetrics.METRIC_REOPEN_TYPE.DELETED,
      layout: isVerticalMode
        ? TabMetrics.METRIC_TABS_LAYOUT.VERTICAL
        : TabMetrics.METRIC_TABS_LAYOUT.HORIZONTAL,
    });

    group.select();
    return group;
  }

  /**
   * Re-open a saved tab group.
   * Note that this method does not require passing a window source, as saved
   * tab groups are independent of windows.
   * Attempting to open a saved tab group in a private window will raise an error.
   *
   * @param {string} tabGroupId
   *        The unique ID of the group to restore.
   * @param {BrowserWindow} [targetWindow] defaults to the top window if not specified.
   * @param {object} [options]
   * @param {string} [options.source]
   *        Where the group was reopened from, for metrics purposes.
   * @returns {MozTabbrowserTabGroup}
   *   a reference to the restored tab group in a browser window.
   */
  openSavedTabGroup(
    tabGroupId,
    targetWindow,
    { source = TabMetrics.METRIC_SOURCE.UNKNOWN } = {}
  ) {
    if (!targetWindow) {
      targetWindow = this.#getTopWindow();
    }
    if (!this.#windowIds.get(targetWindow)) {
      throw Components.Exception(
        "Target window is not tracked",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    let isVerticalMode = targetWindow.gBrowser.tabContainer.verticalMode;
    Glean.tabgroup.reopen.record({
      id: tabGroupId,
      source,
      layout: isVerticalMode
        ? TabMetrics.METRIC_TABS_LAYOUT.VERTICAL
        : TabMetrics.METRIC_TABS_LAYOUT.HORIZONTAL,
      type: TabMetrics.METRIC_REOPEN_TYPE.SAVED,
    });
    if (source == TabMetrics.METRIC_SOURCE.SUGGEST) {
      Glean.tabgroup.groupInteractions.open_suggest.add(1);
    } else if (source == TabMetrics.METRIC_SOURCE.TAB_OVERFLOW_MENU) {
      Glean.tabgroup.groupInteractions.open_tabmenu.add(1);
    } else if (source == TabMetrics.METRIC_SOURCE.APP_MENU_GROUP_LIST) {
      Glean.tabgroup.groupInteractions.open_appmenu_list.add(1);
    } else if (source == TabMetrics.METRIC_SOURCE.TOOLBAR_GROUP_LIST) {
      Glean.tabgroup.groupInteractions.open_toolbar_list.add(1);
    } else if (source == TabMetrics.METRIC_SOURCE.RECENT_TABS) {
      Glean.tabgroup.groupInteractions.open_recent.add(1);
    }

    if (PrivateBrowsingUtils.isWindowPrivate(targetWindow)) {
      throw Components.Exception(
        "Cannot open a saved tab group in a private window",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    let tabGroupData = this.getSavedTabGroup(tabGroupId);
    if (!tabGroupData) {
      throw Components.Exception(
        "No saved tab group with specified id",
        Cr.NS_ERROR_INVALID_ARG
      );
    }

    // If this saved tab group is present in a closed window, then we need to
    // remove references to this saved tab group from that closed window. The
    // result should be as if the saved tab group "moved" from the closed window
    // into the `targetWindow`.
    if (tabGroupData.windowClosedId) {
      let closedWinData = this.#getClosedWindowDataByClosedId(
        tabGroupData.windowClosedId
      );
      if (closedWinData) {
        this.#removeSavedTabGroupFromClosedWindow(
          closedWinData,
          tabGroupData.id
        );
      }
    }

    let group = this.#createTabsForSavedOrClosedTabGroup(
      tabGroupData,
      targetWindow
    );
    this.forgetSavedTabGroup(tabGroupId, "reopened");

    group.select();
    this.#log.debug(
      `openSavedTabGroup, reopened ${group.id} with ${group.tabs.length} tabs`
    );
    return group;
  }

  /**
   * @param {ClosedTabGroupStateData|SavedTabGroupStateData} tabGroupData
   * @param {BrowserWindow} targetWindow
   * @returns {MozTabbrowserTabGroup}
   */
  #createTabsForSavedOrClosedTabGroup(tabGroupData, targetWindow) {
    let tabDataList = tabGroupData.tabs.map(tab => tab.state);
    let tabs = targetWindow.gBrowser.createTabsForSessionRestore(
      true,
      0, // TODO Bug 1933113 - Save tab group position and selected tab with saved tab group data
      tabDataList,
      [tabGroupData],
      tabGroupData.splitViews
    );

    this.#restoreTabs(targetWindow, tabs, tabDataList, 0);
    return tabs[0].group;
  }

  /**
   * Remove tab groups from the closedGroups list that have no tabs associated
   * with them.
   *
   * This can sometimes happen because tab groups are immediately
   * added to closedGroups on closing, before the complete history of the tabs
   * within the group have been processed. If it is later determined that none
   * of the tabs in the group were "worth saving", the group will be empty.
   * This can also happen if a user "undoes" the last closed tab in a closed tab
   * group.
   *
   * See: bug1933966, bug1933485
   *
   * @param {WindowStateData} winData
   */
  #cleanupOrphanedClosedGroups(winData) {
    if (!winData.closedGroups) {
      return;
    }
    for (let index = winData.closedGroups.length - 1; index >= 0; index--) {
      if (winData.closedGroups[index].tabs.length === 0) {
        let [closedGroup] = winData.closedGroups.splice(index, 1);
        this.#forgetLastClosedTabGroup(winData, closedGroup.id);
        this.#closedObjectsChanged = true;
      }
    }
  }

  /**
   * Stops Reopen Closed Tab from offering a closed or saved tab group that no
   * longer exists.
   *
   * @param {WindowStateData} winData
   * @param {string} tabGroupId
   *        The ID of the closed or saved tab group that was removed.
   */
  #forgetLastClosedTabGroup(winData, tabGroupId) {
    if (winData.lastClosedTabGroupId == tabGroupId) {
      winData.lastClosedTabGroupId = null;
      winData._lastClosedTabGroupCount = -1;
    }
  }

  /**
   * @param {WindowStateData} closedWinData
   * @param {string} tabGroupId
   * @returns {void} modifies the data in argument `closedWinData`
   */
  #removeSavedTabGroupFromClosedWindow(closedWinData, tabGroupId) {
    removeWhere(closedWinData.groups, tabGroup => tabGroup.id == tabGroupId);
    removeWhere(closedWinData.tabs, tab => tab.groupId == tabGroupId);
    this.#closedObjectsChanged = true;
  }

  /**
   * Determines whether the passed version number is compatible with
   * the current version number of the SessionStore.
   *
   * @param {Array} version
   *        The format and version of the file, e.g. ["sessionrestore", 1]
   */
  isFormatVersionCompatible(version) {
    if (!version) {
      return false;
    }
    if (!Array.isArray(version)) {
      // Improper format.
      return false;
    }
    if (version[0] != "sessionrestore") {
      // Not a Session Restore file.
      return false;
    }
    let number = Number.parseFloat(version[1]);
    if (Number.isNaN(number)) {
      return false;
    }
    return number <= FORMAT_VERSION;
  }

  /**
   * The parsed contents of session.schema.json, loaded by the first
   * validateState call.
   *
   * @type {Promise<object>|null}
   */
  #stateSchemaPromise = null;

  /**
   * Validates that a state object matches the schema
   * defined in browser/components/sessionstore/session.schema.json
   *
   * @param {object} [state] State object to validate. If not provided,
   *   will validate the current session state.
   * @returns {Promise} A promise which resolves to a validation result object
   */
  async validateState(state) {
    if (!state) {
      state = this.getCurrentState();
      // Don't include the last session state in getBrowserState().
      delete state.lastSessionState;
      // Don't include any deferred initial state.
      delete state.deferredInitialState;
    }
    this.#stateSchemaPromise ??= fetch(
      "moz-src:///browser/components/sessionstore/session.schema.json"
    ).then(rsp => rsp.json());
    const schema = await this.#stateSchemaPromise;

    let result;
    try {
      result = lazy.JsonSchema.validate(state, schema);
    } catch (ex) {
      console.error(`Error validating session state: ${ex.message}`, ex);
    }
    return result;
  }

  /**
   * The index into `tabData.entries` of the history entry a saved tab was
   * showing. `tabData.index` is one-based and absent for a tab that never
   * navigated, in which case the tab was showing its last entry.
   *
   * @param {TabStateData} tabData
   * @returns {number} A zero-based index.
   */
  historyIndex(tabData) {
    return (tabData.index || tabData.entries.length) - 1;
  }
}

export const SessionStore = new _SessionStore();

/**
 * Priority queue that keeps track of a list of tabs to restore and returns
 * the tab we should restore next, based on priority rules. We decide between
 * pinned, visible and hidden tabs in that and FIFO order. Hidden tabs are only
 * restored with restore_hidden_tabs=true.
 */
var TabRestoreQueue = {
  // The separate buckets used to store tabs.
  tabs: { priority: [], visible: [], hidden: [] },

  // Preferences used by the TabRestoreQueue to determine which tabs
  // are restored automatically and which tabs will be on-demand.
  prefs: {
    // Lazy getter that returns whether tabs are restored on demand.
    get restoreOnDemand() {
      let updateValue = () => {
        let value = Services.prefs.getBoolPref(PREF);
        let definition = { value, configurable: true };
        Object.defineProperty(this, "restoreOnDemand", definition);
        return value;
      };

      const PREF = "browser.sessionstore.restore_on_demand";
      Services.prefs.addObserver(PREF, updateValue);
      return updateValue();
    },

    // Lazy getter that returns whether pinned tabs are restored on demand.
    get restorePinnedTabsOnDemand() {
      let updateValue = () => {
        let value = Services.prefs.getBoolPref(PREF);
        let definition = { value, configurable: true };
        Object.defineProperty(this, "restorePinnedTabsOnDemand", definition);
        return value;
      };

      const PREF = "browser.sessionstore.restore_pinned_tabs_on_demand";
      Services.prefs.addObserver(PREF, updateValue);
      return updateValue();
    },

    // Lazy getter that returns whether we should restore hidden tabs.
    get restoreHiddenTabs() {
      let updateValue = () => {
        let value = Services.prefs.getBoolPref(PREF);
        let definition = { value, configurable: true };
        Object.defineProperty(this, "restoreHiddenTabs", definition);
        return value;
      };

      const PREF = "browser.sessionstore.restore_hidden_tabs";
      Services.prefs.addObserver(PREF, updateValue);
      return updateValue();
    },
  },

  // Resets the queue and removes all tabs.
  reset() {
    this.tabs = { priority: [], visible: [], hidden: [] };
  },

  // Adds a tab to the queue and determines its priority bucket.
  add(tab) {
    let { priority, hidden, visible } = this.tabs;

    if (tab.pinned) {
      priority.push(tab);
    } else if (tab.hidden) {
      hidden.push(tab);
    } else {
      visible.push(tab);
    }
  },

  // Removes a given tab from the queue, if it's in there.
  remove(tab) {
    let { priority, hidden, visible } = this.tabs;

    // We'll always check priority first since we don't
    // have an indicator if a tab will be there or not.
    let set = priority;
    let index = set.indexOf(tab);

    if (index == -1) {
      set = tab.hidden ? hidden : visible;
      index = set.indexOf(tab);
    }

    if (index > -1) {
      set.splice(index, 1);
    }
  },

  // Returns and removes the tab with the highest priority.
  shift() {
    let set;
    let { priority, hidden, visible } = this.tabs;

    let { restoreOnDemand, restorePinnedTabsOnDemand } = this.prefs;
    let restorePinned = !(restoreOnDemand && restorePinnedTabsOnDemand);
    if (restorePinned && priority.length) {
      set = priority;
    } else if (!restoreOnDemand) {
      if (visible.length) {
        set = visible;
      } else if (this.prefs.restoreHiddenTabs && hidden.length) {
        set = hidden;
      }
    }

    return set && set.shift();
  },

  // Moves a given tab from the 'hidden' to the 'visible' bucket.
  hiddenToVisible(tab) {
    let { hidden, visible } = this.tabs;
    let index = hidden.indexOf(tab);

    if (index > -1) {
      hidden.splice(index, 1);
      visible.push(tab);
    }
  },

  // Moves a given tab from the 'visible' to the 'hidden' bucket.
  visibleToHidden(tab) {
    let { visible, hidden } = this.tabs;
    let index = visible.indexOf(tab);

    if (index > -1) {
      visible.splice(index, 1);
      hidden.push(tab);
    }
  },

  /**
   * Returns true if the passed tab is in one of the sets that we're
   * restoring content in automatically.
   *
   * @param {MozTabbrowserTab} tab
   *        The tab to check
   * @returns {boolean}
   *          Whether the tab's content will be restored automatically
   */
  willRestoreSoon(tab) {
    let { priority, hidden, visible } = this.tabs;
    let { restoreOnDemand, restorePinnedTabsOnDemand, restoreHiddenTabs } =
      this.prefs;
    let restorePinned = !(restoreOnDemand && restorePinnedTabsOnDemand);
    let candidateSet = [];

    if (restorePinned && priority.length) {
      candidateSet.push(...priority);
    }

    if (!restoreOnDemand) {
      if (visible.length) {
        candidateSet.push(...visible);
      }

      if (restoreHiddenTabs && hidden.length) {
        candidateSet.push(...hidden);
      }
    }

    return candidateSet.indexOf(tab) > -1;
  },
};

// A map storing a closed window's state data until it goes aways (is GC'ed).
// This ensures that API clients can still read (but not write) states of
// windows they still hold a reference to but we don't.
var DyingWindowCache = {
  _data: new WeakMap(),

  has(window) {
    return this._data.has(window);
  },

  get(window) {
    return this._data.get(window);
  },

  set(window, data) {
    this._data.set(window, data);
  },

  remove(window) {
    this._data.delete(window);
  },
};

// A weak set of dirty windows. We use it to determine which windows we need to
// recollect data for when getCurrentState() is called.
var DirtyWindows = {
  _data: new WeakMap(),

  has(window) {
    return this._data.has(window);
  },

  add(window) {
    return this._data.set(window, true);
  },

  remove(window) {
    this._data.delete(window);
  },

  clear(_window) {
    this._data = new WeakMap();
  },
};

// The state from the previous session (after restoring pinned tabs). This
// state is persisted and passed through to the next session during an app
// restart to make the third party add-on warning not trash the deferred
// session
var LastSession = {
  _state: null,

  get canRestore() {
    return !!this._state;
  },

  getState() {
    return this._state;
  },

  setState(state) {
    this._state = state;
  },

  clear(silent = false) {
    if (this._state) {
      this._state = null;
      if (!silent) {
        Services.obs.notifyObservers(null, NOTIFY_LAST_SESSION_CLEARED);
      }
    }
  },
};

/**
 * The nsIBaseWindow for a chrome window, which unlike window.screenX/Y and
 * window.moveTo() deals in device and desktop pixels rather than in CSS pixels.
 *
 * Throws for a window whose docshell is gone, as window.screenX/Y also do.
 *
 * @param {BrowserWindow} win
 * @returns {nsIBaseWindow}
 */
function getBaseWindow(win) {
  return win.docShell.treeOwner.QueryInterface(Ci.nsIBaseWindow);
}

/**
 * @template T
 * @param {T[]} array
 * @param {function(T):boolean} predicate
 */
function removeWhere(array, predicate) {
  for (let i = array.length - 1; i >= 0; i--) {
    if (predicate(array[i])) {
      array.splice(i, 1);
    }
  }
}

// Exposed for tests
export const _LastSession = LastSession;
