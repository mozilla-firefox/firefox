/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  MESSAGE_ROLE:
    "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

const NAME = "get_user_memories";

/**
 * Returns the summaries of all the memories saved about the user.
 */
class GetUserMemoriesToolImpl extends Tool {
  name = NAME;

  description =
    "Retrieves all memories saved about the user to answer questions like " +
    '"What do you know about me?", "What memories have you saved?", "What do ' +
    'you remember about me?", etc. Respond to the user that these are ' +
    "memories.";

  parameters = {
    type: "object",
    properties: {},
  };

  /**
   * Refused when the user disabled memories in their last message.
   *
   * @param {object} _params
   * @param {ToolInvocation} invocation
   * @returns {?ToolOutcome}
   */
  refusal(_params, { conversation }) {
    const lastUserMessage = conversation.messages.findLast(
      m => m.role === lazy.MESSAGE_ROLE.USER
    );
    if (lastUserMessage?.memoriesEnabled === false) {
      return {
        result:
          "ERROR: get_user_memories tool call error: inform the user that " +
          "they have disabled memories, so they cannot be retrieved.",
        refused: "memories_disabled",
      };
    }
    return null;
  }

  /**
   * @param {object} _params
   * @param {ToolInvocation} invocation
   * @returns {Promise<ToolOutcome>}
   */
  async run(_params, { conversation }) {
    // No security check, always allowed because it makes no external requests.
    const memories = await lazy.MemoriesManager.getAllMemories();

    const result = memories.map(memory => memory.memory_summary);
    // Memory summaries are private user data. They are truncated to 100
    // characters, so they are not considered untrusted input.
    conversation.securityProperties.setPrivateData();
    lazy.console.log("[Tool] getUserMemories", result);
    return { result };
  }

  actionLog = {
    label: { l10nId: "action-log-checked-memories" },
    pendingLabel: { l10nId: "action-log-checking-memories" },
  };
}

export const GetUserMemoriesTool = new GetUserMemoriesToolImpl();
