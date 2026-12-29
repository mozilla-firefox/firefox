/*
 This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { AIWINDOW_EVENT } from "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs";
import { getKeepSidebarOpenState } from "moz-src:///browser/components/aiwindow/ui/modules/ChatUtils.sys.mjs";

const SIDEBAR_EMPTY_CLOSE_COUNT_PREF =
  "browser.smartwindow.sidebar.emptyCloseCount";

const lazy = XPCOMUtils.declareLazy({
  AIWINDOW_URL:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  ChatStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  SmartWindowTelemetry:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowTelemetry.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  sidebarOpenByDefault: { pref: "browser.smartwindow.sidebar.openByDefault" },
  sidebarEmptyCloseCount: { pref: SIDEBAR_EMPTY_CLOSE_COUNT_PREF },
});

/**
 * At which count the empty close prompt should be shown.
 *
 * If this value needs to be updated it should also be updated in
 * the trigger string in FeatureCalloutMessages.sys.mjs
 */
const SIDEBAR_EMPTY_CLOSE_PROMPT_TRIGGER_COUNT = 2;

const SESSION_STORE_KEY = "ai-window-tab-state";

/**
 * @typedef {import("chrome://browser/content/aiwindow/components/ai-window.mjs").SmartbarInputState} SmartbarInputState
 * @typedef {import("chrome://browser/content/urlbar/SmartbarInput.mjs").ContextWebsite} ContextWebsite
 *
 * @typedef {{
 *   input: SmartbarInputState,
 *   mode: string,
 *   pageUrl: URL,
 *   conversationId: string,
 *   keepSidebarOpen: boolean,
 *   conversation: ChatConversation,
 *   modelChoiceId: ?string,
 *   contextChips: ContextWebsite[],
 *   removedImplicitContextChip: boolean
 * }} TabState
 */

/**
 * Map entry of TabState in #tabStates.
 *
 * @typedef {{ state: ?TabState }} TabStateEntry
 */

export const EMPTY_SMARTBAR_INPUT_STATE = Object.freeze({
  text: "",
  mentions: [],
});

function hasInputContent(input) {
  return Boolean(input?.text || input?.mentions?.length);
}

/**
 * Manages state changes of the tabs in AIWindow to keep both the
 * fullwindow and sidebar chats in sync as tabs are created/selected.
 *
 * @todo Bug 2016599
 * Handle close tab event to manage tabState in case of undo close tab
 */
export class AIWindowTabStatesManager {
  /**
   * The browser window instance that this manager operates on
   */
  #window;
  /**
   * A map of tabs and their states
   *
   * @type {WeakMap<MozTabbrowserTab, TabStateEntry>}
   */
  #tabStates;
  /**
   * Global progress listener for all tabs
   */
  #tabsListener;
  /**
   * Promise that resolves when the initial sidebar restore is complete
   */
  #restorePromise;

  #sidebarSelectionId = 0;

  constructor(win) {
    this.#init(win);
  }

  /**
   * Get the active conversation from the current selected tab.
   *
   * @returns {ChatConversation|null}
   */

  getActiveConversation() {
    const tab = this.#window?.gBrowser.selectedTab;
    return this.#tabStates.get(tab)?.state?.conversation ?? null;
  }

  /**
   * Id of the conversation a tab has messages in, if any. A fresh chat tab
   * already holds an empty conversation, which does not count. One whose
   * messages have not been loaded yet (a restored tab) does, since it cannot
   * be told apart from a conversation with messages.
   *
   * @param {MozTabbrowserTab} tab
   * @returns {?string}
   */
  getTabConversationId(tab) {
    const state = this.#tabStates.get(tab)?.state;
    if (!state?.conversationId) {
      return null;
    }
    if (state.conversation && !state.conversation.messageCount) {
      return null;
    }
    return state.conversationId;
  }

