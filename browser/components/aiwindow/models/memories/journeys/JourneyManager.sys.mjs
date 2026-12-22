/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** @typedef {import("./JourneyStore.sys.mjs").JourneyMetadata} JourneyMetadata */
/** @typedef {import("../MemoriesConstants.sys.mjs").JourneysGenerationRunStats} JourneysGenerationRunStats */
/** @typedef {import("../MemoriesConstants.sys.mjs").JourneysMaintenanceRunStats} JourneysMaintenanceRunStats */

const JOURNEY_SUPPORTED_LOCALES = ["en"];

// Suggest extra journeys so dismissals can reveal replacements.
const MAX_NUM_JOURNEY_SUGGESTIONS = 6;
// Max number of memories sent in a single journey metadata generation request.
const JOURNEY_GENERATION_BATCH_SIZE = 6;
const JOURNEY_GENERATION_MAX_BATCH_ATTEMPTS = 3;
const JOURNEY_GENERATION_RETRY_DELAY_MS = 12_000;
// Max number of memories eligible for journey metadata generation per run.
const MAX_NUM_MEMORIES_FOR_JOURNEY_GENERATION = 6;
// Max number of URLs to include per memory in journey prompts and suggestions.
export const MAX_NUM_URLS_PER_MEMORY = 10;
// Max number of follow-up queries kept per journey.
export const MAX_NUM_FOLLOWUPS_PER_JOURNEY = 12;

// Max number of messages to include per conversation in journey prompts.
export const MAX_MESSAGES_PER_CONVERSATION_FOR_JOURNEY_PROMPT = 3;

// Preview tabs by memory ID as last shown on New Tab.
const _previewTabsCache = new Map();

let _savedLoadPromptDescriptor = null;
let _savedGetConversationsByIdDescriptor = null;

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  openAIEngine:
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs",
  MESSAGE_ROLE:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  renderPrompt: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  parseAndExtractJSON:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  indexInferenceResultsById:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  MEMORY_SENSITIVITY_CATEGORY_NOT_SENSITIVE:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  GENERATION_RUN_ERROR_STAGE:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  JOURNEYS_GENERATION_RUN_OUTCOME:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  setGenerationRunError:
    "moz-src:///browser/components/aiwindow/models/memories/Memories.sys.mjs",
  buildConversation:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  loadPrompt:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  getHistorySourceIdsFromMemory:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesHistorySource.sys.mjs",
  resolveUrlsForMemories:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesHistorySource.sys.mjs",
  getConversationSourceIdsFromMemory:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesChatSource.sys.mjs",
  getConversationsById:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesChatSource.sys.mjs",
  MESSAGE_LENGTH_THRESHOLD:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesChatSource.sys.mjs",
  ROLE_LABEL:
    "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs",
  ChatConversation:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs",
  SYSTEM_PROMPT_TYPE:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatEnums.sys.mjs",
  JourneyStore:
    "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyStore.sys.mjs",
  isAllowedURLProtocol:
    "moz-src:///browser/components/aiwindow/models/SecurityProperties.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "JourneyManager",
      maxLogLevelPref: "browser.smartwindow.memories.logLevel",
    }),
});

/**
 * @param {Array<{memory: object, urls: Array<object>}>} entries - Memories
 *   with their preview tabs.
 */
function cachePreviewTabs(entries) {
  for (const { memory, urls } of entries) {
    _previewTabsCache.set(
      memory.id,
      urls.map(({ url, title }) => ({ url, title }))
    );
  }
}

