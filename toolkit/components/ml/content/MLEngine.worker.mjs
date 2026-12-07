/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { PromiseWorker } from "resource://gre/modules/workers/PromiseWorker.mjs"
 * @import { InferenceMainThreadHandlers } from "../actors/MLEngineChild.sys.mjs"
 * @import { BackendHandle } from "../ml.d.ts"
 */

/**
 * @typedef {object} Lazy
 * @property {PromiseWorker} PromiseWorker
 * @property {typeof import("chrome://global/content/ml/backends/Pipeline.mjs").getBackend} getBackend
 * @property {typeof import("chrome://global/content/ml/Utils.sys.mjs").generateUUID} generateUUID
 */

/** @type {Lazy} */
const lazy = /** @type {any} */ ({});

ChromeUtils.defineESModuleGetters(
  lazy,
  {
    PromiseWorker: "resource://gre/modules/workers/PromiseWorker.mjs",
    getBackend: "chrome://global/content/ml/backends/Pipeline.mjs",
    generateUUID: "chrome://global/content/ml/Utils.sys.mjs",
  },
  { global: "current" }
);

/**
 * Every public method on this class can be called from either the worker thread,
 * or the inference process's main thread. The main thread uses the PromiseWorker
 * reflection, and the `post` method. For instance:
 *
 * Call within worker:
 *   `const result = worker.isNativeOnnxRuntimeAvailable()`
 *
 * Call within main thread (of the inference process):
 *   `const result = await worker.post("isNativeOnnxRuntimeAvailable")`
 */
export class MLEngineWorker {
  /** @type {BackendHandle | undefined} */
  #backend;

  /** @type {string | undefined} */
  #sessionId;

  /** @type {PromiseWorker.AbstractWorker} */
  #worker;

  /**
   * Setup the PromiseWorker glue code.
   */
  constructor() {
    // AbstractWorker is not well-typed for accepting the dispatch, close, and postMessage
    // methods which are bolted on.
    const worker = /** @type {any} */ (
      new lazy.PromiseWorker.AbstractWorker(undefined)
    );

    /**
     * @param {string} method
     * @param {any[]} args
     */
    worker.dispatch = (method, args = []) => {
      const methods = /** @type {any} */ (this);
      if (!methods[method]) {
        throw new Error("Method does not exist: " + method);
      }
      return methods[method](...args);
    };

    worker.close = () => self.close();

    /**
     * @param {any} message
     * @param {any[]} transfers
     */
    worker.postMessage = (message, ...transfers) => {
      self.postMessage(message, ...transfers);
    };

    self.addEventListener("message", msg => worker.handleMessage(msg));
    self.addEventListener(
      "unhandledrejection",
      function (/** @type {any} */ error) {
        const reason =
          error?.reason?.fail ??
          error?.reason ??
          new Error("MLEngine.worker.mjs had an unhandled error.");

        if (reason) {
          // The PromiseWorker message passing doesn't properly expose the call stack of
          // errors which makes it really hard to debug code. Log the error here to
          // ensure that nice call stacks are preserved.
          console.error("MLEngine.worker.mjs had an unhandled error.", reason);
        }

        throw reason;
      }
    );

    this.#worker = worker;
  }

  /**
   * Typed access to call back onto the main thread via
   * `InferenceMainThreadHandlers`.
   *
   * @template {keyof InferenceMainThreadHandlers} K
   * @param {K} funcName
   * @param {Parameters<InferenceMainThreadHandlers[K]>} args
   * @returns {Promise<{ok: Awaited<ReturnType<InferenceMainThreadHandlers[K]>>}>} Resolves
   *   with `{ok}` on success; a failure rejects instead of resolving with `{fail}`.
   */
  #callMainThread(funcName, args) {
    return this.#worker.callMainThread(funcName, args);
  }

  /**
   * Fetches a model file by delegating the call to the worker's main thread.
   *
   * @param {string} url
   */
  async getModelFile(url) {
    return this.#callMainThread("getModelFile", [url, this.#sessionId]);
  }

  /**
   * Implements the `match` function from the Cache API for Transformers.js custom cache.
   *
   * See https://developer.mozilla.org/en-US/docs/Web/API/Cache
   *
   * Attempts to match and retrieve a model file based on a provided key.
   * Fetches a model file by delegating the call to the worker's main thread.
   * Then wraps the fetched blob into a response object compatible with Transformers.js expectations.
   *
   * @param {string} key The unique identifier for the model to fetch.
   * @returns {Promise<Response|null>} A promise that resolves with a Response object containing the model file or null if not found.
   */
  async match(key) {
    if (key.startsWith("NO_LOCAL")) {
      // Return null immediately to tell transformers.js we don't serve local files,
      // and it will do a second call with the full URL.
      return null;
    }

    /** @type {object} */
    let headers;
    /** @type {Blob} */
    let blob;
    try {
      const res = await this.getModelFile(key);
      headers = res.ok[1];
      blob = res.ok[2];
    } catch {
      return null;
    }

    return new Response(blob.stream(), {
      headers: Object.fromEntries(
        // Null values are dropped, as Headers would otherwise stringify them to "null".
        Object.entries(headers).filter(([, value]) => value != null)
      ),
    });
  }

  /**
   * Placeholder for the `put` method from the Cache API for Transformers.js custom cache.
   *
   * @throws {Error} Always thrown to indicate the method is not implemented.
   */
  put() {
    throw new Error("Method not implemented.");
  }

  /**
   * Returns true if the native ONNX runtime is available, otherwise false.
   *
   * @returns {boolean}
   */
  isNativeOnnxRuntimeAvailable() {
    return globalThis.InferenceSession?.isAvailable() ?? false;
  }

  /**
   * @param {ArrayBuffer} wasm
   * @param {object} options received as an object, converted to a PipelineOptions instance
   */
  async initializeEngine(wasm, options) {
    this.#sessionId = lazy.generateUUID();
    this.#backend = /** @type {BackendHandle} */ (
      await lazy.getBackend(this, wasm, options).finally(() =>
        // End the download session once the engine is fully downloaded, or
        // once it fails to initialize.
        this.#callMainThread("endDownloadSession", [this.#sessionId])
      )
    );
  }

  /**
   * Run the pipeline.
   *
   * @param {string} request
   * @param {string} requestId - The identifier used to internally track this request.
   * @param {object} [engineRunOptions] - Additional run options for the engine.
   * @param {boolean} [engineRunOptions.enableInferenceProgress] - Whether to enable inference progress.
   */
  async run(request, requestId, engineRunOptions = {}) {
    if (request === "throw") {
      throw new Error(
        'Received the message "throw", so intentionally throwing an error.'
      );
    }

    if (!this.#backend) {
      throw new Error("Attempting to run before the engine was initialized.");
    }

    return await this.#backend.run(
      request,
      requestId,
      engineRunOptions.enableInferenceProgress
        ? (/** @type {any} */ data) =>
            this.#callMainThread("onInferenceProgress", [data])
        : null
    );
  }

  /**
   * End a run early, resolving once the backend is ready for the next one.
   * Backends that cannot do this leave the run to finish on its own.
   *
   * @param {string} requestId - The identifier of the run to cancel.
   */
  async cancel(requestId) {
    await this.#backend?.cancel?.(requestId);
  }
}

new MLEngineWorker();

export { lazy as _lazyForTestMocking };
