/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  renderPrompt,
  checkMajorVersion,
} from "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  RemoteSettings: "resource://services-settings/remote-settings.sys.mjs",
  ChatStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  openAIEngine:
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs",
  TelemetryQueue:
    "moz-src:///browser/components/aiwindow/models/TelemetryQueue.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "LLMTelemetry",
      maxLogLevelPref: "browser.smartwindow.telemetry.logLevel",
    }),
});

export const TELEMETRY_MAJOR_VERSIONS = Object.freeze({
  wasSuccessful: 1,
  conversationCategory: 1,
});

export const TRIGGER_MAJOR_VERSIONS = Object.freeze({
  uniform_sample: 1,
  uniform_sample_at_turn: 1,
  min_turns: 1,
});

// Registry of named check strategies
export const TRIGGER_CHECK_STRATEGIES = {
  uniform_sample: (conversation, _params) =>
    conversation.currentTurnIndex?.() == 0,
  uniform_sample_at_turn: (conversation, { turn }) =>
    conversation._telemetryUniformSample === true &&
    conversation.currentTurnIndex?.() == turn,
  min_turns: (conversation, { minTurns }) =>
    (conversation.currentTurnIndex?.() ?? 0) >= minTurns,
};

// Probability that a turn-1 conversation is flagged for uniform sampling.
export const UNIFORM_SAMPLING_NAME = "uniform_sample";
const UNKNOWN = "unknown";

const RS_TELEMETRY_PROMPTS_COLLECTION = "ai-window-telemetry-prompts";
const RS_TELEMETRY_TRIGGERS_COLLECTION = "ai-window-telemetry-triggers";

// ============================================================
// Trigger
// ============================================================

/**
 * Represents a single telemetry trigger.
 *
 * A trigger is evaluated against the conversation after each agent response.
 * If it fires and passes the sampling check, the trigger is included in the
 * set passed to buildTelemetryJobs.
 */
export class Trigger {
  /**
   * @param {string} name - Unique identifier, must match the "triggers" field in RS records.
   * @param {function(object): boolean} checkFn - Returns true if the trigger should fire.
   * @param {number} samplingProbability - Fraction [0, 1] of fires that proceed to evaluation.
   * @param {string} description - Description of trigger
   */
  constructor(name, checkFn, samplingProbability = 1.0, description = "") {
    this.name = name;
    this.check = checkFn;
    this.samplingProbability = samplingProbability;
    this.description = description;
  }
}

// ============================================================
// telemetryPromptEngine
// ============================================================

/**
 * Remote Settings records in RS_TELEMETRY_COLLECTION are expected to have:
 *   - telemetry_name   {string}   Unique identifier for the evaluation prompt
 *   - triggers  {string[]} Trigger names this prompt applies to
 *   - prompts   {string}   System prompt content
 *   - model     {string}   Model ID to use for inference
 */
export class TelemetryPromptEngine {
  /** @type {object} */
  #promptRecord;

  /** @type {object} */
  #engineInstance;

  /**
   * Builds a telemetryPromptEngine for the given RS record.
   *
   * @param {object} promptRecord - RS record, or a job's judge config with
   *   its model, purpose, service_type and output_schema
   * @returns {Promise<TelemetryPromptEngine>}
   */
  static async build(promptRecord) {
    const engine = new TelemetryPromptEngine();
    engine.#promptRecord = promptRecord;

    const extraHeadersPref = Services.prefs.getStringPref(
      "browser.smartwindow.extraHeaders",
      "{}"
    );
    let extraHeaders = {};
    try {
      extraHeaders = JSON.parse(extraHeadersPref);
    } catch (e) {
      lazy.console.error(
        "Failed to parse extra headers for telemetry engine:",
        e
      );
    }

    engine.#engineInstance = await lazy.openAIEngine._createEngine({
      apiKey: "",
      backend: "openai",
      baseURL: lazy.openAIEngine.endpoint,
      featureId: "llm-telemetry",
      flowId: null,
      modelId: promptRecord.model ?? null,
      modelRevision: "main",
      taskName: "text-generation",
      serviceType: promptRecord.service_type ?? "ai",
      purpose: promptRecord.purpose ?? "chat",
      extraHeaders,
      maxRetries: 0,
    });

    return engine;
  }

  verifyResult(result) {
    const schema = this.#promptRecord.output_schema;
    const finalMapping = {};

    let metrics;
    try {
      metrics = JSON.parse(result.finalOutput);
    } catch {
      return Object.fromEntries(Object.keys(schema).map(key => [key, UNKNOWN]));
    }

    for (const key of Object.keys(schema)) {
      if (!schema[key]?.includes(metrics[key])) {
        finalMapping[key] = UNKNOWN;
      } else {
        finalMapping[key] = metrics[key];
      }
    }

    return finalMapping;
  }

  /**
   * Sends already-rendered judge messages and verifies the response.
   *
   * @param {object[]} messages - Chat completions messages for the judge model
   * @returns {Promise<object>} Verified attribute mapping
   */
  async run(messages) {
    const token = await lazy.AuthProvider.getToken();
    const result = await this.#engineInstance.run({
      token,
      args: messages,
    });

    lazy.console.debug("Returning: ", result);
    return this.verifyResult(result);
  }
}

