/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/* This singleton is for telemetry events that benefit from shared state management.
 * Simple events to be handled with inline Glean calls */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  asString,
  CLIENT_ERROR_SOURCES,
  extractClientErrorFields,
  normalizeClientErrorMessage,
} from "chrome://browser/content/aiwindow/modules/ClientErrorTelemetry.mjs";

const ONE_HOUR_MS = 60 * 60 * 1000;
// Counts identical client_error emissions against a per-session cap, which
// keeps a hot render loop from flooding Glean with thousands of copies of the
// same bug. The cap is per (source, component, name, message) tuple because
// file/line drifts across builds while the bug class stays the same.
const clientErrorEmitCounts = new Map();
const PREF_MODEL_CHOICE = "browser.smartwindow.firstrun.modelChoice";
const PREF_MEMORIES_FROM_CONVERSATION =
  "browser.smartwindow.memories.generateFromConversation";
const PREF_MEMORIES_FROM_HISTORY =
  "browser.smartwindow.memories.generateFromHistory";
const PREF_IS_DEFAULT_WINDOW = "browser.smartwindow.isDefaultWindow";
const PREF_SMARTWINDOW_ENABLED = "browser.smartwindow.enabled";
const PREF_SIDEBAR_OPEN_BY_DEFAULT =
  "browser.smartwindow.sidebar.openByDefault";

const lazy = XPCOMUtils.declareLazy({
  clientErrorCap: { pref: "browser.smartwindow.telemetry.clientErrorCap" },
  modelChoice: {
    pref: PREF_MODEL_CHOICE,
    onUpdate: () => SmartWindowTelemetry.updateModelMetric(),
  },
  memoriesFromConversation: {
    pref: PREF_MEMORIES_FROM_CONVERSATION,
    onUpdate: () => SmartWindowTelemetry.updateMemoriesFromConversationMetric(),
  },
  memoriesFromHistory: {
    pref: PREF_MEMORIES_FROM_HISTORY,
    onUpdate: () => SmartWindowTelemetry.updateMemoriesFromHistoryMetric(),
  },
  isDefaultWindow: {
    pref: PREF_IS_DEFAULT_WINDOW,
    onUpdate: () => SmartWindowTelemetry.updateSetDefaultOptinMetric(),
  },
  smartWindowEnabled: {
    pref: PREF_SMARTWINDOW_ENABLED,
    onUpdate: () => SmartWindowTelemetry.updateEnabledMetric(),
  },
  sidebarOpenByDefault: {
    pref: PREF_SIDEBAR_OPEN_BY_DEFAULT,
    onUpdate: () => SmartWindowTelemetry.recordSidebarOpenByDefaultChange(),
  },
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  getModelForChoice:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
});

