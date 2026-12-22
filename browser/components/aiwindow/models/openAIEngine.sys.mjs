/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * @import { PipelineOptions } from "chrome://global/content/ml/EngineProcess.sys.mjs"
 */

import { AccessService } from "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs";
import { AuthProvider } from "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs";
import { createEngine } from "chrome://global/content/ml/EngineProcess.sys.mjs";
import { MLTelemetry } from "chrome://global/content/ml/MLTelemetry.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const APIKEY_PREF = "browser.smartwindow.apiKey";
const ENDPOINT_PREF = "browser.smartwindow.endpoint";
const CUSTOM_ENDPOINT_PREF = "browser.smartwindow.customEndpoint";
const MLPA_MOCK_ERROR_PREF = "browser.smartwindow.mlpa.mockError";
const MLPA_FASTLY_KEY_PREF = "browser.smartwindow.mlpa.fastlyKey";
const CUSTOM_MODEL_CHOICE_ID = "0";
const DEFAULT_ENGINE_ID = "smart-openai";

const BACKEND = Object.freeze({
  MLPA: "mlpa",
  CUSTOM: "custom",
  ON_DEVICE: "on_device",
});

/**
 * Transport for AI Window LLM calls against an OpenAI-style backend.
 */
export class openAIEngine {
  /**
   * Exposing createEngine for testing purposes.
   */
  static _createEngine = createEngine;

  /**
   * Main feature name. Retained on the instance so _recreateEngine() can
   * rebuild after 401 retry without the caller re-supplying it.
   *
   * @type {string | null}
   */
  feature = null;

  /**
   * Resolved model name for LLM inference. Retained on the instance for
   * _recreateEngine() (same reason as `feature`).
   *
   * @type {string | null}
   */
  model = null;

  /**
   * Model choice the engine was built for.
   *
   * @type {string | null}
   */
  modelChoiceId = null;

  /**
   * Engine ID used for creating the engine instance
   *
   * @type {string | null}
   */
  #engineId = null;

  /**
   * Service type used for creating the engine instance
   *
   * @type {string | null}
   */
  #serviceType = null;

  /**
   * Purpose used for creating the engine instance
   *
   * @type {string | null}
   */
  #purpose = null;

  /**
   * Flow ID for correlating frontend and backend telemetry.
   *
   * @type {string | null}
   */
  #flowId = null;