/** Provides suggestions and conversations for resuming journeys. */
export const JourneyManager = {
  /**
   * @returns {Promise<boolean>} Whether any stored journeys are not suppressed
   *   and belong to a live memory.
   */
  async hasEligibleJourneys() {
    return (await this.countEligibleJourneys()) > 0;
  },

  /**
   * Returns the number of stored, usable journeys.
   *
   * @returns {Promise<number>} Number of stored journeys that are not
   *   suppressed and belong to a live memory. 0 for unsupported locales.
   */
  async countEligibleJourneys() {
    if (!this._isJourneyLocaleSupported()) {
      return 0;
    }
    const memoryIds = new Set(
      (
        await lazy.MemoriesManager.getAllMemories({ includeSoftDeleted: false })
      ).map(memory => memory.id)
    );
    return (await lazy.JourneyStore.getAll()).filter(
      journey =>
        !this.isJourneySuppressed(journey) && memoryIds.has(journey.memory_id)
    ).length;
  },

  /**
   * Returns true if the journey is permanently dismissed or now is less than
   * dismissed_until.
   *
   * @param {JourneyMetadata} metadata - Record to test.
   * @param {number} [now] - Epoch milliseconds to compare against; defaults to
   *   Date.now().
   * @returns {boolean} Whether the journey is suppressed.
   */
  isJourneySuppressed(metadata, now = Date.now()) {
    return (
      metadata.dismissed ||
      (metadata.dismissed_until !== null && metadata.dismissed_until > now)
    );
  },

  /**
   * @param {string} memoryId
   * @returns {boolean} Whether the stored journey is suppressed.
   */
  isStoredJourneySuppressed(memoryId) {
    const journey = lazy.JourneyStore.getIfLoaded(memoryId);
    return !!journey && this.isJourneySuppressed(journey);
  },

  /**
   * Generates and persists journey metadata for each eligible memory.
   * Input memories with corresponding journey metadata in the store are skipped.
   * At most maxMemories of the most recent eligible memories are processed per run.
   * Only supported for English app locales; returns an empty list otherwise.
   *
   * @param {Array<object>} memories - Candidate memory objects.
   * @param {object} [options]
   * @param {number} [options.maxMemories] - Maximum memories processed per run.
   * @param {number} [options.batchSize] - Positive integer maximum memories per batch.
   * @param {number} [options.maxBatchAttempts] - Maximum inference attempts per batch.
   * @param {number} [options.retryDelayMs] - Delay between retryable inference attempts.
   * @param {JourneysGenerationRunStats} [options.stats] - Stats object to record telemetry information.
   * @returns {Promise<Array<{memoryId: string, headline: string, status: string, followups: string[]}>>}
   *   Generated journeys that were persisted.
   */
  async generateAndPersistJourneys(
    memories,
    {
      maxMemories = MAX_NUM_MEMORIES_FOR_JOURNEY_GENERATION,
      batchSize = JOURNEY_GENERATION_BATCH_SIZE,
      maxBatchAttempts = JOURNEY_GENERATION_MAX_BATCH_ATTEMPTS,
      retryDelayMs = JOURNEY_GENERATION_RETRY_DELAY_MS,
      stats = {},
    } = {}
  ) {
    if (!Number.isSafeInteger(batchSize) || batchSize <= 0) {
      throw new RangeError("batchSize must be a positive safe integer");
    }
    if (!this._isJourneyLocaleSupported()) {
      return [];
    }
    const storedJourneyMemoryIds = new Set(
      (await lazy.JourneyStore.getAll()).map(journey => journey.memory_id)
    );

    const eligibleMemories = this._getJourneyTypeMemories(
      memories.filter(memory => !memory.is_deleted),
      storedJourneyMemoryIds
    );
    stats.memories_eligible = eligibleMemories.length;
    const newMemories = this._selectTopJourneyMemories(
      eligibleMemories,
      maxMemories
    );

    stats.journey_memory_candidates = 0;
    let candidateCount = 0;
    let lastBatchError;
    let lastSaveError;
    const persisted = [];
    for (const batch of this._batchMemories(newMemories, batchSize)) {
      let inputs;
      try {
        inputs = await this._resolveJourneyContext(batch);
      } catch (error) {
        lazy.setGenerationRunError(
          stats,
          lazy.GENERATION_RUN_ERROR_STAGE.SOURCES,
          error
        );
        throw error;
      }
      stats.journey_memory_candidates += inputs.length;
      // A batch with no inputs sends no request, so it is not counted.
      if (inputs.length) {
        stats.generation_batches = (stats.generation_batches ?? 0) + 1;
        stats.generation_batches_skipped ??= 0;
      }

      let metadata = [];
      for (let attempt = 0; attempt < maxBatchAttempts; attempt++) {
        try {
          metadata = await this._generateJourneyMetadata(inputs, stats);
          break;
        } catch (error) {
          if (!lazy.openAIEngine.isRetryableError(error)) {
            lazy.console.error(
              "Journey metadata generation failed; skipping batch",
              error
            );
            stats.generation_batches_skipped++;
            lastBatchError = error;
            break;
          }
          if (attempt === maxBatchAttempts - 1) {
            lazy.setGenerationRunError(
              stats,
              lazy.GENERATION_RUN_ERROR_STAGE.GENERATION,
              error
            );
            throw error;
          }
          await new Promise(resolve => lazy.setTimeout(resolve, retryDelayMs));
        }
      }
      candidateCount += metadata.length;

      for (const journey of metadata) {
        stats.save_new ??= 0;
        stats.journeys_with_followups ??= 0;
        const { saved, error } = await this._tryPersistJourney(journey);
        if (saved) {
          persisted.push(journey);
          stats.save_new++;
          if (journey.followups?.length) {
            stats.journeys_with_followups++;
          }
          cachePreviewTabs(
            inputs.filter(({ memory }) => memory.id === journey.memoryId)
          );
        } else {
          lastSaveError = error;
        }
      }
    }

    if (stats.generation_batches) {
      stats.journeys_generated = candidateCount;
      if (stats.generation_batches_skipped === stats.generation_batches) {
        lazy.setGenerationRunError(
          stats,
          lazy.GENERATION_RUN_ERROR_STAGE.GENERATION,
          lastBatchError
        );
      }
    }
    if (candidateCount && !persisted.length) {
      lazy.setGenerationRunError(
        stats,
        lazy.GENERATION_RUN_ERROR_STAGE.SAVE,
        lastSaveError
      );
    }
    if (!stats.outcome) {
      if (!stats.journey_memory_candidates) {
        stats.outcome = lazy.JOURNEYS_GENERATION_RUN_OUTCOME.NO_MEMORIES;
      } else if (!candidateCount) {
        stats.outcome = lazy.JOURNEYS_GENERATION_RUN_OUTCOME.NO_CANDIDATES;
      } else {
        stats.outcome = lazy.JOURNEYS_GENERATION_RUN_OUTCOME.SUCCESS;
      }
    }
    return persisted;
  },

  /**
   * Persists a generated journey, logging and swallowing validation errors.
   *
   * @param {{memoryId: string, headline: string, status: string}} journey
   * @returns {Promise<{saved: boolean, error?: Error}>} Whether the journey
   *   was persisted, and the validation error when it was rejected.
   */
  async _tryPersistJourney(journey) {
    try {
      return { saved: await lazy.JourneyStore.addOrUpdateJourney(journey) };
    } catch (error) {
      lazy.console.warn("Rejected generated journey metadata", error);
      return { saved: false, error };
    }
  },

  /**
   * Removes journey metadata whose corresponding memory is no longer live.
   *
   * @param {object} [options]
   * @param {JourneysMaintenanceRunStats} [options.stats] - Stats object to
   *   record telemetry information.
   * @returns {Promise<{removed: number, isLocaleSupported: boolean}>} Number
   *   of journeys deleted, and whether the app locale supports journeys.
   */
  async runJourneyMaintenance({ stats = {} } = {}) {
    const isLocaleSupported = this._isJourneyLocaleSupported();
    const memories = await lazy.MemoriesManager.getAllMemories({
      includeSoftDeleted: false,
    });
    const memoryIds = new Set(memories.map(memory => memory.id));
    const journeys = await lazy.JourneyStore.getAll();
    stats.journeys_before = journeys.length;

    let removed = 0;
    for (const journey of journeys) {
      if (
        !memoryIds.has(journey.memory_id) &&
        (await lazy.JourneyStore.deleteJourney(journey.memory_id))
      ) {
        removed++;
      }
    }
    return { removed, isLocaleSupported };
  },

  /**
   * Suggests stored, unsuppressed journeys to resume, for the most recent live
   * memories whose browsing history still resolves to at least one URL.
   *
   * Only supported for English app locales; returns an empty list otherwise.
   *
   * @param {object} [options]
   * @param {Set<string>} [options.excludeIds] - Journey (memory) IDs to exclude.
   * @param {number} [options.limit] - Maximum suggestions to return.
   * @returns {Promise<Array<object>>} Array of objects containing memory and
   *   content with headline, status, previewTabs, and followups, plus telemetryData with
   *   raw lastVisitDate (ms), memoryCreatedAt (ms), memoryStrength, and
   *   componentSummaryCount
   */
  async suggestJourneysToResume({
    excludeIds = new Set(),
    limit = MAX_NUM_JOURNEY_SUGGESTIONS,
  } = {}) {
    try {
      const stored = await this._getStoredJourneys(excludeIds, limit * 2);
      const journeysByMemoryId = new Map(
        stored.map(({ memory, journey }) => [memory.id, journey])
      );
      const entries = await this._attachUrlsToMemories(
        stored.map(({ memory }) => memory)
      );
      cachePreviewTabs(entries);
      return entries
        .filter(({ urls }) => !!urls.length)
        .map(({ memory, urls }) => {
          const { headline, status, followups } = journeysByMemoryId.get(
            memory.id
          );
          return {
            memory,
            content: {
              headline,
              status,
              previewTabs: urls.map(({ url, title }) => ({ url, title })),
              followups: followups ?? [],
            },
            telemetryData: {
              // Places stores visit dates in microseconds.
              lastVisitDate: Math.floor(urls.at(-1).lastVisitDate / 1000),
              memoryCreatedAt: memory.created_at,
              memoryStrength: memory.strength,
              componentSummaryCount: memory.component_summaries?.length ?? 0,
            },
          };
        })
        .slice(0, limit);
    } catch (e) {
      lazy.console.warn("Journey suggestions failed:", e);
      return [];
    }
  },

  /**
   * @param {Array<string>} urls
   * @param {object} [options]
   * @param {Set<string>} [options.excludeIds] - Journey IDs to exclude.
   * @returns {Promise<object|null>} The newest journey with one of the pages
   *   as a preview tab.
   */
  async matchJourneyForUrls(urls, { excludeIds = new Set() } = {}) {
    const specs = new Set(
      urls
        .filter(url => lazy.isAllowedURLProtocol(url))
        .map(url => Services.io.newURI(url).specIgnoringRef)
    );
    if (!specs.size) {
      return null;
    }
    const isPage = ({ url }) =>
      specs.has(Services.io.newURI(url).specIgnoringRef);
    const stored = await this._getStoredJourneys(excludeIds);
    for (const { memory, journey } of stored) {
      const tabs = _previewTabsCache.get(memory.id);
      if (!tabs?.some(isPage)) {
        continue;
      }
      const places = await Promise.all(
        tabs.map(({ url }) => lazy.PlacesUtils.history.fetch(url))
      );
      const previewTabs = tabs.filter((_tab, index) => places[index]);
      if (previewTabs.some(isPage)) {
        const { headline, status, followups } = journey;
        return {
          memory,
          content: {
            headline,
            status,
            previewTabs,
            followups: followups ?? [],
          },
        };
      }
    }
    return null;
  },

  /**
   * @param {Set<string>} [excludeIds] - Journey IDs to exclude
   * @param {number} [count] - Most recent journeys to keep, all by default.
   * @returns {Promise<Array<{memory: object, journey: JourneyMetadata}>>}
   *   Eligible stored journeys, most recent first.
   */
  async _getStoredJourneys(excludeIds = new Set(), count = Infinity) {
    if (!this._isJourneyLocaleSupported()) {
      return [];
    }

    const journeysByMemoryId = new Map(
      (await lazy.JourneyStore.getAll())
        .filter(journey => !this.isJourneySuppressed(journey))
        .map(journey => [journey.memory_id, journey])
    );
    if (!journeysByMemoryId.size) {
      return [];
    }

    const memories = this._getJourneyTypeMemories(
      await lazy.MemoriesManager.getAllMemories({ includeSoftDeleted: false }),
      excludeIds
    ).filter(memory => journeysByMemoryId.has(memory.id));
    return this._selectTopJourneyMemories(memories, count).map(memory => ({
      memory,
      journey: journeysByMemoryId.get(memory.id),
    }));
  },

  /**
   * Retrieves the URLs to reopen from a journey suggestion.
   *
   * @param {object} journeySuggestion - Journey suggestion data, object returned by suggestJourneysToResume()
   * @returns {Array<string>} Array of URLs to reopen
   */
  getUrlsToReopen(journeySuggestion) {
    return journeySuggestion?.content?.previewTabs?.map(tab => tab.url) ?? [];
  },

  /**
   * Dismisses a journey suggestion forever. Survives browser restarts.
   *
   * @param {object} journeySuggestion - Journey suggestion data
   * @returns {Promise<boolean>} False if no stored journey matches the suggestion
   */
  async dismiss(journeySuggestion) {
    return lazy.JourneyStore.addOrUpdateJourney({
      memoryId: journeySuggestion.memory.id,
      dismissed: true,
    });
  },

  /**
   * Dismisses a journey suggestion until a specific time. Survives browser restarts.
   *
   * @param {object} journeySuggestion - Journey suggestion data
   * @param {number} until - Unix epoch milliseconds until which the journey is dismissed
   * @returns {Promise<boolean>} False if no stored journey matches the suggestion
   */
  async dismissUntil(journeySuggestion, until) {
    return lazy.JourneyStore.addOrUpdateJourney({
      memoryId: journeySuggestion.memory.id,
      dismissed_until: until,
    });
  },

  /**
   * Generates a conversation initialized with a journey suggestion.
   *
   * @param {object} journeySuggestion - Journey suggestion data
   * @param {object} journeySuggestion.memory - The memory associated with the journey
   * @param {object} journeySuggestion.content - Content of the suggestion
   * @param {string} journeySuggestion.content.headline - Headline of the journey
   * @param {string} journeySuggestion.content.status - Status of the journey
   * @param {Array<object>} journeySuggestion.content.previewTabs - Array of preview tabs
   * @param {string} journeySuggestion.content.previewTabs[].url - URL of a preview tab
   * @param {string} journeySuggestion.content.previewTabs[].title - Title of a preview tab
   * @param {string} [conversationId] - Id to reuse for the new conversation, so
   *   telemetry keeps the chat_id of the conversation the pill was clicked in.
   *   A new id is generated when omitted.
   * @param {?URL} [pageUrl] - Page the journey is resumed from.
   * @returns {Promise<ChatConversation|null>} ChatConversation instance initialized
   *   with the journey context, or null for invalid suggestion inputs
   */
  async constructConversationToResumeJourney(
    journeySuggestion,
    conversationId,
    pageUrl = null
  ) {
    if (
      !journeySuggestion ||
      !journeySuggestion.memory ||
      !journeySuggestion.content
    ) {
      lazy.console.warn("Missing required inputs for conversation.");
      return null;
    }

    // Check required content fields
    const content = journeySuggestion.content;
    if (
      !content.headline ||
      !content.status ||
      !content.previewTabs ||
      !Array.isArray(content.previewTabs) ||
      content.previewTabs.length === 0
    ) {
      lazy.console.warn("Missing fields in journey suggestion content.");
      return null;
    }

    const conversation = new lazy.ChatConversation({
      ...(conversationId ? { id: conversationId } : {}),
      title: journeySuggestion.content.headline,
    });
    conversation.promptEmbeddedMemories = [journeySuggestion.memory];

    const [
      { prompt: chatSystemPrompt },
      { prompt: journeySystemPrompt },
      { prompt: journeyUserPrompt },
    ] = await Promise.all([
      lazy.loadPrompt(lazy.MODEL_FEATURES.CHAT, {
        model: conversation.engine?.model,
      }),
      lazy.loadPrompt(lazy.MODEL_FEATURES.RESUME_ACTIVITY_CONVERSATION, {
        module: "system-instructions",
      }),
      lazy.loadPrompt(lazy.MODEL_FEATURES.RESUME_ACTIVITY_CONVERSATION, {
        module: "user-data",
      }),
    ]);

    conversation.setSystemMessage({
      type: lazy.SYSTEM_PROMPT_TYPE.TEXT,
      body: [chatSystemPrompt, journeySystemPrompt].join("\n"),
    });

    const [input] = await this._attachChatsToMemories([
      {
        memory: journeySuggestion.memory,
        urls: journeySuggestion.content.previewTabs,
      },
    ]);
    const memoryInput = this._buildMemoryInputBlock(input);

    const journeyContext = lazy.renderPrompt(journeyUserPrompt, {
      memoryInput,
      conversationStarter: [
        `headline: ${journeySuggestion.content.headline}`,
        `status: ${journeySuggestion.content.status}`,
      ].join("\n"),
    });

    const userMessage = conversation.addUserMessage(
      journeySuggestion.content.headline,
      pageUrl,
      undefined,
      {
        resumeActivityContext: journeyContext,
      }
    );

    userMessage.content.relevantMemories = [
      {
        id: journeySuggestion.memory.id,
        memory_summary: journeySuggestion.memory.memory_summary,
      },
    ];

    // SECURITY: the prompt mixes private user data (memory summaries, browsing
    // history, past chats) with untrusted webpage titles. Flags set so unallowed
    // tools will not be available for use in this conversation.
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();
    return conversation;
  },

  /**
   * Unpacks JSON Array output from inference response into array of results
   *
   * @param {*} response - Inference output response object
   * @returns {Array} - Array of parsed JSON objects, or empty array if parsing fails
   */
  _unpackJsonArrayOutput(response) {
    let parsed = [];
    try {
      parsed = lazy.parseAndExtractJSON(response, []);
      if (!Array.isArray(parsed)) {
        lazy.console.warn(
          "Inference output is not an array, returning empty array"
        );
        return [];
      }
    } catch (e) {
      lazy.console.warn(
        "Failed to parse inference output into expected schema",
        e
      );
      parsed = [];
    }
    parsed = parsed.filter(
      item =>
        typeof item === "object" &&
        item !== null &&
        item.id != null &&
        typeof item.headline === "string" &&
        typeof item.status === "string"
    );
    return parsed;
  },

  /**
   * Selects eligible journey memories, omitting excluded IDs and preserving order.
   *
   * @param {Array<object>} memories - Memories to filter.
   * @param {Set<string>} [excludedIds] - Currently excluded memory IDs.
   * @returns {Array<object>} Non-sensitive memories with history source IDs.
   */
  _getJourneyTypeMemories(memories, excludedIds = new Set()) {
    return memories.filter(memory => {
      const historyIds = memory.source_ids?.history_source_ids;
      return (
        memory.sensitivity_category ===
          lazy.MEMORY_SENSITIVITY_CATEGORY_NOT_SENSITIVE &&
        Array.isArray(historyIds) &&
        !!historyIds.length &&
        !excludedIds.has(memory.id)
      );
    });
  },

  /**
   * Splits memories into consecutive batches, preserving order.
   *
   * @param {Array<object>} memories - Memories to batch.
   * @param {number} [batchSize] - Max memories per batch.
   * @returns {Array<Array<object>>} Batches of at most batchSize memories.
   */
  _batchMemories(memories, batchSize = JOURNEY_GENERATION_BATCH_SIZE) {
    const batches = [];
    for (let i = 0; i < memories.length; i += batchSize) {
      batches.push(memories.slice(i, i + batchSize));
    }
    return batches;
  },

  /**
   * Returns the most recent memories, sorted by creation time, then last merge
   * time, newest first.
   *
   * @param {Array<object>} memories - Memories to rank.
   * @param {number} count - Maximum number of memories to return.
   * @returns {Array<object>}
   */
  _selectTopJourneyMemories(memories, count) {
    return memories
      .toSorted(
        (a, b) =>
          (b.created_at ?? 0) - (a.created_at ?? 0) ||
          (b.last_merged ?? 0) - (a.last_merged ?? 0)
      )
      .slice(0, count);
  },

  /**
   * Prepares URL and chat context for journey generation.
   * URLs and Chats that have been deleted from history and the chat store are excluded.
   * Will only include memories that have at least one valid URL after filtering.
   * A subset of fields and messages from the associated chats are included.
   *
   * @param {Array<object>} memories - Journey candidate memories.
   * @returns {Promise<Array<{memory: object, urls: Array<object>, chats: Array<object>}>>}
   */
  async _resolveJourneyContext(memories) {
    const entries = await this._attachUrlsToMemories(memories);
    const hasUrlsEntries = entries.filter(({ urls }) => !!urls.length);
    if (!hasUrlsEntries.length) {
      return [];
    }

    return this._attachChatsToMemories(hasUrlsEntries);
  },

  /**
   * Attaches resolved Places URLs/titles to each memory, dropping unresolved
   * URLs and keeping the most recently visited up to MAX_NUM_URLS_PER_MEMORY,
   * in visit order.
   *
   * @param {Array<object>} memories - Memories carrying history place hashes.
   * @returns {Promise<Array<{memory: object, urls: Array<object>}>>}
   */
  async _attachUrlsToMemories(memories) {
    if (!memories.length) {
      return [];
    }

    const urlsByHash = await lazy.resolveUrlsForMemories(memories, {
      filterBySummary: true,
    });
    return memories.map(memory => ({
      memory,
      urls: lazy
        .getHistorySourceIdsFromMemory(memory)
        .map(urlHash => urlsByHash.get(urlHash))
        .filter(Boolean)
        .sort((a, b) => a.lastVisitDate - b.lastVisitDate)
        .slice(-MAX_NUM_URLS_PER_MEMORY),
    }));
  },

  /**
   * Attaches resolved chats with formatted messages to each memory entry.
   *
   * @param {Array<{memory: object, urls: Array<object>}>} entries - Memories and URLs.
   * @returns {Promise<Array<{memory: object, urls: Array<object>, chats: Array<object>}>>}
   */
  async _attachChatsToMemories(entries) {
    const conversationIds = [
      ...new Set(
        entries.flatMap(({ memory }) =>
          lazy.getConversationSourceIdsFromMemory(memory)
        )
      ),
    ];
    const conversations = await lazy.getConversationsById(conversationIds);
    const chatsById = new Map();
    for (const conversation of conversations) {
      chatsById.set(conversation.id, {
        ...conversation,
        formattedMessages: conversation.messages
          .filter(
            message =>
              ![lazy.MESSAGE_ROLE.SYSTEM, lazy.MESSAGE_ROLE.TOOL].includes(
                message.role
              )
          )
          .slice(-MAX_MESSAGES_PER_CONVERSATION_FOR_JOURNEY_PROMPT)
          .map(message => {
            const role = lazy.ROLE_LABEL[message.role];
            let bodyOrContent = message.content?.body ?? message.content;
            if (
              bodyOrContent &&
              bodyOrContent.length > lazy.MESSAGE_LENGTH_THRESHOLD
            ) {
              bodyOrContent = bodyOrContent.substring(
                0,
                lazy.MESSAGE_LENGTH_THRESHOLD
              );
            }
            return `[role: ${role}] ${bodyOrContent}`;
          })
          .join("\n"),
      });
    }
    return entries.map(entry => ({
      ...entry,
      chats: lazy
        .getConversationSourceIdsFromMemory(entry.memory)
        .map(conversationId => chatsById.get(conversationId))
        .filter(Boolean)
        .sort((a, b) => a.updatedDate - b.updatedDate),
    }));
  },

  /**
   * Builds the prompt text block describing a single memory and its associated
   * pages and chats. When provided, `index` doubles as the id echoed back by the model.
   *
   * @param {{memory: object, urls: Array<object>, chats: Array<object>}} entry - Memory and its resolved URLs and chats
   * @param {number|undefined} index - Optional position of the memory, used as its stable id
   * @returns {string} Prompt block for the memory
   */
  _buildMemoryInputBlock({ memory, urls, chats }, index) {
    const pages = urls
      .map(url => `  - ${lazy.sanitizeUntrustedContent(url.title)}`)
      .join("\n");

    const formattedChats = chats.map(({ title, formattedMessages }) =>
      [
        ` - title: ${title}`,
        "            messages:",
        `            ${formattedMessages
          .split("\n")
          .map(line => `     ${line}`)
          .join("\n")}`,
      ].join("\n")
    );

    const header = Number.isInteger(index)
      ? `-------------------------\nid: ${index}\n`
      : "";

    let block = [
      `${header}memory_summary: ${memory.memory_summary}`,
      `frecency: ${memory.frecency ?? 0}`,
      `reasoning: ${memory.reasoning ?? ""}`,
      `pages:\n${pages}`,
    ].join("\n");

    if (formattedChats.length) {
      block += `\nchats:\n${formattedChats.join("\n")}`;
    }
    return block;
  },

  /**
   * Formats input context (memory summaries, browsing history, and past chats) and makes request for journey metadata inference.
   *
   * Follow-ups are empty when the prompt doesn't produce them.
   *
   * @param {Array<{memory: object, urls: Array<object>, chats: Array<object>}>} entries - Resolved journey inputs.
   * @param {JourneysGenerationRunStats} [stats] - Stats object to record telemetry information.
   * @returns {Promise<Array<{memoryId: string, headline: string, status: string, followups: string[]}>>}
   * @throws {Error} If prompt preparation or inference fails.
   */
  async _generateJourneyMetadata(entries, stats = {}) {
    if (!entries.length) {
      return [];
    }

    // Load prompts and build the conversation for inference
    const conversation = await lazy.buildConversation(
      lazy.MODEL_FEATURES.RESUME_ACTIVITY_CONVERSATION_STARTER,
      { flowId: null }
    );
    stats.inference_backend ??= conversation.engine?.backend;
    const [{ prompt: journeySystemPrompt }, { prompt: journeyUserPrompt }] =
      await Promise.all([
        lazy.loadPrompt(
          lazy.MODEL_FEATURES.RESUME_ACTIVITY_CONVERSATION_STARTER,
          {
            module: "system-instructions",
          }
        ),
        lazy.loadPrompt(
          lazy.MODEL_FEATURES.RESUME_ACTIVITY_CONVERSATION_STARTER,
          {
            module: "user-data",
          }
        ),
      ]);
    conversation.setSystemMessage(journeySystemPrompt);

    const memoryInput = entries.map((entry, index) =>
      this._buildMemoryInputBlock(entry, index)
    );

    const userDataMessage = lazy.renderPrompt(journeyUserPrompt, {
      memoryCount: memoryInput.length,
      memoryInput: memoryInput.join("\n\n"),
    });
    conversation.addUserMessage(userDataMessage);

    // SECURITY: the prompt mixes private user data (memory summaries, browsing
    // history, past chats) with untrusted webpage titles. The conversation is
    // single-shot and exposes no tools, so nothing can act on either, but the
    // flags must be accurate in case of later reuse of this conversation.
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();

    const runResult = await conversation.run({
      token: await lazy.AuthProvider.getToken(),
    });
    const journeysById = lazy.indexInferenceResultsById(
      this._unpackJsonArrayOutput(runResult)
    );

    const journeyMetadata = entries.map(({ memory }, index) => {
      const journey = journeysById.get(index);
      if (!journey) {
        return null;
      }
      return {
        memoryId: memory.id,
        headline: journey.headline.trim().replace(/[.!?;:,]+$/, ""),
        status: journey.status.trim().replace(/[.!?;:,]+$/, ""),
        followups: this._cleanFollowups(journey.followups),
      };
    });
    return journeyMetadata.filter(
      journey => journey?.headline && journey.status
    );
  },

  /**
   * Normalizes model follow-ups into values JourneyStore accepts.
   *
   * @param {*} raw - Model output for one journey's followups field.
   * @returns {string[]} At most MAX_NUM_FOLLOWUPS_PER_JOURNEY trimmed,
   *   deduplicated, nonblank strings; empty when raw is not an array.
   */
  _cleanFollowups(raw) {
    if (!Array.isArray(raw)) {
      return [];
    }
    const cleaned = raw
      .filter(item => typeof item === "string")
      .map(item => item.trim().replace(/[.!;:,]+$/, ""))
      .filter(Boolean);
    return [...new Set(cleaned)].slice(0, MAX_NUM_FOLLOWUPS_PER_JOURNEY);
  },

  _isJourneyLocaleSupported() {
    const appLocale = Services.locale.appLocale.toLowerCase();
    return JOURNEY_SUPPORTED_LOCALES.some(
      locale => appLocale === locale || appLocale.startsWith(`${locale}-`)
    );
  },

  _setLoadPromptForTesting(fn) {
    if (fn !== null) {
      _savedLoadPromptDescriptor = Object.getOwnPropertyDescriptor(
        lazy,
        "loadPrompt"
      );
      lazy.loadPrompt = fn;
    } else if (_savedLoadPromptDescriptor) {
      // eslint-disable-next-line mozilla/valid-lazy
      Object.defineProperty(lazy, "loadPrompt", _savedLoadPromptDescriptor);
      _savedLoadPromptDescriptor = null;
    }
  },

  _setGetConversationsByIdForTesting(fn) {
    if (fn !== null) {
      _savedGetConversationsByIdDescriptor = Object.getOwnPropertyDescriptor(
        lazy,
        "getConversationsById"
      );
      lazy.getConversationsById = fn;
    } else if (_savedGetConversationsByIdDescriptor) {
      // eslint-disable-next-line mozilla/valid-lazy
      Object.defineProperty(
        lazy,
        "getConversationsById",
        _savedGetConversationsByIdDescriptor
      );
      _savedGetConversationsByIdDescriptor = null;
    }
  },
};
