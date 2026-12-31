/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
import { installClientErrorListeners } from "chrome://browser/content/aiwindow/modules/ClientErrorTelemetry.mjs";
import { isSmartPageURL } from "chrome://browser/content/aiwindow/modules/TrustedInternalURLs.mjs";
import { ERROR_CODES } from "chrome://browser/content/aiwindow/components/chat-assistant-error.mjs";
import { getFollowUpSuggestions } from "chrome://browser/content/aiwindow/components/smartwindow-prompts.mjs";
// Not imported by smartwindow-prompts, which the chat page also loads in the
// content process, where this module's top-level ChromeUtils use throws.
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-digest-prompt.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-digest-create-menu.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-promo.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-topsites.mjs";
import { RESUME_SECTION_EMPTY_REASON } from "chrome://browser/content/aiwindow/components/smartwindow-resume-section.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/kit-mention.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-more-menu.mjs";

const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);

const lazy = XPCOMUtils.declareLazy({
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  Chat: "moz-src:///browser/components/aiwindow/models/Chat.sys.mjs",
  GetPageContentTool:
    "moz-src:///browser/components/aiwindow/models/tools/GetPageContentTool.sys.mjs",
  MAX_TAB_GROUP_MEMBERS:
    "moz-src:///browser/components/aiwindow/models/TabUtils.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  ObjectUtils: "resource://gre/modules/ObjectUtils.sys.mjs",
  openAIEngine:
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs",
  pageDocumentKey:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  buildEngineForFeature:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  generateChatTitle:
    "moz-src:///browser/components/aiwindow/models/TitleGeneration.sys.mjs",
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWINDOW_EVENT:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  EMPTY_SMARTBAR_INPUT_STATE:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowTabStatesManager.sys.mjs",
  FeedbackModal:
    "moz-src:///browser/components/aiwindow/ui/modules/FeedbackModal.sys.mjs",
  ChatConversation:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs",
  AboutNewTab: "resource:///modules/AboutNewTab.sys.mjs",
  URILoadingHelper: "resource:///modules/URILoadingHelper.sys.mjs",
  MEMORIES_FLAG_SOURCE:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatEnums.sys.mjs",
  MESSAGE_ROLE:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatEnums.sys.mjs",
  UserRoleOpts:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatMessage.sys.mjs",
  getRoleLabel:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatUtils.sys.mjs",
  getCurrentTabUrl:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatUtils.sys.mjs",
  NewTabStarterGenerator:
    "moz-src:///browser/components/aiwindow/models/ConversationSuggestions.sys.mjs",
  generateConversationStartersSidebar:
    "moz-src:///browser/components/aiwindow/models/ConversationSuggestions.sys.mjs",
  DigestActivity:
    "moz-src:///browser/components/aiwindow/ui/modules/DigestActivity.sys.mjs",
  DigestManager:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs",
  fillStarterSlots:
    "moz-src:///browser/components/aiwindow/ui/modules/StarterSlots.sys.mjs",
  STARTER_LAYOUTS:
    "moz-src:///browser/components/aiwindow/ui/modules/StarterSlots.sys.mjs",
  STARTER_SOURCE:
    "moz-src:///browser/components/aiwindow/ui/modules/StarterSlots.sys.mjs",
  JourneyManager:
    "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyManager.sys.mjs",
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  AUTO_MODEL_CHOICE_ID:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  getAllModelsData:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  getCurrentModelChoiceId:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  getCurrentModelName:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  isAutoModelEnabled:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  MODELS_DATA_CHANGED_TOPIC:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  ToolTabActions:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolTabActions.sys.mjs",
  ToolUI: "moz-src:///browser/components/aiwindow/ui/modules/ToolUI.sys.mjs",
  ToolUITelemetry:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolUITelemetry.sys.mjs",
  AgentUI: "moz-src:///browser/components/aiwindow/ui/modules/AgentUI.sys.mjs",
  ACTION_LOG_UI_TYPE:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolActionLog.sys.mjs",
  getActionLogConfigForTool:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolActionLog.sys.mjs",
  buildActionLogRow:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolActionLog.sys.mjs",
  UI_UPDATE_TYPES:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolUI.sys.mjs",
  UrlbarShared: "chrome://browser/content/urlbar/UrlbarShared.mjs",
  CONTEXT_MENTION_TYPE:
    "chrome://browser/content/urlbar/SmartbarMentionUtils.mjs",
  getContextMentionKey:
    "chrome://browser/content/urlbar/SmartbarMentionUtils.mjs",
  parseTabGroupMentionId:
    "chrome://browser/content/urlbar/SmartbarMentionUtils.mjs",
  SmartWindowTelemetry:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowTelemetry.sys.mjs",
  ResumeActivity:
    "moz-src:///browser/components/aiwindow/ui/modules/ResumeActivity.sys.mjs",
  SmartActionsToolbar:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs",
  isTabGroupMember: "chrome://browser/content/urlbar/SmartbarMentionUtils.mjs",
  tabManagementService:
    "moz-src:///browser/components/aiwindow/ui/modules/TabManagementService.sys.mjs",
  maxChatTurns: { pref: "browser.smartwindow.chat.maxTurns" },
  nextDailyBudgetReset:
    "moz-src:///browser/components/aiwindow/models/MLPAErrors.sys.mjs",
  log() {
    return console.createInstance({
      logModule: "AIWindow",
      maxLogLevelPref: "browser.smartwindow.aiWindow.logLevel",
    });
  },
});

/**
 * @import { SmartbarAction } from "chrome://browser/content/aiwindow/components/input-cta.mjs"
 * @import { TabGroupColor } from "chrome://browser/content/tabbrowser/tabgroup.mjs"
 * @import { ReplyTextUpdateInfo } from "../../modules/ChatConversation.sys.mjs"
 * @import { StarterLayout, StarterSources } from "moz-src:///browser/components/aiwindow/ui/modules/StarterSlots.sys.mjs"
 */

/**
 * @typedef {{
 *   type: string,
 *   id: string,
 *   label: string,
 *   textOffset: number
 * }} PersistedMention
 *
 * @typedef {{
 *   text: string,
 *   mentions: PersistedMention[],
 *   paletteSelectedAgentCommand?: ?string
 * }} SmartbarInputState
 *
 * @typedef {{
 *   input: SmartbarInputState | false,
 *   mode: string,
 *   pageUrl: URL,
 *   conversationId: string,
 *   tab: MozTabbrowserTab
 * }} TabStateEventDetail
 */

/**
 * @typedef {{
 *   bubbles: true,
 *   detail: TabStateEventDetail
 * }} TabStateEventOptions
 */

/**
 * @typedef {CustomEvent & {
 *   detail: TabStateEventDetail
 * }} TabStateEvent
 */

/**
 * @typedef {"button" | "enter" | "follow-up" | "menu" | "resume" | "retry" | "shortcuts" | "starter" | "suggestion" | "toolbar"} ChatSubmitType
 */

/**
 * Request context for telemetry about the first displayed response content.
 *
 * @typedef {{
 *   turnIndex: number,
 *   contextMessageCount: number,
 *   contextLength: number,
 *   conversationId: string,
 *   requestId: string,
 *   messageSeq: number,
 *   startedAt: number,
 *   location: string,
 *   model: string
 * }} PendingResponseContext
 */

const MODE = {
  FULLPAGE: "fullpage",
  SIDEBAR: "sidebar",
  URLBAR: "urlbar",
};

const ACTION = {
  CHAT: "chat",
  SEARCH: "search",
  NAVIGATE: "navigate",
};

const PREF_MEMORIES_CONVERSATION =
  "browser.smartwindow.memories.generateFromConversation";
const PREF_MEMORIES_HISTORY =
  "browser.smartwindow.memories.generateFromHistory";
const PREF_MEMORIES_HAS_SEEN_MEMORIES =
  "browser.smartwindow.memories.hasSeenMemories";
const PREF_MEMORIES_DIGEST = "browser.smartwindow.memories.dailyDigest.enabled";
const PREF_NEW_TAB_FOCUS_SMARTBAR = "browser.smartwindow.newtab.focusSmartbar";
const PREF_MODEL_CHOICE = "browser.smartwindow.firstrun.modelChoice";
const PREF_CUSTOM_ENDPOINT = "browser.smartwindow.customEndpoint";
const TAB_FAVICON_CHAT =
  "chrome://browser/content/aiwindow/assets/ask-icon.svg";
const PREF_CHAT_INTERACTION_COUNT = "browser.smartwindow.chat.interactionCount";
const PREF_HIDE_TOP_SITES = "browser.smartwindow.hideTopSites";
// Hide Top Sites if the user has turned Shortcuts off in the New Tab settings.
const PREF_TOPSITES_FEED_ENABLED =
  "browser.newtabpage.activity-stream.feeds.topsites";
const PREF_AGENT_ENABLED = "browser.smartwindow.agent.enabled";
const PREF_SIDEBAR_JOURNEYS =
  "browser.smartwindow.resumeActivity.sidebar.enabled";
const MAX_INTERACTION_COUNT = 1000;
const HISTORY_MENU_MAX_RECENT_CHATS = 6;

// Events dispatched by <smartwindow-more-menu> and handled here.
const MORE_MENU_EVENTS = [
  "smartwindow-more-menu:new-chat",
  "smartwindow-more-menu:open-chat",
  "smartwindow-more-menu:open-settings",
  "smartwindow-more-menu:request-recent-chats",
  "smartwindow-more-menu:set-suggestions",
  "smartwindow-more-menu:view-all-chats",
];
const MAX_SIDEBAR_STARTER_CACHE_KEYS = 20;
const MAX_TOP_SITES = 8;
// Show up to 4 cards from the generated pool.
const MAX_RESUME_CARDS_DISPLAYED = 4;
// Avoid flashing skeletons for fast journey lookups.
const RESUME_CARDS_LOADING_DELAY_MS = 200;
const RESUME_CARD_SNOOZE_DURATION_MS = 24 * 60 * 60 * 1000;
// TEMP: English-only workaround. Remove once resume headlines support
// localization - see Bug 2066263.
const RESUME_HEADLINE_PREFIX_RE = /^\s*pick\s+up\b[\s:;,.—-]*/iu;