  /** The flowId of this engine's runs. */
  get #runFlowId() {
    return this.#flowId ?? MLTelemetry.NO_FLOW;
  }

  /**
   * Base URL for this engine instance. Resolved during build time from
   * the selected model choice.
   *
   * @type {string | null}
   */
  #baseURL = null;

  /**
   * Resolved API key for this engine instance.
   *
   * @type {string | null}
   */
  #apiKey = null;

  /**
   * Whether the engine runs on device, where the token retry doesn't apply.
   *
   * @type {boolean}
   */
  #onDevice = false;

  /**
   * Number of retry attempts the API client makes.
   *
   * @type {number | null}
   */
  #maxRetries = null;

  /**
   * Checks whether a custom endpoint is configured via pref.
   *
   * @returns {boolean} True if the endpoint pref has a user-set value.
   */
  static hasCustomEndpoint() {
    return Services.prefs.prefHasUserValue(CUSTOM_ENDPOINT_PREF);
  }

  /**
   * Whether the current engine instance uses a custom model endpoint.
   *
   * @returns {boolean}
   */
  get isCustomEndpoint() {
    return this.#baseURL !== null && this.#baseURL !== openAIEngine.endpoint;
  }

  /**
   * Where this engine runs inference. An on-device engine reports on_device
   * even when built with a custom endpoint.
   *
   * @returns {"mlpa"|"custom"|"on_device"}
   */
  get backend() {
    if (this.#onDevice) {
      return BACKEND.ON_DEVICE;
    }
    return this.isCustomEndpoint ? BACKEND.CUSTOM : BACKEND.MLPA;
  }

  /**
   * @param {string} modelChoiceId
   * @returns {boolean} Whether the model choice uses the custom endpoint.
   */
  static isCustomModelChoice(modelChoiceId) {
    return modelChoiceId === CUSTOM_MODEL_CHOICE_ID;
  }

  /**
   * Returns the endpoint and API key for a model choice.
   *
   * @param {string} [modelChoiceId] - Selected model choice id
   * @returns {{baseURL: string, apiKey: string}}
   * @throws {Error} If the custom model choice is selected but not configured.
   */
  static resolveEndpointConfig(modelChoiceId) {
    if (openAIEngine.isCustomModelChoice(modelChoiceId)) {
      const baseURL = Services.prefs.getStringPref(CUSTOM_ENDPOINT_PREF, "");
      if (!baseURL) {
        throw new Error("Custom model choice selected but not configured");
      }
      return {
        baseURL,
        apiKey: Services.prefs.getStringPref(APIKEY_PREF, ""),
      };
    }
    return { baseURL: openAIEngine.endpoint, apiKey: "" };
  }

  /**
   * Builds an openAIEngine instance.
   *
   * @param {object} options
   * @param {string} options.model
   * @param {string|null} [options.modelChoiceId]
   * @param {string} options.serviceType
   * @param {string} options.purpose
   * @param {string|null} [options.flowId]
   * @param {string} options.feature
   * @param {string} [options.baseURL] - Endpoint base URL
   * @param {string} [options.apiKey] - API key for the endpoint
   * @param {Partial<PipelineOptions>} [options.onDeviceOptions] - Runs on device
   *   with llama.cpp instead of the cloud endpoint. The caller terminates
   *   `engineInstance` when finished.
   * @param {AbortSignal} [options.signal] - Abandons creating the engine, for
   *   example when the window that asked for it closes
   * @param {number | null} [options.maxRetries]
   * @returns {Promise<openAIEngine>}
   */
  static async build({
    model,
    modelChoiceId = null,
    serviceType,
    purpose,
    flowId,
    feature,
    baseURL = openAIEngine.endpoint,
    apiKey = "",
    onDeviceOptions,
    signal,
    maxRetries = null,
  }) {
    const engine = new openAIEngine();
    const engineId = `${DEFAULT_ENGINE_ID}-${feature}-${onDeviceOptions?.modelId ?? model}`;
    engine.#engineId = engineId;
    engine.feature = feature;
    engine.model = model;
    engine.modelChoiceId = modelChoiceId;
    engine.#serviceType = serviceType;
    engine.#purpose = purpose;
    engine.#flowId = flowId ?? null;
    engine.#baseURL = baseURL;
    engine.#apiKey = apiKey;
    engine.#onDevice = !!onDeviceOptions;
    engine.#maxRetries = maxRetries;
    engine.engineInstance = onDeviceOptions
      ? await openAIEngine._createEngine(
          {
            engineId,
            featureId: feature,
            flowId,
            ...onDeviceOptions,
          },
          null,
          signal
        )
      : await openAIEngine.#createOpenAIEngine(
          engineId,
          serviceType,
          purpose,
          model,
          flowId,
          feature,
          baseURL,
          apiKey,
          maxRetries,
          signal
        );
    return engine;
  }

  /**
   * MLPA returns 429 for several sub-conditions (budget, QPS, upstream limit);
   * callers should back off the same way regardless of the sub-code.
   *
   * @param {Error} error
   * @returns {boolean}
   */
  static is429Error(error) {
    if (!error) {
      return false;
    }
    return error.status === 429 || !!error.message?.includes("429 status code");
  }

  /**
   * Reads the delta-seconds form of Retry-After.
   *
   * @param {Error} error
   * @returns {number | null} Milliseconds until the next retry.
   */
  static retryAfterMs(error) {
    const seconds = Number.parseFloat(error.retryAfter);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
  }

  /**
   * Checks if an error is transient and worth retrying: rate limits (429),
   * timeouts (408), conflicts (409), server errors (>= 500), and network-layer
   * failures. Deterministic errors (400/401/403/404/422) are NOT retryable.
   *
   * @param {Error} error  The error to check
   * @returns {boolean}    True if the error is transient and worth retrying
   */
  static isRetryableError(error) {
    if (!error) {
      return false;
    }
    if (this.is429Error(error)) {
      return true;
    }
    const isRetryableStatus = status =>
      status === 408 || status === 409 || (status >= 500 && status <= 599);
    if (typeof error.status === "number" && isRetryableStatus(error.status)) {
      return true;
    }
    // Some backends only encode the status in the message text, e.g.
    // "... 503 status code ...".
    const messageStatus = error.message?.match(/(\d{3}) status code/)?.[1];
    if (messageStatus && isRetryableStatus(Number(messageStatus))) {
      return true;
    }
    // Network-layer failures expose no HTTP status; in Gecko they surface as
    // NS_ERROR_* names or generic network/timeout messages.
    const text = `${error.name ?? ""} ${error.message ?? ""}`;
    return /NS_ERROR_(NET_|CONNECTION|PROXY)|NetworkError|connection (refused|reset)|timed? ?out/i.test(
      text
    );
  }

  /**
   * Creates an OpenAI engine instance
   *
   * @param {string} engineId     The identifier for the engine instance
   * @param {string} serviceType  The type of message to be sent ("ai", "memories", "s2s")
   * @param {string} purpose      The purpose of the request, used for telemetry tracking
   * @param {string | null} modelId  The resolved model ID (already contains fallback logic)
   * @param {string | null} flowId   Flow ID for correlating frontend and backend telemetry
   * @param {string | null} featureId - Feature name passed to PipelineOptions
   * @param {string} baseURL - The endpoint base URL for this engine instance
   * @param {string} apiKey - The API key for this engine instance
   * @param {number | null} maxRetries - Retries the API client makes on its own
   * @param {AbortSignal} [signal] - Abandons creating the engine
   * @returns {Promise<object>} - The configured engine instance
   */
  static async #createOpenAIEngine(
    engineId,
    serviceType,
    purpose,
    modelId = null,
    flowId = null,
    featureId = null,
    baseURL,
    apiKey,
    maxRetries = null,
    signal
  ) {
    const extraHeadersPref = Services.prefs.getStringPref(
      "browser.smartwindow.extraHeaders",
      "{}"
    );
    let extraHeaders = {};
    try {
      extraHeaders = JSON.parse(extraHeadersPref);
    } catch (e) {
      console.error("Failed to parse extra headers from prefs:", e);
      Services.prefs.clearUserPref("browser.smartwindow.extraHeaders");
    }

    try {
      const engineInstance = await openAIEngine._createEngine(
        {
          apiKey,
          backend: "openai",
          baseURL,
          engineId,
          featureId,
          flowId,
          modelId,
          modelRevision: "main",
          taskName: "text-generation",
          serviceType,
          purpose,
          extraHeaders,
          maxRetries,
        },
        null,
        signal
      );
      return engineInstance;
    } catch (error) {
      if (!signal?.aborted) {
        console.error("Failed to create OpenAI engine:", error);
      }
      throw error;
    }
  }

  /**
   * Wrapper around engine.run to send message to the LLM
   * Will eventually use `usage` from the LiteLLM API response for token telemetry
   *
   * @param {Map<string, any>} content  OpenAI formatted messages to be sent to the LLM
   * @returns {object}                  LLM response
   */
  async run(content) {
    return await this._runWithAuth(content);
  }

  /**
   * Helper method to handle token rejections and retry with a new token.
   *
   * @param {Map<string, any>} content  OpenAI formatted messages to be sent to the LLM
   * @returns {object}                  LLM response
   */
  async _runWithAuth(content) {
    const { signal, ...rest } = content;
    const engineContent = this.#withMockError(rest);
    try {
      return await this.#runEngine(engineContent, signal);
    } catch (ex) {
      // Skip the token retry flow on device or with a custom endpoint,
      // as the retry logic only applies to AuthProvider tokens.
      const rejection = openAIEngine.#getAuthRejection(ex);
      if (!rejection || !this.#usesMLPA) {
        throw ex;
      }

      console.warn(`LLM request returned a ${rejection.status}`);

      if (
        !(await AuthProvider.handleTokenRejection(content.token, {
          isRetry: false,
          ...rejection,
        }))
      ) {
        throw ex;
      }

      await this._recreateEngine();

      const newToken = await AuthProvider.getToken();
      const updatedContent = { ...engineContent, token: newToken };

      try {
        return await this.#runEngine(updatedContent, signal);
      } catch (retryEx) {
        const retryRejection = openAIEngine.#getAuthRejection(retryEx);
        if (signal?.aborted || !retryRejection) {
          throw retryEx;
        }

        console.warn(
          `Retry LLM request still returned a ${retryRejection.status} - failing`
        );

        await AuthProvider.handleTokenRejection(newToken, {
          isRetry: true,
          ...retryRejection,
        });

        throw retryEx;
      }
    }
  }

  /**
   * Recreates the engine instance with current configuration.
   *
   * @returns {Promise<void>}
   * @private
   */
  async _recreateEngine() {
    if (!this.#engineId || !this.#serviceType) {
      console.warn("Cannot recreate engine: missing engineId or serviceType");
      return;
    }

    this.engineInstance = await openAIEngine.#createOpenAIEngine(
      this.#engineId,
      this.#serviceType,
      this.#purpose,
      this.model,
      this.#flowId,
      this.feature,
      this.#baseURL,
      this.#apiKey,
      this.#maxRetries
    );
  }

  /**
   * Asks MLPA to answer with the error code from the mock error pref, for
   * testing error handling end to end.
   *
   * @param {object} request
   * @returns {object}
   */
  #withMockError(request) {
    const mockErrorHeaders = openAIEngine.mockErrorHeaders("chat");
    if (!Object.keys(mockErrorHeaders).length || !this.#usesMLPA) {
      return request;
    }
    return {
      ...request,
      requestHeaders: { ...request.requestHeaders, ...mockErrorHeaders },
    };
  }

  /**
   * The mock error pref is a JSON object mapping a target to the error code
   * sent to MLPA as is, e.g. {"chat": 12, "refresh": "upstream-501"}.
   *
   * @param {"chat"|"refresh"|"issue"} target The kind of MLPA request
   * @returns {object} The Fastly key header when one is set, plus a header
   *   asking MLPA to answer with the error code the pref sets for target
   */
  static mockErrorHeaders(target) {
    const headers = {};
    if (openAIEngine.mlpaFastlyKey) {
      headers["x-fastly-request"] = openAIEngine.mlpaFastlyKey;
    }
    const code = openAIEngine.mlpaMockError[target];
    if (code) {
      headers["x-mlpa-mock-error"] = String(code);
    }
    return headers;
  }

  /**
   * Whether requests go to MLPA, so their outcome is reported to AccessService.
   *
   * @returns {boolean}
   */
  get #usesMLPA() {
    return this.backend === BACKEND.MLPA;
  }

  /**
   * Runs one request and reports its outcome to AccessService, unless the
   * request doesn't go to MLPA or the user stopped it first.
   *
   * @param {object} engineContent The request, without its AbortSignal
   * @param {AbortSignal} [signal]
   * @returns {Promise<object>} The LLM response
   */
  async #runEngine(engineContent, signal) {
    let result;
    try {
      result = await this.engineInstance.run(engineContent, {
        signal,
        flowId: this.#runFlowId,
      });
    } catch (error) {
      if (this.#usesMLPA) {
        AccessService.reportError(error, this.#serviceType);
      }
      throw error;
    }
    if (this.#usesMLPA && !signal?.aborted) {
      AccessService.reportSuccess(this.#serviceType);
    }
    return result;
  }

  /**
   * Streams one request and reports its outcome to AccessService, unless the
   * request doesn't go to MLPA or the user stopped it first.
   *
   * @param {object} engineOptions The request, without its AbortSignal
   * @param {AbortSignal} [signal]
   * @yields {object} LLM streaming response chunks
   */
  async *#streamEngine(engineOptions, signal) {
    try {
      yield* yieldUntilAborted(
        this.engineInstance.runWithGenerator(engineOptions, {
          flowId: this.#runFlowId,
        }),
        signal
      );
    } catch (error) {
      if (this.#usesMLPA) {
        AccessService.reportError(error, this.#serviceType);
      }
      throw error;
    }
    if (this.#usesMLPA && !signal?.aborted) {
      AccessService.reportSuccess(this.#serviceType);
    }
  }

  /**
   * @param {Error} error
   * @returns {{status: number, error: number|string|undefined}|null} The HTTP
   *   status and body error code if the server rejected the request's token
   */
  static #getAuthRejection(error) {
    const status = error?.status;
    return status === 401 || status === 403 || status === 404
      ? { status, error: error.error ?? error.metadata?.errorMessage }
      : null;
  }

  /**
   * Helper async generator to handle token rejections and retry with a new token for streaming requests.
   *
   * @param {Map<string, any>} options  OpenAI formatted messages with streaming and tooling options to be sent to the LLM
   * @yields {object}                   LLM streaming response chunks
   */
  async *_runWithGeneratorAuth(options) {
    // AbortSignal cannot be cloned via postMessage (structured clone algorithm).
    const { signal, ...rest } = options;
    const engineOptions = this.#withMockError(rest);
    try {
      yield* this.#streamEngine(engineOptions, signal);
    } catch (ex) {
      // Skip the token retry flow on device or with a custom endpoint,
      // as the retry logic only applies to AuthProvider tokens.
      const rejection = openAIEngine.#getAuthRejection(ex);
      if (!rejection || !this.#usesMLPA) {
        throw ex;
      }

      console.warn(`LLM streaming request returned a ${rejection.status}`);

      if (
        !(await AuthProvider.handleTokenRejection(options.token, {
          isRetry: false,
          ...rejection,
        }))
      ) {
        throw ex;
      }

      await this._recreateEngine();

      const newToken = await AuthProvider.getToken();
      const updatedOptions = { ...engineOptions, token: newToken };

      try {
        yield* this.#streamEngine(updatedOptions, signal);
      } catch (retryEx) {
        const retryRejection = openAIEngine.#getAuthRejection(retryEx);
        if (!retryRejection) {
          throw retryEx;
        }

        console.warn(
          `Retry LLM streaming request still returned a ${retryRejection.status} - failing`
        );

        await AuthProvider.handleTokenRejection(newToken, {
          isRetry: true,
          ...retryRejection,
        });

        throw retryEx;
      }
    }
  }

  /**
   * Wrapper around engine.runWithGenerator to send message to the LLM
   * Will eventually use `usage` from the LiteLLM API response for token telemetry
   *
   * @param {Map<string, any>} options  OpenAI formatted messages with streaming and tooling options to be sent to the LLM
   * @returns {AsyncGenerator}          LLM streaming response
   */
  runWithGenerator(options) {
    return this._runWithGeneratorAuth(options);
  }
}

