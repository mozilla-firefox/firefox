/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @typedef {object} AgentUpdateData
 * @property {string} messageId - Id of the chat message carrying the agent card
 * @property {string} toolCallId - Correlation id stamped on the card's toolUIData
 * @property {string} updateType - One of AGENT_UPDATE_TYPES
 * @property {object} updateData - Payload from the card's action event
 *
 * @typedef {object} AgentHandlerContext
 * @property {object} message - The chat message the card is attached to
 * @property {object} updateData - The card action payload
 * @property {object} conversation - The active ChatConversation
 * @property {ChromeWindow} window - The browser window
 *
 * @typedef {object} AgentCommandContext
 * @property {string} [text] - The user's prompt text accompanying the command
 * @property {string} [contextPageUrl] - Current page URL to seed the agent with
 * @property {object} conversation - The active ChatConversation
 * @property {ChromeWindow} [window] - The browser window
 * @property {boolean} [isFullPage] - True when the smart window is in full page mode
 */

/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/MonitorUIUtils.sys.mjs").WatchTask} WatchTask */

import {
  AGENT_COMMANDS,
  getAgentCommandKeyword,
  isAgentCommandItemAvailable,
  parseAgentCommand,
} from "chrome://browser/content/aiwindow/modules/AgentCommands.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  ChatStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  MonitorAgent:
    "moz-src:///browser/components/aiwindow/models/agents/MonitorAgent.sys.mjs",
  MonitorUIUtils:
    "moz-src:///browser/components/aiwindow/ui/modules/MonitorUIUtils.sys.mjs",
  ResearchAgent:
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs",
  ResearchLimitError:
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs",
  ResearchNotifications:
    "moz-src:///browser/components/aiwindow/ui/modules/ResearchNotifications.sys.mjs",
  normalizeTabs:
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs",
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  SmartWindowAvailability:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowAvailability.sys.mjs",
  IntervalSchedule:
    "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs",
  DailySchedule:
    "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs",
  WeeklySchedule:
    "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs",
  MONITOR_AGENTS_CHANGED_TOPIC:
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs",
  TOTAL_NUM_MONITORS:
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs",
  isAllowedWatchUrl:
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "AgentUI",
      maxLogLevelPref: "browser.smartwindow.agentUI.logLevel",
    }),
  l10n: () =>
    new Localization(["preview/aiWindow.ftl", "browser/aiWindow.ftl"], true),
});

/**
 * uiType values rendered as agent cards in chat
 * Kept in sync with the UI_TYPES map in ai-chat-content.mjs
 */
export const AGENT_UI_TYPES = Object.freeze({
  MONITOR_ITEM: "agent-monitor-item",
  RESEARCH_CARD: "ai-research-card",
});

/**
 * Steps of the research card
 * Kept in sync with RESEARCH_CARD_STEPS in ai-research-card.mjs
 */
export const RESEARCH_CARD_STEPS = Object.freeze({
  STARTED: "started",
});

/**getAgentCommandKeyword
 * updateType values dispatched by agent cards
 * Kept in sync with the UI_UPDATE_TYPES map in ai-chat-content.mjs
 */
export const AGENT_UPDATE_TYPES = Object.freeze({
  CREATE_WATCH: "create-watch",
  CANCEL_WATCH: "cancel-watch",
  UPDATE_WATCH: "update-watch",
  DELETE_WATCH: "delete-watch",
  PAUSE_WATCH: "pause-watch",
  CHECK_WATCH: "check-watch",
  SAVE_WATCH_DRAFT: "save-watch-draft",
});

// Default cadence for a newly created monitor
const DEFAULT_MONITOR_CHECK_MINUTES = 60;
// Address of the tasks page, passed to chat messages as the $url variable.
const TASKS_PAGE_URL = "about:smartwindowtasks";
// Schedule frequencies the card offers, each with its own chat confirmation.
const CARD_FREQUENCIES = Object.freeze(["daily", "weekly"]);

/**
 * Actions of the outcomes the model is told about when the user acts on a
 * monitor card
 */
const MONITOR_OUTCOMES = Object.freeze({
  CREATE_WATCH: "create_watch",
  CANCEL_WATCH: "cancel_watch",
  PAGE_NOT_WATCHABLE: "page_not_watchable",
  LIMIT_REACHED: "limit_reached",
});

/**
 * Descriptions sent to the model for each of MONITOR_OUTCOMES. Kept in
 * English, like the monitor log below, so the model's history doesn't depend
 * on the UI locale.
 */
const MONITOR_OUTCOME_DESCRIPTIONS = Object.freeze({
  [MONITOR_OUTCOMES.CREATE_WATCH]:
    "User created a watch task. watchTask contains the task that was created.",
  [MONITOR_OUTCOMES.CANCEL_WATCH]:
    "User cancelled setting up a watch task. No watch task was created.",
  [MONITOR_OUTCOMES.PAGE_NOT_WATCHABLE]:
    "User tried to create a watch task, but the current page can't be watched. Only regular web pages can be watched. No watch task was created.",
  [MONITOR_OUTCOMES.LIMIT_REACHED]:
    "User tried to create a watch task, but they already have the maximum number of active watch tasks. No watch task was created.",
});

