/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  MemoriesManager:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs",
  getRecentChats:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesChatSource.sys.mjs",
  HISTORY:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  CONVERSATION:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  GENERATION_RUN_OUTCOME:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  GENERATION_RUN_ERROR_STAGE:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  GENERATION_RUN_MERGE_STATUS:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  MAINTENANCE_RUN_OUTCOME:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  GENERATION_RUN_ERROR_TYPE:
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs",
  setGenerationRunError:
    "moz-src:///browser/components/aiwindow/models/memories/Memories.sys.mjs",
  openAIEngine: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  DigestManager:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs",
  JourneyManager:
    "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyManager.sys.mjs",
  JourneyStore:
    "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyStore.sys.mjs",
  console() {
    return console.createInstance({
      logModule: "MemoriesSchedulers",
      maxLogLevelPref: "browser.smartwindow.memories.logLevel",
    });
  },
});

// Scheduler tick every 2 mins.
const MEMORIES_SCHEDULER_INTERVAL_MS = 2 * 60 * 1000;

// Cooldown period - don't run more than once every 4 hours.
const MEMORIES_SCHEDULER_COOLDOWN_MS = Services.prefs.getIntPref(
  "browser.smartwindow.memoriesSchedulerCooldownInMs",
  4 * 60 * 60 * 1000
);

// Maintenance cadence. Separate from the generation cooldown because
// maintenance makes no LLM call and must keep running when generation is idle.
const MEMORIES_MAINTENANCE_INTERVAL_MS = Services.prefs.getIntPref(
  "browser.smartwindow.memoriesMaintenanceIntervalInMs",
  4 * 60 * 60 * 1000
);

// Shorter back-off for transient (non-429) failures - retry sooner.
const MEMORIES_SCHEDULER_TRANSIENT_BACKOFF_MS = Services.prefs.getIntPref(
  "browser.smartwindow.memoriesSchedulerTransientBackoffInMs",
  15 * 60 * 1000
);

// Minimum recent visits (over the lookback window) required before browsing is
// worth processing at all.
const MIN_RECENT_VISITS = 10;
const MIN_RECENT_VISITS_DAYS = 60;

/**
 * Unified scheduler for memory generation from browsing AND chat activity.
 *
 * A single 2-minute interval evaluates one combined trigger: run the unified
 * session pipeline ({@link MemoriesManager.generateMemoriesFromSessions}) when
 * the cooldown has elapsed and EITHER enough new pages have been visited
 * (browsing, if enabled) OR enough new chat messages have accumulated
 * (conversation, if enabled). Each trigger is gated by its enablement pref, so
 * a chat-only or browsing-only user fires only on the relevant signal.
 *
 * The cooldown is keyed off when generation last ran (`last_generation_run_ts`),
 * which is persisted, so restarting the browser inside the cooldown window cannot
 * buy an extra round of LLM calls.
 *
 * Memory maintenance ({@link MemoriesManager.runMemoryMaintenance}) runs on the
 * same tick but its own clock, so ageing and decay deletion keep their cadence
 * even when nothing new is worth generating from.
 *
 * Public entry points are the static {@link maybeRunAndSchedule} and
 * {@link stop}; they manage a single instance.
 */
export class MemoriesSchedulers {
  #pagesVisited = 0;
  #intervalHandle = 0;
  #destroyed = false;
  #running = false;
  // Earliest time we'll attempt a run again after a budget-exceeded failure.
  // In-memory only: a browser restart resets this.
  #backoffUntilMs = 0;
  // Maintenance keeps its own in-memory, last-run watermark to ensure it runs
  // on the right cadence regardless of it generation runs
  #lastMaintenanceMs = 0;
  // When generation last ran, driving the cooldown. Mirrors the persisted
  // `last_generation_run_ts`.
  #lastGenerationMs = 0;
  /** @type {Promise<void> | null} */
  #initPromise = null;

  /** @type {MemoriesSchedulers | null} */
  static #instance = null;