export const SmartWindowTelemetry = {
  _initialized: false,
  lastUriLoadTimestamp: 0,

  init() {
    if (this._initialized) {
      return;
    }
    this._initialized = true;

    this.updateModelMetric().catch(console.error);
    this.updateMemoriesFromConversationMetric();
    this.updateMemoriesFromHistoryMetric();
    this.updateSetDefaultOptinMetric();
    this.updateEnabledMetric();
    this.updateSidebarOpenByDefaultMetric();
    this.initAuthTelemetry();
  },

  /**
   * Listens for the events AuthProvider dispatches, and sets auth_impl if a
   * provider was chosen before init.
   */
  initAuthTelemetry() {
    for (const type of [
      "ImplChanged",
      "ImplSwitched",
      "SignInFlowStarted",
      "SignInFlowCompleted",
    ]) {
      lazy.AuthProvider.addEventListener(
        `AuthProvider:${type}`,
        this.onAuthProviderEvent
      );
    }
    if (lazy.AuthProvider.currentProviderName) {
      Glean.smartWindow.authImpl.set(lazy.AuthProvider.currentProviderName);
    }
  },

  /**
   * Records the Glean data for an AuthProvider event. The sign-in events get
   * the provider from AuthProvider.currentProviderName, as the flow does not
   * report it.
   *
   * @param {CustomEvent} event
   */
  onAuthProviderEvent({ type, detail }) {
    const provider = lazy.AuthProvider.currentProviderName ?? undefined;
    switch (type) {
      case "AuthProvider:ImplChanged":
        Glean.smartWindow.authImpl.set(detail.providerName);
        break;
      case "AuthProvider:ImplSwitched":
        Glean.smartWindow.authImplSwitched.record(detail);
        break;
      case "AuthProvider:SignInFlowStarted":
        Glean.smartWindow.signinFlowStarted.record({
          ...detail,
          auth_provider: provider,
        });
        break;
      case "AuthProvider:SignInFlowCompleted":
        Glean.smartWindow.signinFlowCompleted.record({
          ...detail,
          auth_provider: provider,
        });
        break;
    }
  },

  /**
   * Records the response for each request, but completion only for a
   * successful original turn, including all of its tool calls.
   *
   * @param {CustomEvent} event - The finished chat turn.
   */
  onTurnFinished({ detail }) {
    const { outcome, turnContext, turnResult, duration, replyTextGap } = detail;
    if (detail.response) {
      this.recordModelResponse(detail);
    }
    if (outcome !== "completed" || !turnContext || !turnResult) {
      return;
    }
    const turnExtras = {
      location: turnContext.location,
      chat_id: turnContext.conversationId,
      message_seq: turnContext.messageSeq,
      request_id: turnContext.requestId,
      model: turnContext.model,
      turn_index: turnContext.turnIndex,
      context_message_count: turnContext.contextMessageCount,
      context_length: turnContext.contextLength,
      model_request_count: turnResult.modelRequestCount,
      tool_call_count: turnResult.toolCallCount,
      ...(turnResult.loopOutputTokens !== null && {
        output_tokens: turnResult.loopOutputTokens,
      }),
    };
    Glean.smartWindow.timeToTurnComplete.record({ ...turnExtras, duration });
    if (turnResult.accumulatedTimeToFirstChunk !== null) {
      Glean.smartWindow.accumulatedTimeToFirstChunk.record({
        ...turnExtras,
        duration: Math.round(turnResult.accumulatedTimeToFirstChunk),
      });
    }
    replyTextGap?.then(maxTextUpdateGap => {
      if (maxTextUpdateGap !== null) {
        Glean.smartWindow.largestReplyTextUpdateGap.record({
          ...turnExtras,
          duration: Math.round(maxTextUpdateGap),
        });
      }
    });
  },

  /**
   * @param {object} detail - A finished turn or a failed attempt to start a retry.
   */
  recordModelResponse(detail) {
    const { mode, conversationId, duration, response } = detail;
    Glean.smartWindow.modelResponse.record({
      auth_provider: lazy.AuthProvider.currentProviderName ?? undefined,
      chat_id: conversationId,
      duration,
      error: response.error?.name ?? "",
      error_code: response.error?.code,
      http_status: response.error?.httpStatus ?? 0,
      intent: "chat",
      is_retry: detail.isRetry,
      latency: detail.latency,
      location: mode === "fullpage" ? "home" : mode,
      memories: response.memories,
      message_seq: response.messageSeq,
      model: detail.modelName,
      request_id: response.requestId,
      tokens: response.tokens,
    });
  },

  /**
   * @param {CustomEvent} event - A reply acknowledged by the chat content.
   */
  onAssistantMessageRendered({ currentTarget, detail }) {
    if (detail.followupCount) {
      this.recordQuickPromptDisplayed(currentTarget, detail.followupCount);
    }
    if (detail.memoriesApplied) {
      Glean.smartWindow.memoryApplied.record({
        location: currentTarget.mode,
        chat_id: detail.conversationId,
        message_seq: currentTarget.conversationMessageCount,
      });
    }
  },

  /**
   * @param {AIWindow} aiWindow - The page displaying the prompts.
   * @param {number} prompts - Number of visible starters or follow-ups.
   * @param {number} [resumePrompts] - Number of visible resume pills.
   */
  recordQuickPromptDisplayed(aiWindow, prompts, resumePrompts = 0) {
    Glean.smartWindow.quickPromptDisplayed.record({
      location: aiWindow.mode,
      chat_id: aiWindow.conversationId,
      message_seq: aiWindow.conversationMessageCount,
      prompts,
      resume_prompts: resumePrompts,
    });
  },

  updateMemoriesFromConversationMetric() {
    const memoriesFromConversation = lazy.memoriesFromConversation;
    Glean.smartWindow.memoriesOptin.generate_from_conversation.set(
      memoriesFromConversation
    );
  },

  updateMemoriesFromHistoryMetric() {
    const memoriesFromHistory = lazy.memoriesFromHistory;
    Glean.smartWindow.memoriesOptin.generate_from_history.set(
      memoriesFromHistory
    );
  },

  updateSetDefaultOptinMetric() {
    Glean.smartWindow.setDefaultOptin.set(lazy.isDefaultWindow);
  },

  updateEnabledMetric() {
    Glean.smartWindow.enabled.set(lazy.smartWindowEnabled);
  },

  updateSidebarOpenByDefaultMetric() {
    Glean.smartWindow.sidebarOpenByDefault.set(lazy.sidebarOpenByDefault);
  },

  recordSidebarOpenByDefaultChange() {
    this.updateSidebarOpenByDefaultMetric();
    Glean.smartWindow.sidebarOpenByDefaultChange.record({
      enabled: lazy.sidebarOpenByDefault,
    });
  },

  async updateModelMetric() {
    const modelInfo = await lazy.getModelForChoice(lazy.modelChoice);
    Glean.smartWindow.model.set(modelInfo?.model ?? "unset");
  },

  /**
   * Records a Smart Window client-side runtime/render failure to telemetry.
   *
   * Forgiving by design: anything thrown can flow through here, including
   * plain strings and DOMExceptions from a different realm, so callers do not
   * need to pre-normalize.
   *
   * @param {unknown} error
   *   The thrown value. Error name and source location are pulled from it.
   * @param {object} [opts]
   * @param {string} opts.source
   *   A member of CLIENT_ERROR_SOURCES.
   * @param {string} [opts.messageKey]
   *   Message key the caller has already settled on, for failures whose
   *   meaning is only known where they were caught.
   * @param {object} [opts.context]
   *   Optional correlation extras already resolved on the caller side
   *   (location, chat_id, message_seq, model). Useful when the caller has
   *   them in hand and we don't want this module to reach across processes
   *   to find the active conversation.
   */
  recordClientError(error, { source, messageKey, context } = {}) {
    this.recordClientErrorDetail(
      { source, messageKey, ...extractClientErrorFields(error) },
      context
    );
  },

  /**
   * Records a failure whose fields have already been extracted. This is the
   * shape AIChatContentParent relays from the chat content document, where the
   * thrown object itself cannot cross the process boundary.
   *
   * @param {object} detail
   *   As built by ClientErrorTelemetry.serializeClientErrorDetail():
   *   {component, filename, lineno, message, messageKey, name, source}.
   * @param {object} [context]
   *   Correlation extras, as for recordClientError().
   */
  recordClientErrorDetail(detail, context = {}) {
    // A relayed detail comes from another process, so treat its fields as
    // input rather than assuming the shape survived intact.
    // Only what can be an element's name, since a content process can send it.
    const component =
      asString(detail?.component)
        .match(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/)?.[0]
        .slice(0, 60) ?? "";
    const filename = asString(detail?.filename);
    const lineno = Number.isFinite(detail?.lineno) ? detail.lineno : 0;
    const name = asString(detail?.name);

    let source = detail?.source;
    if (!CLIENT_ERROR_SOURCES.has(source)) {
      console.warn(
        `SmartWindowTelemetry: unknown client_error source ${JSON.stringify(source)}, bucketing as "uncaught"`
      );
      source = "uncaught";
    }

    const message = normalizeClientErrorMessage({
      source,
      messageKey: detail?.messageKey,
      message: detail?.message,
    });

    const dedupKey = `${source}|${component}|${name}|${message}`;
    const count = (clientErrorEmitCounts.get(dedupKey) ?? 0) + 1;
    clientErrorEmitCounts.set(dedupKey, count);
    if (count > lazy.clientErrorCap) {
      return;
    }

    Glean.smartWindow.clientError.record({
      chat_id: context.chat_id ?? "",
      component,
      filename,
      lineno,
      location: context.location ?? "",
      message,
      message_seq: context.message_seq ?? 0,
      model: context.model ?? "",
      name,
      source,
    });
  },

  async recordUriLoad() {
    const now = Date.now();

    // Throttle to once per hour to capture activity at event time rather than
    // relying on daily metric submission, while avoiding duplicate events.
    if (now - this.lastUriLoadTimestamp < ONE_HOUR_MS) {
      return false;
    }

    this.lastUriLoadTimestamp = now;

    const modelInfo = await lazy.getModelForChoice(lazy.modelChoice);
    Glean.smartWindow.uriLoad.record({
      model: modelInfo?.model ?? "unset",
    });

    return true;
  },
};