/**
 * Yields the chunks of `generator` until `signal` aborts. An abort ends this
 * without waiting for the next chunk, which may never come, so the caller isn't
 * kept alive by a request it gave up on.
 *
 * @param {AsyncGenerator} generator
 * @param {AbortSignal} [signal]
 * @yields {object} The chunks of `generator`.
 */
async function* yieldUntilAborted(generator, signal) {
  if (!signal) {
    yield* generator;
    return;
  }
  try {
    while (true) {
      // A fresh promise per chunk, so a long stream doesn't pile up reactions
      // on one that only settles on abort.
      const { promise: aborted, resolve } = Promise.withResolvers();
      // Resolve without the abort event: it belongs to the caller's window.
      const onAbort = () => resolve();
      signal.addEventListener("abort", onAbort, { once: true });
      // An abort before this point fires no event. The request is still sent,
      // since next() is called first, but its chunks aren't waited for.
      if (signal.aborted) {
        resolve();
      }
      let result;
      try {
        result = await Promise.race([generator.next(), aborted]);
      } finally {
        signal.removeEventListener("abort", onAbort);
      }
      if (signal.aborted || result.done) {
        return;
      }
      yield result.value;
    }
  } finally {
    generator.return();
  }
}

XPCOMUtils.defineLazyPreferenceGetter(openAIEngine, "endpoint", ENDPOINT_PREF);

XPCOMUtils.defineLazyPreferenceGetter(openAIEngine, "apiKey", APIKEY_PREF);

XPCOMUtils.defineLazyPreferenceGetter(
  openAIEngine,
  "mlpaFastlyKey",
  MLPA_FASTLY_KEY_PREF,
  ""
);

XPCOMUtils.defineLazyPreferenceGetter(
  openAIEngine,
  "mlpaMockError",
  MLPA_MOCK_ERROR_PREF,
  "{}",
  null,
  value => {
    try {
      return JSON.parse(value) ?? {};
    } catch {
      return {};
    }
  }
);
