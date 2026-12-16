/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { MAX_MEMORY_SUMMARY_LENGTH } from "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs";
import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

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
  async run(
    { memorySummary, containsPersonallyIdentifiableInfo },
    { conversation }
  ) {
    // Until UI confirmation is implemented, we will not allow saving memories when untrusted
    //  input is present in the conversation. This is to mitigate writes of attacker-influenced content
    // into durable storage that is later re-injected into the user's future conversations as trusted context.
    if (conversation.securityProperties.untrustedInput) {
      return {
        result:
          "Memory cannot be saved when untrusted content is present in the " +
          "conversation.",
      };
    }
    if (containsPersonallyIdentifiableInfo) {
      return {
        result:
          "Error: Failed to save memory: Memory contains personally " +
          "identifiable information.",
      };
    }
    const saved = await lazy.MemoriesManager.saveRequestedMemory(memorySummary);
    if (!saved.ok) {
      return { result: `Error: Failed to save memory: ${saved.reason}` };
    }

    lazy.MemoriesManager.enrichExistingMemory(
      saved.memory.id,
      memorySummary
    ).catch(e => lazy.console.error("[Tool] addMemory classify failed", e));

    lazy.console.log("[Tool] addMemory", saved.memory, "Action:", saved.action);
    return {
      result: `Memory ${saved.action}: "${saved.memory.memory_summary}"`,
    };
  }
}

export const AddMemoryTool = new AddMemoryToolImpl();