/**
 * Chat adaptor: renders a judge prompt record against a chat conversation and
 * collects the chat-specific Glean fields.
 *
 * @param {object} promptRecord - RS telemetry prompt record
 * @param {ChatConversation} conversation
 * @returns {{messages: object[], gleanMetadata: object}}
 */
export function chatTelemetryAdaptor(promptRecord, conversation) {
  // The LLM-as-judge model needs the raw URLs, not the chat URL tokens.
  const messages = conversation.getMessagesInChatCompletionsFormat({
    applyUrlTokens: false,
  });

  const prompt = renderPrompt(promptRecord.prompt, {
    chatConversation: JSON.stringify(messages),
    fields: JSON.stringify(Object.keys(promptRecord.output_schema)),
  });

  return {
    messages: [{ role: "user", content: prompt }],
    gleanMetadata: {
      chat_id: conversation.id,
      turn_number: conversation.currentTurnIndex(),
      chat_version: conversation.systemPromptVersion,
      uniform_sampling_probability:
        conversation._telemetryUniformProbability ?? 0,
    },
  };
}

/**
 * Adaptors by input type. Each turns a prompt record and the input data into
 * judge messages and the type-specific Glean fields.
 */
const TELEMETRY_ADAPTORS = new Map([["chat", chatTelemetryAdaptor]]);

// ============================================================
// TelemetryEngine
// ============================================================
/**
 * Orchestrates conversation telemetry evaluation. Loads trigger definitions
 * from Remote Settings, checks which triggers fire for a given conversation,
 * and runs LLM-based prompt evaluations for each matched trigger.
 *
 */
export class TelemetryEngine {
  _triggers = null;

  /**
   *
   * @param {object} conversation
   * @returns {Trigger[]}
   */

  async _fetchRecords(collection, fallback = []) {
    try {
      const client = lazy.RemoteSettings(collection);
      const records = await client.get();
      return records;
    } catch (e) {
      lazy.console.error("Telemetry: failed to fetch records:", e);
      return fallback;
    }
  }

  async getTriggerDefinitions() {
    if (this._triggers) {
      return;
    }

    const triggerRecords = await this._fetchRecords(
      RS_TELEMETRY_TRIGGERS_COLLECTION
    );

    this._triggers = triggerRecords
      .filter(def => TRIGGER_CHECK_STRATEGIES[def.check])
      .filter(def =>
        checkMajorVersion(def.version, TRIGGER_MAJOR_VERSIONS[def.check])
      )
      .map(
        def =>
          new Trigger(
            def.name,
            conversation =>
              TRIGGER_CHECK_STRATEGIES[def.check](
                conversation,
                def.params ?? {}
              ),
            (def.sampling_probability ?? 100) / 100,
            def.description ?? ""
          )
      );
  }

  _getRandom() {
    return Math.random();
  }

  async getTriggers(conversation) {
    await this.getTriggerDefinitions();

    if (!conversation._checkedTelemetryTriggers) {
      conversation._checkedTelemetryTriggers = new Set();
    }

    const fired = [];
    for (const trigger of this._triggers) {
      if (conversation._checkedTelemetryTriggers.has(trigger.name)) {
        lazy.console.debug(
          "checking:",
          trigger.name,
          "-> skip (already checked)"
        );
        continue;
      }
      lazy.console.debug(
        "checking:",
        trigger.name,
        "-> evaluating",
        conversation._telemetryUniformSample,
        conversation.currentTurnIndex?.()
      );
      if (trigger.check(conversation)) {
        conversation._checkedTelemetryTriggers.add(trigger.name);
        if (this._getRandom() < trigger.samplingProbability) {
          lazy.console.debug("checking:", trigger.name, "-> fired");
          fired.push(trigger);
          if (trigger.name == UNIFORM_SAMPLING_NAME) {
            conversation._telemetryUniformSample = true;
            conversation._telemetryUniformProbability =
              trigger.samplingProbability;
          }
        }
      }
    }
    return fired;
  }

