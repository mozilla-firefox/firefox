/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  ChatStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
  TelemetryEngine:
    "moz-src:///browser/components/aiwindow/models/TelemetryUtils.sys.mjs",
  TelemetryQueue:
    "moz-src:///browser/components/aiwindow/models/TelemetryQueue.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  conversationGapMs: {
    pref: "browser.smartwindow.llmTelemetry.conversationGapMs",
  },
  console() {
    return console.createInstance({
      logModule: "LLMTelemetry",
      maxLogLevelPref: "browser.smartwindow.telemetry.logLevel",
    });
  },
});

const LAST_RUN_PREF = "browser.smartwindow.lastLLMTelemetryRunTime";
const SCHEDULER_POLL_INTERVAL_MS = 2 * 60 * 1000;
const SCHEDULER_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * Schedules periodic LLM-based telemetry jobs
 *
 */
export class TelemetryScheduler {
  #intervalHandle = 0;
  #destroyed = false;
  #running = false;
  #gapTimer = 0;
  #gapResolve = null;

  static #instance = null;

  /**
   * Initializes the scheduler.
   *
   * This should be called from startup/feature initialization code.
   *
   * @returns {TelemetryScheduler}
   *          The scheduler instance.
   */
  static maybeInit() {
    if (!this.#instance) {
      this.#instance = new TelemetryScheduler();
    }

    return this.#instance;
  }

  /**
   * Creates a new scheduler instance.
   *
   * The constructor:
   * - Starts the periodic interval timer.
   */
  constructor() {
    // run immediately (first run) or just start the interval.
    void this.#init();
    lazy.console.debug("Initialized");
  }

  /**
   * initializer for the telemetry scheduler.
   *
   * - Otherwise, starts the periodic interval timer.
   *
   * @private
   * @returns {Promise<void>}
   */
  async #init() {
    const isFirstRun = Services.prefs.getIntPref(LAST_RUN_PREF, 0) === 0;