  /**
   * Entry point to be called when an AI window becomes active. Starts (or
   * reuses) the scheduler if either memories source is enabled.
   *
   * @returns {MemoriesSchedulers|null}
   *          The scheduler instance if enabled, otherwise null.
   */
  static maybeRunAndSchedule() {
    if (!MemoriesSchedulers.#anySourceEnabled()) {
      lazy.console.debug(
        "Memory scheduler not started: no valid memory source"
      );
      return null;
    }
    if (!this.#instance) {
      this.#instance = new MemoriesSchedulers();
    }
    return this.#instance;
  }

  /**
   * Tears down the running scheduler, if any.
   */
  static stop() {
    this.#instance?.destroy();
  }

  static #anySourceEnabled() {
    return (
      lazy.MemoriesManager.shouldEnableMemoriesFromSchedulers(lazy.HISTORY) ||
      lazy.MemoriesManager.shouldEnableMemoriesFromSchedulers(lazy.CONVERSATION)
    );
  }

  /**
   * Creates a new scheduler instance.
   *
   * - Subscribes to Places "page-visited" notifications (browsing trigger).
   * - Runs immediately on first run, otherwise starts the interval timer.
   */
  constructor() {
    lazy.PlacesUtils.observers.addListener(
      ["page-visited"],
      this.#onPageVisited
    );
    this.#initPromise = this.#init();
    lazy.console.debug("Initialized");
  }

  async #init() {
    if (!MemoriesSchedulers.#anySourceEnabled()) {
      return;
    }

    const lastMemoryTs =
      (await lazy.MemoriesManager.getLastSessionMemoryTimestamp()) ?? 0;
    const isFirstRun = lastMemoryTs === 0;

    this.#lastGenerationMs =
      (await lazy.MemoriesManager.getLastGenerationRunTimestamp()) ?? 0;

    if (isFirstRun) {
      lazy.console.debug("First run detected; running immediately.");
      // #onInterval's finally will start the interval.
      await this.#onInterval();
    } else if (!this.#running && !this.#intervalHandle) {
      // A run started while we were awaiting above owns the interval instead;
      // its finally will start it.
      this.#startInterval();
    }
  }

  #startInterval() {
    if (this.#intervalHandle) {
      throw new Error(
        "Attempting to start an interval when one already existed"
      );
    }
    this.#intervalHandle = lazy.setInterval(
      this.#onInterval,
      MEMORIES_SCHEDULER_INTERVAL_MS
    );
  }

  #stopInterval() {
    if (this.#intervalHandle) {
      lazy.clearInterval(this.#intervalHandle);
      this.#intervalHandle = 0;
    }
  }

  /**
   * Places "page-visited" observer callback. Increments the counter of pages
   * visited since the last successful run (browsing trigger signal).
   */
  #onPageVisited = () => {
    this.#pagesVisited++;
  };

  /**
   * Decides whether the combined trigger is met for this tick.
   *
   * @param {boolean} historyEnabled
   * @param {boolean} conversationEnabled
   * @param {number} lastMemoryTs    Unified watermark in ms (0 on first run)
   * @param {boolean} isFirstRun
   * @returns {Promise<boolean>}
   */
  async #shouldRunGeneration(
    historyEnabled,
    conversationEnabled,
    lastMemoryTs,
    isFirstRun
  ) {
    if (historyEnabled) {
      if (isFirstRun) {
        // First run has no `#pagesVisited` delta yet: gate the existing history
        // backlog on `MIN_RECENT_VISITS` so we don't sessionize a near-empty
        // profile. This 60-day count is meaningful only here.
        const recentVisitCount = await lazy.MemoriesManager.countRecentVisits({
          days: MIN_RECENT_VISITS_DAYS,
        });
        if (recentVisitCount >= MIN_RECENT_VISITS) {
          lazy.console.debug(
            `Browsing trigger met on first run (recentVisits=${recentVisitCount}).`
          );
          return true;
        }
      } else if (this.#pagesVisited > 0) {
        // Subsequent runs: any new page visited since the last run. The
        // watermark + gate decide what is actually worth processing.
        lazy.console.debug(
          `Browsing trigger met (pagesVisited=${this.#pagesVisited}).`
        );
        return true;
      }
    }

    if (conversationEnabled) {
      // Any new chat message since the watermark is enough to consider a run;
      // the gate drops trivial chat-only sessions at no LLM cost.
      const chatMessagesSinceLastMemory = await lazy.getRecentChats(
        lazy.MemoriesManager.getSessionMemoryDeltaStartMs(lastMemoryTs)
      );
      if (chatMessagesSinceLastMemory.length) {
        lazy.console.debug(
          `Chat trigger met (newMessages=${chatMessagesSinceLastMemory.length}).`
        );
        return true;
      }
    }

    return false;
  }

  #onInterval = async () => {
    if (this.#destroyed) {
      lazy.console.warn("Interval fired after destroy; ignoring.");
      return;
    }

    // Re-check gating conditions on every tick (AIWindow may have closed, prefs
    // may have changed).
    const historyEnabled =
      lazy.MemoriesManager.shouldEnableMemoriesFromSchedulers(lazy.HISTORY);
    const conversationEnabled =
      lazy.MemoriesManager.shouldEnableMemoriesFromSchedulers(
        lazy.CONVERSATION
      );
    if (!historyEnabled && !conversationEnabled) {
      lazy.console.debug(
        "Memories schedulers no longer enabled; stopping scheduler."
      );
      this.destroy();
      return;
    }

    if (this.#running) {
      lazy.console.debug(
        "Skipping run because a previous run is still in progress."
      );
      return;
    }

    if (this.#backoffUntilMs && Date.now() < this.#backoffUntilMs) {
      const remainingMin = Math.ceil(
        (this.#backoffUntilMs - Date.now()) / (60 * 1000)
      );
      lazy.console.debug(
        `In budget-exceeded backoff for another ${remainingMin}m; skipping.`
      );
      return;
    }

    this.#running = true;
    this.#stopInterval();

    /** @type {import("./MemoriesConstants.sys.mjs").MemoriesGenerationRunStats | null} */
    let runStats = null;
    // Records all core generation pipeline steps (initial list and filtering) finished.
    let runStepsDone = false;
    try {
      const now = Date.now();

      // Maintenance is on its own clock, so it runs regardless of the cooldown
      // and evidence accumulation checks that gate generation and merging.
      if (now - this.#lastMaintenanceMs >= MEMORIES_MAINTENANCE_INTERVAL_MS) {
        /** @type {import("./MemoriesConstants.sys.mjs").MemoriesMaintenanceRunStats} */
        const maintenanceStats = {};
        try {
          lazy.console.debug("Running memories maintenance...");
          await lazy.MemoriesManager.runMemoryMaintenance({
            stats: maintenanceStats,
          });
          lazy.console.debug("Memories maintenance complete.");
        } catch (error) {
          lazy.console.error("Failed to run memories maintenance", error);
          // Records an error outside those runMemoryMaintenance handles
          maintenanceStats.outcome ??= lazy.MAINTENANCE_RUN_OUTCOME.ERROR;
          maintenanceStats.error_type ??=
            lazy.GENERATION_RUN_ERROR_TYPE.FIREFOX_INTERNAL;
        } finally {
          maintenanceStats.memories_after = await this.#countForStats(
            async () =>
              (
                await lazy.MemoriesManager.getAllMemories({
                  includeSoftDeleted: true,
                })
              ).length,
            "memories"
          );
          Glean.smartWindow.memoriesMaintenanceRun.record(maintenanceStats);
        }
        /** @type {import("./MemoriesConstants.sys.mjs").JourneysMaintenanceRunStats} */
        const journeyMaintenanceStats = {};
        let recordJourneyMaintenance = true;
        try {
          lazy.console.debug("Running journey maintenance...");
          const { removed, isLocaleSupported } =
            await lazy.JourneyManager.runJourneyMaintenance({
              stats: journeyMaintenanceStats,
            });
          // Only record telemetry if the locale supports Journeys
          recordJourneyMaintenance = isLocaleSupported;
          journeyMaintenanceStats.journeys_removed = removed;
          journeyMaintenanceStats.outcome =
            lazy.MAINTENANCE_RUN_OUTCOME.SUCCESS;
          lazy.console.debug("Journey maintenance complete.");
        } catch (error) {
          lazy.console.error("Failed to run journey maintenance", error);
          journeyMaintenanceStats.outcome = lazy.MAINTENANCE_RUN_OUTCOME.ERROR;
          journeyMaintenanceStats.error_type =
            lazy.GENERATION_RUN_ERROR_TYPE.FIREFOX_INTERNAL;
        } finally {
          this.#lastMaintenanceMs = now;
          if (recordJourneyMaintenance) {
            journeyMaintenanceStats.journeys_after = await this.#countForStats(
              async () => (await lazy.JourneyStore.getAll()).length,
              "journeys"
            );
            journeyMaintenanceStats.journeys_eligible_after =
              await this.#countForStats(
                () => lazy.JourneyManager.countEligibleJourneys(),
                "journeys"
              );
            Glean.smartWindow.journeysMaintenanceRun.record(
              journeyMaintenanceStats
            );
          }
        }
      } else {
        lazy.console.debug(
          `Maintenance cooldown not met; last run was ${(
            (now - this.#lastMaintenanceMs) /
            (60 * 1000)
          ).toFixed(1)}m ago (<${Math.floor(
            MEMORIES_MAINTENANCE_INTERVAL_MS / (60 * 60 * 1000)
          )}h). Skipping.`
        );
      }

      const lastMemoryTs =
        (await lazy.MemoriesManager.getLastSessionMemoryTimestamp()) ?? 0;
      const isFirstRun = lastMemoryTs === 0;

      // Cooldown check - keep accumulating pagesVisited until eligible.
      if (
        this.#lastGenerationMs &&
        now - this.#lastGenerationMs < MEMORIES_SCHEDULER_COOLDOWN_MS
      ) {
        lazy.console.debug(
          `Cooldown not met; last run was ${Math.floor(
            (now - this.#lastGenerationMs) / (60 * 1000)
          )}m ago (<${Math.floor(
            MEMORIES_SCHEDULER_COOLDOWN_MS / (60 * 60 * 1000)
          )}h). Skipping. pagesVisited=${this.#pagesVisited}`
        );
        return;
      }

      const shouldRunGeneration = await this.#shouldRunGeneration(
        historyEnabled,
        conversationEnabled,
        lastMemoryTs,
        isFirstRun
      );
      // If not enough evidence accumulated on this cycle, re-arm the trigger and wait {@link MEMORIES_SCHEDULER_COOLDOWN_MS}
      if (!shouldRunGeneration) {
        lazy.console.debug("No trigger met this interval; skipping.");
        Glean.smartWindow.memoriesGenerationRun.record({
          generation_triggered: false,
        });
        this.#lastGenerationMs = Date.now();
        await lazy.MemoriesManager.setLastGenerationRunTimestamp(
          this.#lastGenerationMs
        );
        return;
      }

      // Run memories generation
      lazy.console.debug("Generating memories from sessions...");
      runStats = {
        generation_triggered: true,
        memories_before: await this.#countForStats(
          async () => (await lazy.MemoriesManager.getAllMemories()).length,
          "memories"
        ),
      };
      const persistedMemories =
        await lazy.MemoriesManager.generateMemoriesFromSessions({
          stats: runStats,
        });
      this.#lastGenerationMs = Date.now();
      await lazy.MemoriesManager.setLastGenerationRunTimestamp(
        this.#lastGenerationMs
      );
      this.#pagesVisited = 0;
      lazy.console.debug("Memories generation complete.");

      // Run merge memories if there's something new to merge
      // This **is** conditioned on the same checks as generation because we should
      // only try to merge memories when there are more memories that haven't been
      // through a merge pass, and it requires an LLM call
      if (persistedMemories.length) {
        lazy.console.debug("Merging memories...");
        await lazy.MemoriesManager.mergeMemories({ stats: runStats });
        lazy.console.debug("Merging memories complete.");
        runStats.outcome ??= lazy.GENERATION_RUN_OUTCOME.SUCCESS;
      } else {
        lazy.console.debug("No new memories generated; skipping merge step.");
        runStats.merge_status =
          runStats.outcome === lazy.GENERATION_RUN_OUTCOME.ERROR
            ? lazy.GENERATION_RUN_MERGE_STATUS.NOT_REACHED
            : lazy.GENERATION_RUN_MERGE_STATUS.NOT_RUN;
      }

      runStepsDone = true;

      // Journeys and digests are independent features, so a failure in one
      // does not skip the other. Their errors are rethrown once both have run.
      const featureErrors = [];

      const postMergeMemories = await lazy.MemoriesManager.getAllMemories({
        includeSoftDeleted: false,
      });
      if (postMergeMemories.length) {
        // Generate novel journey metadata.
        lazy.console.debug("Generating novel journey metadata...");
        /** @type {import("./MemoriesConstants.sys.mjs").JourneysGenerationRunStats} */
        const journeyStats = {};
        try {
          await lazy.JourneyManager.generateAndPersistJourneys(
            postMergeMemories,
            { stats: journeyStats }
          );
        } catch (error) {
          // Records an error outside those generateAndPersistJourneys handles
          lazy.setGenerationRunError(
            journeyStats,
            lazy.GENERATION_RUN_ERROR_STAGE.OTHER,
            error
          );
          featureErrors.push(error);
        } finally {
          // No outcome means the run was skipped for an unsupported locale
          if (journeyStats.outcome) {
            journeyStats.journeys_eligible_after = await this.#countForStats(
              () => lazy.JourneyManager.countEligibleJourneys(),
              "journeys"
            );
            Glean.smartWindow.journeysGenerationRun.record(journeyStats);
          }
        }
        lazy.console.debug("Journey metadata generation complete.");

        // Generate digest suggestions.
        lazy.console.debug("Generating digest suggestions...");
        try {
          await lazy.DigestManager.generateAndPersistDigestSuggestions();
          lazy.console.debug("Digest suggestion generation complete.");
        } catch (error) {
          featureErrors.push(error);
        }
      } else {
        lazy.console.debug(
          "No eligible memories; skipping journey metadata and digest suggestion generation."
        );
      }

      if (featureErrors.length) {
        // Rethrow the feature error that sets the longest backoff and log the rest
        const error =
          featureErrors.find(e => lazy.openAIEngine.is429Error(e)) ??
          featureErrors.find(e => lazy.openAIEngine.isRetryableError(e)) ??
          featureErrors[0];
        for (const other of featureErrors) {
          if (other !== error) {
            lazy.console.error("Memories feature generation failed", other);
          }
        }
        throw error;
      }
    } catch (error) {
      if (runStats && !runStepsDone) {
        // Records some additional error outside those the individual steps handle
        lazy.setGenerationRunError(
          runStats,
          lazy.GENERATION_RUN_ERROR_STAGE.OTHER,
          error
        );
      }
      if (lazy.openAIEngine.is429Error(error)) {
        this.#backoffUntilMs = Date.now() + MEMORIES_SCHEDULER_COOLDOWN_MS;
        lazy.console.warn(
          `Rate limited (HTTP 429); deferring next memories run by ${Math.floor(
            MEMORIES_SCHEDULER_COOLDOWN_MS / (60 * 60 * 1000)
          )}h.`
        );
      } else if (lazy.openAIEngine.isRetryableError(error)) {
        this.#backoffUntilMs =
          Date.now() + MEMORIES_SCHEDULER_TRANSIENT_BACKOFF_MS;
        lazy.console.warn(
          `Transient LLM error; deferring next memories run by ${Math.floor(
            MEMORIES_SCHEDULER_TRANSIENT_BACKOFF_MS / (60 * 1000)
          )}m.`,
          error
        );
      } else {
        lazy.console.error(
          `Memories pipeline failed; deferring next memories run by ${Math.floor(
            MEMORIES_SCHEDULER_COOLDOWN_MS / (60 * 60 * 1000)
          )}h.`,
          error
        );
        // Permanent failures (e.g. ML engine creation) won't clear on the next
        // tick, so wait out the full cooldown rather than retrying every tick.
        this.#lastGenerationMs = Date.now();
        try {
          await lazy.MemoriesManager.setLastGenerationRunTimestamp(
            this.#lastGenerationMs
          );
        } catch (persistError) {
          lazy.console.error(
            "Failed to persist last generation run timestamp",
            persistError
          );
        }
      }
    } finally {
      if (runStats) {
        // Gather final telemetry stats before wrapping up
        runStats.merge_status ??= lazy.GENERATION_RUN_MERGE_STATUS.NOT_REACHED;
        runStats.memories_after = await this.#countForStats(
          async () => (await lazy.MemoriesManager.getAllMemories()).length,
          "memories"
        );
        Glean.smartWindow.memoriesGenerationRun.record(runStats);
      }
      this.#running = false;
      if (!this.#destroyed && MemoriesSchedulers.#anySourceEnabled()) {
        this.#startInterval();
      }
    }
  };

  /**
   * Runs a count for run telemetry, logging failures instead of throwing.
   *
   * @param {() => Promise<number>} countFn Returns the count.
   * @param {string} label What is counted, for the error message.
   * @returns {Promise<number|undefined>} The count, or undefined if it failed.
   */
  async #countForStats(countFn, label) {
    try {
      return await countFn();
    } catch (error) {
      lazy.console.error(`Failed to count ${label} for telemetry`, error);
      return undefined;
    }
  }

  /**
   * Cleans up scheduler resources: stops the interval, unsubscribes from Places
   * notifications, and marks the scheduler destroyed so future ticks are
   * ignored.
   */
  destroy() {
    this.#stopInterval();
    lazy.PlacesUtils.observers.removeListener(
      ["page-visited"],
      this.#onPageVisited
    );
    this.#destroyed = true;
    MemoriesSchedulers.#instance = null;
    lazy.console.debug("Destroyed");
  }

  /**
   * Testing helper: set pagesVisited count. Not used in production code.
   *
   * @param {number} count
   */
  setPagesVisitedForTesting(count) {
    this.#pagesVisited = count;
  }

  /**
   * Testing helper: set the backoff deadline (ms since epoch). Pass 0 to clear.
   * Not used in production code.
   *
   * @param {number} untilMs
   */
  setBackoffUntilMsForTesting(untilMs) {
    this.#backoffUntilMs = untilMs;
  }

  /**
   * Testing helper: set the last-maintenance timestamp (ms since epoch). Pass 0
   * to force maintenance on the next tick. Not used in production code.
   *
   * @param {number} ms
   */
  setLastMaintenanceMsForTesting(ms) {
    this.#lastMaintenanceMs = ms;
  }

  /**
   * Testing helper: set the last-generation timestamp (ms since epoch). Pass 0
   * to clear the cooldown. Not used in production code.
   *
   * @param {number} ms
   */
  setLastGenerationMsForTesting(ms) {
    this.#lastGenerationMs = ms;
  }

  /**
   * Testing helper: runs the interval handler once immediately. Not used in
   * production code.
   */
  async runNowForTesting() {
    await this.#initPromise;
    await this.#onInterval();
  }
}