  /**
   * Selects the prompt records that match any of the fired triggers. Prompts
   * that apply to multiple triggers are deduplicated and selected only once,
   * taking the sampling probability of the first matching trigger.
   *
   * @param {Trigger[]} triggers
   * @returns {Promise<Array<{record: object, samplingProbability: number}>>}
   */
  async selectPrompts(triggers) {
    if (!triggers.length) {
      return [];
    }

    const allRecords = await this._fetchRecords(
      RS_TELEMETRY_PROMPTS_COLLECTION
    );
    const triggerByName = new Map(triggers.map(t => [t.name, t]));

    const seen = new Set();
    const selected = [];
    for (const record of allRecords) {
      const recordTriggers = record.triggers ?? [];
      if (
        !seen.has(record.telemetry_name) && // sometimes multiple triggers will use the same telemetry
        checkMajorVersion(
          record.version,
          TELEMETRY_MAJOR_VERSIONS[record.telemetry_name]
        )
      ) {
        const matchingTriggerName = recordTriggers.find(t =>
          triggerByName.has(t)
        );
        if (matchingTriggerName) {
          seen.add(record.telemetry_name);
          selected.push({
            record,
            samplingProbability:
              triggerByName.get(matchingTriggerName).samplingProbability,
          });
        }
      }
    }
    return selected;
  }

  /**
   * Builds a judge job for each named telemetry prompt by rendering it
   * against the input data. Only the "chat" type is supported so far.
   *
   * @param {object} data - Input to judge, e.g. a ChatConversation
   * @param {object} options
   * @param {string} options.type - Kind of input, e.g. "chat"
   * @param {string} options.event - What caused the run, e.g. "endOfConversation"
   * @param {string[]} options.telemetryNames - Prompts to run
   * @param {object} options.samplingProbabilities - Sampling probability by telemetry name
   * @param {string[]} options.triggers - Names of the triggers that selected the prompts
   * @param {string} options.model - Model that produced the judged output
   * @returns {Promise<Array<{messages: object[], judge: object, gleanMetadata: object}>>}
   */
  async buildTelemetryJobs(
    data,
    { type, event, telemetryNames, samplingProbabilities, triggers, model }
  ) {
    const adaptor = TELEMETRY_ADAPTORS.get(type);
    if (!adaptor) {
      lazy.console.warn(`Telemetry: unsupported type ${type}`);
      return [];
    }
    if (!telemetryNames.length) {
      return [];
    }

    const allRecords = await this._fetchRecords(
      RS_TELEMETRY_PROMPTS_COLLECTION
    );

    const nameSet = new Set(telemetryNames);
    const jobs = [];
    for (const record of allRecords) {
      if (
        !nameSet.has(record.telemetry_name) ||
        !checkMajorVersion(
          record.version,
          TELEMETRY_MAJOR_VERSIONS[record.telemetry_name]
        )
      ) {
        continue;
      }
      try {
        const { messages, gleanMetadata } = adaptor(record, data);
        jobs.push({
          messages,
          judge: {
            model: record.model,
            purpose: record.purpose,
            service_type: record.service_type,
            output_schema: record.output_schema,
          },
          gleanMetadata: {
            ...gleanMetadata,
            model,
            judge_model: record.model ?? "",
            telemetry_name: record.telemetry_name,
            telemetry_version: record.version,
            record_type: event,
            triggers,
            trigger_sampling_probability:
              samplingProbabilities[record.telemetry_name] ?? 0,
          },
        });
      } catch (error) {
        lazy.console.error(
          `Telemetry: formatting failed for ${record.telemetry_name}:`,
          error
        );
      }
    }
    return jobs;
  }
}

export function normalizeMetadata(metadata = {}) {
  const {
    chat_version = "",
    record_type = "",
    uniform_sampling_probability = 0,
    trigger_sampling_probability = 0,
    triggers = [],
  } = metadata;

  return {
    chat_version,
    record_type,
    uniform_sampling_probability: Math.round(
      uniform_sampling_probability * 1000
    ),
    trigger_sampling_probability: Math.round(
      trigger_sampling_probability * 1000
    ),
    triggers: Array.isArray(triggers)
      ? JSON.stringify(triggers)
      : (triggers ?? "[]"),
  };
}