    if (isFirstRun) {
      lazy.console.debug("First run detected; running immediately.");
      // #onInterval's finally will start the interval
      await this.#onInterval();
    } else {
      this.#startInterval();
    }
  }

  /**
   * Starts the interval that periodically evaluates to check to see
   * if SCHEDULER_COOLDOWN_MS has passed since running end-of-conversation
   * telemetry
   *
   * @throws {Error} If an interval is already running.
   */
  #startInterval() {
    if (this.#intervalHandle) {
      throw new Error(
        "Attempting to start an interval when one already existed"
      );
    }
    this.#intervalHandle = lazy.setInterval(
      this.#onInterval,
      SCHEDULER_POLL_INTERVAL_MS
    );
  }

  /**
   * Stops the currently running interval, if any.
   */
  #stopInterval() {
    if (this.#intervalHandle) {
      lazy.clearInterval(this.#intervalHandle);
      this.#intervalHandle = 0;
    }
  }
  /**
   * Periodic interval handler.
   *
   * @private
   * @returns {Promise<void>} Resolves once the interval run completes.
   */
  #onInterval = async () => {
    if (this.#destroyed) {
      lazy.console.warn("Interval fired after destroy; ignoring.");
      return;
    }

    if (Services.startup.shuttingDown) {
      return;
    }

    if (this.#running) {
      lazy.console.debug(
        "Skipping run because a previous run is still in progress."
      );
      return;
    }

    // check to see if the last run was less than SCHEDULER_COOLDOWN_MS - if yes, return
    const lastRun = Services.prefs.getIntPref(LAST_RUN_PREF, 0) * 1000; // back to ms
    if (Date.now() - lastRun < SCHEDULER_COOLDOWN_MS) {
      return;
    }

    this.#running = true;
    this.#stopInterval();
    const intervalStart = ChromeUtils.now();

    try {
      // run telemetry
      const conversationsToRun =
        await lazy.ChatStore.getConversationsForTelemetry();
      lazy.console.debug(
        `LLM-telemetry -- found ${conversationsToRun.length} records`
      );
      const telemetryEngine = new lazy.TelemetryEngine();
      const queue = lazy.TelemetryQueue.get();

      lazy.console.debug("Running LLM-telemetry");
      let needsGap = false;
      for (const conversationObj of conversationsToRun) {
        if (needsGap) {
          await this.#waitBetweenConversations();
          needsGap = false;
        }
        if (this.#destroyed) {
          break;
        }
        try {
          const { telemetryJobs, promptsCompleted } = conversationObj;
          const telemetryNames = Object.keys(telemetryJobs).filter(
            name => !(promptsCompleted[name] >= telemetryJobs[name])
          );
          const conversation = await lazy.ChatStore.findConversationById(
            conversationObj.convId
          );
          if (!conversation) {
            await lazy.ChatStore.markLLMTelemetryProcessed(
              conversationObj.convId,
              conversationObj.telemetryJobs,
              conversationObj.turnIndex
            );
            continue;
          }
          const jobs = await telemetryEngine.buildTelemetryJobs(conversation, {
            type: conversationObj.type,
            event: conversationObj.event,
            telemetryNames,
            samplingProbabilities: conversationObj.telemetryProbs,
            triggers: conversationObj.triggers ?? [],
            model: conversationObj.modelId,
          });
          // Enqueue one conversation at a time so chat never holds more than a
          // conversation's worth of queue slots, and other features' jobs can
          // be sent in between.
          const { unqueued, sent } = queue.enqueue(jobs);
          const sentNames = await sent;
          needsGap = !!sentNames.length;
          if (sentNames.length) {
            await lazy.ChatStore.addLLMTelemetryPromptsCompleted(
              conversationObj.convId,
              Object.fromEntries(
                sentNames.map(name => [name, telemetryJobs[name]])
              )
            );
          }
          if (unqueued.length || sentNames.length < jobs.length) {
            // The queue was full, rate limited or shut down; keep this and
            // the remaining conversations for the next run. Only the jobs
            // that weren't sent are retried then.
            lazy.console.warn(
              `Telemetry for conversation ${conversationObj.convId} was not sent; stopping until the next run.`
            );
            break;
          }
          await lazy.ChatStore.markLLMTelemetryProcessed(
            conversationObj.convId,
            conversationObj.telemetryJobs,
            conversation.currentTurnIndex()
          );
        } catch (error) {
          lazy.console.error(
            `Failed to generate llm telemetry for conversation ${conversationObj.convId}`,
            error
          );
        }
      }
    } catch (error) {
      lazy.console.error("Failed to generate llm telemetry records", error);
    } finally {
      ChromeUtils.addProfilerMarker(
        "SmartWindow",
        { startTime: intervalStart },
        "LLMaJTelemetryManager"
      );
      if (!Services.startup.shuttingDown) {
        Services.prefs.setIntPref(LAST_RUN_PREF, Math.floor(Date.now() / 1000));
        if (!this.#destroyed) {
          this.#startInterval();
        }
      }
      this.#running = false;
    }
  };

  /**
   * Waits the configured gap before the next conversation is queued. Resolves
   * early if the scheduler is destroyed.
   *
   * @returns {Promise<void>}
   */
  #waitBetweenConversations() {
    return new Promise(resolve => {
      this.#gapResolve = resolve;
      this.#gapTimer = lazy.setTimeout(() => {
        this.#gapTimer = 0;
        this.#gapResolve = null;
        resolve();
      }, lazy.conversationGapMs);
    });
  }

  destroy() {
    this.#stopInterval();
    this.#destroyed = true;
    lazy.clearTimeout(this.#gapTimer);
    this.#gapTimer = 0;
    this.#gapResolve?.();
    this.#gapResolve = null;
    TelemetryScheduler.#instance = null;
    lazy.console.debug("Destroyed");
  }
}