/**
 * What the model is told after the research command, by outcome. Kept in
 * English, like MONITOR_OUTCOME_DESCRIPTIONS.
 */
const RESEARCH_OUTCOME_DESCRIPTIONS = Object.freeze({
  started:
    "User started a research report on the topic above. It runs in the background and is listed on the Tasks page (about:smartwindowtasks). This chat can't change the report.",
  no_topic:
    "User ran the research command without a topic. No research report was started.",
  limit_reached:
    "User tried to start a research report, but the maximum number of reports are already running. No research report was started.",
  failed:
    "User tried to start a research report, but it couldn't start. No research report was started.",
});

// Most entries kept in a monitor's log. The "created" entry is always kept.
const MAX_MONITOR_LOG_ENTRIES = 10;

/**
 * Handles interactive updates from agent cards embedded in chat
 */
export class AgentUI {
  /**
   * Routes an agent card update to its handler
   *
   * @param {AgentUpdateData} data
   * @param {object} conversation - The active ChatConversation
   * @param {ChromeWindow} window - The browser window
   * @returns {Promise<boolean>} True when the update was handled
   */
  static async handleUpdate(data, conversation, window) {
    const { messageId, toolCallId, updateType, updateData } = data ?? {};

    if (!messageId) {
      return false;
    }

    const message = conversation?.messages?.find(m => m.id === messageId);
    //  Agents aren't tool calls, but the card reuses 'toolCallId' as its correlation handle
    if (message?.toolUIData?.toolCallId !== toolCallId) {
      return false;
    }

    const handler = this.#UPDATE_TYPE_HANDLERS[updateType];
    if (typeof handler !== "function") {
      lazy.console.error(`AgentUI: unknown updateType "${updateType}"`);
      return false;
    }

    return handler({ message, updateData, conversation, window });
  }