export function submitTelemetryResult(telemetryResults) {
  for (const resultObject of telemetryResults ?? []) {
    const { gleanMetadata } = resultObject;
    const normalized_metadata = normalizeMetadata(gleanMetadata);
    const triggers = gleanMetadata.triggers ?? [];

    const result = resultObject?.result ?? {};
    for (const [attributeName, attributeValue] of Object.entries(result)) {
      Glean.smartWindow.llmajBasedTelemetry.record({
        ...normalized_metadata,
        chat_id: gleanMetadata.chat_id,
        model: gleanMetadata.model,
        judge_model: gleanMetadata.judge_model ?? "",
        turn_number: gleanMetadata.turn_number,
        telemetry_name: gleanMetadata.telemetry_name ?? "",
        attribute_name: attributeName,
        attribute_value: String(attributeValue ?? UNKNOWN),
        uniform_sampled: triggers.includes(UNIFORM_SAMPLING_NAME),
        trigger_sampled: triggers.some(t => t !== UNIFORM_SAMPLING_NAME),
        telemetry_version: gleanMetadata.telemetry_version ?? "",
      });
    }
  }
}

/**
 * Marks conversations as unprocessed (since new turns have been added) and
 * queues the prompts matched by any fired triggers for the end-of-conversation
 * run in TelemetryScheduler. No LLM requests are made here.
 *
 * @param {ChatConversation} conversation
 */
export async function runLLMaJTelemetry(conversation) {
  const turnIndex = conversation.currentTurnIndex();
  await lazy.ChatStore.markLLMTelemetryUnprocessed(conversation.id).catch(e =>
    console.error("Failed to mark telemetry unprocessed:", e)
  );

  const telemetryEngine = new TelemetryEngine();
  const triggers = await telemetryEngine.getTriggers(conversation);
  const selected = await telemetryEngine.selectPrompts(triggers);
  if (!selected.length) {
    return;
  }

  const prompts = Object.fromEntries(
    selected.map(({ record }) => [record.telemetry_name, turnIndex])
  );
  const probabilities = Object.fromEntries(
    selected.map(({ record, samplingProbability }) => [
      record.telemetry_name,
      samplingProbability,
    ])
  );
  await lazy.ChatStore.updateLLMTelemetryRecord(
    conversation.id,
    prompts,
    probabilities,
    conversation._telemetryUniformProbability,
    0,
    triggers.map(t => t.name)
  ).catch(e => console.error("Failed to update telemetry record:", e));
}

/**
 * Queues the judge prompts that Remote Settings lists for an event. Jobs are
 * kept in memory only, and nothing is queued on a custom endpoint. Failures
 * are logged, not thrown.
 *
 * TODO: Bug 2089772 - a more general runTelemetry() will replace this. For
 * now this helper runs the LLMaJ jobs of features other than chat.
 *
 * @param {object} data - Input for the adaptor of `type`
 * @param {object} options
 * @param {string} options.type - Adaptor to use, a key of TELEMETRY_ADAPTORS
 * @param {string} options.event - What happened. Selects the prompt records
 *   that list it in `triggers` and is recorded as record_type, so it must be
 *   unique across types.
 * @param {string} [options.model] - Model that produced the judged output
 * @param {object} [options.samplingProbabilities] - Sampling probability by
 *   telemetry name
 * @param {string[]} [options.triggers] - Trigger names to record
 */
export async function enqueueEventTelemetry(
  data,
  { type, event, model, samplingProbabilities = {}, triggers = [] }
) {
  if (lazy.openAIEngine.hasCustomEndpoint()) {
    return;
  }
  try {
    const engine = new TelemetryEngine();
    const selected = await engine.selectPrompts([
      new Trigger(event, () => true),
    ]);
    const jobs = await engine.buildTelemetryJobs(data, {
      type,
      event,
      model,
      telemetryNames: selected.map(({ record }) => record.telemetry_name),
      samplingProbabilities,
      triggers,
    });
    lazy.TelemetryQueue.get().enqueue(jobs);
  } catch (error) {
    lazy.console.error(`Telemetry: failed to queue jobs for ${event}:`, error);
  }
}
