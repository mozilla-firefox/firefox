/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthProvider } from "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs";
import {
  toolsConfig,
  RunSearch,
  RUN_SEARCH,
} from "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs";
import { beginSearchTheWebRequest } from "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs";

import {
  ToolBroker,
  TOOL_CONTEXT,
} from "moz-src:///browser/components/aiwindow/models/tools/ToolBroker.sys.mjs";

import { expandUrlTokensInToolParams } from "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs";
import { runLLMaJTelemetry } from "moz-src:///browser/components/aiwindow/models/TelemetryUtils.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * Execute a specific tool and return the result
 * Exported for testing purposes
 *
 * @param {string} toolName - The name of the tool to execute
 * @param {object} toolParams - The parameters to pass to the tool
 * @param {string} toolCallId - The ID of the tool call
 * @param {ChatConversation} conversation - The conversation context
 * @param {BrowsingContext} browsingContext - The browsing context (can be null for some tools)
 * @param {string} mode - The mode of operation (e.g., "fullpage", "sidebar", "urlbar")
 * @param {AbortSignal} [signal] - Stops a search handoff before it navigates.
 * @returns {Promise<object>} The result of the tool execution, or
 *   `{ toolResult, cardShown }` for manage_tabs
 * @private
 */
export async function executeToolByName(
  toolName,
  toolParams,
  toolCallId,
  conversation,
  browsingContext,
  mode,
  signal
) {
  let result;
  switch (toolName) {
    case RUN_SEARCH: {
      // Looked up before the search starts so a handoff never begins without
      // an engine, and reused for telemetry so nothing is looked up after the
      // navigation. Stopping during the lookup cancels the handoff before the
      // tab is touched.
      const engine = await lazy.SearchService.getDefault();
      signal?.throwIfAborted();
      if (!engine) {
        throw new Error("No default search engine to hand off to");
      }
      result = await RunSearch.runSearch(
        toolParams,
        browsingContext,
        conversation,
        engine,
        signal
      );
      Glean.smartWindow.searchHandoff.record({
        location: mode,
        chat_id: conversation.id,
        message_seq: conversation.messageCount,
        provider: engine.name ?? "unknown",
        model: conversation.engine?.model,
        reason: "model_request",
      });
      break;
    }
    default: {
      const err = new Error(`No such tool: ${toolName}`);
      err.clientReason = "unknownTool";
      throw err;
    }
  }
  return result;
}

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

/**
 * @import { ChatConversation } from "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
 */

/**
 * Represents a tool call request from the language model.
 *
 * @typedef {object} ToolCall
 * @property {string} id - e.g. "call_91e28da3a0f4469586aaa01c"
 * @property {"function"} type - Here just "function"
 * @property {{name: string, arguments: unknown }} function - The name and stringified
 *   arguments for the function, e.g. { name: "get_user_memories", arguments: "{}" }
 */

/**
 * Records the smart_window.tool_call Glean event for any tool invocation
 * issued by the assistant. The prompt_version extra captures the Remote
 * Settings prompt configuration version loaded for the chat feature so
 * tool-call behavior can be correlated with prompt revisions during
 * debugging.
 *
 * @param {object} options
 * @param {string} options.toolName
 * @param {"fullpage" | "sidebar" | "urlbar"} options.mode
 * @param {ChatConversation} options.conversation
 * @param {string} options.error - Canonical error code, or "" on success
 */
function recordToolCallEvent({ toolName, mode, conversation, error }) {
  Glean.smartWindow.toolCall.record({
    location: mode,
    chat_id: conversation.id,
    message_seq: conversation.messageCount,
    tool_name: toolName,
    model: conversation.engine?.model,
    prompt_version: conversation.systemPromptVersion,
    error,
  });
}

/**
 * Work performed by a successfully completed chat turn.
 *
 * @typedef {object} ChatTurnResult
 * @property {number | null} outputTokens - Backend completion tokens across chat
 *   model responses, excluding direct tool answer streams, or null if any chat
 *   model response omitted usage.
 * @property {number} toolCallCount - Model-requested tool executions attempted,
 *   including execution failures but excluding calls rejected before execution.
 * @property {number | null} accumulatedTimeToFirstChunk - Sum of request times
 *   to first output chunk across chat model calls, or null if any are missing.
 * @property {number} modelRequestCount - Number of chat model requests in the turn.
 */

