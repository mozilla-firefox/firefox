/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { ChatConversation } from "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
 */
import { MAX_MEMORY_SUMMARY_LENGTH } from "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs";
import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

export const MEMORY_CARD_TYPE = "ai-memory-card";

const lazy = XPCOMUtils.declareLazy({
  MESSAGE_ROLE:
    "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs",
  CONVERSATION_USER_REQUEST:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  MemoryStore:
    "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs",
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  SensitiveInfoDetector:
    "moz-src:///browser/components/aiwindow/models/memories/SensitiveInfoDetector.sys.mjs",
  sensitiveInfoDetector: () => new lazy.SensitiveInfoDetector(),
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

/**
 * @typedef {object} AddMemoryResult
 * @property {string|object} toolResult - Returned to the model.
 * @property {object|null} uiData - Card payload for a saved memory or confirmation.
 */

/**
 * Saves a memory the user explicitly asked to be remembered.
 *
 * @param {object} params - Parameters supplied by the memory tool.
 * @param {string} params.memorySummary - Proposed summary.
 * @param {boolean} params.containsPersonallyIdentifiableInfo - Model-inferred PII flag.
 * @param {ChatConversation} conversation
 * @returns {Promise<AddMemoryResult>}
 */
export async function addMemory(
  { memorySummary, containsPersonallyIdentifiableInfo },
  conversation
) {
  const { id: conversationId, messages } = conversation;
  const userMessage = messages.findLast(
    entry => entry.role === lazy.MESSAGE_ROLE.USER
  );
  const { summary, reason } = containsPersonallyIdentifiableInfo
    ? { reason: "sensitive" }
    : checkAndTrimSummary(memorySummary, userMessage?.content?.body ?? "");
  if (reason) {
    const message =
      reason === "empty"
        ? "Memory summary is empty."
        : "Memory contains personally identifiable information.";
    return failedSave(`Error: Failed to save memory: ${message}`);
  }

  if (conversation.securityProperties.untrustedInput) {
    return {
      toolResult: {
        description:
          "Saving this memory requires user confirmation because the conversation contains untrusted content.",
        pending: true,
      },
      uiData: {
        uiType: MEMORY_CARD_TYPE,
        properties: { summary, state: "pending" },
      },
    };
  }

  return saveMemory(summary, conversationId);
}

/**
 * Persists a validated summary after the tool's policy check or user approval.
 *
 * @param {string} summary - Validated memory summary from the parent.
 * @param {string} conversationId - Source conversation.
 * @returns {Promise<AddMemoryResult>}
 */
export async function saveMemory(summary, conversationId) {
  const memory = await lazy.MemoryStore.addMemory({
    memory_summary: summary,
    reasoning: "User requested.",
    source_ids: {
      history_source_ids: [],
      conversation_source_ids: conversationId ? [conversationId] : [],
    },
    sources: [lazy.CONVERSATION_USER_REQUEST],
  });
  if (memory.is_deleted !== false) {
    return failedSave("Error: Failed to save memory: Memory unavailable.");
  }

  enrichMemory(memory.id, memory.memory_summary);

  lazy.console.log("[Tool] addMemory", memory);
  // Echoes the summary the user just provided, not stored content retrieved
  // from the store, so this stays non-private.
  return {
    toolResult: `Memory saved: "${memory.memory_summary}"`,
    uiData: {
      uiType: MEMORY_CARD_TYPE,
      properties: {
        memoryId: memory.id,
        summary: memory.memory_summary,
        state: "saved",
      },
    },
  };
}

/**
 * @param {string} toolResult - Error to return to the model.
 * @returns {AddMemoryResult}
 */
function failedSave(toolResult) {
  return {
    toolResult,
    uiData: null,
  };
}

/**
 * @param {*} memorySummary - Proposed summary.
 * @param {string} [message] - User message that requested the save.
 * @returns {{summary: string} | {reason: "empty" | "sensitive"}}
 */
function checkAndTrimSummary(memorySummary, message = "") {
  if (typeof memorySummary !== "string" || !memorySummary.trim()) {
    return { reason: "empty" };
  }

  // Bound stored summaries independently of the tool schema.
  const summary = memorySummary.trim().slice(0, MAX_MEMORY_SUMMARY_LENGTH);
  const detector = lazy.sensitiveInfoDetector;
  if (
    detector.containsSensitiveInfo(summary) ||
    detector.containsSensitiveInfo(message)
  ) {
    return { reason: "sensitive" };
  }
  return { summary };
}

/**
 * @param {string} id - ID of the saved record.
 * @param {string} summary - Summary to classify.
 */
function enrichMemory(id, summary) {
  lazy.MemoriesManager.enrichExistingMemory(id, summary).catch(e =>
    lazy.console.error("[Tool] addMemory classify failed", e)
  );
}

/**
 * @param {string} id - ID of the saved record.
 * @param {*} memorySummary - Proposed summary from the card.
 * @returns {Promise<{summary: string} | {reason: string}>}
 */
export async function editMemory(id, memorySummary) {
  const checked = checkAndTrimSummary(memorySummary);
  if (checked.reason) {
    return checked;
  }

  const memory = await lazy.MemoryStore.updateMemory(id, {
    memory_summary: checked.summary,
  });
  if (!memory) {
    return { reason: "Memory unavailable" };
  }
  enrichMemory(id, checked.summary);
  return { summary: memory.memory_summary };
}

/**
 * @param {string} id - ID of the saved record.
 * @returns {Promise<boolean>} Whether the record was removed.
 */
export async function undoSavedMemory(id) {
  return lazy.MemoryStore.hardDeleteMemory(id);
}

const NAME = "add_memory";

/**
 * Saves a memory the user explicitly asked to be remembered.
 */
class AddMemoryToolImpl extends Tool {
  name = NAME;

  description =
    "Save a memory when the user explicitly asks to be remembered something " +
    '(e.g. "remember that I prefer Walmart for shopping"). Transform the ' +
    "request into a concise third-person summary of the preference or fact " +
    '(e.g. "Prefers Walmart for shopping"). Do NOT save personally ' +
    "identifiable or financial information such as names, addresses, phone " +
    "numbers, emails, SSNs, account or card numbers.";

  parameters = {
    type: "object",
    properties: {
      memorySummary: {
        type: "string",
        description:
          "A concise summary of what to remember, transformed from the " +
          `user's request, at most ${MAX_MEMORY_SUMMARY_LENGTH} characters.`,
      },
      containsPersonallyIdentifiableInfo: {
        type: "boolean",
        description:
          "True if the request contains personally identifiable or financial " +
          "information (names, addresses, phone numbers, emails, SSNs, " +
          "account or card numbers, etc.).",
      },
    },
    required: ["memorySummary", "containsPersonallyIdentifiableInfo"],
  };

  /**
   * If the model-inferred containsPersonallyIdentifiableInfo flag is true, the
   * memory is not saved and an error message is returned.
   *
   * @param {object} params
   * @param {string} params.memorySummary
   * @param {boolean} params.containsPersonallyIdentifiableInfo
   * @param {ToolInvocation} invocation
   * @returns {Promise<{ result: string }>}
   */
  async run(params, { conversation }) {
    const { toolResult, uiData } = await addMemory(params, conversation);
    // Until the memory card can ask the user to confirm, a save that needs
    // confirmation is refused.
    if (uiData?.properties.state === "pending") {
      return {
        result:
          "Memory cannot be saved when untrusted content is present in the " +
          "conversation.",
      };
    }
    return { result: toolResult };
  }
}

export const AddMemoryTool = new AddMemoryToolImpl();
