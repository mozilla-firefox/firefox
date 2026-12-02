/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// @ts-nocheck - TODO - Remove this to type check this file.

const lazy = {};

ChromeUtils.defineLazyGetter(lazy, "console", () => {
  return console.createInstance({
    maxLogLevelPref: "browser.ml.logLevel",
    logModule: "MLTelemetry",
  });
});

/**
 * The step of an engine creation an attempt failed at; see failed_step in
 * metrics.yaml.
 *
 * @typedef {"model-download" | "model-cache" | "runtime-load" | "model-load"} FailedStep
 */

/**
 * MLTelemetry provides a mechanism tracking a "flow" of operations
 * related to a machine learning feature. A flow is a sequence of related
 * events that represent a single, complete user-level operation, for example
 * generating a summary for a page.
 *
 * This class uses a correlation ID pattern where flowId is passed to each
 * method, allowing flexible tracking across different parts of the system.
 */
export class MLTelemetry {
  static #systemMemoryMB = Math.round(
    Services.sysinfo.getProperty("memsize") / 1024 / 1024
  );

  /** Error names come from any thrown value; only identifiers are recorded. */
  static ERROR_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

  /** Backends report free strings; only short lowercase names are recorded. */
  static FINISH_REASON_PATTERN = /^[a-z][a-z_-]{0,31}$/;

  /** @type {WeakMap<object, FailedStep>} */
  static #failedSteps = new WeakMap();

  /** The flowId of a run that belongs to no flow. */
  static NO_FLOW = Symbol("MLTelemetry.NO_FLOW");

  /** @type {string} */
  #flowId;
  /** @type {string|undefined} */
  #featureId;
  /** @type {string|undefined} */
  #hostProcess;

  /**
   * Creates a new MLTelemetry instance.
   *
   * @param {object} [options] - Configuration options.
   * @param {string | null} [options.featureId] - The identifier for the ML feature.
   * @param {string | null} [options.flowId] - An optional unique identifier for
   * this flow. If not provided, a new UUID will be generated.
   * @param {string} [options.hostProcess] - The process serving the engine,
   * "inference" or "hwinference"; see host_process in metrics.yaml.
   */
  constructor(options = {}) {
    this.#featureId = options.featureId;
    this.#flowId = options.flowId || crypto.randomUUID();
    this.#hostProcess = options.hostProcess;

    this.logEventToConsole(this.constructor, {
      featureId: this.#featureId,
      flowId: this.#flowId,
    });
  }

  /**
   * The unique identifier for this flow.
   *
   * @returns {string} The flow ID.
   */
  get flowId() {
    return this.#flowId;
  }

  /**
   * The feature identifier for this telemetry instance.
   *
   * @returns {string} The feature ID.
   */
  get featureId() {
    return this.#featureId;
  }

  /**
   * The purpose option of an engine, defaulting to its feature id.
   *
   * @param {{ purpose?: string | null, featureId?: string | null }} options -
   *   The options of the engine.
   * @returns {string | null}
   */
  static enginePurpose(options) {
    return options.purpose ?? options.featureId ?? null;
  }

  /**
   * Checks the flowId option of a run, before the run starts.
   *
   * @param {unknown} flowId
   * @throws {TypeError} Unless it is undefined, a non-empty string or NO_FLOW.
   */
  static checkRunFlowId(flowId) {
    if (
      flowId !== undefined &&
      flowId !== MLTelemetry.NO_FLOW &&
      !(typeof flowId === "string" && flowId)
    ) {
      throw new TypeError(
        `A run's flowId is a non-empty string or MLTelemetry.NO_FLOW, not ${String(flowId)}`
      );
    }
  }

  /**
   * Tags an error with the step of engine creation that threw it.
   *
   * @param {unknown} error
   * @param {FailedStep} step
   */
  static setFailedStep(error, step) {
    if (error && typeof error === "object") {
      MLTelemetry.#failedSteps.set(error, step);
    }
  }

  /**
   * @param {unknown} error
   * @returns {FailedStep | null} The step setFailedStep tagged `error` with.
   */
  static failedStep(error) {
    return MLTelemetry.#failedSteps.get(/** @type {object} */ (error)) ?? null;
  }

  /**
   * The name of an error, or "Error" when it has no valid name.
   *
   * @param {unknown} error
   * @returns {string}
   */
  static errorName(error) {
    const name = /** @type {any} */ (error)?.name;
    return typeof name === "string" && MLTelemetry.ERROR_NAME_PATTERN.test(name)
      ? name
      : "Error";
  }

  /**
   * Logs a debug message to the browser console, prefixed with the flow ID.
   *
   * @param {object} caller - The calling function or class.
   * @param {object} [data] - Optional data to be JSON-stringified and logged.
   */
  logEventToConsole(caller, data) {
    const flowId = data?.flowId || this.#flowId;
    const id = flowId.substring(0, 5);
    lazy.console.debug("flowId[%s]: %s", id, caller.name, data);
  }

  /**
   * Records the engine_creation event of an attempt to create an engine.
   *
   * @param {object} options
   * @param {string} [options.flowId] - The flow ID. Uses instance flowId if not provided.
   * @param {string | null} options.engineId
   * @param {string | null} [options.modelId]
   * @param {string | null} [options.backend]
   * @param {string | null} [options.purpose] - The purpose the engine is created with.
   * @param {number | null} [options.duration] - How long the attempt took, in milliseconds.
   * @param {string | null} [options.deviceKind] - Kind of the device that loaded the model.
   * @param {unknown} [options.error] - The error the attempt threw.
   * @param {boolean} [options.aborted] - Whether the caller aborted the attempt.
   * @param {FailedStep | null} [options.failedStep]
   */
  recordEngineCreation({
    flowId = this.#flowId,
    engineId,
    modelId = null,
    backend = null,
    purpose = null,
    duration = null,
    deviceKind = null,
    error = null,
    aborted = false,
    failedStep = null,
  }) {
    let outcome = "success";
    if (aborted) {
      outcome = "aborted";
    } else if (error !== null) {
      outcome = "error";
    }
    const extra = {
      flow_id: flowId,
      host_process: this.#hostProcess,
      engine_id: engineId,
      model_id: modelId,
      backend,
      purpose,
      device_kind: deviceKind,
      duration: duration === null ? null : Math.round(duration),
      outcome,
      error: outcome === "error" ? MLTelemetry.errorName(error) : null,
      failed_step: outcome === "error" ? failedStep : null,
    };
    Glean.firefoxAiRuntime.engineCreation.record(extra);
    this.logEventToConsole(this.recordEngineCreation, extra);
  }

  /**
   * Records an engine run event.
   *
   * See firefox.ai.runtime.engine_run in toolkit/components/ml/metrics.yaml for
   * documentation on each of the parameters here.
   *
   * @param {object} options - Engine run options.
   * @param {string} options.engineId
   * @param {string | null} options.modelId
   * @param {string | null} options.backend
   * @param {number} options.beforeRun
   * @param {{cpuTime: number | null, memory: number | null}} [options.resourcesBefore]
   * @param {{cpuTime: number | null, memory: number | null}} [options.resourcesAfter]
   * @param {number | null} [options.inputTokens]
   * @param {number | null} [options.cachedInputTokens]
   * @param {number | null} [options.outputTokens]
   * @param {number | null} [options.timeToFirstChunk]
   * @param {number | null} [options.averageChunkTime]
   * @param {string | null} [options.finishReason] - Why the generation
   *   stopped, as the backend reports it.
   * @param {string | null} [options.backendSourceRevision]
   * @param {string | null} [options.deviceKind]
   * @param {string | symbol} [options.flowId] - The flow of the run.
   *   Defaults to the instance's flow. NO_FLOW records none.
   * @param {string | null} [options.purpose] - The purpose of the run.
   * @param {unknown} [options.error] - The error the run threw.
   * @param {boolean} [options.aborted] - Whether the caller aborted the run.
   */
  recordEngineRun({
    engineId,
    modelId,
    backend,
    beforeRun,
    resourcesBefore,
    resourcesAfter,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    timeToFirstChunk = null,
    averageChunkTime = null,
    finishReason = null,
    backendSourceRevision = null,
    deviceKind = null,
    flowId = this.#flowId,
    purpose = null,
    error = null,
    aborted = false,
  }) {
    let outcome = "success";
    let errorName = null;
    let httpStatus = null;
    if (aborted) {
      outcome = "aborted";
    } else if (error !== null) {
      const { status } = /** @type {any} */ (error);
      httpStatus = Number.isInteger(status) ? status : null;
      if (httpStatus === 429) {
        outcome = "limited";
      } else {
        outcome = "error";
        errorName = MLTelemetry.errorName(error);
      }
    }

    let cpuMilliseconds = null;
    const wallMilliseconds = ChromeUtils.now() - beforeRun;
    const memoryBytes = resourcesAfter?.memory ?? null;
    if (resourcesAfter?.cpuTime != null && resourcesBefore?.cpuTime != null) {
      cpuMilliseconds = resourcesAfter.cpuTime - resourcesBefore.cpuTime;
    }

    /**
     * Round a potentially null number, preserving null for telemetry results.
     *
     * @param {number | null} number
     */
    function round(number) {
      if (number == null) {
        return null;
      }
      return Math.round(number);
    }

    const payload = {
      flow_id: flowId === MLTelemetry.NO_FLOW ? null : flowId,
      cpu_milliseconds: round(cpuMilliseconds),
      wall_milliseconds: round(wallMilliseconds),
      memory_bytes: round(memoryBytes),
      purpose,
      outcome,
      error: errorName,
      http_status: httpStatus,
      engine_id: engineId,
      model_id: modelId,
      backend,
      backend_source_revision: backendSourceRevision,
      device_kind: deviceKind,
      // Specifically use the "||" operator since Glean expects "null" rather than
      // "undefined". When the counts are 0, this can mean nothing was generated for
      // the counts. We should count these as null.
      input_tokens: inputTokens || null,
      cached_input_tokens: cachedInputTokens || null,
      output_tokens: outputTokens || null,
      time_to_first_chunk: round(timeToFirstChunk),
      average_chunk_time: round(averageChunkTime),
      finish_reason:
        typeof finishReason === "string" &&
        MLTelemetry.FINISH_REASON_PATTERN.test(finishReason)
          ? finishReason
          : null,
      system_memory_mb: MLTelemetry.#systemMemoryMB,
      host_process: this.#hostProcess,
    };

    Glean.firefoxAiRuntime.engineRun.record(payload);

    this.logEventToConsole(this.recordEngineRun, payload);
  }
}