/**
 * Chat
 */
export const Chat = {};

/**
 * Log chat stream traffic.
 * Automatically formats the output and is controlled by the logLevel pref.
 * Data is wrapped in an array to keep the console output flat and clickable.
 *
 * @param {number} turn
 * @param {string} action
 * @param {object | Array} [data]
 * @param {string} [extraText]
 */
/**
 * Attach a default clientReason to a streaming error if it doesn't already
 * carry classification info we recognize downstream.
 *
 * @param {unknown} err
 */
function classifyStreamingError(err) {
  if (!err || (typeof err !== "object" && typeof err !== "function")) {
    return;
  }
  const hasClassification =
    err.clientReason ||
    "status" in err ||
    err.error ||
    err.metadata?.errorMessage;
  if (!hasClassification) {
    err.clientReason = Services.io.offline ? "offline" : "connectionFailure";
  }
}

function logConversationStream(turn, action, data = null, extraText = "") {
  try {
    let prefix = `[Chat][Turn ${turn}][${action.padEnd(10)}]`;

    if (extraText) {
      prefix += ` ${extraText}`;
    }

    if (data) {
      lazy.console.debug(prefix, [data]);
    } else {
      lazy.console.debug(prefix);
    }
  } catch (err) {
    // Failsafe: If logging ever breaks, print a raw error but DO NOT crash the stream
    lazy.console.error("[Chat] Debug logger failed to format:", err, {
      turn,
      action,
    });
  }
}