  /**
   *  New agents register their update types here
   *
   * @private
   */
  static #UPDATE_TYPE_HANDLERS = {
    /*
     * "watch" is the user-facing name for the task command, and the code
     * calls it Monitor, so searching for one misses the other.
     */
    [AGENT_UPDATE_TYPES.CREATE_WATCH]: this.handleCreateMonitor.bind(this),
    [AGENT_UPDATE_TYPES.CANCEL_WATCH]: this.#handleCancelMonitor.bind(this),
    [AGENT_UPDATE_TYPES.UPDATE_WATCH]: this.#handleUpdateMonitor.bind(this),
    [AGENT_UPDATE_TYPES.DELETE_WATCH]: this.#handleDeleteMonitor.bind(this),
    [AGENT_UPDATE_TYPES.PAUSE_WATCH]: this.#handlePauseMonitor.bind(this),
    [AGENT_UPDATE_TYPES.CHECK_WATCH]: this.#handleCheckMonitor.bind(this),
    [AGENT_UPDATE_TYPES.SAVE_WATCH_DRAFT]:
      this.#handleSaveMonitorDraft.bind(this),
  };

  /**
   *  New agents register their smartbar commands here, keyed by the ids
   *  declared in AgentCommands.mjs
   *
   * @private
   */
  static #COMMAND_HANDLERS = {
    [AGENT_COMMANDS.WATCH]: this.#handleMonitorCommand.bind(this),
    [AGENT_COMMANDS.RESEARCH]: this.#handleResearchCommand.bind(this),
  };

  /**
   * Starts a research report on the topic typed after /research and shows
   * the research card in its started step
   *
   * @param {AgentCommandContext} context
   * @param {object} context.text - The parsed command, its prompt is the topic
   * @param {URL|string} [context.contextPageUrl] - The current tab, null in
   *   full page mode or when the user removed it from the smartbar
   * @param {Conversation} context.conversation - The conversation the command was submitted in
   * @param {ChromeWindow} [context.window] - The browser window
   */
  static async #handleResearchCommand({
    text,
    contextPageUrl,
    conversation,
    window,
  }) {
    if (!conversation) {
      return;
    }
    const { prompt, raw } = text;
    if (raw) {
      const userMessage = conversation.addUserMessage(raw);
      conversation.emit("chat-conversation:message-update", userMessage);
    }

    const topic = prompt.trim();
    if (!topic) {
      this.#addResearchReply(
        conversation,
        "no_topic",
        "smartwindow-research-chat-no-topic",
        { command: `/${getAgentCommandKeyword(AGENT_COMMANDS.RESEARCH)}` }
      );
      this.#saveConversation(conversation);
      return;
    }

    const tabs = this.#getResearchTabs(contextPageUrl, window);
    let reportId;
    try {
      ({ reportId } = await lazy.ResearchAgent.startReport({
        topic,
        tabs,
        conversation,
      }));
    } catch (error) {
      lazy.console.error("Research failed to start", error);
      if (error instanceof lazy.ResearchLimitError) {
        this.#addResearchReply(
          conversation,
          "limit_reached",
          "smartwindow-research-chat-limit-reached",
          { count: error.limit },
          { l10nName: "tasks", href: TASKS_PAGE_URL }
        );
      } else {
        this.#addResearchReply(
          conversation,
          "failed",
          "smartwindow-research-chat-failed"
        );
      }
      this.#saveConversation(conversation);
      return;
    }

    if (window) {
      lazy.ResearchNotifications.track(window, reportId);
    }
    this.#addResearchReply(
      conversation,
      "started",
      "smartwindow-research-chat-started"
    );
    conversation.addUIToolToCurrentMessage(`research-${reportId}`, {
      uiType: AGENT_UI_TYPES.RESEARCH_CARD,
      properties: { step: RESEARCH_CARD_STEPS.STARTED, reportId, tabs },
    });
    this.#saveConversation(conversation);
  }

  /**
   * The tabs a research report reads: the current tab when it's a web page.
   * Choosing more tabs, and asking the user about them, is left for later.
   *
   * @param {URL|string} [contextPageUrl] - The current tab
   * @param {ChromeWindow} [window] - The browser window
   * @returns {Array<{url: string, title: string}>}
   * @private
   */
  static #getResearchTabs(contextPageUrl, window) {
    if (!contextPageUrl) {
      return [];
    }
    const url = String(contextPageUrl);
    const selectedTab = window?.gBrowser?.selectedTab;
    const title =
      selectedTab?.linkedBrowser?.currentURI?.spec === url
        ? selectedTab.label
        : "";
    return lazy.normalizeTabs([
      { url, title: lazy.sanitizeUntrustedContent(title, true) },
    ]);
  }

  /**
   * Adds the localized reply to the research command, and what the model is
   * told about it
   *
   * @param {Conversation} conversation - The active ChatConversation
   * @param {string} outcome - Key of RESEARCH_OUTCOME_DESCRIPTIONS
   * @param {string} l10nId - Fluent id of the reply
   * @param {object} [l10nArgs] - Fluent variables of the reply
   * @param {{ l10nName: string, href: string }} [link] - Link in the reply
   * @private
   */
  static #addResearchReply(
    conversation,
    outcome,
    l10nId,
    l10nArgs = null,
    link = null
  ) {
    const message = conversation.addAssistantWithL10nMessage(
      l10nId,
      l10nArgs,
      link
    );
    if (message) {
      message.content.body = RESEARCH_OUTCOME_DESCRIPTIONS[outcome];
    }
  }

  /**
   * Saves the conversation, since the research command doesn't go through the
   * model, which saves it otherwise
   *
   * @param {Conversation} conversation - The active ChatConversation
   * @private
   */
  static #saveConversation(conversation) {
    lazy.ChatStore.updateConversation(conversation).catch(error =>
      lazy.console.error("AgentUI: failed to save the conversation", error)
    );
  }

  /**
   * Handles the monitor create card for the current page
   *
   * @param {AgentCommandContext} context
   * @param {string} context.text - The command argument text, with the `/watch` prefix stripped
   * @param {string} [context.contextPageUrl] - Url of the page the command was issued from
   * @param {Conversation} context.conversation - The conversation the command was submitted in
   */
  static async #handleMonitorCommand({
    text,
    contextPageUrl,
    conversation,
    isFullPage,
  }) {
    if (!conversation) {
      return;
    }
    const { prompt: condition, raw } = text;
    let url = contextPageUrl || "";
    if (raw) {
      const userMessage = conversation.addUserMessage(raw);
      conversation.emit("chat-conversation:message-update", userMessage);
    }

    if (!lazy.isAllowedWatchUrl(url)) {
      // Full page mode isn't tied to a page, so it will fail as a
      // "watchable" page, however we still want an empty card to
      // display in full page mode.
      if (!isFullPage) {
        const message = conversation.addAssistantWithL10nMessage(
          "smartwindow-tasks-chat-page-not-watchable",
          { command: `/${getAgentCommandKeyword("watch")}` }
        );
        this.#reportMonitorOutcome(
          message,
          conversation,
          this.#buildMonitorOutcome(MONITOR_OUTCOMES.PAGE_NOT_WATCHABLE)
        );
        return;
      }
      url = "";
    }

    const monitors = await lazy.MonitorAgent.listMonitors();
    const activeCount = monitors.filter(monitor => monitor.enabled).length;
    if (activeCount >= lazy.TOTAL_NUM_MONITORS) {
      const message = conversation.addAssistantWithL10nMessage(
        "smartwindow-tasks-chat-limit-reached",
        { count: lazy.TOTAL_NUM_MONITORS },
        { l10nName: "tasks", href: TASKS_PAGE_URL }
      );
      this.#reportMonitorOutcome(
        message,
        conversation,
        this.#buildMonitorOutcome(MONITOR_OUTCOMES.LIMIT_REACHED)
      );
      return;
    }

    conversation.addAssistantMessage(
      "text",
      await lazy.l10n.formatValue("smartwindow-tasks-chat-setup")
    );
    conversation.addUIToolToCurrentMessage(`monitor-${crypto.randomUUID()}`, {
      uiType: AGENT_UI_TYPES.MONITOR_ITEM,
      properties: {
        agent: {
          condition,
          url,
          watchUrls: url ? [url] : [],
        },
      },
    });
  }

  /**
   * Creates a monitor from the card's submitted condition
   * plus the page context that seeded the card
   *
   * @param {AgentHandlerContext} context
   * @returns {Promise<boolean>}
   */
  static async handleCreateMonitor({ message, updateData, conversation }) {
    if (!CARD_FREQUENCIES.includes(updateData?.schedule?.frequency)) {
      lazy.console.warn(
        "AgentUI: cannot create a monitor without a daily or weekly schedule"
      );
      return false;
    }

    const agent = message?.toolUIData?.properties?.agent ?? {};
    const args = this.#buildMonitorArgs(updateData, agent);

    if (!args.prompt || !args.watchUrls.length) {
      lazy.console.warn(
        "AgentUI: cannot create a monitor without a prompt and at least one URL"
      );
      return false;
    }

    let monitorId;
    try {
      monitorId = await lazy.MonitorAgent.createMonitor(args);
    } catch (error) {
      lazy.console.error("AgentUI: failed to create monitor", error);
      return false;
    }

    const monitorName =
      args.pageTitle ||
      (await lazy.l10n.formatValue("smartwindow-tasks-chat-default-name"));
    const watchUrlTitles = await lazy.MonitorUIUtils.resolveWatchUrlTitles(
      args.watchUrls
    );
    const { l10nId, args: scheduleArgs } = this.#scheduleConfirmationL10n(
      updateData?.schedule
    );
    this.#setMessageL10n(
      message,
      l10nId,
      { monitorName, ...scheduleArgs },
      { l10nName: "tasks", href: TASKS_PAGE_URL }
    );
    await this.#reportMonitorCreated(message, conversation, monitorId);
    message.toolUIDraft = null;
    message.toolUIData = {
      ...message.toolUIData,
      properties: {
        mode: "display",
        agent: {
          id: monitorId,
          monitorName,
          url: args.watchUrls[0] ?? "",
          watchUrls: args.watchUrls,
          watchUrlTitles,
          condition: args.prompt,
          status: this.#statusForKind("watching"),
          checkLimit: lazy.MonitorAgent.checkLimit(),
          schedule: updateData?.schedule,
          expanded: updateData?.autoExpandAndCheck === true, // Auto-expand if requested
        },
      },
    };
    conversation.emit("chat-conversation:message-update", message);
    // Mark the message complete so it renders the assistant footer
    conversation.emit("chat-conversation:message-complete", message);

    // If auto-expand and check was requested, trigger a check-now after a short delay
    // A new card checks itself straight away, which the service would only refuse
    if (updateData?.autoExpandAndCheck && !lazy.MonitorAgent.checkLimit()) {
      // Wait for the UI to update
      Services.tm.dispatchToMainThread(async () => {
        try {
          await lazy.MonitorAgent.runNow(monitorId);
          // The check will trigger a MONITOR_AGENTS_CHANGED_TOPIC notification
          // which will update the card's history automatically
        } catch (error) {
          lazy.console.error(
            "AgentUI: failed to run initial monitor check",
            error
          );
        }
      });
    }

    return true;
  }

  /**
   * Dismisses the "create" card without persisting anything, replacing the
   * setup prompt with a cancellation acknowledgement
   *
   * @param {AgentHandlerContext} context
   * @returns {Promise<boolean>}
   */
  static async #handleCancelMonitor({ message, conversation }) {
    message.toolUIDraft = null;
    this.#setMessageL10n(message, "smartwindow-tasks-chat-canceled");
    this.#reportMonitorOutcome(
      message,
      conversation,
      this.#buildMonitorOutcome(MONITOR_OUTCOMES.CANCEL_WATCH)
    );
    await conversation.updateToolUI(message, null, null);
    return true;
  }

  /**
   * Mirrors the card's in-progress form state onto the message so it survives
   * the card being torn down and rebuilt.
   *
   * @param {AgentHandlerContext} context
   * @returns {boolean}
   */
  static #handleSaveMonitorDraft({ message, updateData }) {
    message.toolUIDraft = updateData?.draft ?? null;
    return true;
  }

  /**
   * Saves edits from the display card back to an existing monitor
   *
   * @param {AgentHandlerContext} context
   * @returns {Promise<boolean>}
   */
  static async #handleUpdateMonitor({ message, updateData, conversation }) {
    const id = updateData?.id;
    if (!id) {
      lazy.console.warn("AgentUI: cannot update a monitor without an id");
      return false;
    }

    // The card has already left edit mode. Saving notifies the monitor
    // observer whose re-render must not reopen the form from the stale draft.
    // If the save fails, put the draft back so the user's edits aren't lost.
    const draft = message.toolUIDraft;
    message.toolUIDraft = null;
    try {
      await lazy.MonitorAgent.updateMonitor(id, {
        monitorPrompt: updateData.condition,
        watchUrls: updateData.watchUrls,
        title: updateData.monitorName,
        schedule: this.#buildSchedule(updateData.schedule),
      });
    } catch (error) {
      message.toolUIDraft = draft;
      lazy.console.error("AgentUI: failed to update monitor", error);
      return false;
    }

    const agent = message?.toolUIData?.properties?.agent ?? {};
    const watchUrlTitles = await lazy.MonitorUIUtils.resolveWatchUrlTitles(
      updateData.watchUrls
    );
    message.toolUIData = {
      ...message.toolUIData,
      properties: {
        mode: "display",
        agent: {
          ...agent,
          monitorName: updateData.monitorName || agent.monitorName,
          condition: updateData.condition,
          url: updateData.watchUrls?.[0] ?? agent.url,
          watchUrls: updateData.watchUrls,
          watchUrlTitles,
          schedule: updateData.schedule,
        },
      },
    };
    conversation.emit("chat-conversation:message-update", message);
    await this.#syncConversationNow(conversation);
    return true;
  }

  /**
   * Deletes an existing monitor and removes its card
   *
   * @param {AgentHandlerContext} context
   * @returns {Promise<boolean>}
   */
  static async #handleDeleteMonitor({
    message,
    updateData,
    conversation,
    window,
  }) {
    const id = updateData?.id;
    if (!id) {
      lazy.console.warn("AgentUI: cannot delete a monitor without an id");
      return false;
    }

    // Get the browsing context from the window
    const browsingContext = window?.gBrowser?.selectedBrowser?.browsingContext;
    if (!browsingContext) {
      lazy.console.warn(
        "AgentUI: cannot get browsing context for confirmation dialog"
      );
      return false;
    }

    const result = await lazy.MonitorUIUtils.deleteMonitorWithConfirmation(
      browsingContext,
      id
    );

    if (!result.success) {
      lazy.console.error("AgentUI: failed to delete monitor", result.error);
      return false;
    }

    if (result.cancelled) {
      // User cancelled, don't remove the card
      return true;
    }

    const agent = message?.toolUIData?.properties?.agent ?? {};
    const monitorName =
      agent.monitorName ||
      (await lazy.l10n.formatValue("smartwindow-tasks-chat-default-name"));
    this.#setMessageL10n(message, "smartwindow-tasks-chat-deleted", {
      monitorName,
    });
    this.#recordWatchTask(message, {
      ...(message.content.watchTask ?? { name: monitorName }),
      status: "deleted",
    });

    // User confirmed and deletion succeeded, remove the card
    await conversation.updateToolUI(message, null, null);
    return true;
  }

  /**
   * Toggles an existing monitor between paused (disabled) and watching
   * (enabled)
   *
   * @param {AgentHandlerContext} context
   * @returns {Promise<boolean>}
   */
  static async #handlePauseMonitor({ message, updateData, conversation }) {
    const id = updateData?.id;
    if (!id) {
      lazy.console.warn("AgentUI: cannot pause a monitor without an id");
      return false;
    }

    const paused = !!updateData?.paused;

    try {
      await lazy.MonitorAgent.updateMonitor(id, { enabled: !paused });
    } catch (error) {
      lazy.console.error("AgentUI: failed to pause monitor", error);
      return false;
    }

    const agent = message?.toolUIData?.properties?.agent ?? {};
    const status = this.#statusForKind(paused ? "paused" : "watching");
    message.toolUIData = {
      ...message.toolUIData,
      properties: {
        ...message.toolUIData.properties,
        agent: { ...agent, status },
      },
    };
    conversation.emit("chat-conversation:message-update", message);
    await this.#syncConversationNow(conversation);
    return true;
  }

  /**
   * Runs an existing monitor's check immediately then reconciles the card's
   * history with the monitor's notification events
   *
   * @param {AgentHandlerContext} context
   * @returns {Promise<boolean>}
   */
  static async #handleCheckMonitor({ conversation, updateData }) {
    const id = updateData?.id;
    if (!id) {
      lazy.console.warn("AgentUI: cannot check a monitor without an id");
      return false;
    }

    try {
      await lazy.MonitorAgent.runNow(id);
    } catch (error) {
      // A refusal is not a failure to report. The limit landed after the card
      // rendered, so syncing below is what disables the button.
      if (error.name !== "MonitorAgentLimitedError") {
        lazy.console.error("AgentUI: failed to run monitor", error);
        return false;
      }
    }

    // The manual run fires MONITOR_AGENTS_CHANGED_TOPIC but sync this
    // conversation directly so the card updates even when it is not observed
    await this.#syncConversationNow(conversation);
    return true;
  }

  /**
   * Registers a conversation to have its monitor cards kept in sync with
   * MonitorAgent's notification history
   *
   * @param {object} conversation - The active ChatConversation
   */
  static observeMonitorChanges(conversation) {
    if (!conversation) {
      return;
    }
    this.#observedConversations.add(conversation);

    if (!this.#monitorObserver) {
      this.#monitorObserver = () => {
        this.#syncAllMonitorHistories().catch(error =>
          lazy.console.error("AgentUI: failed to sync monitor histories", error)
        );
      };
      Services.obs.addObserver(
        this.#monitorObserver,
        lazy.MONITOR_AGENTS_CHANGED_TOPIC
      );
    }

    this.#syncAllMonitorHistories().catch(error =>
      lazy.console.error("AgentUI: failed to sync monitor histories", error)
    );
  }

  /**
   * Stops syncing a conversation's monitor cards
   *
   * @param {object} conversation - The ChatConversation to stop observing
   */
  static unobserveMonitorChanges(conversation) {
    if (!conversation) {
      return;
    }
    this.#observedConversations.delete(conversation);

    if (!this.#observedConversations.size && this.#monitorObserver) {
      Services.obs.removeObserver(
        this.#monitorObserver,
        lazy.MONITOR_AGENTS_CHANGED_TOPIC
      );
      this.#monitorObserver = null;
    }
  }

  /** @type {Set<object>} Conversations whose monitor cards we keep in sync */
  static #observedConversations = new Set();

  /** @type {?Function} Shared MONITOR_AGENTS_CHANGED_TOPIC observer */
  static #monitorObserver = null;

  static async #loadMonitorsById() {
    const monitors = await lazy.MonitorAgent.listMonitors();
    return new Map(monitors.map(monitor => [monitor.id, monitor]));
  }

  /**
   * Syncs a conversation's monitor cards right away instead of waiting on the
   * MONITOR_AGENTS_CHANGED_TOPIC observer, so a card action's change is
   * logged before the user's next message. A failed sync is logged rather
   * than failing the card action, which has already succeeded.
   *
   * @param {object} conversation - The ChatConversation to reconcile
   * @private
   */
  static async #syncConversationNow(conversation) {
    try {
      this.#syncConversationHistory(
        conversation,
        await this.#loadMonitorsById()
      );
    } catch (error) {
      lazy.console.error("AgentUI: failed to sync monitor cards", error);
    }
  }

  static async #syncAllMonitorHistories() {
    if (!this.#observedConversations.size) {
      return;
    }
    const byId = await this.#loadMonitorsById();
    for (const conversation of this.#observedConversations) {
      this.#syncConversationHistory(conversation, byId);
    }
  }

  /**
   * Rebuilds each monitor card's history from its monitor's notification
   * entries, logs changes to the monitor for the model, and re-renders when
   * either changed
   *
   * @param {object} conversation - The ChatConversation to reconcile
   * @param {Map<string, object>} byId - Serialized monitors keyed by id
   * @private
   */
  static #syncConversationHistory(conversation, byId) {
    for (const message of conversation?.messages ?? []) {
      if (message?.toolUIData?.uiType !== AGENT_UI_TYPES.MONITOR_ITEM) {
        continue;
      }
      const agent = message.toolUIData.properties?.agent;
      // Cards still in create mode have no monitor yet
      if (!agent?.id) {
        continue;
      }
      // A missing monitor still goes to the log step, which records a task
      // deleted outside the chat.
      const monitor = byId.get(agent.id);
      const logChanged = this.#syncMonitorLog(message, monitor);
      const historyChanged =
        !!monitor && this.#syncCardHistory(message, agent, monitor);
      // Re-render once, and only when something changed
      if (logChanged || historyChanged) {
        conversation.emit("chat-conversation:message-update", message);
      }
    }
  }

  /**
   * Copies a monitor's check results onto its card
   *
   * @param {object} message - The chat message the card is attached to
   * @param {object} agent - The card's agent data, from
   *   message.toolUIData.properties
   * @param {object} monitor - The serialized monitor
   * @returns {boolean} True when the card's history changed
   * @private
   */
  static #syncCardHistory(message, agent, monitor) {
    // Pass raw history data - let the component handle formatting
    const history = (monitor.history ?? [])
      .filter(entry => entry.status === "success" || entry.status === "error")
      .reverse();
    const checkLimit = monitor.checkLimit ?? null;

    if (
      JSON.stringify(history) === JSON.stringify(agent.history ?? []) &&
      checkLimit?.until === agent.checkLimit?.until &&
      checkLimit?.errorCode === agent.checkLimit?.errorCode
    ) {
      return false;
    }

    message.toolUIData = {
      ...message.toolUIData,
      properties: {
        ...message.toolUIData.properties,
        agent: { ...agent, history, checkLimit },
      },
    };
    return true;
  }

  /**
   * Logs any change between a card's last known watch task and the
   * monitor store, wherever the change was made
   *
   * @param {object} message - The chat message the card is attached to
   * @param {?object} monitor - The serialized monitor, or null if deleted
   * @returns {boolean} True when the message changed
   * @private
   */
  static #syncMonitorLog(message, monitor) {
    if (monitor) {
      return this.#recordWatchTask(
        message,
        lazy.MonitorUIUtils.formatMonitorForModel(monitor)
      );
    }
    // The monitor is gone, so log it as deleted unless that's already logged
    const previous = message.content?.watchTask;
    if (!previous || previous.status === "deleted") {
      return false;
    }
    return this.#recordWatchTask(message, {
      ...previous,
      status: "deleted",
    });
  }

  /**
   * Replaces a message's rendered text with a localized agent message
   *
   * @param {object} message - The message whose text is being replaced
   * @param {string} l10nId - Fluent id of the replacement text
   * @param {?object} [l10nArgs] - Fluent args for the replacement text
   * @param {?{l10nName: string, href: string}} [link] - Link embedded in the text
   * @private
   */
  static #setMessageL10n(message, l10nId, l10nArgs = null, link = null) {
    message.content.body = "";
    message.content.l10nId = l10nId;
    message.content.l10nArgs = l10nArgs;
    message.content.link = link;
  }

  /**
   * Builds what the model is told about a monitor card outcome, shaped like
   * the result ToolUI sends after a tab action confirmation.
   *
   * @param {string} action - One of MONITOR_OUTCOMES
   * @param {WatchTask} [watchTask] - The task the outcome applies to,
   *   sent to the model as `watchTask`
   * @returns {{description: string, action: string, watchTask?: WatchTask}}
   * @private
   */
  static #buildMonitorOutcome(action, watchTask = null) {
    const outcome = {
      description: MONITOR_OUTCOME_DESCRIPTIONS[action],
      action,
    };
    if (watchTask) {
      outcome.watchTask = watchTask;
    }
    return outcome;
  }

  /**
   * Tells the model about a card outcome that has no monitor to log. A card
   * created by a tool call resolves its pending tool result. Otherwise the
   * outcome goes in the message body, which the model reads but the user
   * doesn't see because the message renders from its l10n id.
   *
   * @param {object} message - The chat message the outcome is shown on
   * @param {object} conversation - The active ChatConversation
   * @param {object} outcome - Result of #buildMonitorOutcome
   * @private
   */
  static #reportMonitorOutcome(message, conversation, outcome) {
    if (!message) {
      return;
    }
    const resolved = conversation.resolvePendingToolConfirmation(
      outcome,
      message.toolUIData?.toolCallId
    );
    if (!resolved) {
      message.content.body = outcome.description;
    }
  }

  /**
   * Tells the model about a newly created monitor and starts the card's
   * change log. Failing to read the monitor back is logged rather than
   * thrown, so the create flow still finishes and the card leaves create
   * mode.
   *
   * @param {object} message - The chat message the card is attached to
   * @param {object} conversation - The active ChatConversation
   * @param {string} monitorId - Id of the monitor that was created
   * @private
   */
  static async #reportMonitorCreated(message, conversation, monitorId) {
    let watchTask = null;
    try {
      const created = (await this.#loadMonitorsById()).get(monitorId);
      if (created) {
        watchTask = lazy.MonitorUIUtils.formatMonitorForModel(created);
        message.content.monitorLog = [{ action: "created", at: Date.now() }];
        this.#recordWatchTask(message, watchTask);
      }
    } catch (error) {
      lazy.console.error("AgentUI: failed to read the created monitor", error);
    }
    // Last, because resolving a pending tool result saves the conversation.
    // Always resolved, so a pending tool result never stays pending.
    conversation.resolvePendingToolConfirmation(
      this.#buildMonitorOutcome(MONITOR_OUTCOMES.CREATE_WATCH, watchTask),
      message.toolUIData?.toolCallId
    );
  }

  /**
   * Saves a card's watch task, logs how it differs from the previous one,
   * and rebuilds the message body the model reads. The first watch task
   * recorded on a card is saved without a log entry.
   *
   * @param {object} message - The chat message the card is attached to
   * @param {WatchTask} next - The watch task as it is now
   * @returns {boolean} True when the watch task changed
   * @private
   */
  static #recordWatchTask(message, next) {
    const { content } = message;
    const previous = content.watchTask;
    const log = content.monitorLog ?? [];
    if (previous) {
      const entries = this.#diffWatchTasks(previous, next);
      if (!entries.length) {
        return false;
      }
      const at = Date.now();
      log.push(...entries.map(entry => ({ ...entry, at })));
      if (log.length > MAX_MONITOR_LOG_ENTRIES) {
        const start = log[0].action === "created" ? 1 : 0;
        log.splice(start, log.length - MAX_MONITOR_LOG_ENTRIES);
      }
    }
    content.monitorLog = log;
    content.watchTask = next;
    content.body = this.#renderMonitorLog(log, next);
    return true;
  }

  /**
   * Compares a watch task before and after a change and describes what
   * changed as log entries, e.g. pausing it and editing its condition gives
   * [{ action: "paused" }, { action: "edited", changes: ["condition"] }].
   * Returns an empty array when nothing changed.
   *
   * @param {WatchTask} previous - The watch task as last logged
   * @param {WatchTask} next - The watch task as it is now
   * @returns {Array<{action: string, changes?: string[]}>}
   * @private
   */
  static #diffWatchTasks(previous, next) {
    const entries = [];
    if (next.status !== previous.status) {
      entries.push({
        action: next.status === "watching" ? "resumed" : next.status,
      });
    }
    if (next.status === "deleted") {
      return entries;
    }
    const changes = Object.keys(next).filter(
      field =>
        field !== "status" &&
        JSON.stringify(previous[field]) !== JSON.stringify(next[field])
    );
    if (changes.length) {
      entries.push({ action: "edited", changes });
    }
    return entries;
  }

  /**
   * Formats a card's monitor log and current watch task as text for the model
   *
   * @param {Array<{action: string, at: number, changes?: string[]}>} log
   * @param {WatchTask} watchTask - The watch task as it is now
   * @returns {string}
   * @private
   */
  static #renderMonitorLog(log, watchTask) {
    const lines = ["User created a watch task in this chat."];
    if (log.length) {
      lines.push("Log of the task, oldest first:");
      for (const { action, at, changes } of log) {
        const details = changes?.length ? ` (${changes.join(", ")})` : "";
        lines.push(`- ${this.#formatLogTime(at)} ${action}${details}`);
      }
    }
    lines.push(`current: ${JSON.stringify(watchTask)}`);
    return lines.join("\n");
  }

  /**
   * Formats a timestamp as local "YYYY-MM-DD HH:MM" for the model
   *
   * @param {number} at - Milliseconds since the epoch
   * @returns {string}
   * @private
   */
  static #formatLogTime(at) {
    const date = new Date(at);
    const pad = n => String(n).padStart(2, "0");
    return (
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
  }

  /**
   * Builds a card status chip for a monitor state
   *
   * @param {"watching"|"paused"} kind
   * @returns {{ kind: string }}
   * @private
   */
  static #statusForKind(kind) {
    return { kind };
  }

  /**
   * Maps a monitor card's submit payload plus the page context that seeded it
   * to createMonitor arguments
   *
   * @param {object} updateData - '{ condition, ... }' from the card submit event
   * @param {object} agent - The agent data that seeded the card
   * @returns {{ prompt: string, watchUrls: string[], pageTitle: string, schedule: object }}
   * @private
   */
  static #buildMonitorArgs(updateData, agent) {
    const watchUrls = updateData?.watchUrls?.length
      ? updateData.watchUrls
      : (agent.watchUrls ?? (agent.url ? [agent.url] : []));
    return {
      prompt: updateData?.condition ?? agent.condition ?? "",
      watchUrls,
      pageTitle:
        updateData?.monitorName || agent.monitorName || agent.pageTitle || "",
      schedule: this.#buildSchedule(updateData?.schedule),
      // AgentUI is primarily a chat feature, so we can use this as the source for now
      source: "in_line_chat",
    };
  }

  /**
   * Builds a Schedule from the card's
   *
   * @param {object} [schedule] - '{ frequency: "daily"|"weekly", time: "HH:MM",
   *   weekday: string }' from the card submit event
   * @returns {object} An IntervalSchedule, DailySchedule or WeeklySchedule
   * @private
   */
  static #buildSchedule(schedule) {
    const [hour, minute] = String(schedule?.time ?? "")
      .split(":")
      .map(Number);
    switch (schedule?.frequency) {
      case "daily":
        return new lazy.DailySchedule(hour, minute);
      case "weekly":
        return new lazy.WeeklySchedule(Number(schedule.weekday), hour, minute);
      default:
        return new lazy.IntervalSchedule(DEFAULT_MONITOR_CHECK_MINUTES);
    }
  }

  /**
   * Picks the chat confirmation message for a schedule and its schedule args.
   * The time is saved as "HH:MM" rather than a timestamp, so ai-chat-content
   * can put it on the local clock the schedule runs on when it renders.
   * handleCreateMonitor only accepts CARD_FREQUENCIES, and
   * #buildSchedule has already validated the time and weekday.
   *
   * @param {object} [schedule] - '{ frequency: "daily"|"weekly", time: "HH:MM",
   *   weekday: string }' from the card submit event
   * @returns {{l10nId: string, args: object}}
   * @private
   */
  static #scheduleConfirmationL10n(schedule) {
    switch (schedule?.frequency) {
      case "weekly":
        return {
          l10nId: "smartwindow-tasks-chat-watching-weekly",
          args: {
            scheduleTime: schedule.time,
            weekday: Number(schedule.weekday),
          },
        };
      case "daily":
      default:
        return {
          l10nId: "smartwindow-tasks-chat-watching-daily",
          args: { scheduleTime: schedule?.time },
        };
    }
  }

  /**
   * Routes a smartbar submission to an agent when it is an agent command

   * @param {object} context
   * @param {string} context.value - Raw smartbar input
   * @param {string} [context.contextPageUrl] - Current page URL to seed the agent
   * @param {object} context.conversation - The active ChatConversation
   * @param {ChromeWindow} [context.window] - The browser window
   * @param {boolean} [context.isFullPage] - True when the smart window is in full page mode
   * @returns {boolean} True when the input was recognized and handled as a command
   */
  static tryHandleCommand({
    value,
    contextPageUrl,
    conversation,
    window,
    isFullPage = false,
  }) {
    if (!lazy.SmartWindowAvailability.isAvailable("agent")) {
      return false;
    }

    const parsedCommand = parseAgentCommand(value);
    if (!parsedCommand || !isAgentCommandItemAvailable(parsedCommand.command)) {
      return false;
    }

    const handler = this.#COMMAND_HANDLERS[parsedCommand.command];

    if (typeof handler !== "function") {
      return false;
    }

    handler({
      text: parsedCommand,
      contextPageUrl,
      conversation,
      window,
      isFullPage,
    });

    return true;
  }

  /**
   * Route the given tool-UI update targets an agent card
   *
   * @param {AgentUpdateData} data - The tool-UI update payload
   * @returns {boolean} True when AgentUI has a handler for this update type
   */
  static isAgentUpdate(data) {
    return typeof this.#UPDATE_TYPE_HANDLERS[data?.updateType] === "function";
  }
}
