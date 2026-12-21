/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  JsonSchema: "resource://gre/modules/JsonSchema.sys.mjs",
});

/**
 * What a tool call runs with.
 *
 * @typedef {object} ToolInvocation
 * @property {AITask} task - The task the tool was exposed to.
 * @property {ChatConversation} conversation - The conversation the call
 *   belongs to.
 * @property {?BrowsingContext} browsingContext - The chat's browsing context.
 * @property {"fullpage" | "sidebar" | "urlbar"} mode - The surface the chat
 *   runs on.
 * @property {?AbortSignal} signal - Aborted when the response is stopped.
 * @property {string} toolCallId - The id the model gave the call.
 */

/**
 * The result of a tool call.
 *
 * @typedef {object} ToolOutcome
 * @property {any} [result] - The body returned to the model.
 * @property {string} [refused] - Telemetry error code when the tool did not
 *   run, e.g. because a limit was reached. A refused call is not counted as an
 *   executed tool call.
 * @property {string} [error] - Telemetry error code when the tool ran and
 *   failed without throwing.
 * @property {object} [ui] - ToolUI data attached to the tool call.
 * @property {boolean} [endsTurn] - The ToolUI card is the response, so the
 *   model gets no follow-up turn.
 * @property {boolean} [mustAnswer] - Later requests of this response offer the
 *   model no tool calls.
 * @property {() => Promise<ToolOutcome>} [handoff] - Work that moves the
 *   chat out of its page, e.g. a search in the chat's tab. The chat runs it in
 *   place of this outcome, does not take an abort while it runs as the user
 *   stopping, and then continues the conversation in the sidebar, ending the
 *   turn even when endsTurn is not set.
 */

/**
 * A localized label shown on an action log entry
 *
 * @typedef {object} ActionLogLabel
 * @property {string} l10nId - Fluent message id for the label text
 * @property {object} [l10nArgs] - optional Fluent variables (e.g. counts)
 */

/**
 * A website chip shown under an action log row when the tool returns urls
 *
 * @typedef {object} ActionLogChip
 * @property {string} url - the website the chip links to
 * @property {string} label - the chip's display text (e.g. page title)
 */

/**
 * How a tool is shown in the action log. A tool with an action log gets a
 * pending row while it runs.
 *
 * @typedef {object} ActionLogConfig
 * @property {ActionLogLabel | ((body: object, args: ?object) => ActionLogLabel)} label -
 *   The label once the tool has run.
 * @property {ActionLogLabel | ((args: ?object) => ActionLogLabel)} pendingLabel -
 *   The label while the tool runs.
 * @property {{ l10nName: string, supportPage: string }} [link] - A support
 *   page linked from the label.
 * @property {(body: object, args: ?object) => Array<ActionLogChip>} [chips] -
 *   The website chips shown under the row.
 */

/**
 * The parameters the model passed, or an empty object when they are not one.
 *
 * @param {any} params
 * @returns {object}
 */
function toParamsObject(params) {
  return params && typeof params === "object" && !Array.isArray(params)
    ? params
    : {};
}

/**
 * @param {object} params
 * @param {object} schema - The JSON schema of the parameters.
 * @returns {object} `params` without null values, with the defaults of the
 *   missing ones.
 */
function applyDefaults(params, schema) {
  // Models often pass null for an optional parameter they leave out.
  const result = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== null)
  );
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    if (!(key in result) && "default" in property) {
      result[key] = property.default;
    }
  }
  return result;
}

/**
 * Records the smart_window.tool_call event of a call the model made. The
 * prompt_version extra captures the Remote Settings prompt configuration
 * version loaded for the chat feature so tool-call behavior can be correlated
 * with prompt revisions during debugging.
 *
 * @param {object} options
 * @param {string} options.toolName
 * @param {"fullpage" | "sidebar" | "urlbar"} options.mode
 * @param {ChatConversation} options.conversation
 * @param {string} options.error - Canonical error code, or "" on success.
 */