Object.assign(Chat, {
  lastUsage: null,

  /* eslint-disable complexity -- TODO Bug 2075083 - complexity 58/54 over limit */
  /**
   * Stream assistant output with tool-call support.
   * Yields assistant text chunks as they arrive. If the model issues tool calls,
   * we execute them locally, append results to the conversation, and continue
   * streaming the model's follow-up answer. Repeats until no more tool calls.
   *
   * @param {object} options
   * @param {ChatConversation} options.conversation
   * @param {BrowsingContext} options.browsingContext - Omitted for tests only.
   * @param {"fullpage" | "sidebar" | "urlbar"} options.mode - See the MODE in ai-window.mjs
   * @param {AbortSignal} [options.signal]
   * @param {symbol} [options.turnAttemptId] - Identifies the turn attempt when measuring reply text gaps.
   * @param {Promise<string|null>} [options.tokenPromise] - A token
   *   fetch the caller already started, so a cold or expired token resolves
   *   alongside prompt construction rather than after it. Omit to fetch here.
   * @returns {Promise<ChatTurnResult | null>} Completed-turn work counts, or null
   *   if the turn was stopped early or handed off to another surface.
   */
  async fetchWithHistory({
    conversation,
    browsingContext,
    mode,
    signal,
    turnAttemptId,
    tokenPromise,
  }) {
    if (!browsingContext && !Cu.isInAutomation) {
      const err = new Error(
        "The browsingContext must exist for fetchWithHistory unless we're in automation."
      );
      err.clientReason = "missingBrowsingContext";
      throw err;
    }
    const token = await (tokenPromise ?? AuthProvider.getToken());
    if (!token) {
      console.error("fetchWithHistory Account Token null or undefined");
      const tokenError = new Error("Token unavailable");
      tokenError.clientReason = "fxaTokenUnavailable";
      throw tokenError;
    }

    const currentTurn = conversation.currentTurnIndex();

    let fullResponseText = "";
    /** @type {ChatTurnResult} */
    const turnResult = {
      outputTokens: 0,
      toolCallCount: 0,
      accumulatedTimeToFirstChunk: 0,
      modelRequestCount: 0,
    };

    // search_the_web may reach the search provider a limited number of times
    // per response. Once a call is refused for that, the model must answer, so
    // later requests offer it no tool calls.
    beginSearchTheWebRequest(conversation);
    let mustAnswer = false;

    const streamModelResponse = tools => {
      const snapshot = conversation.compactChatCompletions();

      const stream = conversation.runWithGenerator({
        streamOptions: { enabled: true },
        token,
        chatId: conversation.id,
        tools: [...toolsConfig, ...tools.map(tool => tool.definition)],
        args: snapshot,
        inferenceParams: { tool_choice: mustAnswer ? "none" : "auto" },
        signal,
      });

      // Logged after runWithGenerator, which is what commits the flags, so the
      // ones printed are the ones this request is actually governed by. The
      // generator body does not run until it is iterated, so nothing has been
      // sent yet.
      lazy.console.log(
        `Request (${conversation.securityProperties.getLogText()})`,
        snapshot.at(-1)
      );

      // Debug logging: Record only the latest message being sent to the model
      logConversationStream(currentTurn, "CHAT SEND", snapshot.at(-1));

      return stream;
    };

    while (true) {
      // The broker tools offered in this request, and the only ones its tool
      // calls can run.
      const tools = ToolBroker.getTools(conversation.task, TOOL_CONTEXT.CHAT);
      /** @type {ToolCall[] | null} */
      let pendingToolCalls = null;

      ChromeUtils.addProfilerMarker(
        "SmartWindow",
        {},
        "chat-server-request-start"
      );
      const requestStartTime = ChromeUtils.now();

      try {
        this.lastUsage = null;
        const response = await conversation.receiveResponse(
          streamModelResponse(tools),
          { signal, turnAttemptId, requestStartTime }
        );

        fullResponseText = response.fullResponseText;
        pendingToolCalls = response.pendingToolCalls;
        turnResult.modelRequestCount++;
        turnResult.outputTokens =
          turnResult.outputTokens !== null &&
          response.usage?.completion_tokens != null
            ? turnResult.outputTokens + response.usage.completion_tokens
            : null;
        turnResult.accumulatedTimeToFirstChunk =
          turnResult.accumulatedTimeToFirstChunk !== null &&
          response.timeToFirstOutputChunk != null
            ? turnResult.accumulatedTimeToFirstChunk +
              response.timeToFirstOutputChunk
            : null;

        // Debug logging: Record the raw text and requested tool calls from the model
        logConversationStream(currentTurn, "CHAT RECV", {
          text: fullResponseText,
          toolCalls: pendingToolCalls,
        });

        if (response.usage) {
          this.lastUsage = response.usage;
        }
      } catch (err) {
        console.error("fetchWithHistory streaming error:", err);
        classifyStreamingError(err);
        throw err;
      } finally {
        ChromeUtils.addProfilerMarker(
          "SmartWindow",
          { startTime: requestStartTime },
          "ServerE2E"
        );
      }

      // The model was offered no tools after the search limit. Tool calls it
      // makes anyway are dropped, so nothing more runs and the turn ends with
      // what it wrote.
      if (mustAnswer && pendingToolCalls?.length) {
        lazy.console.warn(
          "Dropping tool calls made after the model was asked to answer"
        );
        pendingToolCalls = null;
      }

      // It must still write something. Rather than end on an empty reply, fail
      // the turn so the user gets the error with a retry.
      if (mustAnswer && !signal?.aborted && !fullResponseText?.trim()) {
        const error = new Error(
          "The model did not answer after the search limit"
        );
        error.clientReason = "noAnswerAfterSearchLimit";
        throw error;
      }

      if (!pendingToolCalls || pendingToolCalls.length === 0) {
        ChromeUtils.addProfilerMarker("SmartWindow", {}, "chat-no-tool-calls");
        // Debug logging: Mark the end of the streaming loop for this turn
        logConversationStream(currentTurn, "STREAM END");
        if (!conversation.engine?.isCustomEndpoint) {
          // We only run telemetry on our own endpoints
          runLLMaJTelemetry(conversation);
        }

        return signal?.aborted ? null : turnResult;
      }

      if (signal?.aborted) {
        logConversationStream(currentTurn, "STREAM END", null, "aborted");

        return null;
      }

      // Ensure all serialized tool calls have arguments and expand URL tokens.
      const toolCalls = structuredClone(pendingToolCalls);
      for (const toolCall of toolCalls) {
        if (!toolCall.function.arguments) {
          toolCall.function.arguments = "{}";
        }
        expandUrlTokensInToolParams(toolCall.function, conversation.tokenToUrl);
      }

      conversation.addAssistantMessage("function", {
        tool_calls: toolCalls,
      });

      const toolMessages = new Map(
        pendingToolCalls.map(toolCall => [
          toolCall.id,
          conversation.addToolCallMessage({
            tool_call_id: toolCall.id,
            body: { pending: true },
          }),
        ])
      );
      const unresolvedToolCalls = new Set(pendingToolCalls);
      let activeToolCall = null;
      let isSearchHandoff = false;

      lazy.AIWindow.chatStore?.updateConversation(conversation).catch(() => {});

      ChromeUtils.addProfilerMarker(
        "SmartWindow",
        {},
        `chat-tools-detected(${pendingToolCalls.length})`
      );

      const resolveToolCall = (toolCall, content) => {
        if (!unresolvedToolCalls.delete(toolCall)) {
          return false;
        }
        conversation.updateToolCallMessage(
          toolMessages.get(toolCall.id),
          content
        );
        if (!unresolvedToolCalls.size) {
          signal?.removeEventListener("abort", abortToolCalls);
        }
        return true;
      };

      // Resolve skipped calls in place so they stay with their original batch.
      const resolveToolCalls = (calls, body, error) => {
        for (const remaining of calls) {
          const content = {
            tool_call_id: remaining.id,
            body: { error: body },
          };
          const { name, args } = toolMessages.get(remaining.id).content;
          if (name) {
            content.name = name;
            content.args = args;
          }
          if (!resolveToolCall(remaining, content)) {
            continue;
          }
          recordToolCallEvent({
            toolName: remaining.function?.name || "",
            mode,
            conversation,
            error,
          });
        }
      };

      const abortToolCalls = () => {
        if (isSearchHandoff) {
          return;
        }
        resolveToolCalls(
          [...unresolvedToolCalls].filter(tc => tc !== activeToolCall),
          "Tool call skipped because the response was stopped.",
          "aborted"
        );
        lazy.AIWindow.chatStore
          ?.updateConversation(conversation)
          .catch(() => {});
      };
      signal?.addEventListener("abort", abortToolCalls, { once: true });

      for (const toolCall of pendingToolCalls) {
        if (signal?.aborted) {
          abortToolCalls();
          logConversationStream(currentTurn, "STREAM END", null, "aborted");

          return null;
        }

        activeToolCall = null;
        isSearchHandoff = false;

        const { id, function: functionSpec } = toolCall;
        const toolName = functionSpec?.name || "";
        let toolParams = {};

        ChromeUtils.addProfilerMarker(
          "SmartWindow",
          {},
          `chat-run-tool-start(${toolName})`
        );
        const toolStart = ChromeUtils.now();

        try {
          toolParams = functionSpec?.arguments
            ? JSON.parse(functionSpec.arguments)
            : {};

          expandUrlTokensInToolParams(toolParams, conversation.tokenToUrl);
        } catch (e) {
          ChromeUtils.addProfilerMarker(
            "SmartWindow",
            {},
            `chat-run-tool-error(${toolName}:argument-parse)`
          );
          const content = {
            tool_call_id: id,
            body: { error: "Invalid JSON arguments" },
          };
          resolveToolCall(toolCall, content);
          recordToolCallEvent({
            toolName,
            mode,
            conversation,
            error: "invalid_arguments",
          });
          continue;
        }

        // Capture the embedder element before running tools, as navigation during
        // a tool call such as search handoff can replace the browsing context.
        const originalEmbedderElement = browsingContext?.embedderElement;

        // Dispatch the required arguments to different tool calls. Wrap this in a
        // try/catch so the conversation can be updated for failed calls.
        let result;
        let brokerEndsTurn = false;
        let refused = false;
        let toolCallError = "";
        const brokerTool = tools.find(tool => tool.name === toolName);

        // Emit the tool message up front with a `pending`-marked placeholder
        // body so the action log renders its pending row while the slow work
        // runs; the real result is reconciled into the same row below.
        // Show the action log's pending row when the slow tool starts.
        const toolUIArgs = brokerTool?.getUIArgs(toolParams);
        const showsPendingRow = !!brokerTool?.actionLog;
        activeToolCall = toolCall;
        const pendingToolMessage = toolMessages.get(id);
        if (showsPendingRow) {
          conversation.updateToolCallMessage(pendingToolMessage, {
            tool_call_id: id,
            body: { pending: true },
            name: toolName,
            args: toolUIArgs,
          });
        }

        try {
          if (brokerTool) {
            let outcome = await brokerTool.execute(toolParams, {
              task: conversation.task,
              conversation,
              browsingContext,
              mode,
              signal,
              toolCallId: id,
            });
            if (outcome.handoff) {
              isSearchHandoff = true;
              outcome = await outcome.handoff();
            }
            if (outcome.ui) {
              conversation.addUIToolToCurrentMessage(id, outcome.ui);
            }
            result = outcome.result;
            refused = !!outcome.refused;
            toolCallError = outcome.refused ?? outcome.error ?? "";
            brokerEndsTurn = !!outcome.endsTurn;
            if (outcome.mustAnswer) {
              mustAnswer = true;
            }
          } else {
            result = await executeToolByName(
              toolName,
              toolParams,
              id,
              conversation,
              browsingContext,
              mode,
              signal
            );
          }

          // Debug logging: Record the data returned by the tool before feeding it to the model
          logConversationStream(
            currentTurn,
            "TOOL EXEC",
            { arguments: toolParams, result },
            toolName
          );

          ChromeUtils.addProfilerMarker(
            "SmartWindow",
            { startTime: toolStart },
            `chat-run-tool-complete(${toolName})`
          );

          const content = {
            tool_call_id: id,
            body: result,
            name: toolName,
            args: toolUIArgs,
          };
          resolveToolCall(toolCall, content);
        } catch (error) {
          isSearchHandoff = false;
          console.error(error);
          toolCallError = "execution_failed";
          result = { error: `Tool execution failed: ${String(error)}` };
          ChromeUtils.addProfilerMarker(
            "SmartWindow",
            { startTime: toolStart },
            `chat-run-tool-error(${toolName})`
          );
          // Only carry `name` (which drives the action-log card) when we
          // already showed a pending row, so it resolves. Otherwise a failed
          // call renders nothing, as before.
          const content = { tool_call_id: id, body: result, args: toolUIArgs };
          if (pendingToolMessage.content.name) {
            content.name = toolName;
          }
          resolveToolCall(toolCall, content);
        }

        if (!refused) {
          turnResult.toolCallCount++;
        }

        recordToolCallEvent({
          toolName,
          mode,
          conversation,
          error: toolCallError,
        });

        if (signal?.aborted && !isSearchHandoff) {
          abortToolCalls();
          logConversationStream(currentTurn, "STREAM END", null, "aborted");

          return null;
        }

        const endsTurn = brokerEndsTurn || isSearchHandoff;
        if (endsTurn) {
          resolveToolCalls(
            [...unresolvedToolCalls],
            "Tool call skipped because another tool ended the turn.",
            "skipped"
          );
        }

        lazy.AIWindow.chatStore
          ?.updateConversation(conversation)
          .catch(() => {});

        // A handoff ends the turn whether or not the tool also set endsTurn.
        if (isSearchHandoff) {
          const win = originalEmbedderElement?.documentGlobal;
          if (!win || win.closed) {
            console.error(
              "search_the_web: Associated window not available or closed, aborting search handoff"
            );

            return null;
          }

          lazy.AIWindow.openSidebarAndContinue(win, conversation);

          return null;
        }

        // These successful tools finish their turns in the UI.
        if (brokerEndsTurn) {
          // These tool calls need to return early so any staged
          // security flags that have accumulated up to this point
          // need to be committed before returning since the commit
          // at the end of the loop will not be reached.
          conversation.securityProperties.commit();

          return signal?.aborted ? null : turnResult;
        }
      }
      if (signal?.aborted) {
        logConversationStream(currentTurn, "STREAM END", null, "aborted");

        return null;
      }
    }
  },
});