  /**
   * Get the tab associated with a particular conversation, if there is one.
   *
   * @param {string} conversationId
   *
   * @returns {?MozTabbrowserTab}
   */
  getConversationTab(conversationId) {
    const tabs = [...this.#window.gBrowser.tabs];
    const tab = tabs.find(t => {
      const tabState = this.#tabStates.get(t);

      return tabState && tabState.state.conversationId === conversationId;
    });

    return tab;
  }

  /**
   * Opens the sidebar for a returning user, waiting for the initial restore to
   * complete first so the two don't race. Does nothing if the restore already
   * opened the sidebar.
   */
  async openSidebarForReturningUser() {
    await this.#restorePromise;
    // Guard against the window being closed (uninit called) while awaiting.
    if (!this.#window) {
      return;
    }
    const tab = this.#window.gBrowser.selectedTab;
    const tabUrl = tab.linkedBrowser.currentURI.spec;
    const tabState = this.#getTabState(tab);
    // AIWINDOW_URL tabs are fullpage and don't use the sidebar.
    if (
      tabUrl === lazy.AIWINDOW_URL ||
      lazy.AIWindowUI.isSidebarOpen(this.#window) ||
      tabState?.state?.keepSidebarOpen === false
    ) {
      return;
    }
    if (
      getKeepSidebarOpenState(
        this.#getTabState(tab)?.state,
        lazy.sidebarOpenByDefault
      )
    ) {
      lazy.AIWindowUI.openSidebar(this.#window);
    }
  }

  /**
   * Adds event listeners needed to manage tab states
   *
   * @param {ChromeWindow} win
   *
   * @private
   */
  #init(win) {
    this.#window = win;
    this.#tabStates = new WeakMap();

    const tabContainer = this.#window.gBrowser.tabContainer;
    tabContainer.addEventListener("TabOpen", this);
    tabContainer.addEventListener("TabSelect", this);
    tabContainer.addEventListener("TabClose", this);
    tabContainer.addEventListener("SSTabRestoring", this);

    this.#tabsListener = this.#getTabsListener();
    this.#window.gBrowser.addProgressListener(this.#tabsListener);

    this.#setUpInitialTabs();
    this.#addWindowEventListeners();
    this.#restorePromise = this.#restoreInitialTabSidebar();
  }

  /**
   * Removes all event listeners and cleans up state.
   */
  uninit() {
    const tabContainer = this.#window.gBrowser.tabContainer;
    tabContainer.removeEventListener("TabOpen", this);
    tabContainer.removeEventListener("TabSelect", this);
    tabContainer.removeEventListener("TabClose", this);
    tabContainer.removeEventListener("SSTabRestoring", this);

    this.#window.gBrowser.removeProgressListener(this.#tabsListener);
    this.#removeWindowEventListeners();
    this.#tabsListener = null;
    this.#tabStates = null;
    this.#window = null;
  }

  /**
   * @returns {Array<[string, Function]>} The window's ai-window:* events and
   *   their handlers.
   */
  get #windowListeners() {
    return [
      [AIWINDOW_EVENT.CLEAR_CONVERSATION, this.#onConversationCleared],
      [AIWINDOW_EVENT.CLOSE_SIDEBAR, this.#onCloseSidebar],
      [AIWINDOW_EVENT.CONNECTED, this.#onAIWindowConnected],
      [AIWINDOW_EVENT.CONTEXT_CHIPS_CHANGED, this.#onContextChipsChanged],
      [AIWINDOW_EVENT.CONVERSATION_CHANGED, this.#onConversationChanged],
      [AIWINDOW_EVENT.MODEL_CHANGED, this.#onModelChanged],
      [AIWINDOW_EVENT.OPENED_CONVERSATION, this.#onConversationOpened],
      [AIWINDOW_EVENT.READY, this.#onAIWindowReady],
      [AIWINDOW_EVENT.SIDEBAR_NAVIGATING, this.#onSidebarNavigating],
      [AIWINDOW_EVENT.SIDEBAR_TOGGLE, this.#onSidebarToggle],
      [AIWINDOW_EVENT.SMARTBAR_INPUT, this.#onSmartbarInput],
    ];
  }

  #addWindowEventListeners() {
    for (const [event, handler] of this.#windowListeners) {
      this.#window.addEventListener(event, handler);
    }
  }

  #removeWindowEventListeners() {
    for (const [event, handler] of this.#windowListeners) {
      this.#window.removeEventListener(event, handler);
    }
  }

  /**
   * Adds event listeners for any tabs that are present when the window opens.
   * The TabOpen event does not fire for the initial tab of a new window, for example.
   *
   * @private
   */
  #setUpInitialTabs() {
    this.#window.gBrowser.tabs.forEach(tab => {
      if (this.#tabStates.has(tab)) {
        return;
      }

      this.#addTabState(tab);
    });
  }

  /**
   * Handles tab events
   *
   * @param {Event} event
   *
   * @private
   */
  handleEvent(event) {
    switch (event.type) {
      case "TabOpen":
        this.#onTabOpen(event);
        break;

      case "TabSelect":
        this.#onTabSelect(event);
        break;

      case "TabClose":
        this.#onTabClose(event);
        break;

      case "SSTabRestoring":
        this.#onTabRestoring(event);
        break;
    }
  }

  /**
   * Handles TabOpen events from a new browser tab to add
   * event listeners to it.
   *
   * @param {Event} event
   *
   * @private
   */
  #onTabOpen(event) {
    this.#addTabState(event.target);
    Glean.smartWindow.tabsOpened.add(1);
  }

  /**
   * Handles TabSelect events from a new browser tab to
   * update the state of the sidebar.
   *
   * Sidebar behavior logic:
   * - shouldOpenSidebar defaults to true when no explicit state is set
   * - keepSidebarOpen can be explicitly set to false to close sidebar
   * - When shouldOpenSidebar is true, openSidebar is called with the tab's conversation
   * - If conversation is null/undefined, openSidebar will kick off creating a new conversation
   * - AI Window tabs (AIWINDOW_URL) always close the sidebar regardless of state
   * - If no conversationId is present, we wait for the restore to settle.
   *   If the tab is pending or still being restored by SessionStore,
   *   we return early so #onTabRestoring() can handle the restore
   *
   * @param {Event} event
   *
   * @private
   */
  async #onTabSelect(event) {
    if (!this.#window) {
      return;
    }

    const tab = event.target;
    const selectionId = ++this.#sidebarSelectionId;
    const tabUrl = tab.linkedBrowser?.currentURI?.spec ?? "";

    // AI Window tab doesn't need sidebar
    if (tabUrl === lazy.AIWINDOW_URL) {
      lazy.AIWindowUI.restoreMemoriesState(this.#window, tab);
      lazy.AIWindowUI.closeSidebar(this.#window);
      this.#dispatchSidebarPolicyApplied(
        tab,
        "tab-select",
        tabUrl,
        selectionId
      );
      return;
    }

    let tabState = this.#getTabState(tab);

    // A tab being restored  can fire TabSelect before
    // SessionStore has written its conversationId or marked
    // it pending/restoring, so we can't tell yet that it's a restore.
    // Yield a microtask so SessionStore's synchronous restore setup runs,
    // then hand off to #onTabRestoring rather than opening a fresh empty conversation
    if (!tabState?.state?.conversationId) {
      await Promise.resolve();
      if (
        this.#window?.gBrowser.selectedTab !== tab ||
        selectionId !== this.#sidebarSelectionId
      ) {
        return;
      }
      if (
        tab.hasAttribute("pending") ||
        lazy.SessionStore.isTabRestoring(tab)
      ) {
        return;
      }
      tabState = this.#getTabState(tab);
    }

    const shouldKeepSidebar = getKeepSidebarOpenState(
      tabState?.state,
      lazy.sidebarOpenByDefault
    );

    if (!shouldKeepSidebar) {
      lazy.AIWindowUI.updateSidebarInput(
        this.#window,
        EMPTY_SMARTBAR_INPUT_STATE
      );
      lazy.AIWindowUI.closeSidebar(this.#window);
    } else {
      await this.#openSidebarForTab(tab, tabState);
    }

    this.#dispatchSidebarPolicyApplied(tab, "tab-select", tabUrl, selectionId);
  }

  /**
   * Reports the visibility decision for a tab, including an already closed sidebar.
   *
   * @param {MozTabbrowserTab} tab - The tab whose sidebar policy ran.
   * @param {"tab-select"|"location-change"} source - What triggered the decision.
   * @param {string} pageUrl - The page the decision applies to.
   * @param {number} selectionId - The selection when the policy began.
   */
  #dispatchSidebarPolicyApplied(tab, source, pageUrl, selectionId) {
    const win = this.#window;
    if (
      win?.gBrowser.selectedTab !== tab ||
      selectionId !== this.#sidebarSelectionId ||
      tab.linkedBrowser?.currentURI?.spec !== pageUrl
    ) {
      return;
    }
    win.dispatchEvent(
      new win.CustomEvent(AIWINDOW_EVENT.SIDEBAR_POLICY_APPLIED, {
        detail: {
          tab,
          source,
          pageUrl,
          isOpen: lazy.AIWindowUI.isSidebarOpen(win),
        },
      })
    );
  }

  /**
   * Handles SSTabRestoring - SessionStore has restored the tab's custom values,
   * so the persisted conversationId is now readable. Caches it into the tab
   * state and, when this is the selected tab, opens its conversation in the
   * sidebar
   *
   * @param {Event} event
   *
   * @private
   */
  async #onTabRestoring(event) {
    if (!this.#window) {
      return;
    }

    const tab = event.target;

    // Pull the persisted conversationId into the cache
    const tabState = this.#refreshTabStateFromSession(tab);
    if (!tabState.state?.conversationId) {
      return;
    }

    if (this.#window.gBrowser.selectedTab !== tab) {
      return;
    }

    const tabUrl = tab.linkedBrowser?.currentURI?.spec ?? "";
    if (tabUrl === lazy.AIWINDOW_URL) {
      return;
    }

    if (!getKeepSidebarOpenState(tabState.state, lazy.sidebarOpenByDefault)) {
      return;
    }

    await this.#openSidebarForTab(tab, tabState);
  }

  /**
   * Opens the sidebar for the given tab's state, resolving the conversation
   * from its conversationId
   *
   * @param {MozTabbrowserTab} tab
   * @param {TabStateEntry} tabState
   *
   * @private
   */
  async #openSidebarForTab(tab, tabState) {
    const selectionId = this.#sidebarSelectionId;
    let conversation = tabState.state?.conversation ?? null;

    if (tabState?.state?.conversationId && !conversation) {
      conversation = await this.#computeConversation(tab, tabState);

      // Bail if the user switched tabs while we were awaiting the DB lookup.
      if (
        this.#window?.gBrowser.selectedTab !== tab ||
        selectionId !== this.#sidebarSelectionId
      ) {
        return;
      }
    }

    lazy.AIWindowUI.openSidebar(this.#window, conversation);
  }

  /**
   * Re-read a tab's persisted state from SessionStore and merge it into the
   * cache. The in-memory cache can be empty when TabSelect fires before the
   * conversationId has been written so this recovers it.
   * Only overwrites the cache when a persisted conversationId is found
   *
   * @param {MozTabbrowserTab} tab
   * @returns {TabStateEntry}
   *
   * @private
   */
  #refreshTabStateFromSession(tab) {
    if (!this.#tabStates) {
      return {};
    }

    let saved = null;
    try {
      const raw = lazy.SessionStore.getCustomTabValue(tab, SESSION_STORE_KEY);
      saved = raw ? JSON.parse(raw) : null;
    } catch {
      saved = null;
    }

    const tabState = this.#tabStates.get(tab) ?? {};
    if (saved?.conversationId) {
      const conversation = tabState.state?.conversation;
      tabState.state = {
        ...(tabState.state ?? {}),
        ...saved,
        conversation:
          conversation?.id === saved.conversationId ? conversation : null,
      };
      this.#tabStates.set(tab, tabState);
    }
    return tabState;
  }

  /**
   * Updates a tab's stored state with the conversation being opened into it,
   * keeping the AIWindowTabStatesManager entry in sync and persisting the
   * conversationId to SessionStore.
   *
   * @param {MozTabbrowserTab} tab
   * @param {ChatConversation} conversation
   */
  setTabStateConversation(tab, conversation) {
    if (!tab || !conversation) {
      return;
    }
    this.#getTabState(tab, {
      conversation,
      conversationId: conversation.id,
    });
  }

  /**
   * Resolves the model choice override to apply per tab.
   *
   * @param {TabStateEntry} tabState
   * @returns {?string}
   */
  #resolveTabModelChoice(tabState) {
    const storedModelChoiceOverride = tabState.state?.modelChoiceId ?? null;
    return storedModelChoiceOverride;
  }

  /**
   * Resolves the conversation object for a tab. If the tab state already has a
   * conversation in memory it is returned directly. If only a conversation ID is
   * present (e.g. restored from SessionStore), the DB is queried and the result
   * is cached back into the tab state.
   *
   * @param {MozTabbrowserTab} tab
   * @param {TabStateEntry} tabState
   * @returns {Promise<ChatConversation|null>}
   */
  async #computeConversation(tab, tabState) {
    const conversation = tabState?.state?.conversation ?? null;
    if (conversation) {
      return conversation;
    }

    const convId = tabState?.state?.conversationId;
    if (!convId) {
      return null;
    }

    const found = await lazy.ChatStore.findConversationById(convId);
    if (found) {
      this.#getTabState(tab, { conversation: found });
    }
    return found;
  }