function formatResumeTabGroupLabel(headline) {
  const stripped =
    headline.replace(RESUME_HEADLINE_PREFIX_RE, "").trim() || headline.trim();
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

const ERROR_TELEMETRY_NAME_BY_CODE = {
  [ERROR_CODES.BUDGET_EXCEEDED]: "budgetExceeded",
  [ERROR_CODES.RATE_LIMIT_EXCEEDED]: "rateLimitExceeded",
  [ERROR_CODES.CHAT_MAX_LENGTH]: "contextTooLarge",
  [ERROR_CODES.MAX_USERS_REACHED]: "maxUsersReached",
  [ERROR_CODES.UPSTREAM_RATE_LIMIT]: "upstreamRateLimit",
  [ERROR_CODES.FASTLY_WAF_RATE_LIMIT]: "fastlyWafRateLimit",
  [ERROR_CODES.FASTLY_BLOCKED]: "fastlyBlocked",
  [ERROR_CODES.GUEST_POOL_BUDGET_EXCEEDED]: "guestPoolBudgetExceeded",
  [ERROR_CODES.GUESTS_DISABLED]: "guestsDisabled",
};

// Fastly errors don't have the error attribute; map the 406 to fastlyBlocked.
function getErrorCode(error) {
  return (
    error.error ??
    error.metadata?.errorMessage ??
    (error.status === 406 ? ERROR_CODES.FASTLY_BLOCKED : undefined)
  );
}

function resolveModelResponseError(error) {
  const httpStatus = error.status ?? 0;
  if (error.clientReason) {
    return { name: error.clientReason, httpStatus };
  }
  const code = getErrorCode(error);
  if (code in ERROR_TELEMETRY_NAME_BY_CODE) {
    return { name: ERROR_TELEMETRY_NAME_BY_CODE[code], httpStatus };
  }
  return {
    // The service can add codes that have no name here yet.
    code: /^\d{1,6}$/.test(code) ? Number(code) : undefined,
    httpStatus,
    name: httpStatus ? "serverError" : error.name || "genericError",
  };
}

/**
 * A custom element for managing AI Window
 *
 * @todo Bug2007583
 * Tests follow up for re-opening conversations
 */
export class AIWindow extends MozLitElement {
  static properties = {
    mode: { type: String, reflect: true }, // sidebar | fullpage
    showStarters: { type: Boolean, state: true },
    showFooter: { type: Boolean, state: true },
    promoMessage: { type: Object, state: true },
    showDisclaimer: { type: Boolean, state: true },
    isGenerating: { type: Boolean, state: true },
    availableModels: { type: Object, state: true },
    selectedModelId: { type: String, state: true },
    topSites: { type: Array, state: true },
    resumeCards: { type: Array, state: true },
    resumeCardsEmptyReason: { type: String, state: true },
    resumeCardsLoading: { type: Boolean, state: true },
    resumeSectionHidden: { type: Boolean, state: true },
    startersLoading: { type: Boolean, state: true },
    startersResolved: { type: Boolean, state: true },
    recentChats: { type: Array, state: true },
    suggestionsMode: { type: String, state: true },
    smartPageType: { type: Object, state: true },
  };

  #browser;
  #chatContentReady = Promise.withResolvers();
  #chatContentGlobal = null;
  #nextChatRestoreId = 0;
  #pendingChatRestore = null;
  #pendingReply = null;
  #smartbar;
  #smartbarToggleButton;
  #conversation = null;
  #memoriesButton = null;
  #memoriesToggled = null;
  #visibilityChangeHandler;
  #abortController = null;

  /**
   * The conversation the in-flight response is for, while isGenerating.
   *
   * @type {?ChatConversation}
   */
  #generatingConversation = null;

  /**
   * Context for a response awaiting its first displayed character, allowing
   * that character to be associated with the request telemetry.
   *
   * @type {PendingResponseContext | null}
   */
  #pendingFirstCharacterContext = null;

  /**
   * Request awaiting its first visible action-log entry.
   *
   * @type {PendingResponseContext | null}
   */
  #pendingFirstActionLogContext = null;

  /**
   * The active turn attempt whose reply text updates are being timed.
   *
   * @type {{turnAttemptId: symbol, requestId: string, actor: AIChatContentParent, hasTaggedFirstReplyTextUpdate: boolean} | null}
   */
  #replyTextGapTracking = null;

  #starters = [];
  #starterLoad = null;
  #nextStarterLoadId = 0;
  #nextTurnId = 0;

  /**
   * The URL each conversation's transientStarters were shown for, without its
   * fragment. transientStarterUrl is ahead of it while the next page's load.
   *
   * @type {WeakMap<ChatConversation, string>}
   */
  #starterPages = new WeakMap();
  #resumeCardsAbortController = null;
  #resumeCardsSettled = Promise.withResolvers();
  #ready = Promise.withResolvers();
  #smartbarReadyPromise;
  #resolveSmartbarReady;
  #sidebarStarterCache = new Map();
  // The panel-list opened most recently, in any shadow root.
  #openPanel = null;
  #smartbarResizeObserver = null;
  #windowModeObserver = null;
  #topSitesObserver = null;
  #removeClientErrorListeners = null;
  #swapDocShellsChromeWindow = null;
  #hasMemories = false;
  // Resume cards are only eligible on the first fullpage load.
  #canLoadResumeCards = true;
  #selectedModelChoiceId = null;
  #hasModelChoiceOverride = false;
  #isGeneratingResumeActivityConversation = false;

  get #kitMention() {
    return this.shadowRoot?.querySelector("kit-mention");
  }

  get #memoriesIconShown() {
    return (
      this.memoriesConversationPref ||
      this.memoriesHistoryPref ||
      this.#hasMemories
    );
  }

  // Falls back to the pref when there is no enrollment, which includes the
  // window or two before the enrollment store finishes loading at startup.
  get #resumeActivityEnabled() {
    return lazy.ResumeActivity.enabled;
  }

  get #memoriesOptedIn() {
    return (
      this.#memoriesToggled ??
      (this.memoriesConversationPref || this.memoriesHistoryPref)
    );
  }

  // Skip resume loading UI when generation cannot produce results.
  get #resumeActivityMemoriesEnabled() {
    return this.#memoriesOptedIn && this.#hasMemories;
  }

  get #isShownConversationGenerating() {
    return (
      this.isGenerating && this.#generatingConversation === this.#conversation
    );
  }

  #isNewChatLoadCurrent(selectedTab) {
    return (
      selectedTab === this.#getCurrentTab() &&
      this.isConnected &&
      !this.#isShownConversationGenerating &&
      !this.#conversation?.messageCount
    );
  }

  /**
   * Flags whether the #conversation reference has been updated but the messages
   * have not been delivered via the actor.
   *
   * @type {bool}
   */
  #pendingMessageDelivery;

  /**
   * Conversation to restore when the next aichat browser signals ready.
   * Set during EndSwapDocShells when a chat tab is dragged back to a Smart Window.
   *
   * @type {ChatConversation|null}
   */
  #pendingRestoreConversation = null;

  /**
   * Gets the host browser element that embeds this AI window.
   *
   * @returns {Element|null} The host browser element, or null if not found
   * @private
   */
  get #hostBrowser() {
    return window.browsingContext?.embedderElement || null;
  }

  #detectModeFromContext() {
    return this.#hostBrowser?.id === "ai-window-browser"
      ? MODE.SIDEBAR
      : MODE.FULLPAGE;
  }

  /**
   * Stamps the current conversation ID into the fullpage history entry via
   * replaceState, enabling conversation recovery after back navigation and
   * serving as a fallback for session restore / undo-close when the
   * data-conversation-id attribute on the host <browser> is unavailable.
   *
   */
  #syncHistoryState() {
    if (!this.isConnected || this.mode !== MODE.FULLPAGE) {
      return;
    }
    window.history.replaceState(
      {
        ...window.history.state,
        conversationId: this.#conversation?.id ?? null,
      },
      ""
    );
  }

  /**
   * Checks if there's a pending conversation ID to load.
   *
   * @returns {string|null} The conversation ID or null if none exists
   * @private
   */
  #getPendingConversationId() {
    const findId =
      this.#hostBrowser?.getAttribute("data-conversation-id") ??
      window.history.state?.conversationId ??
      null;

    return findId;
  }

  /**
   * Gets the browser container element from the shadow DOM.
   *
   * @returns {Element|null} The browser container element, or null if not found
   * @private
   */
  #getBrowserContainer() {
    return this.renderRoot.querySelector("#browser-container");
  }

  async syncSmartbarMemoriesStateFromConversation() {
    if (!this.#smartbar) {
      return;
    }

    if (this.#conversation?.memoriesToggled != null) {
      this.#memoriesToggled = this.#conversation.memoriesToggled;
    }
    await this.#syncMemoriesButtonUI();
  }

  async focusSmartbar() {
    await this.#smartbarReadyPromise;
    if (!this.#smartbar) {
      return false;
    }
    this.#smartbar.focus();
    return true;
  }

  async #refreshHasMemories() {
    try {
      const memories = await lazy.MemoriesManager.getAllMemories();
      this.#hasMemories = memories?.length > 0;
    } catch (e) {
      lazy.log.error("Failed to check for existing memories", e);
      this.#hasMemories = false;
    }
  }

  async #syncMemoriesButtonUI() {
    if (!this.#memoriesButton) {
      return;
    }

    if (!this.memoriesConversationPref && !this.memoriesHistoryPref) {
      await this.#refreshHasMemories();
    }

    this.#memoriesButton.show = this.#memoriesIconShown;
    this.#memoriesButton.pressed =
      this.#memoriesIconShown &&
      (this.#memoriesToggled ?? this.#memoriesIconShown);
  }

  /**
   * Records a user chat interaction by incrementing the interaction
   * counter when users submit messages or click starter prompts.
   *
   * @private
   */
  #recordChatInteraction() {
    let interactionCount = Services.prefs.getIntPref(
      PREF_CHAT_INTERACTION_COUNT,
      0
    );

    if (interactionCount < MAX_INTERACTION_COUNT) {
      Services.prefs.setIntPref(
        PREF_CHAT_INTERACTION_COUNT,
        interactionCount + 1
      );
    }
  }

  constructor() {
    super();

    XPCOMUtils.defineLazyPreferenceGetter(
      this,
      "memoriesConversationPref",
      PREF_MEMORIES_CONVERSATION,
      null,
      () => this.#syncMemoriesButtonUI()
    );
    XPCOMUtils.defineLazyPreferenceGetter(
      this,
      "memoriesHistoryPref",
      PREF_MEMORIES_HISTORY,
      null,
      () => this.#syncMemoriesButtonUI()
    );
    XPCOMUtils.defineLazyPreferenceGetter(
      this,
      "hideTopSitesPref",
      PREF_HIDE_TOP_SITES,
      null,
      () => this.#syncTopSites()
    );
    // Newtab sets this pref's default at runtime, so it can still be unset.
    XPCOMUtils.defineLazyPreferenceGetter(
      this,
      "topSitesFeedPref",
      PREF_TOPSITES_FEED_ENABLED,
      true,
      () => this.#syncTopSites()
    );
    XPCOMUtils.defineLazyPreferenceGetter(
      this,
      "agentEnabledPref",
      PREF_AGENT_ENABLED
    );
    XPCOMUtils.defineLazyPreferenceGetter(
      this,
      "sidebarJourneysPref",
      PREF_SIDEBAR_JOURNEYS
    );

    this.userPrompt = "";
    this.#browser = null;
    this.#smartbar = null;
    this.#conversation = new lazy.ChatConversation({});
    this.#smartbarReadyPromise = new Promise(resolve => {
      this.#resolveSmartbarReady = resolve;
    });

    this.mode = this.#detectModeFromContext();
    this.showStarters = false;
    this.topSites = [];
    this.resumeCards = [];
    this.resumeCardsEmptyReason = null;
    this.resumeCardsLoading = false;
    this.resumeSectionHidden = lazy.ResumeActivity.isSectionHiddenForSession();
    this.startersLoading = false;
    this.startersResolved = false;
    this.recentChats = [];
    /**
     * Descriptor for the type of the Smart Page in the current tab, set by
     * AIWindowUI; null when the tab is not a stored Smart Page.
     *
     * @type {?import("moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs").AITabPageTypeDescriptor}
     */
    this.smartPageType = null;
    this.showFooter = this.mode === MODE.FULLPAGE;
    this.promoMessage = null;
    this.showDisclaimer = this.mode !== MODE.FULLPAGE;
    this.isGenerating = false;
    this.addEventListener(lazy.AIWINDOW_EVENT.TURN_FINISHED, event =>
      lazy.SmartWindowTelemetry.onTurnFinished(event)
    );
    this.addEventListener(
      lazy.AIWINDOW_EVENT.ASSISTANT_MESSAGE_RENDERED,
      event => lazy.SmartWindowTelemetry.onAssistantMessageRendered(event)
    );
    this.addEventListener(lazy.AIWINDOW_EVENT.AITAB_CARD_STATE_CHANGED, event =>
      lazy.ToolUITelemetry.onAITabCardStateChanged(event)
    );
    this.#setModelChoice(lazy.getCurrentModelChoiceId());

    // Apply chat-active immediately if restoring a conversation
    if (this.#hostBrowser?.getAttribute("data-conversation-id")) {
      this.classList.add("chat-active");
    }
  }

  get #topChromeWindow() {
    return window.browsingContext?.topChromeWindow;
  }

  #attachConversationListeners() {
    if (!this.#conversation) {
      return;
    }

    this.#conversation.on(
      "chat-conversation:message-update",
      this.#onMessageUpdate
    );
    this.#conversation.on(
      "chat-conversation:message-complete",
      this.#onMessageComplete
    );
    this.#conversation.on(
      "chat-conversation:seen-urls-updated",
      this.#onSeenUrlsUpdated
    );
    lazy.AgentUI.observeMonitorChanges(this.#conversation);
  }

  #removeConversationListeners() {
    if (!this.#conversation) {
      return;
    }

    this.#conversation.off(
      "chat-conversation:message-update",
      this.#onMessageUpdate
    );
    this.#conversation.off(
      "chat-conversation:message-complete",
      this.#onMessageComplete
    );
    this.#conversation.off(
      "chat-conversation:seen-urls-updated",
      this.#onSeenUrlsUpdated
    );
    lazy.AgentUI.unobserveMonitorChanges(this.#conversation);
  }

  #onSeenUrlsUpdated = () => {
    const actor = this.#getAIChatContentActor();
    if (actor) {
      this.#dispatchSeenUrls(actor);
    }
  };

  #onMessageUpdate = (_event, message, replyTextUpdateInfo) => {
    // In fullpage, Kit must anchor to the chrome viewport (bottom of the
    // page, alongside the footer) — `position: fixed` inside the embedded
    // chat-content document would anchor to that browser's viewport, not
    // ours. So we trigger our own chrome-side kit-mention here and strip
    // the token before dispatching to content to avoid double-render.
    if (this.mode === MODE.FULLPAGE && message.kit) {
      this.#kitMention?.trigger({
        value: message.kit,
        convId: message.convId,
      });
      message = { ...message, kit: undefined };
    }

    if (message.toolUIData) {
      lazy.ToolUITelemetry.recordPromptDisplay(message.toolUIData, {
        location: this.mode,
        chat_id: this.conversationId,
        message_seq: this.#conversation?.messageCount ?? 0,
      });
    }

    this.#dispatchMessageToChatContent(message, replyTextUpdateInfo);
  };

  /**
   * Gets the conversation id from data-conversation-id attribute
   *
   * @private
   */
  #getDataConvId() {
    if (this.#conversation) {
      return this.#conversation.id;
    }

    return this.#hostBrowser?.getAttribute("data-conversation-id");
  }

  connectedCallback() {
    super.connectedCallback();
    this.setAttribute("mode", this.mode);
    this.#loadAvailableModels();

    this.ownerDocument.addEventListener("OpenConversation", this);
    this.ownerDocument.addEventListener(
      "smartbar-commit",
      this.#handleSmartbarCommit,
      true
    );
    this.ownerDocument.addEventListener(
      "smartbar-stop-generation",
      this.#handleStopGeneration
    );
    this.ownerDocument.addEventListener(
      "aiwindow-input-model-select:model-change",
      this.#handleModelChange
    );
    this.ownerDocument.addEventListener(
      "aiwindow-input-model-select:open-settings",
      this.#handleOpenModelSettings
    );
    for (const eventName of MORE_MENU_EVENTS) {
      this.ownerDocument.addEventListener(eventName, this.#onMoreMenuEvent);
    }
    this.ownerDocument.addEventListener("showing", this.#onPanelShowing);

    Services.prefs.addObserver(
      PREF_MODEL_CHOICE,
      this.#onModelChoicePrefChanged
    );
    Services.prefs.addObserver(
      PREF_CUSTOM_ENDPOINT,
      this.#onAvailableModelsChanged
    );
    Services.obs.addObserver(
      this.#onAvailableModelsChanged,
      lazy.MODELS_DATA_CHANGED_TOPIC
    );

    // AboutNewTab populates its Top Sites store asynchronously, so on a fresh
    // browser start the store can still be empty when we first read it. Reload
    // whenever it changes so the row appears once the feed is ready.
    this.#topSitesObserver = () => this.#syncTopSites();
    Services.obs.addObserver(
      this.#topSitesObserver,
      "newtab-top-sites-changed"
    );
    Services.obs.addObserver(
      this.#onDigestDismissed,
      lazy.DigestActivity.DIGEST_DISMISSED
    );
    Services.obs.addObserver(
      this.#onDigestEnabled,
      lazy.DigestActivity.DIGEST_ENABLED
    );
    Services.obs.addObserver(
      this.#onToolbarActionsChanged,
      "smartwindow-actions-changed"
    );

    this.#removeClientErrorListeners = installClientErrorListeners(
      this.documentGlobal,
      (error, source) =>
        lazy.SmartWindowTelemetry.recordClientError(error, {
          source,
          context: this.getClientErrorContext(),
        })
    );
    this.#setupWindowModeObserver();

    // Saving the chrome window ref to avoid leaks when we drag a tab out
    this.#registerSwapDocShellsListener(
      window.browsingContext?.topChromeWindow
    );

    this.#dispatchChromeEvent(
      lazy.AIWINDOW_EVENT.CONNECTED,
      this.#getAIWindowEventOptions()
    );

    // Ensure disconnectedCallback gets called to clean up listeners
    this.documentGlobal.addEventListener("unload", () => this.remove(), {
      once: true,
    });
  }

  /**
   * @returns {boolean} Whether it shows conversation starters, or will once
   *   they load.
   */
  get hasStarters() {
    return this.showStarters || this.startersLoading;
  }

  get conversationId() {
    return this.#conversation?.id;
  }

  get conversationMessageCount() {
    return this.#conversation.messageCount;
  }

  /**
   * Get the current conversation object
   *
   * @returns {ChatConversation} The conversation object
   */
  get conversation() {
    return this.#conversation;
  }

  /** @returns {Promise<void>} Settles when startup finishes or the element disconnects. */
  get ready() {
    return this.#ready.promise;
  }

  /**
   * @returns {Promise<?MozBrowser>} The browser once its current chat document
   * can receive messages, or null if the ai-window disconnects.
   */
  async waitForChatBrowser() {
    while (this.isConnected) {
      const windowGlobal = this.#browser?.browsingContext?.currentWindowGlobal;
      if (windowGlobal && windowGlobal === this.#chatContentGlobal) {
        return this.#browser;
      }
      if (this.#chatContentGlobal) {
        this.#chatContentGlobal = null;
        this.#chatContentReady = Promise.withResolvers();
      }
      await this.#chatContentReady.promise;
    }
    return null;
  }

  /** @returns {Promise<string>} The outcome of the initial resume-card load. */
  get resumeCardsSettled() {
    return this.#resumeCardsSettled.promise;
  }

  /** @returns {?SmartbarInput} The Smartbar, once it has been created. */
  get smartbar() {
    return this.#smartbar;
  }

  /** Whether the next message sent from this chat would use memories. */
  get memoriesEnabled() {
    return this.#memoriesToggled ?? this.#memoriesIconShown;
  }

  #registerSwapDocShellsListener(win) {
    if (!win) {
      return;
    }

    this.#swapDocShellsChromeWindow?.removeEventListener(
      "EndSwapDocShells",
      this.#handleEndSwapDocShells,
      true
    );

    this.#swapDocShellsChromeWindow = win;
    this.#swapDocShellsChromeWindow?.addEventListener(
      "EndSwapDocShells",
      this.#handleEndSwapDocShells,
      true
    );
  }

  handleEvent(event) {
    if (event.detail) {
      this.openConversation(event.detail);
    } else if (!this.#conversation?.messages?.length) {
      this.onCreateNewChatClick();
    }
  }

  /* Handles tab adoption (dragging out of a window) when
   * Smart tab -> Classic window
   * Smart tab -> Classic window -> Dragged back to a smart window
   */
  #handleEndSwapDocShells = () => {
    const win = window.browsingContext?.topChromeWindow;

    if (!win) {
      return;
    }

    // Re-register on the new chrome window so future swaps are caught
    this.#registerSwapDocShellsListener(win);

    // needed if a smart tab became classic and then becomes smart again via dragging
    this.#updateSmartbarAndHeaderVisibility();

    const browser = window.browsingContext.embedderElement;
    const isAIWindowActive = lazy.AIWindow.isAIWindowActive(win);
    const hasActiveChat = lazy.AIWindow.hasActiveChatInBrowser(browser);
    if (!isAIWindowActive) {
      if (!hasActiveChat) {
        // No active chat: redirect to classic new tab
        const classicNewTabURI = Services.io.newURI(win.BROWSER_NEW_TAB_URL);
        const triggeringPrincipal =
          Services.scriptSecurityManager.getSystemPrincipal();
        browser.loadURI(classicNewTabURI, {
          triggeringPrincipal,
        });
      } else {
        this.#recreateAIChatBrowser();
      }
    } else if (hasActiveChat) {
      // Dragged back to a Smart Window: actor connection was broken by swap.
      // Save the conversation so onContentReady can restore it after the new
      // aichat browser loads.
      this.#pendingRestoreConversation = this.#conversation;
      this.#recreateAIChatBrowser();
    }
  };

  #recreateAIChatBrowser() {
    const container = this.#getBrowserContainer();
    if (!container) {
      return;
    }
    this.#browser?.remove();
    this.#createAIChatBrowser(container);
  }

  #createAIChatBrowser(container) {
    const browser = this.ownerDocument.createXULElement("browser");
    browser.setAttribute("id", "aichat-browser");
    browser.setAttribute("type", "content");
    browser.setAttribute("maychangeremoteness", "true");
    browser.setAttribute("remote", "true");
    browser.setAttribute("remoteType", "privilegedabout");
    browser.setAttribute("disableglobalhistory", "true");
    browser.setAttribute("transparent", "true");
    browser.setAttribute("src", "about:aichatcontent");
    container.prepend(browser);
    this.#browser = browser;
    this.#updateBrowserTabbable();
  }

  // Keep the empty chat browser out of the tab cycle so keyboard users don't
  // hit a 0-height/contentless focus stop between the chat header and the
  // smartbar. Once a conversation is active, the browser rejoins tab order.
  #updateBrowserTabbable() {
    if (!this.#browser) {
      return;
    }
    if (this.classList.contains("chat-active")) {
      this.#browser.removeAttribute("tabindex");
    } else {
      this.#browser.setAttribute("tabindex", "-1");
    }
  }

  // Show the suggestions above the input when the Smartbar is at the bottom
  // of the window, so the list is not cut off. The Smartbar is at the bottom
  // in sidebar mode, and in fullpage mode after a chat starts.
  #updateSmartbarSuggestionsPosition() {
    const isAtBottom =
      this.mode === MODE.SIDEBAR || this.classList.contains("chat-active");
    this.#smartbar?.setAttribute(
      "suggestions-position",
      isAtBottom ? "top" : "bottom"
    );
  }

  #setupWindowModeObserver() {
    this.#windowModeObserver = (subject, topic) => {
      if (topic === "ai-window-state-changed") {
        if (subject == window.browsingContext?.topChromeWindow) {
          this.#updateSmartbarAndHeaderVisibility();
        }
      }
    };

    Services.obs.addObserver(
      this.#windowModeObserver,
      "ai-window-state-changed"
    );
  }

  #updateSmartbarAndHeaderVisibility() {
    const chatHeader =
      this.renderRoot.querySelector(".fullpage-header") ||
      this.renderRoot.querySelector(".sidebar-header");

    if (!this.#smartbar || !this.#smartbarToggleButton) {
      return;
    }

    const isSmartWindow = lazy.AIWindow.isAIWindowActive(
      window.browsingContext.topChromeWindow
    );

    this.#smartbar.hidden = !isSmartWindow;
    this.#smartbarToggleButton.hidden = isSmartWindow;
    this.toggleAttribute("classic-mode", !isSmartWindow);
    if (chatHeader) {
      chatHeader.hidden = !isSmartWindow;
    }
  }

  disconnectedCallback() {
    // Cancel any pending inference for starter prompts so the promise chain
    // does not prevent this window from being garbage collected.
    this.#finishStarterLoad(this.#starterLoad);
    this.#resumeCardsAbortController?.abort();
    this.#resumeCardsSettled.resolve("canceled");

    this.#abortController?.abort();
    this.#abortController = null;
    this.#pendingFirstCharacterContext = null;
    this.#pendingFirstActionLogContext = null;
    this.#replyTextGapTracking = null;

    // Clean up visibility change handler
    if (this.#visibilityChangeHandler) {
      this.ownerDocument.removeEventListener(
        "visibilitychange",
        this.#visibilityChangeHandler
      );
      this.#visibilityChangeHandler = null;
    }

    this.#swapDocShellsChromeWindow?.removeEventListener(
      "EndSwapDocShells",
      this.#handleEndSwapDocShells,
      true
    );
    this.#swapDocShellsChromeWindow = null;

    // Clean up window mode observer
    if (this.#windowModeObserver) {
      Services.obs.removeObserver(
        this.#windowModeObserver,
        "ai-window-state-changed"
      );
      this.#windowModeObserver = null;
    }

    // Clean up model choice preference observer
    Services.prefs.removeObserver(
      PREF_MODEL_CHOICE,
      this.#onModelChoicePrefChanged
    );
    Services.prefs.removeObserver(
      PREF_CUSTOM_ENDPOINT,
      this.#onAvailableModelsChanged
    );
    Services.obs.removeObserver(
      this.#onAvailableModelsChanged,
      lazy.MODELS_DATA_CHANGED_TOPIC
    );

    Services.obs.removeObserver(
      this.#onDigestDismissed,
      lazy.DigestActivity.DIGEST_DISMISSED
    );
    Services.obs.removeObserver(
      this.#onDigestEnabled,
      lazy.DigestActivity.DIGEST_ENABLED
    );
    Services.obs.removeObserver(
      this.#onToolbarActionsChanged,
      "smartwindow-actions-changed"
    );

    // Clean up Top Sites store observer
    if (this.#topSitesObserver) {
      Services.obs.removeObserver(
        this.#topSitesObserver,
        "newtab-top-sites-changed"
      );
      this.#topSitesObserver = null;
    }

    // Clean up smartbar toggle button
    if (this.#smartbarToggleButton) {
      this.#smartbarToggleButton.remove();
      this.#smartbarToggleButton = null;
    }

    // Clean up smartbar
    this.ownerDocument.removeEventListener(
      "smartbar-commit",
      this.#handleSmartbarCommit,
      true
    );
    this.ownerDocument.removeEventListener(
      "smartbar-stop-generation",
      this.#handleStopGeneration
    );
    this.ownerDocument.removeEventListener(
      "aiwindow-input-model-select:model-change",
      this.#handleModelChange
    );
    this.ownerDocument.removeEventListener(
      "aiwindow-input-model-select:open-settings",
      this.#handleOpenModelSettings
    );
    for (const eventName of MORE_MENU_EVENTS) {
      this.ownerDocument.removeEventListener(eventName, this.#onMoreMenuEvent);
    }
    this.ownerDocument.removeEventListener("showing", this.#onPanelShowing);
    this.#openPanel = null;
    if (this.#smartbar) {
      this.#smartbar.removeEventListener(
        "aiwindow-memories-toggle:on-change",
        this.#handleMemoriesToggle
      );
      this.#smartbar.remove();
      this.#smartbar = null;
      this.#memoriesButton = null;
    }

    // Clean up resize observer
    if (this.#smartbarResizeObserver) {
      this.#smartbarResizeObserver.disconnect();
      this.#smartbarResizeObserver = null;
    }

    // Clean up browser
    if (this.#browser) {
      this.#browser.remove();
      this.#browser = null;
    }
    this.#chatContentGlobal = null;
    this.#chatContentReady.resolve();
    this.#pendingChatRestore = null;

    // Clean up conversation
    this.#removeConversationListeners();
    this.#conversation = null;
    this.#pendingRestoreConversation = null;

    // Unblock any pending loadStarterPrompts awaiting smartbar-ready so
    // they can see isConnected=false and exit cleanly.
    this.#resolveSmartbarReady?.();
    this.#ready.resolve();

    this.ownerDocument.removeEventListener("OpenConversation", this);

    this.#removeClientErrorListeners?.();
    this.#removeClientErrorListeners = null;

    super.disconnectedCallback();
  }

  /**
   * Loads all available models.
   */
  async #loadAvailableModels() {
    const {
      0: customModel,
      [lazy.AUTO_MODEL_CHOICE_ID]: autoModel,
      ...presetModels
    } = await lazy.getAllModelsData();

    this.availableModels = {
      // Only show custom model option if a custom endpoint has been configured
      ...(lazy.openAIEngine.hasCustomEndpoint() && { 0: customModel }),
      // Without its Remote Settings routing record, Auto would send requests
      // with the generic model.
      ...(((lazy.isAutoModelEnabled() && autoModel.inferenceModel) ||
        lazy.getCurrentModelChoiceId() === lazy.AUTO_MODEL_CHOICE_ID) && {
        [lazy.AUTO_MODEL_CHOICE_ID]: autoModel,
      }),
      ...presetModels,
    };
  }

  /**
   * Updates the smartbar model select with available models.
   *
   * @param {Element} smartbar - The smartbar element
   */
  #updateSmartbarModels(smartbar) {
    const modelSelect = smartbar?.querySelector("input-model-select");
    if (modelSelect && this.availableModels) {
      modelSelect.availableModels = this.availableModels;
      modelSelect.selectedModelId = this.selectedModelId;
      modelSelect.defaultModelChoiceId = lazy.getCurrentModelChoiceId();
    }
  }

  #onModelChoicePrefChanged = async () => {
    if (this.#hasModelChoiceOverride) {
      return;
    }
    const defaultModelChoiceId = lazy.getCurrentModelChoiceId();
    if (!this.availableModels[defaultModelChoiceId]) {
      return;
    }
    // Switch without override so the tab stays in sync with global setting.
    await this.#switchModel(defaultModelChoiceId, { isTabOverride: false });
    this.#updateSmartbarModels(this.#smartbar);
  };

  #handleModelChange = async event => {
    await this.#switchModel(event.detail.modelChoiceId, {
      isTabOverride: true,
    });
  };

  #onAvailableModelsChanged = async () => {
    await this.#loadAvailableModels();
    this.#dropUnavailableAutoOverride();
    const defaultModelChoiceId = lazy.getCurrentModelChoiceId();
    if (
      !this.#hasModelChoiceOverride &&
      this.availableModels[defaultModelChoiceId]
    ) {
      await this.#switchModel(defaultModelChoiceId, { isTabOverride: false });
    }

    this.#updateSmartbarModels(this.#smartbar);
  };

  /**
   * Ignores a tab's Auto override while Auto isn't offered, so the tab uses
   * the default model.
   */
  #dropUnavailableAutoOverride() {
    if (
      !this.#hasModelChoiceOverride ||
      this.#selectedModelChoiceId !== lazy.AUTO_MODEL_CHOICE_ID ||
      !this.availableModels ||
      lazy.AUTO_MODEL_CHOICE_ID in this.availableModels
    ) {
      return;
    }
    this.#hasModelChoiceOverride = false;
    this.#setModelChoice(lazy.getCurrentModelChoiceId());
  }

  /**
   * Sets the selected model choice.
   *
   * @param {string} modelChoiceId
   */
  #setModelChoice(modelChoiceId) {
    this.#selectedModelChoiceId = modelChoiceId;
    this.selectedModelId =
      this.availableModels?.[modelChoiceId]?.model ??
      lazy.getCurrentModelName();
  }

  async #switchModel(modelChoiceId, { isTabOverride }) {
    this.#setModelChoice(modelChoiceId);
    // Switching another model than the global default overrides the choice for
    // the current tab.
    this.#hasModelChoiceOverride =
      isTabOverride && modelChoiceId !== lazy.getCurrentModelChoiceId();

    // Update the system prompt for the new model. The engine is rebuilt on the
    // next send, so pass the freshly-selected model explicitly here.
    if (this.#conversation?.messages.length) {
      await this.#conversation.loadSystemPrompt({
        model:
          this.availableModels?.[modelChoiceId]?.inferenceModel ??
          this.selectedModelId,
      });
    }

    if (isTabOverride) {
      this.#dispatchChromeEvent(
        lazy.AIWINDOW_EVENT.MODEL_CHANGED,
        this.#getAIWindowEventOptions()
      );
    }
  }

  /**
   * Restores per tab model choice overrides.
   *
   * @param {?string} modelChoiceId - Override model choice id
   */
  restoreModelChoiceOverride(modelChoiceId) {
    this.#hasModelChoiceOverride = modelChoiceId !== null;
    this.#setModelChoice(modelChoiceId ?? lazy.getCurrentModelChoiceId());
    this.#dropUnavailableAutoOverride();
    this.#updateSmartbarModels(this.#smartbar);
  }

  #handleOpenModelSettings = () => {
    this.#topChromeWindow?.openPreferences("personalizeSmartWindow");
  };

  /**
   * Loads a conversation if one is set on the data-conversation-id attribute.
   */
  async #loadPendingConversation() {
    const initialConversation = this.#conversation;
    const conversationId = this.#getPendingConversationId();
    if (!conversationId || conversationId == initialConversation.id) {
      // Stamp the current conversation ID for navigation and session restore.
      this.#hostBrowser?.setAttribute(
        "data-conversation-id",
        this.#conversation.id
      );
      this.#syncHistoryState();
      return;
    }

    const conversation =
      await lazy.AIWindow.chatStore.findConversationById(conversationId);
    if (
      !this.isConnected ||
      this.#conversation !== initialConversation ||
      initialConversation.messageCount ||
      this.#getPendingConversationId() !== conversationId
    ) {
      return;
    }

    conversation
      ? this.openConversation(conversation)
      : this.#resetConversationState();

    if (conversation) {
      Glean.smartWindow.chatRetrieved.record({
        location: this.mode,
        chat_id: conversation.id,
        message_seq: this.#conversation?.messageCount ?? 0,
        time_delta: Date.now() - conversation.updatedDate,
      });
    }

    if (this.#hostBrowser?.hasAttribute("data-continue-streaming")) {
      this.#hostBrowser.removeAttribute("data-continue-streaming");
      this.#continueAfterToolResult();
    }
  }

  async firstUpdated() {
    const doc = this.ownerDocument;
    const container = this.#getBrowserContainer();
    this.#createAIChatBrowser(container);

    // Create the Smartbar before any async work so it is available
    // synchronously after the first render.
    if (doc.hidden) {
      this.#visibilityChangeHandler = () => {
        if (!doc.hidden && !this.#smartbar) {
          this.#getOrCreateSmartbar(doc);
        }
        // A preloaded tab's constructor can run before another tab's
        // "Hide for now" click, capturing a stale value; re-read it once
        // the tab is actually shown to the user.
        if (!doc.hidden) {
          this.resumeSectionHidden =
            lazy.ResumeActivity.isSectionHiddenForSession();
        }
      };
      doc.addEventListener("visibilitychange", this.#visibilityChangeHandler, {
        once: true,
      });
    } else {
      this.#getOrCreateSmartbar(doc);
    }

    // Now that the element is connected, run the initial swap so
    // AIWindowTabStatesManager receives ai-window:conversation-changed
    // so it can trigger the initial starter prompts loading
    this.#swapConversation(this.#conversation);

    this.#syncTopSites();

    await this.#loadPendingConversation().catch(error => {
      lazy.log.error("Failed to load the pending conversation", error);
    });
    await this.#smartbarReadyPromise;

    if (this.isConnected) {
      this.#dispatchChromeEvent(
        lazy.AIWINDOW_EVENT.READY,
        this.#getAIWindowEventOptions()
      );
      this.#ready.resolve();
    }
  }

  /**
   * Update the smartbar input from a persisted input state. Restores the
   * plain text first, then re-inserts each saved mention chip at its
   * stored text-character offset. Does nothing when the smartbar already shows
   * that state, since setting its value drops the result that Enter picks.
   *
   * @param {SmartbarInputState} state
   */
  updateInput(state) {
    if (
      !this.#smartbar ||
      lazy.ObjectUtils.deepEqual(state, this.#getSmartbarInputState())
    ) {
      return;
    }

    const { mentions, text, paletteSelectedAgentCommand = null } = state;
    this.#smartbar.value = text;
    this.#smartbar.paletteSelectedAgentCommand = paletteSelectedAgentCommand;

    if (!mentions.length) {
      return;
    }

    // Mentions are atom nodes that contribute zero text characters, so
    // inserting one in doc order doesn't shift the textOffsets of those
    // that come after. If insertNode ever starts perturbing surrounding
    // text, this iteration must reverse-walk or re-resolve offsets.
    const editor = this.#smartbar.inputField;
    for (const { type, id, label, textOffset } of mentions) {
      editor.insertMention({ type, id, label }, textOffset);
    }
  }

  /**
   * Restores the smartbar context chips from a persisted per-tab state. Called
   * on tab switch so the chips are scoped to the tab they were added in.
   *
   * @param {ContextWebsite[]} [contextChips] - The user-added chips to restore.
   * @param {boolean} [removedImplicitContextChip] - Restored dismissal of the
   *   implicit current-tab chip.
   */
  restoreContextChips(contextChips = [], removedImplicitContextChip = false) {
    this.#smartbar?.restoreContextChips(
      contextChips,
      removedImplicitContextChip
    );
  }

  /**
   * Captures the current smartbar input as a structured state suitable for
   * persistence: plain text plus the list of inline mention chips with their
   * text-character offsets.
   *
   * @returns {SmartbarInputState}
   */
  #getSmartbarInputState() {
    const editor = this.#smartbar?.inputField;
    if (!editor) {
      return lazy.EMPTY_SMARTBAR_INPUT_STATE;
    }

    const mentions = editor.getAllMentions().map(mention => {
      mention.textOffset = editor.posToTextOffset(mention.pos);
      delete mention.pos;
      return mention;
    });

    const state = { text: editor.plainText, mentions };
    // Only add the palette command when set so the usual state still matches
    // EMPTY_SMARTBAR_INPUT_STATE and other saved states in updateInput
    const { paletteSelectedAgentCommand } = this.#smartbar;
    if (paletteSelectedAgentCommand) {
      state.paletteSelectedAgentCommand = paletteSelectedAgentCommand;
    }
    return state;
  }

  /**
   * Loads conversation starter prompts from the generator and renders them.
   * In sidebar mode, uses LLM-generated prompts based on tab context and memories.
   * In fullpage mode, uses static prompts based on tab count.
   *
   * @param {boolean} clear Clear current starter prompts?
   * @param {MozTabbrowserTab} selectedTab The selected tab when loading
   * starter prompts was triggered
   */
  async loadStarterPrompts(clear, selectedTab) {
    if (this.mode === MODE.FULLPAGE && this.ownerDocument.hidden) {
      await this.#smartbarReadyPromise;
    }
    const tab = this.mode === MODE.FULLPAGE ? this.#getEventTab() : selectedTab;
    const conversation = this.#conversation;
    if (!tab || !conversation || !this.#isNewChatLoadCurrent(tab)) {
      return;
    }
    const getPageKey = this.#starterPageKeyGetter;
    const pageKey = getPageKey(tab.linkedBrowser);
    if (conversation.transientStarterUrl === pageKey) {
      return;
    }

    this.#finishStarterLoad(this.#starterLoad);
    const load = {
      id: ++this.#nextStarterLoadId,
      tab,
      conversation,
      getPageKey,
      pageKey,
      pageUrl: tab.linkedBrowser.currentURI.spec,
      controller: new AbortController(),
    };
    this.#starterLoad = load;
    this.startersLoading = !this.#isSmartPageSidebar;
    // The cached starters are kept meanwhile, so switching back to the tab
    // shows them right away.
    conversation.transientStarterUrl = pageKey;

    let slots = null;
    try {
      await this.#smartbarReadyPromise;
      this.#smartbarReadyPromise = null;
      if (!this.#isStarterLoadCurrent(load)) {
        return;
      }
      if (this.#isSmartPageSidebar) {
        slots = { layout: lazy.STARTER_LAYOUTS.sidebar, sources: {} };
        return;
      }
      if (clear) {
        this.#renderStarterPrompts([], false);
      }
      slots = await this.#getStarterSlots(load);
    } finally {
      this.#finishStarterLoad(load, slots);
    }
  }

  #isStarterLoadCurrent(load) {
    return (
      this.#starterLoad === load &&
      this.#conversation === load.conversation &&
      this.#isNewChatLoadCurrent(load.tab) &&
      load.getPageKey(load.tab.linkedBrowser) === load.pageKey
    );
  }

  get #starterPageKeyGetter() {
    // Page suggestions stay the same at another #section, and an error page's
    // address can load the page itself next.
    return this.mode === MODE.SIDEBAR &&
      lazy.SmartActionsToolbar.suggestionsMode(this.#topChromeWindow)
      ? lazy.pageDocumentKey
      : browser => browser.currentURI.spec;
  }

  #finishStarterLoad(load, slots = null) {
    if (!load || this.#starterLoad !== load) {
      return;
    }
    const published = slots !== null && this.#isStarterLoadCurrent(load);
    this.#starterLoad = null;
    this.startersLoading = false;
    let starters = null;
    if (published) {
      starters = this.#renderStarterSlots(
        slots.layout,
        slots.sources,
        slots.digestStarters
      );
      if (slots.suggestionsMode) {
        lazy.SmartActionsToolbar.recordSidebarShown(
          this.#topChromeWindow,
          this.#starters
        );
      }
    } else {
      // Retry on the next tab switch or navigation.
      if (load.conversation.transientStarterUrl === load.pageKey) {
        load.conversation.transientStarterUrl = null;
      }
      load.controller.abort();
    }
    this.#dispatchChromeEvent(lazy.AIWINDOW_EVENT.STARTERS_SETTLED, {
      detail: {
        mode: this.mode,
        tab: load.tab,
        conversationId: load.conversation.id,
        pageUrl: load.pageUrl,
        loadId: load.id,
        outcome: published ? "published" : "canceled",
        starters,
      },
    });
  }

  async #getStarterSlots(load) {
    const {
      conversation,
      controller: { signal },
    } = load;
    const toolbarWin = this.#topChromeWindow;
    const suggestionsMode =
      this.mode === MODE.SIDEBAR
        ? lazy.SmartActionsToolbar.suggestionsMode(toolbarWin)
        : null;
    const matchesSidebarJourney =
      this.#sidebarJourneysEnabled &&
      !(
        suggestionsMode == "toolbar" && lazy.SmartActionsToolbar.offersJourneys
      );
    const layout =
      this.mode === MODE.SIDEBAR
        ? lazy.STARTER_LAYOUTS.sidebar
        : lazy.STARTER_LAYOUTS.fullpage;
    const sources = {};
    let digestStarters = [];
    try {
      const gBrowser = window.browsingContext?.topChromeWindow.gBrowser;
      const tabCount = gBrowser?.tabs.length || 0;

      const newTabStarterIds =
        await lazy.NewTabStarterGenerator.getPrompts(tabCount);
      if (!this.#isStarterLoadCurrent(load)) {
        return null;
      }

      // Kick off the sidebar generation concurrently so its request is issued
      // before the l10n await can be interrupted by a re-entrant call.
      let sidebarStartersPromise = null;
      let startersKey = null;
      let sidebarStarters = null;
      let sidebarJourney = null;
      if (this.mode === MODE.SIDEBAR && gBrowser) {
        if (suggestionsMode && !lazy.AIWindowUI.isSidebarOpen(toolbarWin)) {
          // A closed sidebar doesn't ask for the bar's actions, and loads them
          // when it opens.
          conversation.transientStarterUrl = null;
          sidebarStarters = [];
        } else if (suggestionsMode) {
          // Static starters fill in when the bar has none to spare.
          sidebarStartersPromise = lazy.SmartActionsToolbar.startersForSidebar(
            toolbarWin,
            load.tab
          ).catch(error => {
            lazy.log.error(
              "[Prompts] Failed to get the suggestions toolbar's actions:",
              error
            );
            return [];
          });
        } else {
          const { contextWebsites } = this.#smartbar.getCurrentContextData();
          const contextTabs = contextWebsites.map(contextWebsite => ({
            title: contextWebsite.label,
            url: contextWebsite.url,
          }));
          const memoriesEnabled =
            this.#memoriesToggled ?? this.#memoriesIconShown;
          startersKey = JSON.stringify({ contextTabs, memoriesEnabled });
          sidebarStarters = this.#sidebarStarterCache.get(startersKey);

          if (!sidebarStarters) {
            sidebarStartersPromise = lazy
              .generateConversationStartersSidebar(
                contextTabs,
                2,
                memoriesEnabled,
                conversation.id,
                signal
              )
              .catch(e => {
                lazy.log.error(
                  "[Prompts] Failed to generate sidebar starters:",
                  e
                );
                return [];
              });
          }
        }

        if (matchesSidebarJourney) {
          sidebarJourney = this.#matchSidebarJourney(load.tab);
        }
      }

      const staticStarters = await this.ownerDocument.l10n
        .formatValues(newTabStarterIds.map(({ l10nId }) => ({ id: l10nId })))
        .then(texts =>
          texts.map((text, i) => ({ text, type: newTabStarterIds[i].type }))
        )
        .catch(e => {
          lazy.log.error("[Prompts] Failed to load initial starters:", e);
          return [];
        });
      sources[lazy.STARTER_SOURCE.STATIC] = { items: staticStarters };

      if (this.mode === MODE.SIDEBAR && gBrowser) {
        if (sidebarStartersPromise) {
          sidebarStarters = await sidebarStartersPromise;

          if (
            sidebarStarters?.length &&
            startersKey !== null &&
            !signal.aborted
          ) {
            this.#sidebarStarterCache.delete(startersKey);
            if (
              this.#sidebarStarterCache.size >= MAX_SIDEBAR_STARTER_CACHE_KEYS
            ) {
              const oldestKey = this.#sidebarStarterCache.keys().next().value;
              this.#sidebarStarterCache.delete(oldestKey);
            }
            this.#sidebarStarterCache.set(startersKey, sidebarStarters);
          }
        }

        const journey = await sidebarJourney;

        sources[lazy.STARTER_SOURCE.SIDEBAR_LLM] = { items: sidebarStarters };
        if (journey) {
          sources[lazy.STARTER_SOURCE.RESUME] = {
            items: [lazy.ResumeActivity.journeyStarter(journey)],
          };
        }
      }

      // Digest prompts and menu should always show before conversation starters
      digestStarters = await this.#getDigestStarters();
    } catch (e) {
      lazy.log.error("[Prompts] Failed to load initial starters:", e);
    }

    return { digestStarters, layout, sources, suggestionsMode };
  }

  get #sidebarJourneysEnabled() {
    return this.sidebarJourneysPref && this.#resumeActivityEnabled;
  }

  /**
   * Use the tab’s URL, as the page chip can be removed.
   *
   * @param {MozTabbrowserTab} tab
   * @returns {Array<string>} The tab’s page and the tabs the user added
   */
  #sidebarJourneyUrls(tab) {
    const { contextWebsites } = this.#smartbar.getCurrentContextData();
    return [
      tab.linkedBrowser.currentURI.spec,
      ...contextWebsites
        .filter(({ type }) => type === lazy.CONTEXT_MENTION_TYPE.TAB)
        .map(({ url }) => url),
    ];
  }

  /**
   * @param {MozTabbrowserTab} tab
   * @returns {Promise<object|null>} The journey matching the tab.
   */
  async #matchSidebarJourney(tab) {
    if (!this.#memoriesOptedIn) {
      return null;
    }
    try {
      return await lazy.JourneyManager.matchJourneyForUrls(
        this.#sidebarJourneyUrls(tab),
        { excludeIds: lazy.ResumeActivity.getJourneysResumedIn(tab) }
      );
    } catch (e) {
      lazy.log.error("[Prompts] Failed to match sidebar journeys:", e);
      return null;
    }
  }

  /**
   * Loads resume cards for the fullpage new tab. Only runs on the first
   * load, and is skipped when the resumeActivity Nimbus variable is off.
   */
  async loadResumeCards() {
    if (this.mode !== MODE.FULLPAGE) {
      this.#resumeCardsSettled.resolve("skipped");
      return;
    }

    // Wait for the tab to be shown before consuming its one-time card load.
    await this.#smartbarReadyPromise;

    if (!this.#canLoadResumeCards) {
      return;
    }
    if (
      !this.#resumeActivityEnabled ||
      !this.#isNewChatLoadCurrent(this.#getEventTab())
    ) {
      this.#resumeCardsSettled.resolve("skipped");
      return;
    }

    this.#canLoadResumeCards = false;

    const abortController = new AbortController();
    this.#resumeCardsAbortController = abortController;

    const loadingTimer = setTimeout(() => {
      if (!abortController.signal.aborted) {
        this.resumeCardsLoading = true;
      }
    }, RESUME_CARDS_LOADING_DELAY_MS);

    const finish = outcome => {
      if (this.#resumeCardsAbortController === abortController) {
        this.#resumeCardsAbortController = null;
        clearTimeout(loadingTimer);
        this.resumeCardsLoading = false;
        this.#resumeCardsSettled.resolve(outcome);
      }
    };
    const onAbort = () => finish("canceled");
    abortController.signal.addEventListener("abort", onAbort, { once: true });

    let outcome = "skipped";
    try {
      // Refresh the memory gate before loading resume cards.
      await this.#refreshHasMemories();
      if (
        abortController.signal.aborted ||
        !this.#resumeActivityMemoriesEnabled
      ) {
        return;
      }

      const resumeActivities =
        await lazy.JourneyManager.suggestJourneysToResume();
      if (!abortController.signal.aborted) {
        this.#applyResumeActivities(resumeActivities);
        outcome = this.resumeCards.length ? "published" : "empty";
      }
    } catch (e) {
      if (!abortController.signal.aborted) {
        lazy.log.error("[Prompts] Failed to load resume cards:", e);
        outcome = "error";
      }
    } finally {
      abortController.signal.removeEventListener("abort", onAbort);
      finish(outcome);
    }
  }

  /**
   * Placeholders are never cached or recorded.
   *
   * @param {StarterLayout} layout
   * @param {StarterSources} sources
   * @param {object[]} [digestStarters] - Shown before the slots.
   * @returns {object[]} The starters shown.
   */
  #renderStarterSlots(layout, sources, digestStarters = []) {
    const { starters, settled } = lazy.fillStarterSlots(layout, sources);
    // Dismissals and resumes can land mid-load.
    const shown = [
      ...digestStarters,
      ...lazy.ResumeActivity.withoutDismissedJourneys(
        starters,
        this.#getCurrentTab()
      ),
    ];
    if (settled) {
      this.#conversation.transientStarters = shown;
      this.#starterPages.set(
        this.#conversation,
        this.#getCurrentTab()?.linkedBrowser.currentURI.specIgnoringRef
      );
    }
    this.#renderStarterPrompts(shown, true, settled);
    return shown;
  }

  #hasValidHeadline({ content }) {
    return !!content.headline.trim();
  }

  /**
   * Updates resume cards and empty state from valid, undismissed activities.
   * Real cards clear any previous empty-state hide.
   *
   * @param {Array<object>} rawResumeActivities - Unfiltered resume activities
   */
  #applyResumeActivities(rawResumeActivities) {
    const resumeActivities = rawResumeActivities.filter(activity =>
      this.#hasValidHeadline(activity)
    );

    this.resumeCardsEmptyReason = resumeActivities.length
      ? null
      : RESUME_SECTION_EMPTY_REASON.NO_SUGGESTIONS;

    this.resumeCards = resumeActivities
      .slice(0, MAX_RESUME_CARDS_DISPLAYED)
      .map((card, rank) => ({ ...card, rank }));
    if (this.resumeCards.length) {
      lazy.ResumeActivity.clearSectionHiddenForSession();
      this.resumeSectionHidden = false;
    }
  }

  get #isSmartPageSidebar() {
    if (this.mode !== MODE.SIDEBAR) {
      return false;
    }

    const currentURL = URL.parse(
      this.#getCurrentTab()?.linkedBrowser.currentURI.spec ?? ""
    );
    return isSmartPageURL(currentURL);
  }

  /**
   * Renders conversation starter prompts in the UI.
   * Sets the starters data and shows the prompts element.
   *
   * @param {Array<{text: string, type: string}>} starters - Array of starter prompt objects
   * @param {boolean} [resolved=true] - Whether starter loading has settled;
   *   false for the transient clear before an async load, which keeps Top
   *   Sites hidden until the prompts row is ready.
   * @param {boolean} [recordTelemetry=true] - Whether to record a
   *   quick_prompt_displayed event for this render; false when re-rendering
   *   after a dismissal, so the event isn't recorded twice for the same load.
   * @private
   */
  #renderStarterPrompts(starters, resolved = true, recordTelemetry = true) {
    if (!this.isConnected) {
      return;
    }

    const skipConvoStarters =
      this.#conversation?.messages?.length || this.#isSmartPageSidebar;
    this.#starters = skipConvoStarters ? [] : starters;
    this.showStarters = !!this.#starters.length;

    // Gate Top Sites on starter resolution so the prompts row and Top Sites
    // render in the same update, avoiding a layout shift where Top Sites
    // paint first and then jump down once the prompts row is inserted above.
    if (resolved) {
      this.startersResolved = true;
    }

    if (this.showStarters && recordTelemetry) {
      const quickPrompts = this.#starters.filter(
        starter => starter.type !== "digest-create"
      );
      const resumePrompts = quickPrompts.filter(
        starter => starter.type === "resume"
      ).length;
      lazy.SmartWindowTelemetry.recordQuickPromptDisplayed(
        this,
        quickPrompts.length,
        resumePrompts
      );
    }
    this.requestUpdate();
  }

  /**
   * Whether Top Sites should be shown: the user must not have hidden them in
   * Smart Window, and Shortcuts must still be enabled in the New Tab settings.
   *
   * @private
   */
  get #topSitesEnabled() {
    return !this.hideTopSitesPref && this.topSitesFeedPref;
  }

  /**
   * Loads or clears Top Sites based on the current mode and the
   * Top Sites prefs. Invoked on connect and whenever either pref changes
   * so every open AI window reflects the new value.
   *
   * @private
   */
  #syncTopSites() {
    if (this.mode === MODE.FULLPAGE) {
      Glean.smartWindow.topsitesEnabled.set(this.#topSitesEnabled);
    }

    if (this.mode === MODE.FULLPAGE && this.#topSitesEnabled) {
      // Only the visible tab can exhibit the prompts-row layout shift, so gate
      // its Top Sites on starter resolution (see #renderStarterPrompts).
      // Background tabs are hidden and never reload starters on tab switch, so
      // reveal their Top Sites immediately to avoid leaving them blank.
      if (this.ownerDocument.hidden) {
        this.startersResolved = true;
      }
      this.#loadTopSites();
    } else {
      this.topSites = [];
    }
  }

  #loadTopSites() {
    let sites = [];
    try {
      sites = lazy.AboutNewTab.getTopSites();
    } catch (e) {
      lazy.log.error("[TopSites] Failed to load top sites:", e);
    }

    if (!this.isConnected) {
      return;
    }

    this.topSites = (sites ?? [])
      .filter(site => site?.url && !site.sponsored_position)
      .slice(0, MAX_TOP_SITES);

    if (this.topSites.length) {
      Glean.smartWindow.topsitesImpression.record({
        visible_topsites: this.topSites.length,
      });
    }
  }

  /**
   * Navigates the current tab to the selected Top Site.
   *
   * @param {CustomEvent} event - The site-selected event
   * @private
   */
  #handleTopSiteSelected = event => {
    const { url, position } = event.detail;
    const win = this.#topChromeWindow;
    if (!url || !win) {
      return;
    }
    Glean.smartWindow.topsitesClick.record({
      position,
      visible_topsites: this.topSites.length,
    });
    lazy.URILoadingHelper.openTrustedLinkIn(win, url, "current");
  };

  /**
   * Returns the shared values the resume section records with its Glean
   * events. Resume cards only show on the fullpage new tab before a chat
   * starts, thus location === "fullpage" and message_seq === 0.
   * They're still read here so an unexpected value shows up as a bug.
   *
   * Passing a function instead of an object keeps the section from
   * re-rendering on every ai-window render.
   *
   * @returns {{chat_id: string, location: string, message_seq: number}}
   */
  #getResumeTelemetryContext = () => ({
    chat_id: this.conversationId,
    location: this.mode,
    message_seq: this.#conversation?.messageCount ?? 0,
  });

  /**
   * Hides the resume section for the rest of the browser session.
   *
   * @private
   */
  #handleResumeSectionHide = () => {
    lazy.ResumeActivity.hideSectionForSession();
    this.resumeSectionHidden = true;
  };

  /**
   * Handles a resume card's "More" menu selection.
   *
   * @param {CustomEvent} event - The menu-item-selected event
   * @private
   */
  #handleResumeCardMenuItemSelected = event => {
    const { journeyId, itemId } = event.detail;
    switch (itemId) {
      case "open_tabs":
        this.#handleResumeCardOpenTabs(journeyId).catch(e =>
          lazy.log.error("[ResumeCard] Failed to open tabs:", e)
        );
        break;

      case "snooze":
        this.#snoozeResumeCard(journeyId).catch(e =>
          lazy.log.error("[ResumeCard] Failed to snooze:", e)
        );
        break;
    }
  };

  /**
   * Handles a resume card's close button by permanently dismissing the card.
   *
   * @param {CustomEvent} event - The dismiss event
   * @private
   */
  #handleResumeCardDismiss = event => {
    this.#dismissResumeCard(event.detail.journeyId).catch(e =>
      lazy.log.error("[ResumeCard] Failed to dismiss:", e)
    );
  };

  /**
   * Snoozes a resume card for 24 hours.
   *
   * @param {string} journeyId - The resume card's journey/memory id
   */
  async #snoozeResumeCard(journeyId) {
    const card = this.resumeCards.find(({ memory }) => memory.id === journeyId);
    if (!card) {
      return;
    }

    const snoozed = await lazy.JourneyManager.dismissUntil(
      card,
      Date.now() + RESUME_CARD_SNOOZE_DURATION_MS
    );
    if (!snoozed) {
      throw new Error(`No stored journey found for ${journeyId}`);
    }
    this.#removeResumeCard(journeyId);
  }

  /**
   * Permanently dismisses a resume card.
   *
   * @param {string} journeyId - The resume card's journey/memory id
   */
  async #dismissResumeCard(journeyId) {
    const card = this.resumeCards.find(({ memory }) => memory.id === journeyId);
    if (!card) {
      return;
    }

    const dismissed = await lazy.JourneyManager.dismiss(card);
    if (!dismissed) {
      throw new Error(`No stored journey found for ${journeyId}`);
    }
    this.#removeResumeCard(journeyId);
  }

  #removeResumeCard(journeyId) {
    this.resumeCards = this.resumeCards.filter(
      ({ memory }) => memory.id !== journeyId
    );
    if (!this.resumeCards.length) {
      this.resumeCardsEmptyReason = RESUME_SECTION_EMPTY_REASON.ALL_DISMISSED;
    }
  }

  /**
   * Opens a resume card's preview tabs as a group without the current
   * Smart Window tab, or switches to the preview tab if there's only one.
   *
   * @param {string} journeyId - The resume card's journey/memory id
   */
  async #handleResumeCardOpenTabs(journeyId) {
    const card = this.resumeCards.find(({ memory }) => memory.id === journeyId);
    const previewTabs = card?.content.previewTabs;
    const win = this.#topChromeWindow;
    if (!previewTabs?.length || !win) {
      return;
    }

    await lazy.ToolTabActions.openOrGroupTabs({
      tabs: previewTabs,
      window: win,
      label: formatResumeTabGroupLabel(card.content.headline),
      journeyId,
    });
  }

  /**
   * Helper method to get or create the smartbar element
   *
   * @param {Document} doc - The document
   */
  #getOrCreateSmartbar(doc) {
    // Find existing Smartbar or create it when we init the AI Window.
    let smartbar = this.renderRoot.querySelector("#ai-window-smartbar");

    if (!smartbar) {
      // The Smartbar can't be initialized in the shadow DOM and needs
      // to be created from the chrome document.
      smartbar = doc.createElement("moz-smartbar");
      smartbar.id = "ai-window-smartbar";
      smartbar.setAttribute("sap-name", "smartbar");
      smartbar.setAttribute("pageproxystate", "invalid");
      smartbar.setAttribute("role", "group");
      smartbar.classList.add("smartbar", "urlbar");

      // Listen before appending to DOM since the event fires synchronously
      // during connectedCallback.
      smartbar.addEventListener(
        "smartbar-initialized",
        () => {
          this.#resolveSmartbarReady();
          if (
            this.mode !== MODE.FULLPAGE ||
            !this.#topChromeWindow?.gURLBar?.focused ||
            Services.prefs.getBoolPref(PREF_NEW_TAB_FOCUS_SMARTBAR)
          ) {
            smartbar.focus();
          }
          this.#observeSmartbarHeight();
          this.#updateSmartbarModels(smartbar);
        },
        { once: true }
      );

      const smartbarWrapper = doc.createElement("div");
      smartbarWrapper.id = "smartbar-wrapper";
      smartbarWrapper.appendChild(smartbar);
      this.renderRoot.querySelector("#smartbar-slot").append(smartbarWrapper);

      smartbar.isSidebarMode = this.mode == MODE.SIDEBAR;

      smartbar.addEventListener("input", this.#handleSmartbarInput);
      smartbar.addEventListener(
        "aiwindow-memories-toggle:on-change",
        this.#handleMemoriesToggle
      );
      smartbar.addEventListener(
        "smartbar-context-chips-changed",
        this.#handleContextChips
      );
    }
    this.#smartbar = smartbar;
    this.#updateSmartbarSuggestionsPosition();
    this.#memoriesButton = smartbar.querySelector("memories-icon-button");
    this.syncSmartbarMemoriesStateFromConversation();

    // Create toggle button, like with Smartbar above
    let toggleButton = this.renderRoot.querySelector("#smartbar-toggle-button");

    if (!toggleButton) {
      toggleButton = doc.createElement("moz-button");
      toggleButton.id = "smartbar-toggle-button";
      toggleButton.type = "primary";
      toggleButton.iconSrc =
        "chrome://browser/skin/smart-window-simplified.svg";
      toggleButton.setAttribute(
        "data-l10n-id",
        "smartwindow-switch-to-smart-window"
      );
      toggleButton.addEventListener("click", () => {
        const chromeWindow = window.browsingContext?.topChromeWindow;
        if (chromeWindow) {
          lazy.AIWindow.toggleAIWindow(chromeWindow, true);
        }
      });
      this.renderRoot.querySelector("#smartbar-slot").append(toggleButton);
    }
    this.#smartbarToggleButton = toggleButton;
    this.#updateSmartbarAndHeaderVisibility();
  }

  /**
   * Dispatches the context chips via ai-window:context-chips-changed
   * to the tab state manager to save them"
   *
   * @private
   */
  #handleContextChips = () => {
    this.#dispatchChromeEvent(lazy.AIWINDOW_EVENT.CONTEXT_CHIPS_CHANGED, {
      bubbles: true,
      detail: {
        contextChips: this.#smartbar?.contextChips,
        removedImplicitContextChip: this.#smartbar?.removedImplicitContextChip,
        tab: this.#getEventTab(),
      },
    });
  };

  #observeSmartbarHeight() {
    const updateSmartbarHeight = () => {
      const urlbarView = this.#smartbar.querySelector(".urlbarView");
      // The height calculation for the Smartbar assumes that `.urlbarView`
      // is the only dynamically-sized child element.
      const smartbarHeightClosed =
        this.#smartbar.offsetHeight - urlbarView.offsetHeight;

      this.style.setProperty("--smartbar-height", `${smartbarHeightClosed}px`);
    };
    updateSmartbarHeight();

    this.#smartbarResizeObserver = new ResizeObserver(updateSmartbarHeight);
    this.#smartbarResizeObserver.observe(this.#smartbar);
  }

  /**
   * Handles input event from the Smartbar and dispatches
   * a ai-window:smartbar-input event to the window for
   * AIWindowTabStatesManager.sys.mjs to manage the input
   * state of the sidebar chat window.
   *
   * @private
   */
  #handleSmartbarInput = () => {
    this.#dispatchChromeEvent(
      lazy.AIWINDOW_EVENT.SMARTBAR_INPUT,
      this.#getAIWindowEventOptions(this.#getSmartbarInputState())
    );
  };

  /**
   * Dispatches a TabStateEvent on the chrome window for the
   * AIWindowTabStatesManager.sys.mjs to catch state updates
   * for the ai-window.
   *
   * @param {string} eventName Name of the event
   * @param {TabStateEventOptions} [options={}] Event options/detail
   *
   * @private
   */
  #dispatchChromeEvent(eventName, options = {}) {
    const topChromeWindow = window?.browsingContext?.topChromeWindow;
    topChromeWindow?.dispatchEvent(
      new topChromeWindow.CustomEvent(eventName, options)
    );
  }

  /**
   * Handles the stop generation action from the smartbar.
   *
   * @private
   */
  #handleStopGeneration = () => {
    if (!this.#abortController) {
      return;
    }
    this.#abortController.abort();
    this.isGenerating = false;
    const messageToMarkComplete = this.#conversation?.getCurrentReplyMessage();
    this.#dispatchMessageToChatContent({
      role: "assistant-message-complete",
      content: { id: messageToMarkComplete?.id },
      historyResults: this.#conversation?.getHistoryResultsSnapshot() ?? [],
      citations: messageToMarkComplete?.citations ?? [],
    });
  };

  /**
   * Handles the smartbar-commit action for the user prompt
   *
   * @param {CustomEvent} event - The smartbar-commit event
   * @private
   */
  #handleSmartbarCommit = event => {
    lazy.log.debug(
      "chatId[%s]: %s",
      this.#handleSmartbarCommit.name,
      this.conversationId
    );
    const {
      value,
      action,
      contextMentions = [],
      contextPageUrl,
      detectedIntent,
      event: triggeringEvent,
      location: sourceLocation,
      searchProvider,
      submitType: providedSubmitType,
    } = event.detail;

    const submitType =
      providedSubmitType ??
      (triggeringEvent?.type.startsWith("aiwindow-input-cta:")
        ? "button"
        : "enter");

    // Read inline @mentions before clearing input.
    const currentMentions =
      action === ACTION.CHAT
        ? this.#calculateCurrentMentions(contextMentions)
        : null;
    const handledCommand =
      action === ACTION.CHAT &&
      lazy.AgentUI.tryHandleCommand({
        value,
        contextPageUrl,
        conversation: this.#conversation,
        window: this.#topChromeWindow,
        isFullPage: this.mode === MODE.FULLPAGE,
      });

    // Keep the typed text so it isn't lost when the chat can't take it.
    if (
      action === ACTION.CHAT &&
      !handledCommand &&
      this.#isAtTurnLimit(this.#conversation)
    ) {
      this.#dispatchTurnLimitError();
      return;
    }

    this.#smartbar.clearSmartbarInput();
    // clearSmartbarInput() doesn't fire an input event, so explicitly clear the
    // persisted draft to prevent committed text from reappearing on navigation.
    this.#dispatchChromeEvent(
      lazy.AIWINDOW_EVENT.SMARTBAR_INPUT,
      this.#getAIWindowEventOptions(lazy.EMPTY_SMARTBAR_INPUT_STATE, true)
    );

    if (action === ACTION.CHAT) {
      if (handledCommand) {
        // This command renders the monitor chat UI, so switch to the chat
        // layout as if communication has started. This must run in every mode
        // (matching the regular chat path in #generatePrompt), not just
        // fullpage: in the sidebar it is what applies chat-active and lets
        // #updateBrowserTabbable put the chat browser hosting the card back in
        // the tab order, so keyboard users can reach the task-creation form.
        if (!this.classList.contains("chat-active")) {
          this.#initActiveChatlayout();
        }
        return;
      }

      const { mergedMentions, allUrls, inlineMentions } = currentMentions;

      if (allUrls.size) {
        this.#conversation.addSeenUrls(allUrls);
      }
      this.submitChatMessage({
        text: value,
        contextMentions: this.#withTabGroupMembers(mergedMentions),
        contextPageUrl,
        detectedIntent,
        submitType,
        inlineMentionsCount: inlineMentions.length,
        sourceLocation,
      });
    } else if (action === ACTION.SEARCH) {
      Glean.smartWindow.searchSubmit.record({
        chat_id: this.conversationId,
        detected_intent: detectedIntent,
        length: value.length,
        location: sourceLocation ?? this.mode,
        message_seq: this.conversationMessageCount,
        model: this.modelName,
        provider: searchProvider,
        submit_type: submitType,
      });
    } else if (action === ACTION.NAVIGATE) {
      Glean.smartWindow.navigateSubmit.record({
        chat_id: this.conversationId,
        detected_intent: detectedIntent,
        length: value.length,
        location: sourceLocation ?? this.mode,
        message_seq: this.conversationMessageCount,
        model: this.modelName,
        submit_type: submitType,
      });
    }

    if (
      this.mode === MODE.SIDEBAR &&
      (action === ACTION.NAVIGATE || action === ACTION.SEARCH)
    ) {
      this.#dispatchChromeEvent(
        lazy.AIWINDOW_EVENT.SIDEBAR_NAVIGATING,
        this.#getAIWindowEventOptions()
      );
    }
  };

  /**
   * Merges "+" button chip mentions with inline "@" mentions, deduplicating
   * by mention key and returns the combined list as well as the
   * mentioned URLs.
   *
   * @param {ContextWebsite[]} contextMentions - Chip mentions from the smartbar
   * @returns {{mergedMentions: ContextWebsite[], allUrls: Set<string>, inlineMentions: Array}}
   */
  #calculateCurrentMentions(contextMentions) {
    const seenKeys = new Set();
    const allUrls = new Set();
    for (const mention of contextMentions) {
      const key = lazy.getContextMentionKey(mention);
      if (key) {
        seenKeys.add(key);
      }
      if (mention.url) {
        allUrls.add(mention.url);
      }
    }

    const inlineMentions = this.#getInlineMentions();
    const atMentions = [];
    for (const mention of inlineMentions) {
      if (!mention.id || seenKeys.has(mention.id)) {
        continue;
      }
      seenKeys.add(mention.id);

      const groupId = lazy.parseTabGroupMentionId(mention.id);
      if (groupId) {
        atMentions.push({
          type: lazy.CONTEXT_MENTION_TYPE.TAB_GROUP,
          groupId,
          label: mention.label,
          color: this.#getTabGroupColor(groupId),
        });
        continue;
      }

      atMentions.push({
        type: mention.type,
        url: mention.id,
        label: mention.label,
        iconSrc: lazy.UrlbarShared.getIconForUrl(mention.id),
      });
      allUrls.add(mention.id);
    }

    const mergedMentions = [...contextMentions, ...atMentions];

    return { mergedMentions, allUrls, inlineMentions };
  }

  /**
   * Expands the mentioned tab groups and records the members as seen.
   *
   * @param {ContextWebsite[]} mentions
   * @returns {ContextWebsite[]} The mentions with members appended.
   */
  #withTabGroupMembers(mentions) {
    const tabGroupMembers = this.#expandTabGroupMentions(mentions);
    if (tabGroupMembers.length) {
      this.#conversation?.addSeenUrls(tabGroupMembers.map(({ url }) => url));
    }
    return [...mentions, ...tabGroupMembers];
  }

  /**
   * @param {ContextWebsite[]} mentions
   * @returns {ContextWebsite[]} The members of the mentioned tab group.
   */
  #expandTabGroupMentions(mentions) {
    const seen = new Set(mentions.map(lazy.getContextMentionKey));
    const tabGroupMembers = [];
    for (const mention of mentions) {
      if (mention.type != lazy.CONTEXT_MENTION_TYPE.TAB_GROUP) {
        continue;
      }
      const tabsRemaining = lazy.MAX_TAB_GROUP_MEMBERS - tabGroupMembers.length;
      if (!tabsRemaining) {
        break;
      }
      for (const tabGroupMember of this.#getTabGroupMembers(
        mention.groupId,
        tabsRemaining
      )) {
        const key = lazy.getContextMentionKey(tabGroupMember);
        if (!seen.has(key)) {
          seen.add(key);
          tabGroupMembers.push(tabGroupMember);
        }
      }
    }
    return tabGroupMembers;
  }

  /**
   * Get tab groups of the current window.
   *
   * @param {string} groupId
   * @returns {MozTabbrowserTabGroup|undefined} The open tab group
   */
  #getTabGroup(groupId) {
    return this.#topChromeWindow.gBrowser.tabGroups.find(
      group => group.id === groupId
    );
  }

  /**
   * @param {string} groupId
   * @returns {TabGroupColor|undefined} Color of the open tab group
   */
  #getTabGroupColor(groupId) {
    return this.#getTabGroup(groupId)?.color;
  }

  /**
   * @param {string} groupId
   * @param {number} limit - Max number of members to return
   * @returns {ContextWebsite[]} The members of the tab group the model may see.
   */
  #getTabGroupMembers(groupId, limit) {
    const group = this.#getTabGroup(groupId);
    const visibleGroup =
      group &&
      lazy.tabManagementService.getTabGroupById({
        groupId,
        window: this.#topChromeWindow,
      });
    if (!visibleGroup) {
      return [];
    }
    const tabGroupLabels = new Map(
      group.tabs.map(tab => [tab.linkedBrowser?.currentURI?.spec, tab.label])
    );
    return visibleGroup.tabs.slice(0, limit).map(({ url }) => ({
      type: lazy.CONTEXT_MENTION_TYPE.TAB,
      url,
      label: tabGroupLabels.get(url) || url,
      iconSrc: lazy.UrlbarShared.getIconForUrl(url),
      groupId: visibleGroup.id,
      groupLabel: visibleGroup.label,
    }));
  }

  /**
   * Returns inline @mention data from the editor's mentions plugin.
   *
   * @returns {Array<object>} Mention nodes from the editor
   */
  #getInlineMentions() {
    const editor = this.#smartbar?.inputField;
    if (!editor?.getAllMentions) {
      return [];
    }
    return editor.getAllMentions();
  }

  /**
   * Scrolls the chat to a user message it already has with this text from
   * this page, as when the same suggested chat is picked again.
   *
   * @param {string} text
   * @param {?URL} pageUrl
   * @returns {boolean} Whether the chat had the message.
   */
  revealUserMessage(text, pageUrl) {
    const message = this.#conversation?.messages.findLast(
      ({ role, content }) =>
        role === lazy.MESSAGE_ROLE.USER &&
        content?.body === text &&
        (content.contextPageUrl ?? null) === (pageUrl?.href ?? null)
    );
    if (!message) {
      return false;
    }
    this.#getAIChatContentActor()?.scrollToMessageInChatContent({
      ordinal: message.ordinal,
    });
    return true;
  }

  /**
   * @param {object} options
   * @param {string} options.text
   * @param {ChatSubmitType} options.submitType - How the request was submitted
   * @param {ContextWebsite[]} [options.contextMentions]
   * @param {?URL} [options.contextPageUrl] - Page URL string from the smartbar's current
   *   state. null means the user removed page context
   * @param {SmartbarAction} [options.detectedIntent] - The detected smarbar intent
   * @param {number} [options.inlineMentionsCount] - Number of inline mentions
   * @param {string} [options.sourceLocation] - Override smartbar location
   * @param {boolean} [options.skipPromptGeneration=false] - When true, `text`
   *   is already present in the conversation as a user turn, so skip
   *   generatePrompt and only add the assistant message the stream writes
   *   into. `text` is still used for telemetry.
   * @param {boolean} [options.skipSystemPromptRefresh=false] - When true, keep
   *   the conversation's existing system prompt instead of reloading it.
   * @param {object} [options.assistantToolUIData] - Tool UI attached to the
   *   assistant message so it renders alongside the streamed response.
   * @param {string} [options.aitabSource] - Where an AI Tab page was requested
   *   from (tab_list, tab_group or fxms), for telemetry.
   * @param {boolean} [options.untrustedInput=false] - Whether `text` includes
   *   untrusted content, e.g. text selected on a web page.
   * @param {boolean} [options.privateData=false] - Whether `text` includes
   *   private data, e.g. content from the user's tabs.
   */
  submitChatMessage({
    text,
    submitType,
    contextMentions = [],
    contextPageUrl,
    detectedIntent,
    inlineMentionsCount = 0,
    sourceLocation,
    skipPromptGeneration = false,
    skipSystemPromptRefresh = false,
    assistantToolUIData,
    aitabSource = null,
    untrustedInput = false,
    privateData = false,
  }) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed) {
      return;
    }

    if (this.#isAtTurnLimit(this.#conversation)) {
      this.#dispatchTurnLimitError();
      return;
    }

    // Auto-cancel any active website confirmation when starting a new prompt
    lazy.ToolUI.autoCancelActiveConfirmation(
      this.#conversation,
      this.#topChromeWindow,
      this.mode
    ).catch(e => lazy.log.error("Failed to auto-cancel confirmation:", e));

    Glean.smartWindow.chatSubmit.record({
      chat_id: this.conversationId,
      detected_intent: detectedIntent,
      length: trimmed.length,
      location: sourceLocation ?? this.mode,
      mentions: inlineMentionsCount,
      message_seq: this.conversationMessageCount,
      model: this.modelName,
      submit_type: submitType,
      tabs: contextMentions.filter(member => !lazy.isTabGroupMember(member))
        .length,
      auth_provider: lazy.AuthProvider.currentProviderName ?? undefined,
    });

    if (this.#conversation) {
      this.#conversation.lastSubmitType = submitType;
      this.#conversation.aitabSource = aitabSource;
      if (untrustedInput) {
        this.#conversation.securityProperties.setUntrustedInput();
      }
      if (privateData) {
        this.#conversation.securityProperties.setPrivateData();
      }
    }

    this.#recordChatInteraction();
    this.#fetchAIResponse(skipPromptGeneration ? undefined : trimmed, {
      ...this.#createUserRoleOpts(contextMentions),
      pageUrl: contextPageUrl,
      ensureAssistantResponse: skipPromptGeneration,
      skipSystemPromptRefresh,
      assistantToolUIData,
    });
  }

  #handleMemoriesToggle = async event => {
    let memoriesCount = 0;
    try {
      const memories = await lazy.MemoriesManager.getAllMemories();
      memoriesCount = memories.length;
    } catch (e) {
      console.error("Failed to count memories", e);
    }

    Glean.smartWindow.memoriesToggle.record({
      location: this.mode,
      chat_id: this.conversationId,
      message_seq: this.#conversation?.messageCount ?? 0,
      memories: memoriesCount,
      toggle: event.detail.pressed,
    });

    lazy.log.debug(
      "chatId[%s]: %s",
      this.#handleMemoriesToggle.name,
      this.conversationId
    );

    this.#memoriesToggled = event.detail.pressed;
    this.#saveMemoriesToggleToConversation(event.detail.pressed);
    this.#syncMemoriesButtonUI();
  };

  #saveMemoriesToggleToConversation(pressed) {
    // Only save to database if conversation has messages to avoid constraint violation
    if (!this.#conversation || this.#conversation.messageCount === 0) {
      return;
    }

    this.#conversation.memoriesToggled = pressed;
    this.#updateConversation();
  }

  /**
   * Handles the prompt selection event from smartwindow-prompts.
   *
   * @param {CustomEvent} event - The prompt-selected event
   * @private
   */
  #handlePromptSelected = event => {
    if (event.detail.type === "action") {
      event.detail.run();
      return;
    }
    if (event.detail.type === "resume") {
      this.#handleResumePromptSelected(event.detail);
      return;
    }

    this.onQuickPromptClicked(event.detail.text, true);
  };

  #handleResumePromptSelected(resumePrompt) {
    this.#generateResumeActivityConversation(resumePrompt).catch(e =>
      lazy.log.error("[Prompts] Resume-activity generation failed:", e)
    );
  }

  /**
   * Picks up a journey the suggestions toolbar offered for the page beside the
   * sidebar, as the sidebar's own journey starter does.
   *
   * @param {{memory: object, content: object}} journey
   * @returns {Promise<?string>} The id of the journey's conversation once it's
   *   ready, or null when it didn't start one.
   */
  resumeJourney({ memory, content }) {
    return this.#generateResumeActivityConversation(
      { memory, content, text: content.headline },
      { fromToolbar: true }
    );
  }

  /**
   * Handles a resume card's click (whether on the card itself or its
   * Resume button): resumes the chat conversation the card belongs to and
   * attaches an open-tabs confirmation card built from its preview tabs.
   *
   * @param {CustomEvent} event - The resume event
   * @private
   */
  #handleResumeCardResume = event => {
    const { journeyId } = event.detail;
    const card = this.resumeCards.find(({ memory }) => memory.id === journeyId);
    if (!card) {
      return;
    }

    this.#handleResumePromptSelected({
      memory: card.memory,
      content: card.content,
      text: card.content.headline,
    });
  };

  /**
   * Whether this window's starter row shows digests: only in full page, with
   * the digest pref on and memories on.
   *
   * @returns {boolean}
   */
  get #showsDigestStarters() {
    return (
      this.mode === MODE.FULLPAGE &&
      Services.prefs.getBoolPref(PREF_MEMORIES_DIGEST) &&
      (this.memoriesConversationPref || this.memoriesHistoryPref)
    );
  }

  /**
   * Builds the digest prompts and the "Create a digest" menu that start the
   * full-page starter row.
   *
   * @returns {Promise<object[]>} Starters for each enabled digest, then the
   *   menu when memories are on and there are suggestions to list.
   */
  async #getDigestStarters() {
    if (!this.#showsDigestStarters) {
      return [];
    }
    const digests = (await lazy.DigestManager.getEnabledDigests()).toSorted(
      (a, b) => b.enabled_at - a.enabled_at
    );
    const starters = digests.map(digest => ({
      type: "digest",
      id: digest.id,
      title: digest.title,
      text: digest.title,
      status: digest.status,
      highlightExpiresAt: lazy.DigestActivity.getHighlightExpiresAt(digest),
    }));
    const suggestions = await lazy.DigestActivity.getCreateMenuSuggestions();
    if (suggestions.length) {
      starters.push({ type: "digest-create", suggestions });
    }
    return starters;
  }

  /**
   * Instantly show newly created digest prompts.
   * Reloads the digest starters after a digest is enabled in any window.
   */
  #onDigestEnabled = async () => {
    if (
      !this.#showsDigestStarters ||
      !this.#conversation ||
      this.#conversation.messageCount
    ) {
      return;
    }
    let digestStarters;
    try {
      digestStarters = await this.#getDigestStarters();
    } catch (e) {
      lazy.log.error("[Prompts] Failed to reload digest starters:", e);
      return;
    }
    const otherStarters = (this.#conversation.transientStarters ?? []).filter(
      ({ type }) => type !== "digest" && type !== "digest-create"
    );
    const starters = [...digestStarters, ...otherStarters];
    this.#conversation.transientStarters = starters;
    this.#renderStarterPrompts(starters, true, false);
  };

  /**
   * Shows the bar's share of the page's suggestions again when
   * they arrive or the bar shows or hides, while the sidebar's chat is still
   * empty: right away when the sidebar is open, or when it opens again.
   *
   * @param {ChromeWindow} win - The window whose bar changed.
   */
  #onToolbarActionsChanged = win => {
    const conversation = this.#conversation;
    if (
      this.mode !== MODE.SIDEBAR ||
      win !== this.#topChromeWindow ||
      conversation?.messageCount
    ) {
      return;
    }
    if (conversation) {
      // Otherwise it would keep the starters it loaded for this page.
      conversation.transientStarterUrl = null;
    }
    if (lazy.AIWindowUI.isSidebarOpen(win)) {
      this.loadStarterPrompts(false, this.#getCurrentTab());
    }
  };

  /**
   * Removes a dismissed digest's pill from this tab. The pill disables its
   * digest itself.
   *
   * @param {nsISupports} _subject
   * @param {string} _topic
   * @param {string} id - The digest's ID
   */
  #onDigestDismissed = (_subject, _topic, id) => {
    const starters = this.#conversation?.transientStarters ?? [];
    if (!starters.some(starter => starter.id === id)) {
      return;
    }
    const remaining = starters.filter(starter => starter.id !== id);
    this.#conversation.transientStarters = remaining;
    this.#renderStarterPrompts(remaining, true, false);
  };

  /**
   * Builds a conversation seeded with the selected resume-activity
   * suggestion and generates its first response, attaching an open_tabs
   * confirmation card built from the pill's preview tabs. Uses a plain
   * (memory-free) conversation instead of the memory-summarizing one when
   * memories are toggled off, or if building the memory-driven version
   * fails - the confirmation card itself only needs the preview tabs, not
   * the memory content.
   *
   * @param {object} resumePrompt - The clicked resume-activity prompt,
   *   carrying the raw memory/content the generator needs.
   * @param {object} [options]
   * @param {boolean} [options.fromToolbar] - Whether the suggestions
   *   toolbar offered the journey rather than the sidebar.
   * @returns {Promise<?string>} The id of its conversation, or null when it
   *   didn't start one.
   */
  async #generateResumeActivityConversation(
    resumePrompt,
    { fromToolbar = false } = {}
  ) {
    if (this.#isGeneratingResumeActivityConversation) {
      return null;
    }
    const conversationAtClick = this.#conversation;
    const pageTab = this.mode === MODE.SIDEBAR ? this.#getCurrentTab() : null;
    const pageUrl = this.#smartbar.getContextPageUrl();
    const page = pageTab && {
      uri: pageTab.linkedBrowser.currentURI,
      title: pageTab.label,
    };
    let conversation = null;
    // Only the memory-driven builder composes a bespoke system prompt that has
    // to survive the request; the plain fallback leaves the system prompt to
    // #fetchAIResponse, which builds it for the model it resolves.
    let hasBespokeSystemPrompt = false;
    this.#isGeneratingResumeActivityConversation = true;
    try {
      if (pageTab) {
        // The journey can change after its chip shows. The bar keeps its own
        // offer current for the page.
        const matching = fromToolbar
          ? resumePrompt
          : this.#sidebarJourneysEnabled && this.#matchSidebarJourney(pageTab);
        await this.#refreshHasMemories();
        const journey = await matching;
        if (this.#conversation !== conversationAtClick) {
          return null;
        }
        if (journey?.memory.id !== resumePrompt.memory.id) {
          const remaining = this.#conversation.transientStarters.filter(
            ({ memory }) => memory?.id !== resumePrompt.memory.id
          );
          this.#conversation.transientStarters = remaining;
          this.#renderStarterPrompts(remaining, true, false);
          lazy.SmartActionsToolbar.recordSidebarShown(
            this.#topChromeWindow,
            remaining
          );
          return null;
        }
        resumePrompt = { ...journey, text: journey.content.headline };
      }
      // The suggestions toolbar records its own clicks.
      if (!fromToolbar) {
        this.#recordQuickPromptClicked("resume");
        if (pageTab) {
          lazy.SmartActionsToolbar.recordSidebarJourneyClick(
            this.#topChromeWindow,
            conversationAtClick?.id
          );
        }
      }
      if (this.#resumeActivityMemoriesEnabled) {
        try {
          conversation =
            await lazy.JourneyManager.constructConversationToResumeJourney(
              {
                memory: resumePrompt.memory,
                content: resumePrompt.content,
              },
              conversationAtClick?.id,
              pageUrl
            );
          hasBespokeSystemPrompt = !!conversation;
        } catch (e) {
          lazy.log.error(
            "[Prompts] Failed to create resume-activity conversation:",
            e
          );
        }
      }
      conversation ??= await this.#buildPlainResumeConversation(
        resumePrompt,
        conversationAtClick?.id,
        pageUrl
      );
    } finally {
      this.#isGeneratingResumeActivityConversation = false;
    }

    // The conversation may have changed while generation was in flight.
    if (
      !conversation ||
      this.#conversation !== conversationAtClick ||
      !resumePrompt.content.previewTabs?.length
    ) {
      return null;
    }

    const tabs = lazy.ResumeActivity.resumeCardTabs(
      resumePrompt.content.previewTabs,
      pageUrl && page
    );
    if (pageTab) {
      lazy.ResumeActivity.markTabsResumedFrom(resumePrompt.memory.id, [
        pageTab,
      ]);
      // The suggestions toolbar stops offering it there.
      lazy.SmartActionsToolbar.updateAll();
    }
    // The conversation was built with its user turn already appended, so the
    // request only needs real-time context injected before it goes out.
    const userMessage = conversation.messages.at(-1);
    await conversation.injectRealTimeContext(userMessage, {});
    this.openConversation(conversation);
    this.submitChatMessage({
      text: userMessage?.content?.body ?? resumePrompt.content.headline,
      submitType: "resume",
      skipPromptGeneration: true,
      skipSystemPromptRefresh: hasBespokeSystemPrompt,
      assistantToolUIData: {
        uiType: "tab-group-confirmation",
        toolCallId: `resume-activity-${resumePrompt.memory.id}`,
        isResumeActivity: true,
        ...((fromToolbar || this.sidebarJourneysPref) && {
          journeyId: resumePrompt.memory.id,
        }),
        properties: {
          actionType: "open_tabs",
          tabGroupLabel: formatResumeTabGroupLabel(resumePrompt.text),
          tabs,
        },
      },
    });
    return conversation.id;
  }

  /**
   * Builds a conversation seeded with just the resume-activity headline and
   * no memory content in the system prompt - used when memories are
   * toggled off, or as a fallback if the memory-driven builder fails.
   *
   * The engine is left for #fetchAIResponse to build, so the system prompt
   * loaded here is a placeholder that keeps the system message ahead of the
   * user turn; #fetchAIResponse rewrites it for the model it resolves.
   *
   * @param {object} resumePrompt
   * @param {string} [conversationId] - Id to reuse for the new conversation,
   *   so telemetry keeps the chat_id of the conversation the pill was clicked
   *   in. A new id is generated when omitted.
   * @param {?URL} [pageUrl] - The page the journey is resumed from
   * @returns {Promise<ChatConversation>}
   */
  async #buildPlainResumeConversation(resumePrompt, conversationId, pageUrl) {
    const conversation = new lazy.ChatConversation({
      ...(conversationId ? { id: conversationId } : {}),
      title: resumePrompt.content.headline,
    });
    await conversation.loadSystemPrompt();
    conversation.addUserMessage(resumePrompt.content.headline, pageUrl);
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();
    return conversation;
  }

  /**
   * Records a quick_prompt_clicked Glean event.
   *
   * @param {"default"|"resume"|"followup"} starterType - The type of prompt
   *   that was clicked.
   */
  #recordQuickPromptClicked(starterType) {
    Glean.smartWindow.quickPromptClicked.record({
      location: this.mode,
      chat_id: this.conversationId,
      message_seq: this.#conversation?.messageCount ?? 0,
      starter: starterType !== "followup",
      starter_type: starterType,
    });
  }

  /**
   * Records a quick_prompt_clicked Glean event and submits the prompt.
   * Called for both conversation starters and follow-up suggestions.
   *
   * @param {string} text - The prompt text to submit
   * @param {boolean} starter - Whether this is a conversation starter
   * @param {ContextWebsite[]} [contextMentionsOverride] - Website context
   * supplied by the prompt
   */
  onQuickPromptClicked(text, starter, contextMentionsOverride) {
    this.#recordQuickPromptClicked(starter ? "default" : "followup");

    const { pageUrl: contextPageUrl, contextWebsites } =
      this.#smartbar.getCurrentContextData();

    const mentions = contextMentionsOverride ?? contextWebsites;
    const submitType = starter ? "starter" : "follow-up";
    this.submitChatMessage({
      text,
      contextMentions: this.#withTabGroupMembers(mentions),
      contextPageUrl,
      submitType,
    });
  }

  onOpenLink() {
    Glean.smartWindow.linkClick.record({
      location: this.mode,
      chat_id: this.conversationId,
      message_seq: this.#conversation?.messageCount ?? 0,
    });
  }

  /**
   * Creates a UserRoleOpts object with current memories settings.
   *
   * @param {ContextWebsite[]} [contextMentions]
   * @returns {UserRoleOpts} Options object with memories configuration
   * @private
   */
  #createUserRoleOpts(contextMentions) {
    return new lazy.UserRoleOpts({
      memoriesEnabled: this.memoriesEnabled,
      memoriesFlagSource:
        this.#memoriesToggled == null
          ? lazy.MEMORIES_FLAG_SOURCE.GLOBAL
          : lazy.MEMORIES_FLAG_SOURCE.CONVERSATION,
      contextMentions,
    });
  }

  /**
   * Persists the current conversation state to the database.
   *
   * @private
   */
  async #updateConversation() {
    await lazy.AIWindow.chatStore
      .updateConversation(this.#conversation)
      .catch(updateError => {
        lazy.log.error(`Error updating conversation: ${updateError.message}`);
      });
  }

  /**
   * Generates and sets a title for the conversation if one doesn't exist.
   *
   * @param {string} [assistantResponse] - The first assistant response text
   * @private
   */
  async #addConversationTitle(assistantResponse) {
    if (this.#conversation.title || this.#conversation.titlePromise) {
      return;
    }

    const startTime = ChromeUtils.now();

    const firstUserMessage = this.#conversation.messages.find(
      m => m.role === lazy.MESSAGE_ROLE.USER
    );

    this.#conversation.titlePromise = lazy.generateChatTitle(
      firstUserMessage?.content?.body,
      {
        url: firstUserMessage?.pageUrl?.href || "",
        title: this.#conversation.pageMeta?.title || "",
        description: this.#conversation.pageMeta?.description || "",
      },
      assistantResponse,
      this.conversationId
    );
    const title = await this.#conversation.titlePromise;
    delete this.#conversation.titlePromise;

    this.#conversation.title = title;
    document.title = title;
    this.#updateConversation();

    ChromeUtils.addProfilerMarker(
      "SmartWindow",
      { startTime },
      "Title generation"
    );
  }

  #updateTabFavicon() {
    if (this.classList.contains("chat-active") || this.mode !== MODE.FULLPAGE) {
      return;
    }
    const link = document.getElementById("tabIcon");
    link.href = TAB_FAVICON_CHAT;
  }

  #resetConversationState() {
    this.classList.remove("chat-active");
    this.#updateBrowserTabbable();
    this.#updateSmartbarSuggestionsPosition();
    this.#hostBrowser?.setAttribute(
      "data-conversation-id",
      this.#conversation.id
    );
    this.#syncHistoryState();
  }

  #setBrowserContainerActiveState(isActive) {
    if (isActive) {
      this.classList.add("chat-active");
      this.#updateBrowserTabbable();
      this.#updateSmartbarSuggestionsPosition();
      this.#smartbar?.suppressStartQuery({ permanent: true });
      this.#smartbar?.view.close();
      if (this.#smartbar?.inputField) {
        this.#smartbar.inputField.showPlaceholderAnimation = false;
      }
      return;
    }

    this.classList.remove("chat-active");
    this.#updateBrowserTabbable();
    this.#updateSmartbarSuggestionsPosition();
    this.#smartbar?.unsuppressStartQuery();
    if (this.#smartbar?.inputField) {
      this.#smartbar.inputField.showPlaceholderAnimation =
        this.mode === MODE.FULLPAGE;
    }
  }

  #initActiveChatlayout() {
    this.startersLoading = false;
    this.showStarters = false;
    this.showFooter = false;
    this.#setBrowserContainerActiveState(true);
  }

  /**
   * Fetches an AI response based on the current user prompt.
   * Validates the prompt, updates conversation state, streams the response,
   * and dispatches updates to the browser actor.
   *
   * @private
   *
   * @param {string} [inputText] - The already trimmed and non-empty input text from the
   *   user. If this argument is not provided then the conversation will resume either
   *   from tool calls or from an error.
   * @param {object} [options]
   * @param {boolean} [options.skipUserDispatch=false] - If true, do not dispatch
   * a user message into chat content (used for retries to avoid duplicate
   * user messages).
   * @param {boolean} [options.memoriesEnabled] - Optional per-call override for
   * memory injection; undefined falls back to use global/default behavior.
   * @param {URL|null} [options.pageUrl] - Page URL to associate with the
   * message, or null if the user removed page context.
   * @param {boolean} [options.isRetry=false] - True when the call originated
   * from a user-initiated retry; surfaced in model_response telemetry.
   * @param {boolean} [options.ensureAssistantResponse=false] - When true and
   * no inputText is provided, add the empty assistant message the stream
   * writes into. Used when the user turn is already present in the
   * conversation (e.g. resume-activity starters), so generatePrompt is not
   * called to create it.
   * @param {boolean} [options.skipSystemPromptRefresh=false] - When true,
   * skip reloading the system prompt for this call. Used when a caller has
   * just built a bespoke system prompt (e.g. resume-activity starters) that
   * should survive this one request unchanged.
   * @param {object} [options.assistantToolUIData] - When set alongside
   * ensureAssistantResponse, attached to the empty assistant message so it
   * renders alongside the streamed response (e.g. a tab-selection card for
   * resume-activity starters).
   * @param {boolean} [options.continuesTurn=false] - True when this call
   * resumes a turn another surface started, rather than beginning a new one.
   */
  async #fetchAIResponse(
    inputText,
    {
      skipUserDispatch = false,
      pageUrl,
      isRetry = false,
      ensureAssistantResponse = false,
      skipSystemPromptRefresh = false,
      assistantToolUIData,
      continuesTurn = false,
      ...userOpts
    } = {}
  ) {
    // Capture conversation and browsingContext at call time so that a tab switch
    // mid-stream cannot redirect this request to the wrong target.
    const conversation = this.#conversation;
    const browsingContext = this.#getBrowsingContext();

    this.#finishStarterLoad(this.#starterLoad);
    this.#resumeCardsAbortController?.abort();
    this.startersLoading = false;
    this.showStarters = false;
    this.showFooter = false;
    this.showDisclaimer = true;
    this.#updateTabFavicon();
    this.#setBrowserContainerActiveState(true);

    this.#abortController?.abort();
    this.#pendingFirstCharacterContext = null;
    this.#pendingFirstActionLogContext = null;
    this.#replyTextGapTracking = null;
    this.#abortController = new AbortController();
    const { signal } = this.#abortController;
    const stopWatchingTabClose =
      this.#watchTabCloseForAbort(browsingContext, this.#abortController) ??
      (() => {});
    this.isGenerating = true;
    this.#generatingConversation = conversation;
    const turn = {
      id: ++this.#nextTurnId,
      conversationId: conversation.id,
      tab: this.#getEventTab(),
      mode: this.mode,
    };
    this.dispatchEvent(
      new CustomEvent(lazy.AIWINDOW_EVENT.TURN_STARTED, {
        bubbles: true,
        composed: true,
        detail: turn,
      })
    );

    const requestStart = ChromeUtils.now();
    const modelName = this.modelName;
    let assistantMessage;
    let turnContext;
    let replyTextGapTracking;
    let replyTextGap = null;
    let turnResult;
    let response;
    let duration;
    let outcome = "completed";
    let firstTokenTime = null;
    const onUpdate = (_e, message) => {
      if (message.role !== lazy.MESSAGE_ROLE.ASSISTANT) {
        return;
      }
      firstTokenTime = ChromeUtils.now();
      ChromeUtils.addProfilerMarker(
        "SmartWindow",
        { startTime: requestStart },
        "Time to first token (TTFT)"
      );
      conversation.off("chat-conversation:message-update", onUpdate);
    };
    conversation.on("chat-conversation:message-update", onUpdate);

    try {
      // Kicked off before the engine and prompt work, which it has no data
      // dependency on, so a cold or expired token doesn't add a round-trip
      // between the user hitting send and the request going out.
      const tokenPromise = lazy.AuthProvider.getToken();

      const { engine, parameters } = await lazy.buildEngineForFeature(
        lazy.MODEL_FEATURES.CHAT,
        {
          flowId: this.conversationId,
          modelChoiceIdOverride: this.#selectedModelChoiceId,
        }
      );
      conversation.engine = engine;
      conversation.parameters = parameters;

      // Rewrites the system prompt in place so a restored conversation gets
      // today's timestamp and the latest RS content. The engine was just built
      // for this model choice, so its model drives the v2 assembly. Skipped
      // when a caller has just built a bespoke system prompt of its own,
      // so it survives this one request unchanged.
      if (!skipSystemPromptRefresh) {
        await conversation.loadSystemPrompt();
      }

      if (inputText) {
        await conversation.generatePrompt(
          inputText,
          pageUrl,
          userOpts,
          skipUserDispatch
        );

        assistantMessage = conversation.addAssistantMessage("text", "");

        this.#sendModelRequestTelemetryEvent();
      } else if (ensureAssistantResponse) {
        // The user turn is already in the conversation, so generatePrompt is
        // skipped; add the empty assistant message receiveResponse streams into.
        assistantMessage = conversation.addAssistantMessage("text", "");
        if (assistantToolUIData) {
          assistantMessage.toolUIData = assistantToolUIData;
        }
        this.#sendModelRequestTelemetryEvent();
      }

      if (assistantMessage && !isRetry && !signal.aborted) {
        const { messageCount } = this.#getConversationLastMessageAndCount(
          lazy.MESSAGE_ROLE.ASSISTANT,
          conversation
        );
        const context = conversation.compactChatCompletions();

        this.#pendingFirstCharacterContext = {
          turnIndex: assistantMessage.turnIndex,
          contextMessageCount: context.length,
          contextLength: JSON.stringify(context).length,
          conversationId: conversation.id,
          requestId: assistantMessage.parentMessageId,
          messageSeq: messageCount,
          startedAt: requestStart,
          location: this.mode === MODE.FULLPAGE ? "home" : MODE.SIDEBAR,
          model: engine.model,
        };
        this.#pendingFirstActionLogContext = this.#pendingFirstCharacterContext;
        turnContext = this.#pendingFirstCharacterContext;

        const actor = this.#getAIChatContentActor();

        if (actor && this.#conversation === conversation) {
          replyTextGapTracking = {
            turnAttemptId: Symbol(),
            requestId: turnContext.requestId,
            actor,
            hasTaggedFirstReplyTextUpdate: false,
          };
          this.#replyTextGapTracking = replyTextGapTracking;
        }
      }

      turnResult = await lazy.Chat.fetchWithHistory({
        conversation,
        browsingContext,
        mode: this.mode,
        signal,
        turnAttemptId: replyTextGapTracking?.turnAttemptId,
        tokenPromise,
        continuesTurn,
      });

      duration = Math.round(ChromeUtils.now() - requestStart);
      response = this.#getModelResponseContext(conversation);
      if (turnResult === null) {
        outcome = "handed-off";
      } else if (
        !signal.aborted &&
        replyTextGapTracking?.hasTaggedFirstReplyTextUpdate &&
        this.#replyTextGapTracking === replyTextGapTracking &&
        replyTextGapTracking.actor === this.#getAIChatContentActor()
      ) {
        // Clearing isGenerating drops the measurement in chat content.
        replyTextGap = replyTextGapTracking.actor
          .takeMaxReplyTextUpdateGap(replyTextGapTracking.requestId)
          .catch(() => null);
      }

      ChromeUtils.addProfilerMarker(
        "SmartWindow",
        { startTime: requestStart },
        "Total turnaround time"
      );
    } catch (e) {
      duration = Math.round(ChromeUtils.now() - requestStart);
      outcome = "error";
      if (!signal.aborted) {
        this.showSearchingIndicator(false, null);
        response = this.#getModelResponseContext(
          conversation,
          this.#handleError(e)
        );
      }
      this.requestUpdate?.();
    } finally {
      if (firstTokenTime === null) {
        conversation.off("chat-conversation:message-update", onUpdate);
      }
      stopWatchingTabClose();
      if (this.#abortController?.signal === signal) {
        this.isGenerating = false;
        this.#generatingConversation = null;
        this.#abortController = null;
        this.#replyTextGapTracking = null;
      }
      this.dispatchEvent(
        new CustomEvent(lazy.AIWINDOW_EVENT.TURN_FINISHED, {
          bubbles: true,
          composed: true,
          detail: {
            ...turn,
            outcome: signal.aborted ? "stopped" : outcome,
            duration,
            latency: firstTokenTime
              ? Math.round(firstTokenTime - requestStart)
              : 0,
            modelName,
            isRetry,
            turnContext,
            turnResult,
            response,
            replyTextGap,
          },
        })
      );
    }
  }

  /**
   * Aborts the given controller when the tab that owns the captured
   * browsingContext is closed. Sidebar mode only — in fullpage mode the AI
   * window itself owns the browsingContext, and tearing down the element
   * already stops generation. Returns a cleanup function, or null if no
   * watcher was installed.
   *
   * @param {BrowsingContext} browsingContext
   * @param {AbortController} controller
   * @returns {(() => void) | null}
   */
  #watchTabCloseForAbort(browsingContext, controller) {
    if (this.mode != MODE.SIDEBAR || !browsingContext) {
      return null;
    }
    const browser = browsingContext.embedderElement;
    const chromeWin = window.browsingContext?.topChromeWindow;
    const tab = browser && chromeWin?.gBrowser?.getTabForBrowser(browser);
    if (!tab) {
      return null;
    }
    const onTabClose = () => controller.abort();
    tab.addEventListener("TabClose", onTabClose);
    return () => tab.removeEventListener("TabClose", onTabClose);
  }

  updated(changedProps) {
    super.updated?.(changedProps);
    if (changedProps.has("isGenerating")) {
      if (this.#smartbar) {
        this.#smartbar.assistantIsGenerating = this.isGenerating;
      }
      this.#getAIChatContentActor()?.setGeneratingOnChatContent(
        this.isGenerating
      );
    }
    if (
      ["showStarters", "startersLoading"].some(
        prop =>
          changedProps.has(prop) &&
          Boolean(changedProps.get(prop)) !== this[prop]
      )
    ) {
      this.#dispatchChromeEvent(
        lazy.AIWINDOW_EVENT.STARTERS_VISIBILITY_CHANGED,
        {
          detail: {
            mode: this.mode,
            tab: this.#getEventTab(),
            conversationId: this.conversationId,
            loading: this.startersLoading,
            visible: this.showStarters,
          },
        }
      );
    }
    if (changedProps.has("availableModels")) {
      this.#dropUnavailableAutoOverride();
      this.#setModelChoice(this.#selectedModelChoiceId);
      if (this.#smartbar) {
        this.#updateSmartbarModels(this.#smartbar);
      }
    }
  }

  #onMessageComplete = (_event, msg) => {
    this.#addConversationTitle(msg?.content?.body);

    // Check if we need to inject retry toolUIData
    // This handles the case where a user cancelled a website confirmation dialog
    // and then submitted a new prompt. The cancelled confirmation's original prompt
    // is stored in conversation.pendingRetry. When this new message completes,
    // we inject a retry UI component at the top of the message, allowing the user
    // to retry the previously cancelled action if they wish.
    const retryInjected = lazy.ToolUI.injectRetryToolUIDataIfNeeded(
      msg,
      this.#conversation
    );

    // If retry toolUIData was injected, dispatch the updated message
    if (retryInjected) {
      this.#dispatchMessageToChatContent({
        ...msg,
        role: "assistant",
        isPreviousMessage: false,
        // Deep clone toolUIData to prevent UI mutations from affecting the conversation model
        toolUIData: msg.toolUIData
          ? structuredClone(msg.toolUIData)
          : undefined,
      });
    }

    this.#dispatchMessageToChatContent({
      role: "assistant-message-complete",
      content: {
        id: msg?.id,
      },
      // Carry the history results snapshot with completion so the content page
      // renders the grid even if the streaming-time dispatch was delayed or
      // missed (its delivery races the message lifecycle).
      historyResults: this.#conversation?.getHistoryResultsSnapshot() ?? [],
      citations: msg?.citations ?? [],
    });
    this.#pendingReply = msg;
  };

  /**
   * Publishes the completed assistant message rendered by the chat actor.
   *
   * @param {string} messageId - ID reported by the chat content process.
   */
  onAssistantMessageRendered(messageId) {
    const message = this.#getMessageById(messageId);
    if (message?.role !== lazy.MESSAGE_ROLE.ASSISTANT) {
      return;
    }
    const live = message === this.#pendingReply;
    if (live) {
      this.#pendingReply = null;
    }
    this.dispatchEvent(
      new CustomEvent(lazy.AIWINDOW_EVENT.ASSISTANT_MESSAGE_RENDERED, {
        bubbles: true,
        composed: true,
        detail: {
          conversationId: this.conversationId,
          messageId,
          followupCount: live ? getFollowUpSuggestions(message).length : 0,
          memoriesApplied: live && !!message.memoriesApplied?.length,
        },
      })
    );
  }

  /**
   * Records the time from request start to the first rendered response character.
   *
   * @param {{conversationId: string, messageId: string}} detail
   */
  onFirstCharacterDisplayed({ conversationId, messageId }) {
    const pending = this.#pendingFirstCharacterContext;
    if (!pending || pending.conversationId !== conversationId) {
      return;
    }

    const message = this.#getMessageById(messageId);
    if (
      message?.role !== lazy.MESSAGE_ROLE.ASSISTANT ||
      message.turnIndex !== pending.turnIndex
    ) {
      return;
    }

    this.#pendingFirstCharacterContext = null;
    Glean.smartWindow.timeToFirstCharacter.record({
      location: pending.location,
      chat_id: pending.conversationId,
      message_seq: pending.messageSeq,
      request_id: pending.requestId,
      model: pending.model,
      turn_index: pending.turnIndex,
      context_message_count: pending.contextMessageCount,
      context_length: pending.contextLength,
      latency: Math.round(ChromeUtils.now() - pending.startedAt),
    });
  }

  /**
   * Records request latency when its first action-log entry becomes visible.
   *
   * @param {{conversationId: string, turnIndex: number}} detail
   * @returns {void}
   */
  onFirstActionLogDisplayed({ conversationId, turnIndex }) {
    const pending = this.#pendingFirstActionLogContext;
    if (
      !pending ||
      pending.conversationId !== conversationId ||
      pending.turnIndex !== turnIndex
    ) {
      return;
    }

    this.#pendingFirstActionLogContext = null;
    Glean.smartWindow.timeToFirstActionLog.record({
      location: pending.location,
      chat_id: pending.conversationId,
      message_seq: pending.messageSeq,
      request_id: pending.requestId,
      model: pending.model,
      turn_index: pending.turnIndex,
      context_message_count: pending.contextMessageCount,
      context_length: pending.contextLength,
      latency: Math.round(ChromeUtils.now() - pending.startedAt),
    });
  }

  get modelName() {
    return this.selectedModelId;
  }

  #getConversationLastMessageAndCount(role, conversation = this.#conversation) {
    if (!conversation) {
      return { lastMessage: null, messageCount: 0 };
    }

    let lastMessage = null;
    let messageCount = 0;
    let countAtLastMatch = 0;
    for (const message of conversation.messages.slice(1)) {
      if (message.content?.type === "text") {
        messageCount++;
      }
      if (message.role === role) {
        lastMessage = message;
        countAtLastMatch = messageCount;
      }
    }
    return { lastMessage, messageCount: countAtLastMatch };
  }

  /**
   * Marks the turn's tokens reported, so it may only be called once per
   * recorded response.
   *
   * @param {ChatConversation} conversation
   * @param {{code: ?number, httpStatus: number, name: string}} [error] - Omitted
   *   when the turn succeeded.
   */
  #getModelResponseContext(conversation, error) {
    const { lastMessage, messageCount } =
      this.#getConversationLastMessageAndCount(
        lazy.MESSAGE_ROLE.ASSISTANT,
        conversation
      );

    // If a conversation is re-entered for instance through search hand-off, some of the
    // token usage may already have been reported on a glean event. Bookkeep that here.
    let tokens = 0;
    if (conversation) {
      const generated = conversation.turnUsage?.completion_tokens ?? 0;
      tokens = generated - conversation.reportedTurnTokens;
      conversation.reportedTurnTokens = generated;
    }

    return {
      messageSeq: messageCount,
      requestId: lastMessage?.parentMessageId,
      memories: lastMessage?.memoriesApplied?.length ?? 0,
      error,
      tokens,
    };
  }

  /**
   * Build the correlation extras attached to smart_window.client_error events.
   * Exposed publicly so AIChatContentParent can populate them when relaying a
   * failure from the chat content document.
   *
   * @returns {{location: string, chat_id: string, message_seq: number, model: string}}
   */
  getClientErrorContext() {
    const { messageCount } = this.#getConversationLastMessageAndCount(
      lazy.MESSAGE_ROLE.ASSISTANT
    );
    return {
      location: this.mode === MODE.FULLPAGE ? "home" : MODE.SIDEBAR,
      chat_id: this.conversationId ?? "",
      message_seq: messageCount,
      model: this.modelName ?? "",
    };
  }

  #sendModelRequestTelemetryEvent() {
    const { lastMessage: lastUserMessage, messageCount } =
      this.#getConversationLastMessageAndCount(lazy.MESSAGE_ROLE.USER);

    Glean.smartWindow.modelRequest.record({
      location: this.mode === MODE.FULLPAGE ? "home" : MODE.SIDEBAR,
      chat_id: this.conversationId,
      message_seq: messageCount,
      request_id: lastUserMessage?.id,
      detected_intent: "chat",
      intent: "chat",
      tokens: this.#conversation?.turnUsage?.completion_tokens ?? 0,
      memories: lastUserMessage?.memoriesApplied?.length ?? 0,
    });
  }

  #getBrowsingContext() {
    // Use the adjacent tab's browsing context for sidebar or current for
    // fullpage for tools that need context.
    return this.mode === MODE.SIDEBAR
      ? window.browsingContext.topChromeWindow.gBrowser.selectedBrowser
          .browsingContext
      : window.browsingContext;
  }

  #handleError(error) {
    console.error(error);
    const errorCode = getErrorCode(error);
    const isGuest = lazy.AuthProvider.currentProviderName === "guest";
    const newErrorMessage = {
      role: "",
      content: {
        isError: true,
        error: errorCode,
        httpStatus: error.status ?? 0,
        clientReason: error.clientReason,
        isGuest,
        resetTime:
          isGuest && errorCode === ERROR_CODES.BUDGET_EXCEEDED
            ? lazy.nextDailyBudgetReset()
            : undefined,
      },
    };
    this.#dispatchMessageToChatContent(newErrorMessage);
    return resolveModelResponseError(error);
  }

  #isAtTurnLimit(conversation) {
    return (
      lazy.maxChatTurns > 0 &&
      !!conversation &&
      conversation.currentTurnIndex() + 1 >= lazy.maxChatTurns
    );
  }

  /**
   * Shows the same notice as the server's chat max length error, which offers
   * to start a new chat.
   */
  #dispatchTurnLimitError() {
    this.#dispatchMessageToChatContent({
      role: "",
      content: {
        isError: true,
        error: ERROR_CODES.CHAT_MAX_LENGTH,
        clientReason: "turnLimitReached",
      },
    });
  }

  /**
   * A helper function to dispatches the current conversation's seen urls to the
   * chat content.
   *
   * @param {AIChatContentParent} actor
   */
  #dispatchSeenUrls(actor) {
    if (!this.#conversation?.id) {
      return;
    }
    actor.dispatchSeenUrlsToChatContent({
      conversationId: this.#conversation.id,
      seenUrls: this.#conversation.seenUrls,
    });
  }

  /**
   * Retrieves the AIChatContent actor from the browser's window global.
   *
   * @returns {Promise<object|null>} The AIChatContent actor, or null if unavailable.
   * @private
   */
  #getAIChatContentActor() {
    if (!this.#browser) {
      lazy.log.warn("AI browser not set, cannot get AIChatContent actor");
      return null;
    }

    const windowGlobal = this.#browser.browsingContext?.currentWindowGlobal;

    if (!windowGlobal) {
      lazy.log.warn("No window global found for AI browser");
      return null;
    }
    try {
      return windowGlobal.getActor("AIChatContent");
    } catch (error) {
      lazy.log.error("Failed to get AIChatContent actor:", error);
      return null;
    }
  }

  /**
   * Dispatches a message to the AIChatContent actor.
   *
   * @param {AIChatContentParent | null} actor - The current chat content actor.
   * @param {ChatMessage} message - The message to dispatch.
   * @param {ReplyTextUpdateInfo} [replyTextUpdateInfo] - Metadata for a live reply text update.
   * @returns {void | null} Null if the message could not be dispatched.
   */
  #dispatchMessageToActor(actor, message, replyTextUpdateInfo) {
    const newMessage = { ...message };
    const replyTextGapTracking = this.#replyTextGapTracking;

    if (
      replyTextGapTracking &&
      replyTextUpdateInfo?.turnAttemptId === replyTextGapTracking.turnAttemptId
    ) {
      if (actor === replyTextGapTracking.actor) {
        newMessage.replyTextUpdateKind =
          replyTextUpdateInfo.isFirstTextUpdateInStream
            ? "first-in-stream"
            : "subsequent-in-stream";
        if (!replyTextGapTracking.hasTaggedFirstReplyTextUpdate) {
          newMessage.replyTextTimingRequestId = replyTextGapTracking.requestId;
          replyTextGapTracking.hasTaggedFirstReplyTextUpdate = true;
        }
      } else {
        this.#replyTextGapTracking = null;
      }
    }

    if (!actor) {
      return null;
    }

    this.#maybeSetMemoriesCalloutData(newMessage);

    if (typeof message.role !== "string") {
      const roleLabel = lazy.getRoleLabel(newMessage.role).toLowerCase();
      newMessage.role = roleLabel;
    }

    // Role is just the transport gate here. uiType gets set below and is
    // what the renderer keys off
    if (newMessage.role === "tool") {
      const cfg = lazy.getActionLogConfigForTool(
        newMessage.content?.name,
        newMessage.content?.body,
        newMessage.content?.args
      );
      // A call blocked before it ran did no work, so it gets no row.
      if (!cfg.show || newMessage.content?.blocked) {
        return null;
      }

      newMessage.actionLog = {
        uiType: lazy.ACTION_LOG_UI_TYPE,
        pendingLabel: cfg.pendingLabel,
        row: lazy.buildActionLogRow(
          newMessage.content?.name,
          cfg.label,
          newMessage.content?.body,
          newMessage.content?.args,
          cfg.link
        ),
        modelName: this.#getAutoModelName(newMessage),
      };
    } else if (newMessage.role === "assistant") {
      // Auto model replies show the picked model even without tool calls.
      newMessage.modelName = this.#getAutoModelName(newMessage);
    }

    return actor.dispatchMessageToChatContent(newMessage);
  }

  // Only the auto model shows the model it picked.
  #getAutoModelName(message) {
    return message.params?.modelChoiceId === lazy.AUTO_MODEL_CHOICE_ID
      ? message.params.modelDisplayName
      : null;
  }

  #maybeSetMemoriesCalloutData(newMessage) {
    if (
      newMessage.role !== lazy.MESSAGE_ROLE.ASSISTANT ||
      !newMessage.memoriesApplied?.length ||
      this.#conversation?.lastSubmitType === "resume" ||
      Services.prefs.getBoolPref(PREF_MEMORIES_HAS_SEEN_MEMORIES, false)
    ) {
      return;
    }

    newMessage.showMemoriesCallout = true;
    Services.prefs.setBoolPref(PREF_MEMORIES_HAS_SEEN_MEMORIES, true);
  }

  #dispatchMessageToChatContent(message, replyTextUpdateInfo) {
    return this.#dispatchMessageToActor(
      this.#getAIChatContentActor(),
      message,
      replyTextUpdateInfo
    );
  }

  /**
   * Delivers messages to the child process if there are some pending when the
   * parent actor receives AIChatContent:Ready event from the child process.
   *
   * @param {AIChatContentParent} actor - The actor that reported readiness.
   */
  onContentReady(actor) {
    if (actor.manager !== this.#browser?.browsingContext?.currentWindowGlobal) {
      return;
    }
    this.#chatContentGlobal = actor.manager;
    this.#chatContentReady.resolve();

    if (this.#pendingRestoreConversation) {
      const conv = this.#pendingRestoreConversation;
      this.#pendingRestoreConversation = null;
      this.openConversation(conv);
      return;
    }
    if (this.#conversation?.messages?.length) {
      this.#pendingMessageDelivery = true;
    }
    this.#deliverConversationMessages(actor);
    actor.setGeneratingOnChatContent(this.isGenerating);
  }

  /**
   * Publishes a restore after its transcript and scroll position are applied.
   *
   * @param {AIChatContentParent} actor - The actor that completed the restore.
   * @param {number} restoreId - Identifier of the restore sent to the actor.
   */
  onConversationRestored(actor, restoreId) {
    if (
      this.#pendingChatRestore?.id !== restoreId ||
      actor.manager !== this.#browser?.browsingContext?.currentWindowGlobal
    ) {
      return;
    }
    const { reply } = this.#pendingChatRestore;
    this.#pendingChatRestore = null;
    this.#dispatchChromeEvent(lazy.AIWINDOW_EVENT.CONVERSATION_RESTORED, {
      detail: {
        conversationId: this.conversationId,
        mode: this.mode,
        tab: this.#getEventTab(),
        restoreId,
      },
    });
    // A reply that finished before the chat page was ready renders with the
    // restored messages.
    if (reply) {
      this.onAssistantMessageRendered(reply.id);
    }
  }

  /**
   * Delivers all of the messages of a conversation to the child process
   *
   * @param {JSActor} actor
   */
  #deliverConversationMessages(actor) {
    this.#dispatchSeenUrls(actor);

    if (!this.#pendingMessageDelivery) {
      return;
    }

    this.#pendingMessageDelivery = false;

    if (!this.#conversation || !this.#conversation.messages.length) {
      return;
    }

    this.#setBrowserContainerActiveState(true);

    // @todo Bug2013096
    // Add way to batch these messages to the actor in one message
    // The chat page treats previous messages as complete, so a reply still being
    // generated isn't one.
    const reply = this.#isShownConversationGenerating
      ? this.#conversation.getCurrentReplyMessage()
      : null;
    this.#conversation.renderState().forEach(message => {
      this.#dispatchMessageToActor(actor, {
        ...message,
        isPreviousMessage: message !== reply || message === this.#pendingReply,
      });
    });

    // send a message to restore the scroll position after a conversation was restored
    this.#pendingChatRestore = {
      id: ++this.#nextChatRestoreId,
      reply: this.#pendingReply,
    };
    this.#dispatchMessageToActor(actor, {
      role: "restored-all-messages-in-a-conversation",
      convId: this.#conversation.id,
      restoreId: this.#pendingChatRestore.id,
    });
  }

  /**
   * Resolves the tab this ai-window instance relates to: for fullpage that's
   * the tab hosting the element; for sidebar (no owner tab), fall back to the
   * currently selected tab the sidebar reflects. Intention is to get the
   * correct reference for fullpage tabs that might be opening in the
   * background, like for session restore or tab restores.
   *
   * @returns {?MozTabbrowserTab}
   *
   * @private
   */
  #getEventTab() {
    const gBrowser = window?.browsingContext?.topChromeWindow?.gBrowser;
    const ownerTab = this.#hostBrowser
      ? gBrowser?.getTabForBrowser(this.#hostBrowser)
      : null;
    return ownerTab ?? gBrowser?.selectedTab;
  }

  /**
   * Gets event options for a TabStateEvent
   *
   * @param {false|string} [input=false] The latest input contents
   * @param {boolean} [isAsk=false] Whether the input is an ask chat message
   *
   * @returns {TabStateEventOptions}
   *
   * @private
   */
  #getAIWindowEventOptions(input = false, isAsk = false) {
    return {
      bubbles: true,
      detail: {
        input,
        isAsk,
        mode: this.mode,
        pageUrl: lazy.getCurrentTabUrl(window),
        conversation: this.#conversation,
        conversationId: this.#getDataConvId(),
        modelChoiceId: this.#hasModelChoiceOverride
          ? this.#selectedModelChoiceId
          : null,
        tab: this.#getEventTab(),
      },
    };
  }

  /**
   * Remove the event listeners from the current conversation, update the
   * conversation reference, and attach chat-conversation event listeners.
   *
   * @param {ChatConversation} conversation
   *
   * @private
   */
  #swapConversation(conversation) {
    this.#replyTextGapTracking = null;
    this.#pendingChatRestore = null;
    this.#pendingReply = null;
    if (conversation !== this.#conversation) {
      this.#finishStarterLoad(this.#starterLoad);
    }
    this.#removeConversationListeners();
    this.#conversation = conversation;
    this.requestUpdate();
    this.#attachConversationListeners();
    this.syncSmartbarMemoriesStateFromConversation();
    this.#kitMention?.reset();

    // If the new conversation is empty and already has cached starters
    // (tab switch-back), restore them synchronously so they appear without
    // waiting on the conversation-changed dedup roundtrip.
    if (
      conversation &&
      !conversation.messageCount &&
      conversation.transientStarters?.length
    ) {
      conversation.transientStarters =
        lazy.ResumeActivity.withoutDismissedJourneys(
          conversation.transientStarters,
          this.#getCurrentTab()
        );
      this.#renderStarterPrompts(conversation.transientStarters);
    }
    if (
      this.mode === MODE.SIDEBAR &&
      lazy.SmartActionsToolbar.suggestionsMode(this.#topChromeWindow)
    ) {
      const isForPage =
        !conversation?.messageCount &&
        this.#starterPages.get(conversation) ===
          this.#getCurrentTab()?.linkedBrowser.currentURI.specIgnoringRef;
      lazy.SmartActionsToolbar.recordSidebarShown(
        this.#topChromeWindow,
        (isForPage && conversation?.transientStarters) || []
      );
    }

    this.#dispatchChromeEvent(
      lazy.AIWINDOW_EVENT.CONVERSATION_CHANGED,
      this.#getAIWindowEventOptions()
    );
  }

  /**
   * Opens a new conversation and renders the conversation in the child process.
   *
   * @param {ChatConversation} conversation
   */
  openConversation(conversation) {
    if (conversation?.messageCount) {
      this.#resumeCardsAbortController?.abort();
      this.#swapConversation(conversation);

      this.#syncHistoryState();

      if (this.#conversation.title) {
        document.title = this.#conversation.title;
      }
      this.#updateTabFavicon();
      this.#hostBrowser?.setAttribute(
        "data-conversation-id",
        this.#conversation.id
      );

      // Update smartbar chips to reflect the current tab when sidebar reopens
      if (this.#smartbar && this.mode === MODE.SIDEBAR) {
        this.#smartbar.updateContextChips();
      }

      // This assumes "openConversation" opens an active conversation, possible todo to see
      // if convo has messages before hiding the footer element.
      this.showFooter = false;

      this.showDisclaimer = true;
      this.startersLoading = false;
      this.showStarters = false;
      const actor = this.#getAIChatContentActor();

      this.#pendingMessageDelivery = true;

      if (this.#browser && actor) {
        this.#deliverConversationMessages(actor);
      }

      lazy.ToolUI.markDeletedAITabCards(this.#conversation).catch(e =>
        lazy.log.error("Failed to check for deleted Smart Pages:", e)
      );
    } else {
      this.clearChat(conversation);
    }

    this.#dispatchChromeEvent(
      lazy.AIWINDOW_EVENT.OPENED_CONVERSATION,
      this.#getAIWindowEventOptions()
    );
  }

  #getCurrentTab() {
    return (
      window.browsingContext?.topChromeWindow?.gBrowser?.selectedTab ?? null
    );
  }

  onCreateNewChatClick() {
    this.clearChat();
  }

  clearChat(conversation = null) {
    // Clear conversation state. The caller may provide an existing empty
    // conversation to reuse (tab switch-back case); otherwise create a fresh
    // one.
    this.#swapConversation(conversation ?? new lazy.ChatConversation({}));

    this.#syncHistoryState();

    const hostBrowser = window.browsingContext?.embedderElement;
    hostBrowser?.setAttribute("data-conversation-id", this.#conversation.id);

    // Reset memories toggle state
    this.#memoriesToggled = null;
    this.#syncMemoriesButtonUI();

    // Show Smartbar suggestions for cleared chats
    this.#smartbar?.unsuppressStartQuery();

    // Clear the conversation ID from the tab state manager
    this.#dispatchChromeEvent(
      lazy.AIWINDOW_EVENT.CLEAR_CONVERSATION,
      this.#getAIWindowEventOptions()
    );

    // Submitting a message with a new convoId here.
    // This will clear the chat content area in the child process via side effect.
    this.#dispatchMessageToChatContent({
      role: "clear-conversation",
      content: { body: "" },
    });

    if (this.mode !== MODE.FULLPAGE) {
      // Hide chat-active state (fullpage stays active to keep the chat layout)
      this.#setBrowserContainerActiveState(false);
    }

    // Hide starters if we don't already have cached ones to show —
    // #swapConversation restores them synchronously on tab switch-back.
    if (this.#conversation && !this.#conversation.transientStarters?.length) {
      this.showStarters = false;
    }
  }

  #onCloseSidebarClick() {
    this.#dispatchChromeEvent(lazy.AIWINDOW_EVENT.CLOSE_SIDEBAR);
  }

  /** Loads recent conversations for the history menu. */
  async #refreshRecentChats() {
    try {
      const items = await lazy.AIWindow.chatStore.findRecentConversations(
        HISTORY_MENU_MAX_RECENT_CHATS
      );
      this.recentChats = items.map(item => ({
        id: item.id,
        title: item.title,
        pageUrl: item.pageUrl,
      }));
    } catch (e) {
      lazy.log.error("Failed to load recent chats for history menu", e);
      this.recentChats = [];
    }
  }

  /**
   * Opens a recent chat: switch to its tab if open, otherwise reopen it.
   *
   * @param {string} conversationId
   */
  async #onRecentChatSelected(conversationId) {
    const conversation =
      await lazy.AIWindow.chatStore.findConversationById(conversationId);
    if (!conversation) {
      return;
    }

    const win = this.#topChromeWindow;
    if (!win) {
      this.openConversation(conversation);
      return;
    }

    const existingTab = Array.from(win.gBrowser.tabs).find(tab => {
      const browser = tab.linkedBrowser;
      return (
        browser?.getAttribute("data-conversation-id") === conversationId &&
        browser.currentURI &&
        lazy.AIWindow.isAIWindowContentPage(browser.currentURI)
      );
    });

    if (existingTab) {
      win.gBrowser.selectedTab = existingTab;
      return;
    }

    // Tab was closed: reopen it on the page it was about.
    lazy.AIWindowUI.reopenConversationInTab(win, conversation);
  }

  /** Opens the Chats section of Firefox View. */
  #onViewAllChatsSelected() {
    this.#topChromeWindow?.FirefoxViewHandler.openTab("chats");
  }

  /** Opens the Smart Window preferences. */
  #onSmartWindowSettingsSelected() {
    this.#topChromeWindow?.openPreferences("personalizeSmartWindow");
  }

  // Handles action events from <smartwindow-more-menu>.
  #onMoreMenuEvent = event => {
    switch (event.type) {
      case "smartwindow-more-menu:new-chat":
        this.onCreateNewChatClick();
        break;
      case "smartwindow-more-menu:open-chat":
        this.#onRecentChatSelected(event.detail.conversationId);
        break;
      case "smartwindow-more-menu:view-all-chats":
        this.#onViewAllChatsSelected();
        break;
      case "smartwindow-more-menu:open-settings":
        this.#onSmartWindowSettingsSelected();
        break;
      case "smartwindow-more-menu:request-recent-chats":
        this.#refreshRecentChats();
        this.suggestionsMode =
          this.mode === MODE.SIDEBAR
            ? lazy.SmartActionsToolbar.sidebarMenuMode(this.#topChromeWindow)
            : null;
        break;
      case "smartwindow-more-menu:set-suggestions":
        lazy.SmartActionsToolbar.setSuggestionsMode(event.detail.mode);
        break;
    }
  };

  // Closes the previously open panel-list before a new one opens. Otherwise the
  // popover API evicts it from the top layer without panel-list clearing
  // `open`, leaving it painted at a position that no longer resolves. Only
  // popovers stack this way, so submenus and XUL-hosted lists are left alone.
  #onPanelShowing = event => {
    const panel = event.composedPath()[0];
    if (panel?.localName !== "panel-list" || !panel.hasAttribute("popover")) {
      return;
    }
    if (panel !== this.#openPanel && this.#openPanel?.open) {
      this.#openPanel.hide();
    }
    this.#openPanel = panel;
  };

  // Renders the <smartwindow-more-menu> for the given mode.
  #historyMenu(mode) {
    return html`<smartwindow-more-menu
      mode=${mode}
      .recentChats=${this.recentChats}
      .suggestionsMode=${this.suggestionsMode}
    ></smartwindow-more-menu>`;
  }

  showSearchingIndicator(isSearching, searchQuery) {
    this.#showLoadingIndicator({ isSearching, searchQuery });
  }

  #showLoadingIndicator(state) {
    this.#dispatchMessageToChatContent({
      role: "loading",
      ...state,
      convId: this.conversationId,
      content: { body: "" },
    });
  }

  async reloadAndContinue(conversation) {
    if (!conversation) {
      return;
    }
    this.openConversation(conversation);
    this.#continueAfterToolResult();
  }

  async #continueAfterToolResult() {
    // Show searching indicator if the last tool was run_search
    const lastToolCall = this.#conversation.messages
      .filter(
        m =>
          m.role === lazy.MESSAGE_ROLE.ASSISTANT &&
          m?.content?.type === "function"
      )
      .at(-1);
    const lastToolName =
      lastToolCall?.content?.body?.tool_calls?.[0]?.function?.name;
    if (lastToolName === "search_the_web") {
      const args = lastToolCall.content.body.tool_calls[0].function.arguments;
      try {
        const { query } = JSON.parse(args || "{}");
        if (query) {
          this.showSearchingIndicator(true, query);
        }
      } catch {}
    }

    this.#dispatchChromeEvent(
      lazy.AIWINDOW_EVENT.OPENED_CONVERSATION,
      this.#getAIWindowEventOptions()
    );

    this.#fetchAIResponse(undefined, { continuesTurn: true });
  }

  handleFooterAction(data) {
    const { action, messageId, memory } = data ?? {};

    switch (action) {
      case "retry":
        return this.#retryFromAssistantMessageId(messageId, undefined);

      case "retry-without-memories":
        Glean.smartWindow.retryNoMemories.record({
          location: this.mode,
          chat_id: this.conversationId,
          message_seq: this.#conversation?.messageCount ?? 0,
        });
        return this.#retryFromAssistantMessageId(messageId, false);

      case "retry-after-error":
        return this.#retryAfterError();

      case "remove-applied-memory":
        return this.#removeAppliedMemory(messageId, memory);

      case "toggle-applied-memories":
        if (data.open) {
          Glean.smartWindow.memoryAppliedClick.record({
            location: this.mode,
            chat_id: this.conversationId,
            message_seq: this.#conversation?.messageCount ?? 0,
          });
        }
        break;

      case "manage-memories":
        this.#openMemoriesSettings();
        break;

      case "open-memories-learn-more":
        this.#openMemoriesLearnMore();
        break;

      case "thumbs-up":
      case "thumbs-down":
        this.#openFeedbackModal(action);
        break;
    }
    return undefined;
  }

  async handleToolUIUpdate(data) {
    if (lazy.AgentUI.isAgentUpdate(data)) {
      await lazy.AgentUI.handleUpdate(
        data,
        this.#conversation,
        this.#topChromeWindow
      );
      return;
    }

    const success = await lazy.ToolUI.handleUpdate(
      data,
      this.#conversation,
      this.#topChromeWindow,
      this.mode
    );

    // Check if this was a retry prompt update
    if (success && data?.updateType === lazy.UI_UPDATE_TYPES.RETRY_PROMPT) {
      const retryPrompt = data?.updateData?.prompt;
      if (retryPrompt) {
        this.submitChatMessage({
          text: retryPrompt,
          submitType: "retry",
        });
      }
    }
  }

  #buildChatLogPayload() {
    const messages = this.#conversation?.messages ?? [];

    // Build a version of the log without page content by dropping:
    // - tool result messages that are get_page_content responses (the raw page text)
    // - assistant messages whose only tool call was get_page_content (the request to fetch it)
    const withoutPageContent = messages.filter(msg => {
      if (
        msg.role === lazy.MESSAGE_ROLE.TOOL &&
        msg.content?.name === lazy.GetPageContentTool.name
      ) {
        return false;
      }
      if (msg.content?.body?.tool_calls?.length) {
        const remaining = msg.content.body.tool_calls.filter(
          tc => tc.function?.name !== lazy.GetPageContentTool.name
        );
        if (!remaining.length) {
          return false;
        }
      }
      return true;
    });

    const hasPageContent = withoutPageContent.length < messages.length;
    return {
      withPageContent: { log: messages },
      withoutPageContent: hasPageContent ? { log: withoutPageContent } : null,
    };
  }

  /**
   * Cache resolved history-result page assets (thumbnail/favicon) onto the
   * conversation's pool so later message snapshots carry them. Called by the
   * actor after it resolves assets requested by a rendered grid.
   *
   * @param {string} conversationId
   * @param {Array<{url: string, image: ?string, requestedThumbnail?: boolean, hasFavicon: boolean}>} assets
   */
  applyHistoryAssets(conversationId, assets) {
    if (this.conversationId !== conversationId) {
      return;
    }

    this.#conversation?.applyHistoryAssets(assets);
  }

  #openFeedbackModal(type) {
    const browser = this.#topChromeWindow?.gBrowser?.selectedBrowser;
    if (!browser) {
      return;
    }
    // Two versions of the chat log are built so the user can toggle whether to
    // include page content in the submitted report via the preview checkbox.
    const { withPageContent, withoutPageContent } = this.#buildChatLogPayload();
    const metadata = {
      metadata: {
        model: this.modelName,
        turn_count: this.#conversation?.messageCount ?? 0,
        prompt_version: this.#conversation?.systemPromptVersion ?? "",
      },
      chatLog: withPageContent,
      chatLogWithoutPageContent: withoutPageContent,
    };
    lazy.FeedbackModal.open(browser, type, metadata);
  }

  #openMemoriesSettings() {
    this.#topChromeWindow?.openPreferences("manageMemories");
  }

  #openMemoriesLearnMore() {
    this.#topChromeWindow?.openHelpLink("smart-window-memories");
  }

  #getMessageById(id) {
    return this.#conversation.messages.find(m => m.id === id) ?? null;
  }

  #getUserMessageForAssistantId(assistantMessageId) {
    const { messages } = this.#conversation;
    const index = messages.findIndex(m => m.id === assistantMessageId);
    if (index === -1) {
      return null;
    }

    return (
      messages.findLast(
        (m, i) => i < index && m.role === lazy.MESSAGE_ROLE.USER
      ) ?? null
    );
  }

  async #retryAfterError() {
    if (this._isRetrying) {
      console.warn("ai-window: retry already in progress");
      return;
    }

    this._isRetrying = true;
    try {
      // Regenerate a reply the failure left half-written rather than append
      // to it.
      const unfinished = this.#conversation?.discardUnfinishedReply();
      if (unfinished) {
        this.#getAIChatContentActor()?.dispatchRemoveMessageToChatContent({
          messageId: unfinished.id,
        });
        await lazy.AIWindow.chatStore.deleteMessages([unfinished]);
        await this.#updateConversation();
      }
      await this.#fetchAIResponse("", { isRetry: true });
    } catch (error) {
      console.error("Error retrying after error:", error);
    } finally {
      this._isRetrying = false;
    }
  }

  async #retryFromAssistantMessageId(assistantMessageId, withMemories) {
    if (this._isRetrying) {
      console.warn("ai-window: retry already in progress");
      return;
    }

    const userMsg = this.#getUserMessageForAssistantId(assistantMessageId);
    if (!userMsg) {
      return;
    }

    this._isRetrying = true;
    const retryStart = ChromeUtils.now();
    try {
      const actor = this.#getAIChatContentActor();

      // Truncate to the retried turn so retry regenerates only that response.
      actor?.dispatchTruncateToChatContent({ messageId: assistantMessageId });

      // Retry is delete-only here; generation happens via fetchAIResponse below.
      const messagesToDelete = await this.#conversation.retryMessage(userMsg);
      await lazy.AIWindow.chatStore.deleteMessages(messagesToDelete);
      await this.#updateConversation();
      await this.#fetchAIResponse(userMsg.content.body, {
        skipUserDispatch: true,
        memoriesEnabled:
          withMemories ?? this.#memoriesToggled ?? this.#memoriesIconShown,
        contextMentions: userMsg.content.contextMentions,
        pageUrl: userMsg.pageUrl,
        isRetry: true,
      });
    } catch (e) {
      // Errors raised before #fetchAIResponse takes over (truncation,
      // retryMessage validation, chat store deletion, conversation refresh)
      // never reach the request-path catch, so route them here so they are
      // observable in model_response with is_retry=true.
      if (!e.clientReason) {
        e.clientReason = "retryOrchestrationFailure";
      }
      lazy.SmartWindowTelemetry.recordModelResponse({
        mode: this.mode,
        conversationId: this.conversationId,
        duration: Math.round(ChromeUtils.now() - retryStart),
        latency: 0,
        modelName: this.modelName,
        isRetry: true,
        response: this.#getModelResponseContext(
          this.#conversation,
          this.#handleError(e)
        ),
      });
    } finally {
      this._isRetrying = false;
    }
  }

  async #removeAppliedMemory(messageId, memory) {
    try {
      const memoryId = memory.id;
      const msg = this.#getMessageById(messageId);

      const remaining = msg?.memoriesApplied.filter(m => m.id !== memoryId);
      const inUse = remaining?.length ?? 0;
      const deleted = await lazy.MemoriesManager.hardDeleteMemoryById(
        memoryId,
        "assistant",
        inUse
      );
      if (!deleted) {
        console.warn("hardDeleteMemory returned false", memoryId);
        return;
      }

      if (msg) {
        msg.memoriesApplied = remaining;
      }

      const actor = this.#getAIChatContentActor();
      actor?.dispatchRemoveAppliedMemoryToChatContent({
        messageId,
        memoryId,
      });
    } catch (e) {
      console.error("Failed to delete memory", memory, e);
    }
  }

  #footerTemplate() {
    if (!this.showFooter) {
      return "";
    }
    return html`<smartwindow-footer></smartwindow-footer>`;
  }

  #promoTemplate() {
    if (!this.promoMessage) {
      return "";
    }
    return html`<smartwindow-promo
      .message=${this.promoMessage}
    ></smartwindow-promo>`;
  }

  render() {
    return html`
      <link rel="stylesheet" href="chrome://global/content/widgets.css" />
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/ai-window.css"
      />
      <!-- TODO (Bug 2008938): Make in-page Smartbar styling not dependent on chrome styles -->
      <link rel="stylesheet" href="chrome://browser/skin/smartbar.css" />
      ${this.mode === MODE.SIDEBAR
        ? html`<div class="chat-header sidebar-header">
            <moz-button
              data-l10n-id="aiwindow-new-chat"
              data-l10n-attrs="tooltiptext,aria-label"
              class="new-chat-icon-button"
              type="ghost icon"
              iconsrc="chrome://browser/content/aiwindow/assets/new-chat.svg"
              @click=${this.onCreateNewChatClick}
            ></moz-button>
            ${this.#historyMenu("sidebar")}
            <moz-button
              data-l10n-id="aiwindow-close-sidebar"
              data-l10n-attrs="tooltiptext,aria-label"
              class="close-sidebar-button"
              type="ghost icon"
              iconsrc="chrome://global/skin/icons/close.svg"
              @click=${this.#onCloseSidebarClick}
            ></moz-button>
          </div>`
        : ""}
      ${this.mode === MODE.FULLPAGE
        ? html`
            <smartwindow-heading></smartwindow-heading>
            <div class="chat-header fullpage-header">
              ${this.#historyMenu("fullpage")}
            </div>
          `
        : ""}
      <div id="browser-container"></div>
      ${this.#isSmartPageSidebar &&
      !this.#isShownConversationGenerating &&
      !this.#conversation?.messageCount &&
      this.smartPageType?.editable
        ? html`
            <div class="smartpage-chat-message">
              <img
                src="chrome://browser/content/aiwindow/assets/smart-window.svg"
                alt=""
              />
              <p data-l10n-id="smartwindow-aitab-empty-chat-message"></p>
            </div>
          `
        : nothing}
      ${this.mode === MODE.SIDEBAR
        ? html`
            ${this.showStarters
              ? html`
                  <smartwindow-prompts
                    .prompts=${this.#starters}
                    .mode=${this.mode}
                    @SmartWindowPrompt:prompt-selected=${this
                      .#handlePromptSelected}
                  ></smartwindow-prompts>
                `
              : ""}
            <div id="smartbar-slot"></div>
          `
        : html`
            <div id="smartbar-slot"></div>
            ${this.showStarters
              ? html`
                  <smartwindow-prompts
                    .prompts=${this.#starters}
                    .mode=${this.mode}
                    @SmartWindowPrompt:prompt-selected=${this
                      .#handlePromptSelected}
                  ></smartwindow-prompts>
                `
              : ""}
            ${this.startersResolved
              ? html`
                  <smartwindow-topsites
                    .sites=${this.topSites}
                    @SmartWindowTopSites:site-selected=${this
                      .#handleTopSiteSelected}
                  ></smartwindow-topsites>
                `
              : ""}
            ${this.#promoTemplate()}
            ${this.resumeCards.length || !this.resumeSectionHidden
              ? html`
                  <smartwindow-resume-section
                    .cards=${this.resumeCards}
                    .emptyReason=${this.resumeCardsEmptyReason}
                    .loading=${this.resumeCardsLoading}
                    .getTelemetryContext=${this.#getResumeTelemetryContext}
                    @smartwindow-resume-card:resume=${this
                      .#handleResumeCardResume}
                    @smartwindow-resume-card:menu-item-selected=${this
                      .#handleResumeCardMenuItemSelected}
                    @smartwindow-resume-card:dismiss=${this
                      .#handleResumeCardDismiss}
                    @smartwindow-resume-section:hide=${this
                      .#handleResumeSectionHide}
                  ></smartwindow-resume-section>
                `
              : ""}
          `}
      ${this.showDisclaimer
        ? html`<div
            data-l10n-id="smartwindow-disclaimer"
            class="disclaimer"
          ></div>`
        : ""}
      ${this.#footerTemplate()}
      <kit-mention variant="fullpage"></kit-mention>
      <div
        class="sr-only"
        aria-live="polite"
        aria-atomic="true"
        data-l10n-id="aiwindow-generation-started-announcement"
        ?hidden=${!this.isGenerating}
      ></div>
    `;
  }
}

customElements.define("ai-window", AIWindow);
