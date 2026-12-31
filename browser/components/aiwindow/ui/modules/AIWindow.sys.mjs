/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * @import {SmartbarInput} from "chrome://browser/content/urlbar/SmartbarInput.mjs"
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { AIFeature } from "chrome://global/content/ml/AIFeature.sys.mjs";

export const AIWINDOW_URL = "chrome://browser/content/aiwindow/aiWindow.html";
const AIWINDOW_URI = Services.io.newURI(AIWINDOW_URL);
const FIRSTRUN_URL = "chrome://browser/content/aiwindow/firstrun.html";
const FIRSTRUN_URI = Services.io.newURI(FIRSTRUN_URL);
const PREF_SMARTWINDOW_ENABLED = "browser.smartwindow.enabled";
const PREF_SMARTWINDOW_CONSENT_TIME = "browser.smartwindow.tos.consentTime";
const PREF_SMARTWINDOW_LAST_USAGE_TIME =
  "browser.smartwindow.lastSmartWindowUsageTime";
const PREF_AI_CONTROL_SMARTWINDOW = "browser.ai.control.smartWindow";
const PREF_AI_CONTROL_DEFAULT = "browser.ai.control.default";
const PREF_MEMORIES_CONVERSATION =
  "browser.smartwindow.memories.generateFromConversation";
const PREF_MEMORIES_HISTORY =
  "browser.smartwindow.memories.generateFromHistory";
const PREF_SEMANTIC_HISTORY_SMARTWINDOW_FEATURE_GATE =
  "places.semanticHistory.smartwindow.featureGate";
const PREF_FIRSTRUN_HAS_COMPLETED = "browser.smartwindow.firstrun.hasCompleted";

const lazy = XPCOMUtils.declareLazy({
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  AITabCreationNotification:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabCreationNotification.sys.mjs",
  GuestsDisabledNotification:
    "moz-src:///browser/components/aiwindow/ui/modules/GuestsDisabledNotification.sys.mjs",
  getAllModelsData:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  getTabWithURL:
    "moz-src:///browser/components/aiwindow/models/TabUtils.sys.mjs",
  AIWindowTabStatesManager:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowTabStatesManager.sys.mjs",
  AIWindowMenu:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowMenu.sys.mjs",
  AIWindowToolbarButtons:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowToolbarButtons.sys.mjs",
  AccessService:
    "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs",
  AuthImplSelector:
    "moz-src:///browser/components/aiwindow/models/auth/AuthImplSelector.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  FxaSignedInWatcher:
    "moz-src:///browser/components/aiwindow/models/auth/FxaSignedInWatcher.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  HomePage: "resource:///modules/HomePage.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  ChatConversation:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs",
  ChatStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  createAITab:
    "moz-src:///browser/components/aiwindow/models/tools/GeneratePageTool.sys.mjs",
  MemoryStore:
    "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs",
  NewTabPagePreloading:
    "moz-src:///browser/components/tabbrowser/NewTabPagePreloading.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  SearchUIUtils: "moz-src:///browser/components/search/SearchUIUtils.sys.mjs",
  SessionStartup:
    "moz-src:///browser/components/sessionstore/SessionStartup.sys.mjs",
  MemoriesSchedulers:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesSchedulers.sys.mjs",
  MonitorAgent:
    "moz-src:///browser/components/aiwindow/models/agents/MonitorAgent.sys.mjs",
  ResearchAgent:
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs",
  SmartActionsHistory:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsHistory.sys.mjs",
  SmartActionsToolbar:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs",
  SmartWindowLocation:
    "moz-src:///browser/components/aiwindow/models/SmartWindowLocation.sys.mjs",
  SmartWindowTelemetry:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowTelemetry.sys.mjs",
  TelemetryScheduler:
    "moz-src:///browser/components/aiwindow/models/TelemetryManager.sys.mjs",
  hasFirstrunCompleted: {
    pref: PREF_FIRSTRUN_HAS_COMPLETED,
    onUpdate: (_pref, _previous, hasCompleted) =>
      hasCompleted && AIWindow._startSchedulers(),
  },
});

/**
 * AI Window Service
 */