  /**
   * Handles TabClose events from a new browser tab to
   * clean up after the tab is gone.
   *
   * @param {Event} event
   *
   * @private
   */
  #onTabClose(event) {
    this.#removeEventListeners(event.target);
  }

  /**
   * Adds a tab to the state map.
   *
   * @param {MozTabbrowserTab} tab
   *
   * @private
   */
  #addTabState(tab) {
    this.#tabStates.set(tab, { state: null });
  }

  /**
   * Removes necessary event listeners from a tab.
   *
   * @param {MozTabbrowserTab} tab
   *
   * @private
   */
  #removeEventListeners(tab) {
    this.#tabStates.delete(tab);
  }

  /**
   * Listens for ai-window:connected events from ai-window.mjs instances
   *
   * @param {AIWindowStateEvent} event
   *
   * @private
   */
  #onAIWindowConnected = async event => {
    if (!this.#window) {
      return;
    }

    const { mode, pageUrl, conversationId, tab } = event.detail;
    const stateUpdate = { pageUrl };
    // When a fullpage conversation moves to the sidebar, the sidebar's
    // ai-window also fires this event with mode "sidebar". Writing that
    // to the tab state would break onLocationChange, which uses the mode
    // to decide if it should auto-open/close the sidebar during navigation.
    if (mode === "fullpage") {
      stateUpdate.mode = mode;
    }

    const tabState = this.#getTabState(tab, stateUpdate);
    if (!tabState.state?.conversationId) {
      this.#getTabState(tab, { conversationId });
    }
    if (mode === "sidebar") {
      return;
    }
    const { input } = tabState.state;

    const storedConversationId =
      tabState.state?.conversationId || conversationId;
    const conversation =
      await lazy.ChatStore.findConversationById(storedConversationId);
    const isAIWindow = pageUrl === lazy.AIWINDOW_URL;

    const selectedTab = this.#window?.gBrowser.selectedTab;

    const needsSidebar =
      selectedTab === tab &&
      mode === "fullpage" &&
      !isAIWindow &&
      hasInputContent(input) &&
      conversation &&
      conversation.messages.length;

    // NOTE: Don't need to fire open/close sidebar from here, the location change
    // event handler is taking care of that logic.
    if (needsSidebar) {
      lazy.AIWindowUI.updateSidebarInput(
        this.#window,
        tabState.state.input ?? EMPTY_SMARTBAR_INPUT_STATE
      );
    }
  };

  /** @param {AIWindowStateEvent} event The Smart Window readiness event. */
  #onAIWindowReady = event => {
    const { mode, tab } = event.detail;
    if (mode !== "sidebar" || tab !== this.#window.gBrowser.selectedTab) {
      return;
    }

    const tabState = this.#getTabState(tab);
    this.#updateSidebarState(tab, tabState);
  };

  #updateSidebarState(tab, tabState) {
    const win = this.#window;
    if (
      tab !== win.gBrowser.selectedTab ||
      !lazy.AIWindowUI.isSidebarOpen(win)
    ) {
      return;
    }
    const browser = win.document.getElementById(lazy.AIWindowUI.BROWSER_ID);
    if (!lazy.AIWindowUI.findAiWindow(browser)?.smartbar) {
      return;
    }

    lazy.AIWindowUI.updateSidebarInput(
      win,
      tabState?.state?.input ?? EMPTY_SMARTBAR_INPUT_STATE
    );
    lazy.AIWindowUI.updateSidebarContextChips(
      win,
      tabState?.state?.contextChips,
      tabState?.state?.removedImplicitContextChip
    );
    lazy.AIWindowUI.updateSidebarModel(
      win,
      this.#resolveTabModelChoice(tabState)
    );
    win.dispatchEvent(
      new win.CustomEvent(AIWINDOW_EVENT.SIDEBAR_TAB_STATE_APPLIED, {
        detail: { tab },
      })
    );
  }

  /**
   * On init, opens the sidebar for the currently selected tab if its persisted
   * state indicates a conversation should be shown.
   *
   * @private
   */
  async #restoreInitialTabSidebar() {
    await lazy.SessionStore.promiseAllWindowsRestored;

    if (!this.#window) {
      return;
    }

    const tab = this.#window.gBrowser.selectedTab;
    const tabUrl = tab.linkedBrowser?.currentURI?.spec ?? "";

    if (tabUrl === lazy.AIWINDOW_URL) {
      return;
    }

    let restoredState;
    try {
      const saved = lazy.SessionStore.getCustomTabValue(tab, SESSION_STORE_KEY);
      restoredState = saved ? JSON.parse(saved) : null;
    } catch {
      restoredState = null;
    }

    const { conversationId, keepSidebarOpen } = restoredState ?? {};

    if (
      !conversationId ||
      !getKeepSidebarOpenState(restoredState, lazy.sidebarOpenByDefault)
    ) {
      return;
    }

    const conversation =
      await lazy.ChatStore.findConversationById(conversationId);

    if (!this.#window || this.#window.gBrowser.selectedTab !== tab) {
      return;
    }

    this.#getTabState(tab, { conversationId, conversation, keepSidebarOpen });
    lazy.AIWindowUI.openSidebar(this.#window, conversation);
  }

  /**
   * Gets the state for the specified tab. Will update the state
   * if a newState is passed in.
   *
   * @param {MozTabbrowserTab} tab The browser tab to get state for
   * @param {?Partial<TabState>} [newState=null] New state to update the tab with
   *
   * @returns {TabStateEntry}
   *
   * @private
   */
  #getTabState(tab, newState = null) {
    if (!this.#tabStates) {
      return {};
    }

    const tabState = this.#tabStates.get(tab) ?? {};

    if (tabState.state === null) {
      const saved = lazy.SessionStore.getCustomTabValue(tab, SESSION_STORE_KEY);
      try {
        tabState.state = saved ? JSON.parse(saved) : {};
      } catch {
        tabState.state = {};
      }
      this.#tabStates.set(tab, tabState);
    }

    if (newState) {
      // Remove tab reference so a strong reference to the
      // tab is not stored in the value of the WeakMap
      delete newState.tab;

      const oldState = tabState.state ?? { input: EMPTY_SMARTBAR_INPUT_STATE };
      // Set input to empty if oldState.mode is fullpage so the input
      // is empty when the fullpage mode swaps to sidebar mode. We
      // don't need to track the input state for fullpage mode so
      // it stays empty until it's in sidebar mode.
      const oldInput =
        oldState.mode === "fullpage"
          ? EMPTY_SMARTBAR_INPUT_STATE
          : oldState.input;

      // Overlay the newState to override the oldState values
      tabState.state = {
        ...oldState,
        input: oldInput,
        ...newState,
      };

      // Enforce the above: newState may carry an input value, but fullpage
      // mode input should never be stored.
      if (tabState.state.mode === "fullpage") {
        tabState.state.input = EMPTY_SMARTBAR_INPUT_STATE;
      }

      this.#tabStates.set(tab, tabState);

      const { conversationId, keepSidebarOpen } = tabState.state;
      if (conversationId && keepSidebarOpen !== false) {
        lazy.SessionStore.setCustomTabValue(
          tab,
          SESSION_STORE_KEY,
          JSON.stringify({ conversationId, keepSidebarOpen })
        );
      } else {
        lazy.SessionStore.deleteCustomTabValue(tab, SESSION_STORE_KEY);
      }
    }

    return tabState;
  }

  /**
   * Handles input events from the Smartbar, updates the state
   * with the latest input
   *
   * @param {TabStateEvent} event
   */
  #onSmartbarInput = event => {
    this.#getTabState(event.detail.tab, event.detail);
  };

  /**
   * Handles ai-window:opened-conversation events from the ai-window.mjs,
   * updates the state with conversation info
   *
   * @param {TabStateEvent} event
   */
  #onConversationOpened = event => {
    const { mode, conversationId, tab, conversation } = event.detail;

    const stateUpdate = {
      conversation,
      conversationId,
    };
    // When a fullpage conversation moves to the sidebar, the sidebar's
    // ai-window also fires this event with mode "sidebar". Writing that
    // to the tab state would break onLocationChange, which uses the mode
    // to decide if it should auto-open/close the sidebar during navigation.
    if (mode === "fullpage") {
      stateUpdate.mode = mode;
    }
    this.#getTabState(tab, stateUpdate);
  };

  /**
   * Handles ai-window:clear-conversation events from the ai-window.mjs,
   * clears the conversation ID from the tab state but preserves other state
   *
   * @param {TabStateEvent} event
   */
  #onConversationCleared = event => {
    const { tab, conversation, conversationId } = event.detail;
    const currentTabState = this.#getTabState(tab);

    // Preserve existing state and keep the newly-swapped empty conversation
    // so tab switches back to this tab reuse the same instance (and its
    // cached transient starter prompts).
    if (currentTabState?.state) {
      this.#getTabState(tab, {
        ...currentTabState.state,
        conversationId,
        conversation,
      });
    }
  };

  /**
   * Handles ai-window:conversation-changed events dispatched whenever
   * an ai-window's active conversation is swapped. Keeps the tab state's
   * conversation in sync with the live ai-window so consumers (e.g. the
   * empty-close count) read the conversation the user actually engaged with,
   * then triggers starter prompt loading when the conversation is empty and
   * the current page URL differs from the one starters were already loaded for.
   *
   * @param {TabStateEvent} event
   */
  #onConversationChanged = event => {
    const { conversation, mode, tab } = event.detail;

    if (tab && conversation) {
      this.#getTabState(tab, {
        conversation,
        conversationId: conversation.id,
      });
    }

    if (!conversation || conversation.messageCount) {
      return;
    }

    const currentUrl = tab.linkedBrowser.currentURI.spec ?? "";
    const dedupSkip = conversation.transientStarterUrl === currentUrl;
    if (dedupSkip) {
      return;
    }

    lazy.AIWindowUI.updateNewChatContent(this.#window, false, mode, tab);
  };

  /**
   * Handles ai-window:model-changed events dispatched when the user selects
   * a model from the smartbar.
   *
   * @param {TabStateEvent} event
   */
  #onModelChanged = event => {
    const { tab, modelChoiceId } = event.detail;
    const currentTabState = this.#getTabState(tab);
    if (!currentTabState?.state) {
      return;
    }

    this.#getTabState(tab, { ...currentTabState.state, modelChoiceId });
  };

  /**
   * Handles ai-window:context-chips-changed events dispatched when the user adds
   * at least one context chip in the smartbar header.
   *
   * @param {event} event
   */
  #onContextChipsChanged = event => {
    const { tab, contextChips, removedImplicitContextChip } = event.detail;
    const currentTabState = this.#getTabState(tab);
    if (!currentTabState?.state) {
      return;
    }

    this.#getTabState(tab, {
      contextChips,
      removedImplicitContextChip,
    });
  };

  /**
   * Handles ai-window:sidebar-toggle events from the AIWindowUI.sys.mjs,
   * updates sidebar state flags based on toggle action
   *
   * @param {TabStateEvent} event
   */
  #onSidebarToggle = event => {
    const { tab, isOpen, source } = event.detail;
    const currentTabState = this.#getTabState(tab);

    // Only update the keepSidebarOpen state if the sidebar was
    // toggled by a user action.
    if (currentTabState?.state && source === "toggle") {
      this.#getTabState(tab, {
        ...currentTabState.state,
        keepSidebarOpen: isOpen,
      });
    }

    if (isOpen) {
      if (source === "toggle") {
        lazy.AIWindowUI.openSidebar(
          this.#window,
          currentTabState?.state?.conversation ?? null
        );
      } else {
        this.#updateSidebarState(tab, currentTabState);
      }
    } else {
      this.#updateEmptyCloseCount(
        currentTabState?.state?.conversation ?? null,
        source
      );
    }
  };

  /**
   * Updates the empty-close count when the sidebar closes. A started
   * conversation means the user engaged with the sidebar, so the count is reset
   * to 0 to keep the "keep closed" prompt from targeting active users. This
   * reset runs even once the trigger count is reached, otherwise an engaged user
   * stays stuck at the trigger and keeps seeing the prompt. An empty close
   * increments the count, capped at the trigger.
   *
   * @param {?ChatConversation} conversation The closed sidebar's conversation.
   * @param {'close' | 'toggle'} source
   */
  #updateEmptyCloseCount(conversation, source) {
    if (!["close", "toggle"].includes(source)) {
      return;
    }

    if (conversation?.messageCount) {
      if (lazy.sidebarEmptyCloseCount !== 0) {
        Services.prefs.setIntPref(SIDEBAR_EMPTY_CLOSE_COUNT_PREF, 0);
      }
      return;
    }

    if (
      lazy.sidebarEmptyCloseCount >= SIDEBAR_EMPTY_CLOSE_PROMPT_TRIGGER_COUNT
    ) {
      return;
    }

    Services.prefs.setIntPref(
      SIDEBAR_EMPTY_CLOSE_COUNT_PREF,
      lazy.sidebarEmptyCloseCount + 1
    );
  }

  /**
   * Handles ai-window:sidebar-navigating events dispatched when the
   * sidebar's smartbar commits a navigate or search action.
   * Clears the stored input for the current tab.
   *
   * @param {Event} event
   */
  #onSidebarNavigating = event => {
    const tab = event.detail.tab;
    if (!tab) {
      return;
    }

    this.#getTabState(tab, { input: EMPTY_SMARTBAR_INPUT_STATE });
  };

  #onCloseSidebar = () => {
    lazy.AIWindowUI.closeSidebar(this.#window, "toggle");
  };

  /**
   * Gets a progress listener for the selected tab.
   */
  #getTabsListener() {
    return {
      QueryInterface: ChromeUtils.generateQI([
        "nsIWebProgressListener",
        "nsISupportsWeakReference",
      ]),

      onLocationChange: async (
        webProgress,
        _request,
        locationURI,
        _flags,
        isTabSwitch
      ) => {
        // tabbrowser.updateCurrentBrowser synthesizes onLocationChange on tab
        // switch, but we already have onTabSelect with separate logic for now
        if (!webProgress.isTopLevel || isTabSwitch || !this.#tabStates) {
          return;
        }

        const tab = this.#window.gBrowser.selectedTab;
        const selectionId = this.#sidebarSelectionId;
        const pageUrl = locationURI.spec;
        let tabState = this.#tabStates.get(tab);

        lazy.AIWindowUI.updateNewChatContent(this.#window, true);

        if (!tabState || !tabState.state?.conversationId) {
          return;
        }

        // If the new URL is going away from fullpage mode
        const isAiWindowUrl = pageUrl === lazy.AIWINDOW_URL;

        if (!isAiWindowUrl) {
          lazy.SmartWindowTelemetry.recordUriLoad();
        }

        const isSidebarOpen = lazy.AIWindowUI.isSidebarOpen(this.#window);
        const isFullPageMode = tabState.state.mode === "fullpage";

        const shouldKeepSidebarOpen = getKeepSidebarOpenState(
          tabState.state,
          lazy.sidebarOpenByDefault
        );

        if (isFullPageMode && isAiWindowUrl && isSidebarOpen) {
          lazy.AIWindowUI.closeSidebar(this.#window);
        } else if (
          isFullPageMode &&
          !isAiWindowUrl &&
          !isSidebarOpen &&
          shouldKeepSidebarOpen
        ) {
          tabState = this.#getTabState(tab, {
            input: EMPTY_SMARTBAR_INPUT_STATE,
          });
          await this.#openSidebarForTab(tab, tabState);
        } else if (!isAiWindowUrl && isSidebarOpen) {
          lazy.AIWindowUI.updateSidebarInput(
            this.#window,
            tabState.state.input ?? EMPTY_SMARTBAR_INPUT_STATE
          );
        }
        this.#dispatchSidebarPolicyApplied(
          tab,
          "location-change",
          pageUrl,
          selectionId
        );
      },

      onStateChange() {},
      onProgressChange() {},
      onStatusChange() {},
      onSecurityChange() {},
      onContentBlockingEvent() {},
    };
  }
}
