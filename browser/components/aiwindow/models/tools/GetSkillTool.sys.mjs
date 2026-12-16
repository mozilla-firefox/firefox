/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  getSkillPrompt:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
});

const NAME = "get_skill";

/**
 * Returns the instructions of a skill, looked up by name.
 */
class GetSkillToolImpl extends Tool {
  name = NAME;

  description =
    "Look up a focused instruction set ('skill') by name. Use when the " +
    "user's request maps to a known specialty. The available skill names are " +
    "listed in the system prompt.";

  parameters = {
    type: "object",
    properties: {
      name: {
        type: "string",
        description: "The name of the skill to retrieve.",
      },
    },
    required: ["name"],
  };

  /**
   * @param {object} params
   * @param {string} [params.name]
   * @param {ToolInvocation} invocation
   * @returns {Promise<{ result: string | { error: string } }>}
   */
  async run({ name }, { conversation }) {
    // No securityProperties / trust flags: skill prompts are Remote Settings
    // content and carry the same trust level as the system prompt itself.
    return {
      result: await lazy.getSkillPrompt(name, conversation.engine?.model),
    };
  }
}

export const GetSkillTool = new GetSkillToolImpl();