export const AIWindow = {
  _initialized: false,
  _windowStates: new WeakMap(),
  _aiWindowMenu: null,

  /**
   * A WeakMap<window, AIWindowTabStatesManager> that keeps references
   * of AIWindowTabStatesManager per window.
   */
  _aiWindowTabStateManagers: new WeakMap(),

  /**
   * Handles startup tasks
   */

  init(win) {
    if (!this._windowStates.has(win)) {
      this._windowStates.set(win, {});
      lazy.AIWindowToolbarButtons.updateWindow(win);
      lazy.SmartActionsToolbar.init(win);
      const windowArgs = win?.arguments?.[1];
      if (
        windowArgs instanceof Ci.nsIPropertyBag2 &&
        windowArgs.hasKey("aiwindow-trigger")
      ) {
        this.recordOpenWindowTelemetry(
          windowArgs.getPropertyAsAString("aiwindow-trigger"),
          win
        );
      }
    }

    if (
      !this._aiWindowTabStateManagers.has(win) &&
      this.isAIWindowActive(win)
    ) {
      this._aiWindowTabStateManagers.set(
        win,
        new lazy.AIWindowTabStatesManager(win)
      );
      this._markActiveStart(win);
      lazy.GuestsDisabledNotification.maybeShow(win);

      // Check scheduler startup for every AI window. Otherwise, if a non-AI
      // window initialized first (e.g. on startup), the first AI window
      // would never start the memories schedulers. Defer until delayed startup
      // so MemoriesManager sees this window as ready before starting the schedulers.
      win.delayedStartupPromise.then(() => this._startSchedulers());
    }

    if (this._initialized) {
      return;
    }

    lazy.PlacesUtils.observers.addListener(
      ["page-removed", "history-cleared"],
      this.handlePlacesEvents
    );
    // Kept after uninit, since history can clear as Firefox closes.
    lazy.PlacesUtils.observers.addListener(["history-cleared"], () =>
      lazy.SmartActionsHistory.clear().catch(console.error)
    );

    ChromeUtils.defineLazyGetter(AIWindow, "chatStore", () => lazy.ChatStore);
    lazy.AuthProvider.addEventListener(
      "AuthProvider:Logout",
      this.onAuthProviderLogout
    );
    lazy.SmartWindowTelemetry.init();
    lazy.AccessService.init();
    lazy.GuestsDisabledNotification.init();
    lazy.getAllModelsData(); // loads model data into cache for about:preferences
    lazy.NimbusFeatures.smartWindow.onUpdate(this.onNimbusUpdate);
    this._initialized = true;
    lazy.AIWindowToolbarButtons.init();
  },

  _startSchedulers() {
    lazy.MemoriesSchedulers.maybeRunAndSchedule();
    lazy.TelemetryScheduler.maybeInit();
    lazy.SmartWindowLocation.refresh();
  },

  handlePlacesEvents(events) {
    for (const event of events) {
      switch (event.type) {
        case "page-removed":
          // NOTE: event.isPartialVisistsRemoval is not mispelled, there's a typo
          // in tools/@types/generated/lib.gecko.dom.d.ts:~2932 (interface PlacesVisitRemovedInit)
          if (
            event.reason == PlacesVisitRemoved.REASON_DELETED &&
            !event.isPartialVisistsRemoval
          ) {
            lazy.ChatStore.deleteUrlFromMessages(event.url);
          }
          break;

        case "history-cleared":
          lazy.ChatStore.deleteAllUrlsFromMessages();
          break;
      }
    }
  },

  uninit() {
    if (!this._initialized) {
      return;
    }
    lazy.AuthProvider.removeEventListener(
      "AuthProvider:Logout",
      this.onAuthProviderLogout
    );
    lazy.AIWindowToolbarButtons.uninit();

    lazy.PlacesUtils.observers.removeListener(
      ["page-removed", "history-cleared"],
      this.handlePlacesEvents
    );

    lazy.NimbusFeatures.smartWindow.offUpdate(this.onNimbusUpdate);
    lazy.GuestsDisabledNotification.uninit();
    lazy.AccessService.uninit();

    this._initialized = false;
  },

  onNimbusUpdate() {
    if (lazy.NimbusFeatures.smartWindow.getVariable("enabled")) {
      Services.prefs.setBoolPref(PREF_SMARTWINDOW_ENABLED, true);
    }
    lazy.AuthImplSelector.applyNimbusAuthImpl();
  },

  onAuthProviderLogout() {
    AIWindow._onAccountLogout();
  },

  // Switches all active AI Windows back to classic mode when the user signs out.
  _onAccountLogout() {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      if (!win.closed && this.isAIWindowActive(win)) {
        this.toggleAIWindow(win, false);
      }
    }
  },

  // Checks if there are any open AI Windows. It's used to determine if certain
  // operations (like Account sign-out warnings) need to account for active AI
  // Window sessions.
  hasActiveAIWindows() {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      if (!win.closed && this.isAIWindowActiveAndEnabled(win)) {
        return true;
      }
    }
    return false;
  },

  _reconcileNewTabPages(win, newTabPref, homePagePref) {
    const newTabURI = Services.io.newURI(win.BROWSER_NEW_TAB_URL);
    const aboutNewTabURI = Services.io.newURI("about:newtab");
    const aboutHomeURI = Services.io.newURI("about:home");

    const newTabPrefURI = Services.io.newURI(newTabPref);
    const homePagePrefURIs = lazy.HomePage.parseCustomHomepageURLs(
      homePagePref
    ).flatMap(url => {
      try {
        return [Services.io.newURI(url)];
      } catch {
        return [];
      }
    });

    const triggeringPrincipal =
      Services.scriptSecurityManager.getSystemPrincipal();

    for (let tab of win.gBrowser.tabs) {
      const browser = tab.linkedBrowser;
      if (!browser?.currentURI) {
        continue;
      }

      const currentURI = browser.currentURI;

      if (
        currentURI.equalsExceptRef(newTabPrefURI) ||
        currentURI.equalsExceptRef(aboutNewTabURI) ||
        currentURI.equalsExceptRef(aboutHomeURI) ||
        homePagePrefURIs.some(uri => currentURI.equalsExceptRef(uri))
      ) {
        if (this.hasActiveChatInBrowser(browser)) {
          continue;
        }
        browser.loadURI(newTabURI, { triggeringPrincipal });
      }
    }
  },

  hasActiveChatInBrowser(browser) {
    return !!lazy.AIWindowUI.findAiWindow(browser)?.classList.contains(
      "chat-active"
    );
  },

  _onAIWindowEnabledPrefChange() {
    lazy.AIWindowToolbarButtons.updateRegistrations();
    lazy.SmartActionsToolbar.updateAll();
    Services.prefs.setBoolPref(
      PREF_SEMANTIC_HISTORY_SMARTWINDOW_FEATURE_GATE,
      this.isAvailable
    );
    if (!this.isAvailable) {
      this._onAccountLogout();
    }
    lazy.MonitorAgent.onBlockedStateChanged().catch(console.error);
    lazy.ResearchAgent.onBlockedStateChanged().catch(console.error);
  },

  get isDefaultWindow() {
    return (
      this.AIWindowEnabledPref &&
      this.isAIWindowEnabled() &&
      Services.prefs.getBoolPref("browser.smartwindow.isDefaultWindow", false)
    );
  },

  shouldOpenAsSmartWindow() {
    if (
      !this.isDefaultWindow ||
      lazy.PrivateBrowsingUtils.permanentPrivateBrowsing
    ) {
      return false;
    }
    return true;
  },

  /**
   * Registered under the `browser-first-window-ready` category, so it runs
   * exactly once per session after the first browser window finishes loading.
   * When the user has chosen Smart Window as their default, promote that
   * first window to Smart (prompting for sign-in if needed).
   *
   * @param {Window} win The first browser window for the session.
   */
  async onFirstWindowReady(win) {
    if (
      !this.shouldOpenAsSmartWindow() ||
      lazy.PrivateBrowsingUtils.isWindowPrivate(win) ||
      lazy.SessionStartup.willRestore()
    ) {
      return;
    }

    this.recordLaunchCommandTelemetry("startup", false);

    if (this.isAIWindowActive(win)) {
      // Window already opened as Smart via the BrowserContentHandler
      // startup gate, which uses ToU consentTime as a synchronous proxy for
      // "previously signed in". Verify the actual auth state now and prompt
      // sign-in if the user has since logged out — without this, signed-out
      // users would get a Smart Window with broken auth-gated features.
      await lazy.AuthProvider.maybeSignIn(win.gBrowser.selectedBrowser);
      return;
    }
    await this._authorizeAndToggleWindow(win, "startup", {
      where: "current",
    });
  },

  /**
   * Records the current time (in seconds) as the last time a Smart Window was
   * in use. Called whenever a Smart Window goes away — either by switching back
   * to classic or by closing the window — so message targeting can measure how
   * long it has been since the user last had a Smart Window open.
   */
  _recordSmartWindowUsage() {
    Services.prefs.setIntPref(
      PREF_SMARTWINDOW_LAST_USAGE_TIME,
      Math.floor(Date.now() / 1000)
    );
  },

  /**
   * Sets options for new AI Window if new or inherited conditions are met
   *
   * @param {object} options Used in BrowserWindowTracker.openWindow
   * @param {object} options.openerWindow Window making the BrowserWindowTracker.openWindow call
   * @param {nsIMutableArray} [options.args] Array of arguments to pass to new window
   * @param {boolean} [options.aiWindow] Should new window be AI Window (true), Classic Window (false), or inherited from opener (undefined, default)
   * @param {boolean} [options.private] Should new window be Private Window
   * @param {string} [options.restoreSessionURL] URL of the selected tab being restored
   *
   * @returns {nsIMutableArray}
   *   Updated arguments array with additional `extraOptions` added for
   *   the AI Window.
   */
  handleAIWindowOptions({
    openerWindow,
    args,
    aiWindow = undefined,
    private: isPrivate = false,
    restoreSessionURL = "",
  } = {}) {
    // Indicates whether the new window should inherit AI Window state from opener window
    const canInheritAIWindow =
      this.isAIWindowActiveAndEnabled(openerWindow) &&
      !isPrivate &&
      typeof aiWindow === "undefined";

    const willOpenAIWindow =
      (aiWindow && this.isAIWindowEnabled()) || canInheritAIWindow;

    if (!willOpenAIWindow) {
      return args;
    }

    args ??= Cc["@mozilla.org/array;1"].createInstance(Ci.nsIMutableArray);

    let initialURL = "";
    if (!args.length) {
      const aiWindowURI = Cc["@mozilla.org/supports-string;1"].createInstance(
        Ci.nsISupportsString
      );
      if (!restoreSessionURL) {
        initialURL = this.initialStartupURL;
      }
      aiWindowURI.data = initialURL;
      args.appendElement(aiWindowURI);
    } else if (!restoreSessionURL) {
      // args was already populated by the caller (e.g. BrowserContentHandler
      // at startup). Extract the URL so willOpenImmersive can match it.
      try {
        const firstArg = args.queryElementAt(0, Ci.nsISupportsString);
        initialURL = firstArg.data.split("|")[0] ?? "";
      } catch (e) {}
    }

    let propBag;
    try {
      propBag = args.length > 1 && args.queryElementAt(1, Ci.nsIPropertyBag2);
    } catch (e) {
      console.error(
        new Error(
          "Tried to create AI window but property bag argument is wrong"
        ),
        propBag
      );
      return args;
    }
    if (!propBag) {
      propBag = Cc["@mozilla.org/hash-property-bag;1"].createInstance(
        Ci.nsIWritablePropertyBag2
      );
      args.appendElement(propBag);
    }

    propBag.setPropertyAsBool("ai-window", true);
    if (canInheritAIWindow) {
      propBag.setPropertyAsAString("aiwindow-trigger", "new_window");
    }
    const willOpenImmersive = this.immersiveViewURIs.some(
      uri => uri.spec == (initialURL || restoreSessionURL)
    );
    if (willOpenImmersive) {
      propBag.setPropertyAsBool("aiwindow-immersive-view", true);
    }

    return args;
  },

  /**
   * Is current window an AI Window
   *
   * @param {Window} win current Window
   * @returns {boolean} whether current Window is an AI Window
   */
  isAIWindowActive(win) {
    return !!win && win.document.documentElement.hasAttribute("ai-window");
  },

  /**
   * Whether AI Window is allowed by the feature pref and not blocked by AI Controls.
   *
   * @returns {boolean} whether AI Window is enabled
   */
  isAIWindowEnabled() {
    return this.isAvailable;
  },

  isAIWindowActiveAndEnabled(win) {
    return this.isAIWindowActive(win) && this.isAIWindowEnabled();
  },

  /**
   * Check if window is being opened as an AI Window.
   *
   * @param {Window} win - The window to check
   * @returns {boolean} whether the window is being opened as an AI Window
   */
  isOpeningAIWindow(win) {
    const windowArgs = win?.arguments?.[1];
    if (!(windowArgs instanceof Ci.nsIPropertyBag2)) {
      return false;
    }

    return windowArgs.hasKey("ai-window");
  },

  /**
   * Is AI Window content page active
   *
   * @param {nsIURI} uri current URI
   * @returns {boolean} whether AI Window content page is active
   */
  isAIWindowContentPage(uri) {
    return (
      AIWINDOW_URI.equalsExceptRef(uri) || FIRSTRUN_URI.equalsExceptRef(uri)
    );
  },

  /**
   * Is the given URI the Smart Window new tab page. Unlike
   * isAIWindowContentPage, this excludes the firstrun page.
   *
   * @param {nsIURI} uri current URI
   * @returns {boolean} whether the URI is the Smart Window new tab page
   */
  isAIWindowNewTabPage(uri) {
    return AIWINDOW_URI.equalsExceptRef(uri);
  },

  /**
   * @param {MozTabbrowserTab} tab
   * @returns {?string}
   */
  getChatTabConversationId(tab) {
    const uri = tab.linkedBrowser?.currentURI;
    if (!uri || !this.isAIWindowNewTabPage(uri)) {
      return null;
    }
    return (
      this._aiWindowTabStateManagers
        .get(tab.documentGlobal)
        ?.getTabConversationId(tab) ?? null
    );
  },

  /**
   * Adds the AI Window app menu options
   *
   * @param {Event} event - History menu click event
   * @param {Window} win - current Window reference
   *
   * @returns {Promise} - Resolves when menu is done being added
   */
  appMenu(event, win) {
    if (!this._aiWindowMenu) {
      this._aiWindowMenu = new lazy.AIWindowMenu();
    }

    return this._aiWindowMenu.addMenuitems(event, win);
  },

  get newTabURL() {
    return AIWINDOW_URL;
  },

  get firstrunURL() {
    return FIRSTRUN_URL;
  },

  /**
   * The URL to load when opening an AI Window from scratch — either the
   * firstrun page (if the user hasn't been through it yet) or the regular
   * Smart Window new tab.
   *
   * @returns {string}
   */
  get initialStartupURL() {
    return lazy.hasFirstrunCompleted ? AIWINDOW_URL : FIRSTRUN_URL;
  },

  /**
   * Performs a search in the default search engine with
   * passed query, in the current tab unless told otherwise.
   *
   * @param {string} query
   * @param {Window} window
   * @param {?nsISearchEngine} [defaultEngine] - The default search engine, when
   *   the caller has already looked it up. Passing it means nothing is awaited
   *   before the navigation starts.
   * @param {object} [options]
   * @param {string} [options.sapSource] - Where the search came from, for
   *   telemetry, as a key of BrowserSearchTelemetry.KNOWN_SEARCH_SOURCES.
   * @param {string} [options.where] - Where to open the results, as for
   *   openLinkIn. The sidebar keeps the focus only for the current tab.
   * @param {?boolean} [options.inBackground] - Whether a new tab opens in the
   *   background, or null for browser.tabs.loadInBackground.
   * @returns {Promise<MozBrowser>} The browser selected once the search started,
   *   which it loads in unless that's in the background or another window.
   */
  async performSearch(
    query,
    window,
    defaultEngine,
    {
      sapSource = "smartwindow_assistant",
      where = "current",
      inBackground = false,
    } = {}
  ) {
    const triggeringPrincipal =
      Services.scriptSecurityManager.getSystemPrincipal();

    await lazy.SearchUIUtils.loadSearch({
      window,
      searchText: query,
      where,
      triggeringPrincipal,
      policyContainer: null,
      inBackground,
      engine: defaultEngine,
      searchUrlType: null,
      sapSource,
      avoidBrowserFocus: where == "current",
    });
    const browser = window.gBrowser.selectedBrowser;
    if (where == "current") {
      await lazy.AIWindowUI.focusSidebar(window);
    }
    return browser;
  },

  /**
   * Moves a full-page AI Window conversation into the sidebar.
   *
   * @param {Window} win
   * @param {object} tab
   * @returns {Promise<XULElement|null>}
   */
  async moveConversationToSidebar(win, tab) {
    return lazy.AIWindowUI.moveFullPageToSidebar(win, tab);
  },

  focusSidebar(win) {
    return lazy.AIWindowUI.focusSidebar(win);
  },

  /**
   * Opens the sidebar with the given conversation and continues streaming
   * the model response after a tool result.
   *
   * @param {Window} win
   * @param {ChatConversation} conversation
   */
  openSidebarAndContinue(win, conversation) {
    lazy.AIWindowUI.openSidebar(win, conversation);
    lazy.AIWindowUI.focusSidebar(win);

    const aiBrowser = win.document.getElementById(lazy.AIWindowUI.BROWSER_ID);
    const aiWindow = lazy.AIWindowUI.findAiWindow(aiBrowser);
    if (aiWindow) {
      aiWindow.reloadAndContinue(conversation);
      return;
    }

    // Sidebar content isn't ready; set a flag for it to pick up on load
    aiBrowser?.setAttribute("data-continue-streaming", "true");
  },

  /**
   * Creates a Smart Page from the given tabs without involving a chat. The
   * window shows its progress in an infobar, then offers to open it or says it
   * could not be created. Closing the window stops creation.
   *
   * @param {Window} win
   * @param {string[]} urls - Non-http(s) URLs are dropped since the model
   *   cannot read them.
   * @param {"tab_list"|"tab_group"|"toolbar"} source - Where the page was
   *   requested from, for telemetry.
   * @param {object} [options]
   * @param {string} [options.focus] - What the page focuses on, like "Plan a
   *   weekend in Lisbon".
   * @param {string} [options.title] - What to call the page while it is
   *   created. Defaults to the title of the most recently used source page.
   * @returns {Promise<?string>} The id of the conversation of its own that the
   *   page keeps, or null when none was made.
   */
  async createAITab(win, urls, source, { focus, title } = {}) {
    const pageUrls = lazy.AITab.selectContextUrls(urls);
    if (!pageUrls.length) {
      return null;
    }

    const generation = new AbortController();
    const stop = () => generation.abort();
    win.addEventListener("unload", stop);

    const notification = new lazy.AITabCreationNotification(win);
    await notification.showCreating({
      onStop: stop,
      title: title ?? lazy.getTabWithURL(pageUrls[0])?.label,
    });

    // A conversation of its own, so the page is built from these tabs alone
    // and none of the user's chats ends up owning it.
    const conversation = new lazy.ChatConversation({});
    conversation.aitabSource = source;
    let result;
    try {
      result = await lazy.createAITab(
        { url_list: pageUrls, focus },
        conversation,
        generation.signal
      );
    } catch (error) {
      console.error("Failed to create a Smart Page:", error);
    } finally {
      win.removeEventListener("unload", stop);
    }

    if (generation.signal.aborted) {
      return null;
    }
    if (result?.errorCode == "content_related") {
      await notification.showDeclined(pageUrls.length);
      return null;
    }
    if (!result?.uiData) {
      await notification.showFailed();
      return null;
    }
    await notification.showReady(result.uiData.properties);
    return conversation.id;
  },

  /**
   * Records that a Smart Window was opened.
   *
   * @param {string} trigger - The reason the Smart Window was opened: switch,
   *   menu, new_window, open_browser, undo_close, keyboard_shortcut, settings,
   *   bedrock, asrouter, or other. Messaging surfaces append their own
   *   value as asrouter-<source>
   * @param {ChromeWindow} [win] - The window that was opened. Omit when it is
   *   not available yet, in which case the tab count is reported as 0
   * @returns {Promise<void>}
   */
  recordOpenWindowTelemetry(trigger, win) {
    const opened_tabs = win?.gBrowser?.tabs.length ?? 0;
    return this.getAuthTelemetryExtras().then(({ fxa, provider }) => {
      Glean.smartWindow.openWindow.record({
        trigger,
        fxa,
        onboarding: !lazy.hasFirstrunCompleted,
        opened_tabs,
        auth_provider: provider,
      });
    });
  },

  /**
   * Records the intent to launch a Smart Window, before the sign-in flow that
   * launchWindow may trigger.
   *
   * @param {string} trigger - The entry point requesting the launch: switch,
   *   menu, keyboard_shortcut, startup, settings, bedrock, asrouter, or other.
   *   Messaging surfaces append their own value as asrouter-<source>
   * @param {boolean} openNewWindow - Whether a new window will be opened
   * @returns {Promise<void>}
   */
  recordLaunchCommandTelemetry(trigger, openNewWindow) {
    return this.getAuthTelemetryExtras().then(({ fxa, provider }) => {
      Glean.smartWindow.launchCommandInvoked.record({
        trigger,
        fxa,
        new_window: openNewWindow,
        auth_provider: provider,
      });
    });
  },

  /**
   * Reads the fxa and provider extras recorded on open_window and
   * launch_command_invoked. fxa reflects the Mozilla account only, whichever
   * provider is active.
   *
   * @returns {Promise<{fxa: boolean, provider: string|undefined}>}
   */
  async getAuthTelemetryExtras() {
    const [fxa, provider] = await Promise.all([
      lazy.FxaSignedInWatcher.isFxaSignedIn(),
      lazy.AuthProvider.getProviderName().catch(() => undefined),
    ]);
    return { fxa, provider };
  },

  /**
   * Toggles a window between Smart Window and classic browser mode.
   * Records an open_window telemetry event when activating if a trigger
   * is provided.
   *
   * @param {ChromeWindow} win
   * @param {boolean} isTogglingToAIWindow - true to activate, false to deactivate
   * @param {string} [trigger] - The open reason (e.g. "menu", "switch",
   *   "undo_close", "open_browser").
   */
  toggleAIWindow(win, isTogglingToAIWindow, trigger) {
    let isActive = this.isAIWindowActive(win);
    if (isActive != isTogglingToAIWindow) {
      lazy.NewTabPagePreloading.removePreloadedBrowser(win);

      const newTabPref = win.BROWSER_NEW_TAB_URL;
      const homePagePref = Services.prefs.getStringPref(
        "browser.startup.homepage",
        ""
      );

      win.document.documentElement.toggleAttribute("ai-window");

      this._reconcileNewTabPages(win, newTabPref, homePagePref);
      lazy.AIWindowToolbarButtons.updateWindow(win);
      lazy.AIWindowToolbarButtons.updateGroupTabsButton(win);
      lazy.SmartActionsToolbar.update(win);
      Services.obs.notifyObservers(
        win,
        "ai-window-state-changed",
        isTogglingToAIWindow ? "smart" : "classic"
      );

      if (isTogglingToAIWindow) {
        if (!this._aiWindowTabStateManagers.has(win)) {
          this._aiWindowTabStateManagers.set(
            win,
            new lazy.AIWindowTabStatesManager(win)
          );
        }

        if (lazy.hasFirstrunCompleted) {
          this._aiWindowTabStateManagers
            .get(win)
            ?.openSidebarForReturningUser();
        }

        this._startSchedulers();

        this._markActiveStart(win);
        lazy.GuestsDisabledNotification.maybeShow(win);
        this.recordOpenWindowTelemetry(trigger, win);
      } else {
        const duration_ms = this._consumeActiveDuration(win);
        const opened_tabs = win.gBrowser.tabs.length;
        // Uninit the manager first so #onSidebarToggle doesn't clear the
        // SessionStore entry before closeSidebar fires.
        this._uninitTabStateManager(win);
        lazy.GuestsDisabledNotification.remove(win);
        lazy.AIWindowUI.closeSidebar(win);
        // Classic windows don't need the hidden sidebar document;
        // ensureBrowserIsAppended recreates it.
        win.document.getElementById(lazy.AIWindowUI.BROWSER_ID)?.remove();
        this._recordSmartWindowUsage();
        Glean.smartWindow.classicSwitch.record({ duration_ms, opened_tabs });
      }
    }
  },

  _uninitTabStateManager(win) {
    const manager = this._aiWindowTabStateManagers.get(win);
    if (!manager) {
      return;
    }
    manager.uninit();
    this._aiWindowTabStateManagers.delete(win);
  },

  getActiveConversation(win) {
    return (
      this._aiWindowTabStateManagers.get(win)?.getActiveConversation() ?? null
    );
  },

  _getTabStateManager(win) {
    return this._aiWindowTabStateManagers.get(win) ?? null;
  },

  /**
   * Restore a conversation with the tab of the given browser
   *
   * @param {MozBrowser} browser The browser whose tab is being updated
   * @param {ChatConversation} conversation
   */
  restoreTabConversation(browser, conversation) {
    const win = browser.documentGlobal;
    const tab = win?.gBrowser.getTabForBrowser(browser);
    if (!tab) {
      return;
    }
    this._getTabStateManager(win)?.setTabStateConversation(tab, conversation);
  },

  unloadWindow(win) {
    if (this.isAIWindowActive(win)) {
      const duration_ms = this._consumeActiveDuration(win);
      const opened_tabs = win.gBrowser?.tabs.length ?? 0;
      Glean.smartWindow.closeWindow.record({ duration_ms, opened_tabs });
      this._recordSmartWindowUsage();
    }
    this._uninitTabStateManager(win);
    lazy.SmartActionsToolbar.uninit(win);
    this._windowStates.delete(win);
  },

  _markActiveStart(win) {
    const windowState = this._windowStates.get(win);
    if (windowState) {
      windowState.aiActiveStartTime = Date.now();
    }
  },

  _consumeActiveDuration(win) {
    const windowState = this._windowStates.get(win);
    const startTime = windowState?.aiActiveStartTime;
    if (windowState) {
      delete windowState.aiActiveStartTime;
    }
    return startTime ? Date.now() - startTime : 0;
  },

  async _authorizeAndToggleWindow(win, trigger, { where = "tab" } = {}) {
    const authorized = await lazy.AuthProvider.maybeSignIn(
      win.gBrowser.selectedBrowser
    );

    if (!authorized) {
      return false;
    }

    this.toggleAIWindow(win, true, trigger);

    const triggeringPrincipal =
      Services.scriptSecurityManager.getSystemPrincipal();

    if (!lazy.hasFirstrunCompleted) {
      if (where === "tab") {
        win.gBrowser.selectedTab = win.gBrowser.addTab(FIRSTRUN_URL, {
          triggeringPrincipal,
        });
      } else {
        win.gBrowser.loadURI(FIRSTRUN_URI, { triggeringPrincipal });
      }
    } else if (trigger === "startup") {
      // Startup navigation to about:newtab may still be pending when
      // _reconcileNewTabPages runs. Redirect any affected tabs to the
      // AI window URL to ensure they open as Smart Windows.
      const aiWindowURI = Services.io.newURI(AIWINDOW_URL);
      for (const tab of win.gBrowser.tabs) {
        if (tab.linkedBrowser?.currentURI?.spec === "about:blank") {
          tab.linkedBrowser.loadURI(aiWindowURI, { triggeringPrincipal });
        }
      }
    }

    return true;
  },

  /**
   * @param {Browser} [browser] - The browser of the window to switch, or the
   *   opener of the new window.
   * @param {boolean} [openNewWindow] - Whether to open a new window instead of
   *   switching the current one.
   * @param {string} [trigger] - The entry point requesting the launch.
   * @param {object} [options]
   * @param {"current"|"tab"} [options.where] - Where onboarding opens when it
   *   hasn't been completed. "tab" opens it in a new foreground tab, keeping
   *   the current page. "current" loads it in the current tab. Only applies
   *   when switching the current window.
   * @param {boolean} [options.touAccepted] - Whether the entry point already
   *   showed the Terms of Use and the user accepted them by choosing to
   *   launch. Records consent so the Terms of Use modal is skipped.
   * @returns {Promise<boolean>} Whether Smart Window was launched
   */
  async launchWindow(
    browser,
    openNewWindow = false,
    trigger = "other",
    { where = "tab", touAccepted = false } = {}
  ) {
    try {
      // Early return when Smart Window is blocked from AI Control
      if (this.isBlocked) {
        return false;
      }

      this.recordLaunchCommandTelemetry(trigger, openNewWindow);

      // if browser.smartwindow.enabled is false
      // set the pref explicitly true
      if (!this.isAllowed) {
        Services.prefs.setBoolPref(PREF_SMARTWINDOW_ENABLED, true);
      }

      if (!browser && !openNewWindow) {
        return false;
      }

      if (touAccepted === true) {
        lazy.AuthProvider.recordToUConsent(trigger);
      }

      if (!openNewWindow) {
        // Awaited so a sign-in error is caught below and resolves to false.
        return await this._authorizeAndToggleWindow(
          browser.documentGlobal,
          trigger,
          { where }
        );
      }

      const isAuthorized = await lazy.AuthProvider.hasAccess();
      const windowPromise = lazy.BrowserWindowTracker.promiseOpenWindow({
        aiWindow: isAuthorized,
        openerWindow: browser?.documentGlobal,
      });

      const newWin = await windowPromise;

      if (!isAuthorized) {
        return this._authorizeAndToggleWindow(newWin, trigger, {
          where: "current",
        });
      }

      // The new window already has the ai-window attribute; toggleAIWindow
      // would skip the state change and therefore skip recording telemetry.
      this.recordOpenWindowTelemetry(trigger, newWin);
      return true;
    } catch (e) {
      console.error("Error launching AI window:", e);
      return false;
    }
  },

  /**
   * Launches the sign-in auth flow for the given browser.
   *
   * @param {Browser} browser
   * @param {object} [options]
   * @param {boolean} [options.mozillaAccount] Whether guests sign in to a
   *   Mozilla account, to get past a limit on guests, instead of getting a new
   *   guest token
   * @returns {Promise<boolean>} Whether the user signed in successfully
   */
  async launchSignInFlow(browser, { mozillaAccount = false } = {}) {
    try {
      if (mozillaAccount && lazy.AuthProvider.currentProviderName === "guest") {
        return await lazy.AuthProvider.promptMozillaAccountSignIn(browser);
      }
      return await lazy.AuthProvider.maybeSignIn(browser);
    } catch (e) {
      console.error("Error launching sign-in flow:", e);
      return false;
    }
  },

  /**
   * Toggles the immersive view (hidden address bar and disabled tabs) depending on the URL passed
   *
   * @param {nsIURI} currentURI
   * @param {Window} win
   */
  updateImmersiveView(currentURI, win) {
    const root = win.document.getElementById("main-window");

    if (!currentURI) {
      return;
    }

    const aboutNewtabURI = Services.io.newURI("about:newtab");
    const aboutHomeURI = Services.io.newURI("about:home");
    const shouldHideSidebarForNewtab =
      currentURI.equalsExceptRef(aboutNewtabURI) ||
      currentURI.equalsExceptRef(aboutHomeURI);

    if (!this.isAIWindowActiveAndEnabled(win)) {
      root.toggleAttribute("hide-ai-sidebar", shouldHideSidebarForNewtab);
      root.removeAttribute("aiwindow-immersive-view");
      root.removeAttribute("aiwindow-first-run");
      lazy.AIWindowToolbarButtons.updateWindow(win);
      return;
    }

    /* any URL that should have the immersive view */
    const isImmersiveView = this.shouldUseImmersiveView(currentURI);

    root.toggleAttribute("hide-ai-sidebar", isImmersiveView);

    if (isImmersiveView) {
      lazy.AIWindowUI.closeSidebar(win);
    }

    /* sets attr only for first run for css reasons */
    const isFirstRun = currentURI.equalsExceptRef(FIRSTRUN_URI);
    const isFirstRunView = isFirstRun && isImmersiveView;
    // Leaving first run reveals the previously hidden nav-bar; notify the urlbar
    // so it can recompute its popover layout for the now-visible bar.
    if (root.hasAttribute("aiwindow-first-run") && !isFirstRunView) {
      Services.obs.notifyObservers(
        win,
        "ai-window-state-changed",
        "nav-bar-visible"
      );
    }
    root.toggleAttribute("aiwindow-first-run", isFirstRunView);
    root.toggleAttribute("aiwindow-immersive-view", isImmersiveView);

    lazy.AIWindowToolbarButtons.updateWindow(win);

    // Set attr on the specific browser that has content to override color scheme
    win.gBrowser.selectedBrowser?.toggleAttribute(
      "smartwindow-content",
      isImmersiveView
    );

    /* disabling the current tab from being clicked from the keyboard */
    const selectedTab = win.gBrowser.selectedTab;
    if (isFirstRun) {
      selectedTab?.setAttribute("tabindex", -1);
    } else {
      selectedTab?.removeAttribute("tabindex");
    }
  },

  immersiveViewURIs: [FIRSTRUN_URI, AIWINDOW_URI],
  /**
   * Whether the URI should trigger immersive view (hiding the address bar and disabling tabs)
   *
   * @param {nsIURI} uri
   */
  shouldUseImmersiveView(uri) {
    return (
      !!uri &&
      this.immersiveViewURIs.some(immersiveURI =>
        immersiveURI.equalsExceptRef(uri)
      )
    );
  },

  /**
   * Optimistically try to get the smartbar for the currently selected
   * browser in the window.
   *
   * @param {Window} window
   * @returns {SmartbarInput | null}
   */
  getSmartbarForWindow(window) {
    // The selected tab may show another page, or its Smartbar may not be
    // created yet.
    return (
      lazy.AIWindowUI.findAiWindow(window.gBrowser.selectedBrowser)?.smartbar ??
      null
    );
  },

  // AIFeature interface implementation
  // (see toolkit/components/ml/AIFeature.sys.mjs and
  // browser/components/preferences/OnDeviceModelManager.sys.mjs)
  /**
   * Returns the unique identifier
   *
   * @returns {string}
   */
  get id() {
    return "smartWindow";
  },

  /**
   * Returns whether Smart Window exposes a distinct "Enabled" AI Controls state.
   *
   * @returns {boolean}
   */
  get hasDistinctEnabledState() {
    // Smart Window requires the user to log in, in order to enable the experience.
    return true;
  },

  /**
   * Check if the feature is blocked by AI controls
   *
   * @returns {boolean}
   */
  get isBlocked() {
    if (this.AIControlSmartWindow === "default") {
      return this.AIControlDefault === "blocked";
    }
    return this.AIControlSmartWindow === "blocked";
  },

  /**
   * Check if the feature is enabled and the user has consented
   *
   * @returns {boolean}
   */
  get isEnabled() {
    return (
      this.isAvailable &&
      Services.prefs.prefHasUserValue(PREF_SMARTWINDOW_CONSENT_TIME)
    );
  },

  get isAvailable() {
    return this.isAllowed && !this.isBlocked;
  },

  /**
   * Check if the feature is allowed to be enabled
   *
   * @returns {boolean}
   */
  get isAllowed() {
    return this.AIWindowEnabledPref;
  },

  /**
   * Returns whether the current device can run Smart Window.
   *
   * @returns {boolean}
   */
  get canRunOnDevice() {
    // There are no known hardware restrictions for smart window.
    return true;
  },

  /**
   * Check if the feature is managed by enterprise policy
   *
   * @returns {boolean}
   */
  get isManagedByPolicy() {
    return (
      Services.prefs.prefIsLocked(PREF_AI_CONTROL_SMARTWINDOW) ||
      Services.prefs.prefIsLocked(PREF_SMARTWINDOW_ENABLED)
    );
  },

  /**
   * Reset the feature to available state - deleted all memories and clear consent
   *
   * @returns {Promise<void>}
   */
  async makeAvailable() {
    lazy.AuthProvider.clearToUConsent();
    // Set memory generation pref to default
    Services.prefs.setBoolPref(PREF_MEMORIES_CONVERSATION, true);
    Services.prefs.setBoolPref(PREF_MEMORIES_HISTORY, true);
  },

  /**
   * Set the feature as available
   *
   * @returns {Promise<void>}
   */
  async enable() {
    Services.prefs.setBoolPref(PREF_SMARTWINDOW_ENABLED, true);
    Services.prefs.setStringPref(PREF_AI_CONTROL_SMARTWINDOW, "enabled");
  },

  /**
   * Set the feature as disable
   *
   * @returns {Promise<void>}
   */
  async block() {
    // Leave PREF_SMARTWINDOW_ENABLED alone, since PREF_AI_CONTROL_SMARTWINDOW
    // will block the feature anyways.
    Services.prefs.setStringPref(PREF_AI_CONTROL_SMARTWINDOW, "blocked");
    await lazy.ChatStore.deleteAllConversations();
    await this._removeMemories();
    await lazy.SmartActionsHistory.clear();
  },

  /**
   * Delete all memories generated by Smart Window
   * Called when the feature is disabled via AI control
   *
   * @returns {Promise<void>}
   */
  async _removeMemories() {
    const memories = await lazy.MemoryStore.getMemories();
    for (const memory of memories) {
      try {
        await lazy.MemoryStore.hardDeleteMemory(memory.id, "other");
      } catch (err) {
        console.error("Failed to delete memory:", memory.id, err);
      }
    }
    // Turn off the memory generation
    Services.prefs.setBoolPref(PREF_MEMORIES_CONVERSATION, false);
    Services.prefs.setBoolPref(PREF_MEMORIES_HISTORY, false);
  },
};

Object.setPrototypeOf(AIWindow, AIFeature);

XPCOMUtils.defineLazyPreferenceGetter(
  AIWindow,
  "AIWindowEnabledPref",
  PREF_SMARTWINDOW_ENABLED,
  null,
  AIWindow._onAIWindowEnabledPrefChange.bind(AIWindow)
);

XPCOMUtils.defineLazyPreferenceGetter(
  AIWindow,
  "AIControlSmartWindow",
  PREF_AI_CONTROL_SMARTWINDOW,
  null,
  AIWindow._onAIWindowEnabledPrefChange.bind(AIWindow)
);

XPCOMUtils.defineLazyPreferenceGetter(
  AIWindow,
  "AIControlDefault",
  PREF_AI_CONTROL_DEFAULT,
  null,
  AIWindow._onAIWindowEnabledPrefChange.bind(AIWindow)
);