export function recordToolCall({ toolName, mode, conversation, error }) {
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
 * The base class of every tool. A tool sets `name`, `description` and
 * `parameters`, as fields or as getters, and implements `run`.
 */
export class Tool {
  /**
   * The name the model calls the tool by.
   *
   * @type {string}
   */
  name;

  /**
   * How the tool is shown in the action log. Without it, the tool has no row.
   *
   * @type {?ActionLogConfig}
   */
  actionLog = null;

  /**
   * Whether the tool can be used now, e.g. whether its pref is on.
   *
   * @returns {boolean}
   */
  isAvailable() {
    return true;
  }

  /**
   * What the tool does, for the model.
   *
   * @type {string}
   */
  get description() {
    throw new Error(`${this.name} has no description`);
  }

  /**
   * The JSON schema of the parameters.
   *
   * @type {Record<string, any>}
   */
  get parameters() {
    throw new Error(`${this.name} has no parameters`);
  }

  /**
   * The definition to expose to the model, in the OpenAI function-calling
   * format.
   *
   * @type {{ type: "function", function: { name: string, description: string, parameters: object } }}
   */
  get definition() {
    return {
      type: "function",
      function: {
        name: this.name,
        description: this.description,
        parameters: this.parameters,
      },
    };
  }

  /**
   * Arguments stored on the tool call message for the UI.
   *
   * @param {object} _params
   * @returns {?object}
   */
  uiArgs(_params) {
    return undefined;
  }

  /**
   * @param {any} params - The parameters the model passed.
   * @returns {?object}
   */
  getUIArgs(params) {
    return this.uiArgs(toParamsObject(params));
  }

  /**
   * Runs a call with the parameters the model passed, after filling the
   * missing ones that have a default. The call is refused when they do not
   * match the schema. Records the call's tool_call event once it is done,
   * including its handoff.
   *
   * @param {any} params
   * @param {ToolInvocation} invocation
   * @returns {Promise<ToolOutcome>}
   */
  async execute(params, invocation) {
    return this.#recorded(invocation, () =>
      this.#validateAndRun(params, invocation)
    );
  }

  /**
   * @param {ToolInvocation} invocation
   * @param {() => Promise<ToolOutcome>} work
   * @returns {Promise<ToolOutcome>}
   */
  async #recorded({ conversation, mode }, work) {
    const record = error =>
      recordToolCall({ toolName: this.name, mode, conversation, error });
    let outcome;
    try {
      outcome = await work();
      if (!outcome) {
        throw new Error(`${this.name} returned no outcome`);
      }
    } catch (error) {
      record("execution_failed");
      throw error;
    }
    if (outcome.handoff) {
      const { handoff } = outcome;
      return {
        ...outcome,
        handoff: () => this.#recorded({ conversation, mode }, handoff),
      };
    }
    record(outcome.refused ?? outcome.error ?? "");
    return outcome;
  }

  /**
   * @param {any} params
   * @param {ToolInvocation} invocation
   * @returns {Promise<ToolOutcome>}
   */
  async #validateAndRun(params, invocation) {
    const schema = this.parameters;
    params = applyDefaults(toParamsObject(params), schema);
    const { valid, errors } = lazy.JsonSchema.validate(params, schema);
    if (!valid) {
      return {
        result: `Error: invalid arguments for ${this.name}: ${errors
          .map(({ error }) => error)
          .join(" ")}`,
        refused: "invalid_arguments",
      };
    }
    return this.refusal(params, invocation) ?? this.run(params, invocation);
  }

  /**
   * Overridden by a tool that can refuse a call before doing any work, e.g.
   * because a limit was reached. It must not have side effects, as the caller
   * also uses it to tell whether the call will run, so a refused call gets no
   * action log row.
   *
   * @param {object} _params
   * @param {ToolInvocation} _invocation
   * @returns {?ToolOutcome} The outcome of the refused call, or null to run it.
   */
  refusal(_params, _invocation) {
    return null;
  }

  /**
   * Implemented by each tool.
   *
   * @param {object} _params - The parameters the model passed, valid for the
   *   schema.
   * @param {ToolInvocation} _invocation
   * @returns {Promise<ToolOutcome>}
   */
  async run(_params, _invocation) {
    throw new Error(`${this.name} does not implement run`);
  }
}
