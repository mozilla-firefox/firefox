/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  TelemetryPromptEngine:
    "moz-src:///browser/components/aiwindow/models/TelemetryUtils.sys.mjs",
  submitTelemetryResult:
    "moz-src:///browser/components/aiwindow/models/TelemetryUtils.sys.mjs",
  openAIEngine:
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "console", function () {
  return console.createInstance({
    logModule: "LLMTelemetry",
    maxLogLevelPref: "browser.smartwindow.telemetry.logLevel",
  });
});

const COOLDOWN_UNTIL_PREF =
  "browser.smartwindow.llmTelemetry.rateLimitCooldownUntil";

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "requestGapMs",
  "browser.smartwindow.llmTelemetry.requestGapMs"
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "maxQueueLength",
  "browser.smartwindow.llmTelemetry.maxQueueLength"
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "maxRateLimitAttempts",
  "browser.smartwindow.llmTelemetry.maxRateLimitAttempts"
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "rateLimitBackoffMs",
  "browser.smartwindow.llmTelemetry.rateLimitBackoffMs"
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "cooldownUntil",
  COOLDOWN_UNTIL_PREF
);

/**
 * Shared in-memory queue of LLM-as-judge telemetry jobs, and the only sender
 * of judge requests. Jobs are sent one at a time in the order they arrive,
 * with a fixed gap after each request. On a 429 the queue backs off and
 * retries; if the server keeps rate limiting, every queued job is dropped so
 * producers can re-enqueue on their next run.
 */
export class TelemetryQueue {
  static #instance = null;

  /** @type {Array<{job: object, batch: object}>} */
  #entries = [];
  #timer = 0;
  #sending = false;
  #destroyed = false;
  // Starting from construction means the first request also waits one gap.
  #lastSendEnd = Date.now();
  #rateLimitAttempts = 0;

  /**
   * @returns {TelemetryQueue}
   */
  static get() {
    if (!this.#instance) {
      this.#instance = new TelemetryQueue();
    }
    return this.#instance;
  }

  /**
   * Adds as many jobs as fit to the end of the queue, in order.
   *
   * @param {object[]} jobs - Jobs from TelemetryEngine.buildTelemetryJobs
   * @returns {{unqueued: object[], sent: Promise<string[]>}} `unqueued` holds
   *   the jobs that didn't fit (all of them if the queue is shut down).
   *   `sent` resolves once every queued job has been sent or dropped, with
   *   the telemetry names of the jobs that were sent. Jobs dropped unsent
   *   (rate limited or shut down) are left out. A job whose request fails for
   *   another reason counts as sent, since retrying it would fail the same
   *   way.
   */
  enqueue(jobs) {
    if (this.#destroyed) {
      return { unqueued: jobs, sent: Promise.resolve([]) };
    }

    const room = Math.max(0, lazy.maxQueueLength - this.#entries.length);
    const toQueue = jobs.slice(0, room);
    const unqueued = jobs.slice(room);
    if (unqueued.length) {
      lazy.console.warn(
        `Telemetry queue is full; not queueing ${unqueued.length} jobs.`
      );
    }
    if (!toQueue.length) {
      return { unqueued, sent: Promise.resolve([]) };
    }

    const { promise, resolve } = Promise.withResolvers();
    const batch = { remaining: toQueue.length, sentNames: [], resolve };
    for (const job of toQueue) {
      this.#entries.push({ job, batch });
    }
    this.#scheduleNext();
    return { unqueued, sent: promise };
  }

  #scheduleNext() {
    if (
      this.#destroyed ||
      this.#timer ||
      this.#sending ||
      !this.#entries.length
    ) {
      return;
    }
    const now = Date.now();
    const delay = Math.max(
      0,
      this.#lastSendEnd + lazy.requestGapMs - now,
      lazy.cooldownUntil * 1000 - now
    );
    this.#timer = lazy.setTimeout(this.#sendNext, delay);
  }

  #sendNext = async () => {
    this.#timer = 0;
    if (Services.startup.shuttingDown) {
      this.destroy();
      return;
    }

    const entry = this.#entries.shift();
    this.#sending = true;
    try {
      const engine = await lazy.TelemetryPromptEngine.build(entry.job.judge);
      const result = await engine.run(entry.job.messages);
      lazy.submitTelemetryResult([
        { result, gleanMetadata: entry.job.gleanMetadata },
      ]);
      this.#rateLimitAttempts = 0;
      this.#finish(entry, true);
    } catch (error) {
      if (lazy.openAIEngine.is429Error(error)) {
        this.#onRateLimited(entry, error);
      } else {
        lazy.console.error(
          `Telemetry: evaluation failed for ${entry.job.gleanMetadata.telemetry_name}:`,
          error
        );
        this.#finish(entry, true);
      }
    } finally {
      this.#sending = false;
      this.#lastSendEnd = Date.now();
      this.#scheduleNext();
    }
  };

  /**
   * Backs off exponentially, saving the cooldown so a restart can't skip it,
   * and puts the job back at the front. Drops the whole queue once the
   * attempt limit is reached.
   *
   * @param {{job: object, batch: object}} entry - The rate-limited entry
   * @param {Error} error
   */
  #onRateLimited(entry, error) {
    if (this.#destroyed) {
      this.#finish(entry, false);
      return;
    }

    this.#rateLimitAttempts++;
    const backoffMs =
      lazy.rateLimitBackoffMs * 2 ** (this.#rateLimitAttempts - 1);
    Services.prefs.setIntPref(
      COOLDOWN_UNTIL_PREF,
      Math.ceil((Date.now() + backoffMs) / 1000)
    );

    if (this.#rateLimitAttempts >= lazy.maxRateLimitAttempts) {
      lazy.console.warn(
        "Telemetry: still rate limited; dropping queued jobs.",
        error
      );
      this.#rateLimitAttempts = 0;
      this.#finish(entry, false);
      this.#dropAll();
      return;
    }

    lazy.console.warn(`Telemetry: rate limited; retrying in ${backoffMs}ms.`);
    this.#entries.unshift(entry);
  }

  #finish({ job, batch }, sent) {
    if (sent) {
      batch.sentNames.push(job.gleanMetadata.telemetry_name);
    }
    if (--batch.remaining == 0) {
      batch.resolve(batch.sentNames);
    }
  }

  #dropAll() {
    for (const entry of this.#entries) {
      this.#finish(entry, false);
    }
    this.#entries = [];
  }

  destroy() {
    lazy.clearTimeout(this.#timer);
    this.#timer = 0;
    this.#destroyed = true;
    this.#dropAll();
    if (TelemetryQueue.#instance === this) {
      TelemetryQueue.#instance = null;
    }
  }
}
