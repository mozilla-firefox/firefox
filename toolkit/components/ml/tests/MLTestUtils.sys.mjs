/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import {
 *   ChunkResponse,
 *   EngineCreationInterception,
 *   EngineCreationInterceptionOptions,
 *   EngineFeatureIds,
 *   EngineRequests,
 *   EngineResponses,
 * } from "../ml.d.ts"
 */

/**
 * @typedef {string | string[] | ChunkResponse | (ChunkResponse | Promise<ChunkResponse>)[] | EngineResponses["chat"]} MockedResponse
 */

/**
 * @typedef {object} MockedRequest
 * @property {EngineRequests["chat"]} request
 * @property {(response: MockedResponse) => void} resolve
 * @property {(reason: any) => void} reject
 */

/**
 * @import { PageExtractorParent } from "../../pageextractor/PageExtractorParent.sys.mjs"
 */

import { PipelineOptions } from "chrome://global/content/ml/EngineProcess.sys.mjs";
import { MLEngineParent } from "moz-src:///toolkit/components/ml/actors/MLEngineParent.sys.mjs";
import { createFileUrl } from "chrome://global/content/ml/Utils.sys.mjs";
import { TextGenerationEngine } from "moz-src:///toolkit/components/ml/textgeneration/TextGenerationEngine.sys.mjs";
import { BrowserTestUtils } from "resource://testing-common/BrowserTestUtils.sys.mjs";
import { HttpServer } from "resource://testing-common/httpd.sys.mjs";
import { setTimeout } from "resource://gre/modules/Timer.sys.mjs";

/**
 * @param {TemplateStringsArray} strings
 * @param {any[]} values
 * @returns {string}
 */
function joinTemplate(strings, values) {
  let result = "";
  for (let i = 0; i < strings.length; i++) {
    result += strings[i];
    if (i < values.length) {
      result += values[i];
    }
  }
  return result;
}

const EXTRA_RESPONSE_ARGS = {
  metrics: [],
  resourcesBefore: { cpuTime: null, memory: null },
  resourcesAfter: { cpuTime: null, memory: null },
};

/**
 * @type {Map<string, {
 *   expectedOptions: Partial<PipelineOptions>,
 *   overrides: Partial<PipelineOptions>,
 *   resolve: (creation: EngineCreationInterception) => void,
 *   reject: (reason: unknown) => void,
 * }>}
 */
const engineCreationInterceptors = new Map();

/** @type {MLEngineParent["getEngine"] | null} */
let originalGetEngine = null;

/** @type {typeof TextGenerationEngine.create | null} */
let originalCreateTextGenerationEngine = null;

/**
 * Restores production engine creation.
 *
 * @returns {void}
 */
function restoreEngineCreation() {
  if (!originalGetEngine) {
    return;
  }

  MLEngineParent.prototype.getEngine = originalGetEngine;
  TextGenerationEngine.create = originalCreateTextGenerationEngine;
  originalGetEngine = null;
  originalCreateTextGenerationEngine = null;
}

/**
 * Intercepts an armed engine creation and passes unrelated requests through.
 *
 * @param {PipelineOptions} pipelineOptions - The requested engine options.
 * @param {(pipelineOptions: PipelineOptions) => Promise<any>} create - Creates
 *   the production engine from the given options.
 * @returns {Promise<any>} The production engine.
 */
async function createEngineWithInterception(pipelineOptions, create) {
  const { featureId } = pipelineOptions;
  const interceptor = engineCreationInterceptors.get(featureId);

  if (!interceptor) {
    return create(pipelineOptions);
  }

  engineCreationInterceptors.delete(featureId);

  const { expectedOptions, overrides, resolve, reject } = interceptor;
  const start = ChromeUtils.now();

  try {
    if (!engineCreationInterceptors.size) {
      restoreEngineCreation();
    }

    for (const [name, expectedValue] of Object.entries(expectedOptions)) {
      const actualValue = pipelineOptions[name];

      if (actualValue !== expectedValue) {
        throw new Error(
          `Expected engine option "${name}" for "${featureId}" to be ${JSON.stringify(expectedValue)}, got ${JSON.stringify(actualValue)}.`
        );
      }
    }

    const overriddenOptions = new PipelineOptions(pipelineOptions);
    overriddenOptions.updateOptions(overrides);

    const engine = await create(overriddenOptions);

    resolve({ engine, start, end: ChromeUtils.now() });

    return engine;
  } catch (error) {
    reject(error);

    throw error;
  }
}

/**
 * Intercepts armed engine creations in the inference process.
 *
 * @this {MLEngineParent}
 * @param {Parameters<MLEngineParent["getEngine"]>[0]} params - The engine
 *   creation parameters.
 * @returns {ReturnType<MLEngineParent["getEngine"]>} The production engine.
 */
function getEngineWithInterception(params) {
  const getEngine = originalGetEngine;

  return createEngineWithInterception(params.pipelineOptions, pipelineOptions =>
    getEngine.call(this, { ...params, pipelineOptions })
  );
}

/**
 * Intercepts armed engine creations in the HWInference process.
 *
 * @param {PipelineOptions} pipelineOptions - The requested engine options.
 * @param {Parameters<typeof TextGenerationEngine.create>[1]} notificationsCallback
 *   - Receives creation progress notifications.
 * @param {AbortSignal} [abortSignal] - Cancels the model download.
 * @returns {ReturnType<typeof TextGenerationEngine.create>} The production
 *   engine.
 */
function createTextGenerationEngineWithInterception(
  pipelineOptions,
  notificationsCallback,
  abortSignal
) {
  const create = originalCreateTextGenerationEngine;

  return createEngineWithInterception(pipelineOptions, options =>
    create.call(
      TextGenerationEngine,
      options,
      notificationsCallback,
      abortSignal
    )
  );
}

/**
 * Observes the next engine creation with the given feature ID.
 *
 * @param {string} featureId - The expected feature ID.
 * @param {EngineCreationInterceptionOptions} [config={}] - The interception
 *   options.
 * @param {Partial<PipelineOptions>} [config.expectedOptions={}] -
 *   Engine-creation options to assert against.
 * @param {Partial<PipelineOptions>} [config.overrides={}] - Engine-creation
 *   options to override.
 * @returns {Promise<EngineCreationInterception>} The observed creation.
 */
function interceptEngineCreation(
  featureId,
  { expectedOptions = {}, overrides = {} } = {}
) {
  if (engineCreationInterceptors.has(featureId)) {
    throw new Error(
      `An engine creation interceptor is already armed for "${featureId}".`
    );
  }

  if (!originalGetEngine) {
    originalGetEngine = MLEngineParent.prototype.getEngine;
    MLEngineParent.prototype.getEngine = getEngineWithInterception;
    originalCreateTextGenerationEngine = TextGenerationEngine.create;
    TextGenerationEngine.create = createTextGenerationEngineWithInterception;
  }

  const { promise, resolve, reject } = Promise.withResolvers();

  engineCreationInterceptors.set(featureId, {
    expectedOptions,
    overrides,
    resolve,
    reject,
  });

  return promise;
}

/**
 * Stops interception and verifies that every armed feature was observed.
 *
 * @returns {void}
 * @throws {Error} If an engine creation remains armed.
 */
function cleanupEngineCreationInterceptions() {
  const armedFeatureIds = Array.from(engineCreationInterceptors.keys());
  engineCreationInterceptors.clear();
  restoreEngineCreation();

  if (armedFeatureIds.length) {
    throw new Error(
      `Engine creation interceptors were still armed for: ${armedFeatureIds.join(", ")}.`
    );
  }
}

/**
 * Start a server and return the URL for one of its registered paths.
 *
 * @param {HttpServer} server
 * @param {string} path
 * @returns {string}
 */
function startServer(server, path) {
  server.start(-1);
  const { primaryHost, primaryPort } = server.identity;
  // eslint-disable-next-line sdl/no-insecure-url
  return `http://${primaryHost}:${primaryPort}${path}`;
}

/**
 * Create an HTTP server that serves HTML once.
 *
 * @param {string} markup - The HTML content to serve
 * @param {number} code - HTTP status code
 * @returns {{url: string, cleanup: () => Promise<void>}}
 */
function createServer(markup, code) {
  const server = new HttpServer();

  const { promise, resolve } = Promise.withResolvers();
  const encoder = new TextEncoder();
  const htmlUtf8 = encoder.encode(markup);

  /** @type {nsIHttpRequestHandler} */
  const pageHandler = (request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setStatusLine(request.httpVersion, code, "");

    const binaryOutputStream = Cc[
      "@mozilla.org/binaryoutputstream;1"
    ].createInstance(Ci.nsIBinaryOutputStream);

    binaryOutputStream.setOutputStream(response.bodyOutputStream);
    binaryOutputStream.writeByteArray(
      /**
       * @type {any} - The type expects a number[], while we are passing a Uint8Array.
       */ (htmlUtf8)
    );

    resolve(server.stop());
  };

  server.registerPathHandler("/page.html", pageHandler);

  server.start(-1);

  let { primaryHost, primaryPort } = server.identity;
  // eslint-disable-next-line sdl/no-insecure-url
  const url = `http://${primaryHost}:${primaryPort}/page.html`;

  return {
    url,
    cleanup: () => promise,
  };
}

/**
 * @typedef {object} MockModelHubFileSpec
 * @property {string} model - Model name, e.g. "acme/bert".
 * @property {string} revision - Model revision, e.g. "main".
 * @property {string} file - Path within the revision, e.g. "onnx/model.onnx".
 * @property {string | Uint8Array} [content] - The body to serve. Strings are
 *   encoded as UTF-8. Defaults to an empty body.
 * @property {string} [etag] - The ETag to serve. Defaults to an opaque token with
 *   no relationship to the body, since a real hub's ETag covers the representation
 *   it transfers rather than the bytes the client stores.
 * @property {number} [failTimes] - Serve `failStatus` for this many requests before
 *   serving the body.
 * @property {number} [failStatus] - Status to serve while failing. Default 500.
 * @property {number} [failAfterBytes] - Advertise the full Content-Length, then
 *   stream the body in chunks and drop the connection once this many bytes have
 *   been sent. Models a transfer that dies partway through: the client sees
 *   real progress and then a partial-transfer error, rather than a short file.
 *   Must be a positive multiple of 16384 below the body length; setFile throws
 *   otherwise rather than rounding to a different interruption point.
 * @property {number} [pauseAfterBytes] - Send only this many bytes, then hold
 *   the connection open until resumeAfterPause() is called. Cannot be
 *   combined with failAfterBytes.
 */

/**
 * @typedef {object} MockModelHubEntry
 * @property {Uint8Array} bytes
 * @property {string} etag
 * @property {number} failTimes
 * @property {number} failStatus
 * @property {?number} failAfterBytes
 * @property {?number} pauseAfterBytes
 * @property {?PromiseWithResolvers<void>} pauseGate
 * @property {number} attempts - Drives `failTimes`. Assertions should use
 *   requestCount() instead, which counts 404s and survives removeFile().
 */

/**
 * @typedef {object} MockModelHubRequest
 * @property {string} method
 * @property {string} path
 */

/**
 * Mock an LLM with artificial calls. This is useful for testing various user flows when
 * you want a deterministic response from the language model. Just swap out your chat
 * engine instance with this one.
 *
 * See toolkit/components/ml/tests/browser/browser_ml_mock_llm_engine.js for example usage.
 *
 * @template {EngineFeatureIds} FeatureID
 */
export class MockLLMEngine {
  #nextRequestId = 0;

  /** @type {Map<number, MockedRequest>} */
  #runRequests = new Map();

  /**
   * The options the engine was created with, as on a real MLEngine.
   *
   * @type {Partial<PipelineOptions>}
   */
  pipelineOptions;

  /**
   * @param {Partial<PipelineOptions>} [pipelineOptions]
   */
  constructor(pipelineOptions = {}) {
    this.pipelineOptions = pipelineOptions;
  }

  /** @type {Set<Function>} */
  #runRequestWaiters = new Set();

  get runRequests() {
    if (!Cu.isInAutomation) {
      throw new Error(
        "The MockLLMEngine#runRequests property must only be used in automation."
      );
    }
    return this.#runRequests;
  }

  /**
   * A convenience function get the next request that was sent.
   *
   * @returns {[number, MockedRequest]}
   */
  getNextRequest() {
    const { value, done } = this.#runRequests.entries().next();
    if (done) {
      throw new Error("There is no next request for the MockLLMEngine.");
    }
    return value;
  }

  /**
   * Wait for a pending run request matching the predicate. The request stays
   * pending until it is answered, rejected, or aborted.
   *
   * @param {(request: MockedRequest["request"]) => boolean} [predicate]
   * @returns {Promise<[number, MockedRequest]>}
   */
  async waitForRunRequest(predicate = () => true) {
    if (!Cu.isInAutomation) {
      throw new Error(
        "The MockLLMEngine#waitForRunRequest method must only be used in automation."
      );
    }
    while (true) {
      const entry = this.#runRequests
        .entries()
        .find(([, { request }]) => predicate(request));
      if (entry) {
        return entry;
      }
      const { promise, resolve } = Promise.withResolvers();
      this.#runRequestWaiters.add(resolve);
      await promise;
    }
  }

  #notifyRunRequestWaiters() {
    for (const resolve of this.#runRequestWaiters) {
      resolve();
    }
    this.#runRequestWaiters.clear();
  }

  /**
   * Intentionally reject all requests to clear out anything pending.
   */
  rejectAllRequests() {
    for (const [, { reject }] of this.#runRequests) {
      reject(new Error("Intentionally rejecting requests"));
    }
    this.#runRequests = new Map();
  }

  /**
   * Provide a deterministic artificial response from the language model. This
   * is only available from tests. If an array of strings is passed then the
   * response will simulate chunking behavior.
   *
   * @param {number} requestId
   * @param {MockedResponse} response
   */
  respond(requestId, response) {
    if (!Cu.isInAutomation) {
      throw new Error(
        "The MockLLMEngine#respond method must only be used in automation."
      );
    }

    const runRequest = this.#runRequests.get(requestId);
    this.#runRequests.delete(requestId);
    if (!runRequest) {
      throw new Error("Could not find a request with that id");
    }
    runRequest.resolve(response);
  }

  /**
   * Fail a pending request with the given error, as the engine would when the
   * service rejects the call. This is only available from tests.
   *
   * @param {number} requestId
   * @param {any} error
   */
  reject(requestId, error) {
    if (!Cu.isInAutomation) {
      throw new Error(
        "The MockLLMEngine#reject method must only be used in automation."
      );
    }

    const runRequest = this.#runRequests.get(requestId);
    this.#runRequests.delete(requestId);
    if (!runRequest) {
      throw new Error("Could not find a request with that id");
    }
    runRequest.reject(error);
  }

  /**
   * Run the inference request with a MockedResponse. If the mocked response is a string
   * then the it is transformed into a structured response. If the mocked response is
   * an array of strings the response is concatenated. The array of strings gets turned
   * into a chunks only in the runWithGenerator method.
   *
   * @param {EngineRequests[FeatureID]} request
   * @param {object} [options]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<EngineResponses["chat"]>}
   */
  async run(request, { signal } = {}) {
    signal?.throwIfAborted();
    const requestId = this.#nextRequestId++;

    /**
     * The MockedResponse can take the multiple shapes. The actual returned
     * response will be modified in this utility to return the correct API response.
     *
     * @type {PromiseWithResolvers<MockedResponse>}
     */
    const { promise, resolve, reject } = Promise.withResolvers();
    this.#runRequests.set(requestId, { request, resolve, reject });
    const onAbort = () => {
      this.#runRequests.delete(requestId);
      reject(signal.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    this.#notifyRunRequestWaiters();
    let response;
    try {
      response = await promise;
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }

    if (typeof response === "string") {
      return { finalOutput: response, ...EXTRA_RESPONSE_ARGS };
    }

    if (Array.isArray(response)) {
      let finalOutput = "";
      for (const text of response) {
        if (typeof text !== "string") {
          throw new Error(
            "Expected the mocked response to be a list of strings"
          );
        }
        finalOutput += text;
      }
      return { finalOutput, ...EXTRA_RESPONSE_ARGS };
    }

    if ("text" in response) {
      throw new Error(
        "The MockLLMEngine received a mocked ChunkResponse in the non-chunked API"
      );
    }

    return response;
  }

  /**
   * Run the inference request. If the mocked response is a string then a single chunk
   * is yielded, and the method returns. If the mocked response is an array of strings
   * then each string is yielded as chunk. An actual array of ChunkResponses can also
   * be provided, including promises that control when individual chunks are delivered.
   *
   * When mocking the "openai" backend, the stream ends like the OpenAI
   * pipeline's, with a chunk carrying its `finishReason`: "tool_calls" if any
   * chunk had tool calls, otherwise "stop". A mocked chunk that sets its own
   * `finishReason` replaces that final chunk; set it to null to mock a stream
   * that ends without one. Other backends report no `finishReason`.
   *
   * @param {EngineRequests[FeatureID]} request
   * @returns {AsyncGenerator<ChunkResponse>}
   */
  async *runWithGenerator(request) {
    if (this.pipelineOptions.backend !== "openai") {
      yield* this.#runMockedGenerator(request);
      return;
    }
    let finishReasonSent = false;
    let sawToolCalls = false;
    let usage;
    for await (const chunk of this.#runMockedGenerator(request)) {
      if (chunk?.finishReason !== undefined) {
        finishReasonSent = true;
      }
      if (chunk?.toolCalls?.length) {
        sawToolCalls = true;
      }
      usage = chunk?.usage ?? usage;
      yield chunk;
    }
    if (!finishReasonSent) {
      // The pipeline's final chunk carries the usage too, so keep the last one.
      yield {
        text: "",
        tokens: null,
        isPrompt: false,
        toolCalls: [],
        finishReason: sawToolCalls ? "tool_calls" : "stop",
        ...(usage ? { usage } : {}),
      };
    }
  }

  /**
   * @param {EngineRequests[FeatureID]} request
   * @returns {AsyncGenerator<ChunkResponse>}
   */
  async *#runMockedGenerator(request) {
    const requestId = this.#nextRequestId++;

    // For manual testing without mockResponse, store the request and wait for respond()
    const { resolve, reject, promise } = Promise.withResolvers();
    this.#runRequests.set(requestId, { request, resolve, reject });
    this.#notifyRunRequestWaiters();

    // Wait for respond() to be called with a response
    const response = await promise;

    if (typeof response === "string") {
      yield {
        text: response,
        tokens: null,
        isPrompt: false,
        toolCalls: [],
      };
      return;
    }

    if (Array.isArray(response)) {
      for (const chunk of response) {
        // Wait a micro-tick to make this really async.
        await Promise.resolve();

        if (typeof chunk === "string") {
          // The chunk is just a string, wrap it in a ChunkResponse.
          yield {
            text: chunk,
            tokens: null,
            isPrompt: false,
            toolCalls: [],
          };
        } else {
          // This is already a ChunkResponse object.
          yield chunk;
        }
      }
      return;
    }

    if (!response) {
      throw new Error("No response was received for the MockLLMEngine.");
    }

    if (typeof response.text !== "string") {
      throw new Error(
        'Expected the MockedLLMEngine response to include a "text" property.'
      );
    }

    yield response;
  }
}

/**
 * Utilities for ML component and evaluation testing.
 */
export const MLTestUtils = {
  MockLLMEngine,

  cleanupEngineCreationInterceptions,
  interceptEngineCreation,

  /**
   * Gather just the text for the chunked response to an LLM call.
   *
   * @param {AsyncGenerator<ChunkResponse>} generator
   * @returns {Promise<string>}
   */
  async gatherText(generator) {
    let fullText = "";
    for await (const chunk of generator) {
      if (chunk.text) {
        fullText += chunk.text;
      }
    }
    return fullText;
  },

  /**
   * Run the the MockLLMEngine's generator and gather the chunks into an array.
   *
   * @param {AsyncGenerator<ChunkResponse>} generator
   * @returns {Promise<ChunkResponse[]>}
   */
  async gatherChunks(generator) {
    /** @type {ChunkResponse[]} */
    const chunks = [];
    for await (const chunk of generator) {
      chunks.push(chunk);
    }
    return chunks;
  },

  /**
   * Report eval data out to stdout, which will be picked up by the mozperftest test
   * harness for analysis and evaluation metrics. This function should only be used from
   * browser_eval tests via `./mach eval`
   *
   * The data is logged in two formats:
   * 1. As a dump with "evalDataPayload |" prefix for parsing
   * 2. As a formatted dump for human readability
   *
   * @param {any} data - JSON serializable data containing evaluation results.
   * @param {boolean} prettyPrint - Optionally print the results in a human readable
   *   format as well.
   */
  reportEvalData(data, prettyPrint = false) {
    const payload = JSON.stringify(data);
    dump("evalDataPayload | " + payload + "\n");
    if (prettyPrint) {
      dump("-------------------------------------\n");
      dump("Eval data:\n");
      dump(JSON.stringify(data, null, 2));
      dump("\n");
    }
  },

  /**
   * Serve HTML content via HTTP server but do not load it in a tab.
   *
   * The server serves the content once and then stops. This is useful for enumerating
   * multiple HTML test cases directly in a mochitest without relying on wiring in
   * support files. The html`` tagged template literal can also be used as a way to
   * provide syntax highlighting and linting support within your editor.
   *
   * Example usage:
   *   const { html } = MLTestUtils.serveHTML({ code: 404 });
   *   const { url, cleanup } = html`<h1>Test</h1>`;
   *   // Use the URL...
   *   await cleanup();
   *
   * @param {object} options - Server configuration
   * @param {number} [options.code] - HTTP status code (default: 200)
   * @returns {{html: Function}}
   */
  serveHTML(options = {}) {
    const { code = 200 } = options;

    /**
     * Define the HTML and spin up a server.
     *
     * @param {TemplateStringsArray} strings - The literal string parts
     * @param {...any} values - The interpolated expressions
     * @returns {{url: string, cleanup: () => Promise<void>}}
     */
    function html(strings, ...values) {
      const markup = `<!DOCTYPE html><body>${joinTemplate(strings, values)}</body>`;
      return createServer(markup, code);
    }

    return { html };
  },

  /**
   * Serve a URL that accepts the request and never answers it, so the load
   * never commits.
   *
   * @returns {{url: string, cleanup: () => Promise<void>}}
   */
  serveStalledPage() {
    const server = new HttpServer();

    /** @type {any} */
    let heldResponse;

    server.registerPathHandler("/stalled.html", (_request, response) => {
      response.processAsync();
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      heldResponse = response;
    });

    return {
      url: startServer(server, "/stalled.html"),
      async cleanup() {
        // Release the held request so the server can stop.
        heldResponse?.finish();
        await new Promise(resolve => server.stop(resolve));
      },
    };
  },

  /**
   * Serve a URL that redirects to another origin, the way bot detection sends a
   * request off to a challenge page.
   *
   * @param {object} options
   * @param {string} options.to - The absolute URL to redirect to.
   * @returns {{url: string, cleanup: () => Promise<void>}}
   */
  serveRedirect({ to }) {
    const server = new HttpServer();

    server.registerPathHandler("/redirect.html", (request, response) => {
      response.setStatusLine(request.httpVersion, 302, "Found");
      response.setHeader("Location", to);
    });

    return {
      url: startServer(server, "/redirect.html"),
      cleanup: () => new Promise(resolve => server.stop(resolve)),
    };
  },

  /**
   * Similar to serveHTML, but loads the HTML automatically in a tab.
   *
   * Example usage:
   *   const { html } = MLTestUtils.serveHTMLInTab({ browser: gBrowser, code: 404 });
   *   const { tab, getPageExtractor, cleanup } = await html`
   *     <h1>Page Not Found</h1>
   *   `;
   *   // Use the tab
   *   await cleanup();
   *
   * @param {object} options - Server configuration
   * @param {object} options.browser - The gBrowser object from test scope
   * @param {number} [options.code] - HTTP status code (default: 200)
   */
  serveHTMLInTab(options) {
    const { browser, code = 200 } = options;

    if (!browser) {
      throw new Error(
        "browser is required. Pass it via serveHTMLInTab({ browser: gBrowser })"
      );
    }

    /**
     * Use a tagged template literal to create an HTML test page. This spins
     * up an HTTP server that serves the markup in a new tab.
     *
     * @param {TemplateStringsArray} strings - The literal string parts
     * @param {...any} values - The interpolated expressions
     */
    async function html(strings, ...values) {
      const markup = `<!DOCTYPE html><body>${joinTemplate(strings, values)}</body>`;
      const { url, cleanup: serverCleanup } = createServer(markup, code);

      const tab = await BrowserTestUtils.openNewForegroundTab(
        browser,
        url,
        true // waitForLoad
      );

      /**
       * Get a new page extractor, which can change when navigating pages.
       *
       * @returns {PageExtractorParent}
       */
      function getPageExtractor() {
        return tab.linkedBrowser.browsingContext.currentWindowGlobal.getActor(
          "PageExtractor"
        );
      }

      return {
        tab,
        url,
        getPageExtractor,
        async cleanup() {
          await serverCleanup();
          BrowserTestUtils.removeTab(tab);
        },
      };
    }

    return { html };
  },

  /**
   * Like serveHTMLInTab, but reuses a single HttpServer across many tabs. This
   * avoids the cost of spinning up an HttpServer per tab when a test needs to
   * open several pages (e.g. tab-list tests).
   *
   * cleanup() stops the HTTP server but does NOT remove the opened tabs. The
   * caller is responsible for tab teardown — usually by closing the window
   * that owns them via BrowserTestUtils.closeWindow(). Tabs opened into a
   * persistent window (e.g. gBrowser) must be removed explicitly with
   * BrowserTestUtils.removeTab().
   *
   * Example usage:
   *   const server = await MLTestUtils.serveSharedHTMLInTab({ browser: gBrowser });
   *   const { tab: t1 } = await server.openTab({ title: "First", body: "<p>1</p>" });
   *   const { tab: t2 } = await server.openTab({ title: "Second", body: "<p>2</p>" });
   *   await server.cleanup();
   *
   * @param {object} options
   * @param {object} options.browser - The gBrowser object from test scope
   * @param {number} [options.code] - HTTP status code (default: 200)
   * @returns {Promise<{
   *   openTab: (opts?: { title?: string, body?: string, browser?: object }) => Promise<{ tab: object, url: string }>,
   *   cleanup: () => Promise<void>,
   *   registerPathHandler: (path: string, handler: (request: object, response: object) => void) => void,
   *   origin: string,
   * }>}
   */
  async serveSharedHTMLInTab(options) {
    const { browser: defaultBrowser, code = 200 } = options;

    if (!defaultBrowser) {
      throw new Error(
        "browser is required. Pass it via serveSharedHTMLInTab({ browser: gBrowser })"
      );
    }

    const server = new HttpServer();
    server.start(-1);
    const { primaryHost, primaryPort } = server.identity;
    const encoder = new TextEncoder();

    let nextPathId = 0;

    async function openTab({
      title = "",
      body = "",
      browser = defaultBrowser,
    } = {}) {
      const pathId = nextPathId++;
      const path = `/page-${pathId}.html`;
      // Assemble through the DOM so the title is inserted via textContent rather
      // than hand-rolled escaping; body is intentional markup, set as innerHTML.
      const doc = new DOMParser().parseFromString(
        "<!DOCTYPE html><html><head><title></title></head><body></body></html>",
        "text/html"
      );
      doc.title = title;
      doc.body.innerHTML = body;
      const markup = `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
      const htmlUtf8 = encoder.encode(markup);

      /** @type {nsIHttpRequestHandler} */
      const pageHandler = (request, response) => {
        response.setHeader("Content-Type", "text/html; charset=utf-8");
        response.setStatusLine(request.httpVersion, code, "");

        const binaryOutputStream = Cc[
          "@mozilla.org/binaryoutputstream;1"
        ].createInstance(Ci.nsIBinaryOutputStream);

        binaryOutputStream.setOutputStream(response.bodyOutputStream);
        binaryOutputStream.writeByteArray(/** @type {any} */ (htmlUtf8));
      };

      server.registerPathHandler(path, pageHandler);

      // eslint-disable-next-line sdl/no-insecure-url
      const url = `http://${primaryHost}:${primaryPort}${path}`;
      const tab = await BrowserTestUtils.openNewForegroundTab(
        browser,
        url,
        true // waitForLoad
      );

      // openNewForegroundTab resolves once the page has loaded, but the tab's
      // label is derived from the document <title> and updated asynchronously
      // via TabAttrModified, which can fire after load completes. Callers that
      // read tab.label (e.g. the open-tabs metadata) would otherwise race
      // against a stale label, so wait until it reflects the requested title.
      if (title && tab.label !== title) {
        await BrowserTestUtils.waitForEvent(
          tab,
          "TabAttrModified",
          false,
          () => tab.label === title
        );
      }

      return { tab, url };
    }

    async function cleanup() {
      await new Promise(resolve => server.stop(resolve));
    }

    return {
      openTab,
      cleanup,
      /**
       * Register a custom path handler on the shared HttpServer, e.g. to serve
       * a body parameterised by query string.
       *
       * @param {string} path - The path to handle (e.g. "/serp.html").
       * @param {(request: object, response: object) => void} handler
       */
      registerPathHandler(path, handler) {
        server.registerPathHandler(path, handler);
      },
      /**
       * Origin (e.g. http://localhost:PORT) of the shared HttpServer, for
       * building absolute URLs to registered path handlers.
       *
       * @type {string}
       */
      // eslint-disable-next-line sdl/no-insecure-url
      origin: `http://${primaryHost}:${primaryPort}`,
    };
  },

  /**
   * Serve a ModelHub over a local http server for a realistic testing environment.
   *
   * Example usage:
   *   const hub = MLTestUtils.createMockModelHub();
   *   hub.setFile({
   *     model: "acme/bert",
   *     revision: "main",
   *     file: "config.json",
   *     content: JSON.stringify({ hidden_size: 768 }),
   *   });
   *   const modelHub = new ModelHub({
   *     rootUrl: hub.rootUrl,
   *     urlTemplate: hub.urlTemplate,
   *   });
   *   // ...exercise the download, then assert it only hit the network once:
   *   Assert.equal(
   *     hub.requestCount({ model: "acme/bert", revision: "main", file: "config.json", method: "GET" }),
   *     1
   *   );
   *   await hub.cleanup();
   */
  createMockModelHub() {
    const urlTemplate = "{model}/resolve/{revision}";

    // The granularity at which an interrupted body is streamed, and therefore
    // the granularity failAfterBytes is validated against.
    const interruptChunkSize = 16 * 1024;

    const server = new HttpServer();
    server.start(-1);
    const { primaryHost, primaryPort } = server.identity;
    // eslint-disable-next-line sdl/no-insecure-url
    const rootUrl = `http://${primaryHost}:${primaryPort}`;

    // primaryHost is "localhost", which ModelHub's URLChecker always allows, so
    // tests do not need MOZ_ALLOW_EXTERNAL_ML_HUB.

    let etagCounter = 0;

    /** @type {Map<string, MockModelHubEntry>} */
    const entries = new Map();

    /** @type {MockModelHubRequest[]} */
    const requests = [];

    /**
     * The request path ModelHub would use for a file, derived through the same
     * code production uses.
     *
     * @param {object} triple
     * @param {string} triple.model
     * @param {string} triple.revision
     * @param {string} triple.file
     * @returns {string}
     */
    function pathFor({ model, revision, file }) {
      return new URL(
        createFileUrl({ model, revision, file, rootUrl, urlTemplate })
      ).pathname;
    }

    /** @type {nsIHttpRequestHandler} */
    const handler = (request, response) => {
      requests.push({ method: request.method, path: request.path });

      const entry = entries.get(request.path);
      if (!entry) {
        response.setStatusLine(request.httpVersion, 404, "Not Found");
        return;
      }

      entry.attempts++;

      if (entry.attempts <= entry.failTimes) {
        response.setStatusLine(request.httpVersion, entry.failStatus, "");
        return;
      }

      const isHead = request.method === "HEAD";
      const failAfterBytes = isHead ? null : entry.failAfterBytes;
      const pauseAfterBytes = isHead ? null : entry.pauseAfterBytes;
      const interrupted = failAfterBytes !== null;
      const paused = pauseAfterBytes !== null;

      // httpd.js overwrites Content-Length with the real body length on any
      // non-async response, so the cases that need a Content-Length which
      // disagrees with the body have to go through processAsync.
      if (isHead || interrupted || paused) {
        response.processAsync();
      }

      response.setStatusLine(request.httpVersion, 200, "");
      response.setHeader("ETag", entry.etag);

      if (isHead || interrupted || paused) {
        response.setHeader("Content-Length", String(entry.bytes.length));
      }

      /** @param {Uint8Array} chunk */
      const write = chunk => {
        if (!chunk.length) {
          return;
        }
        const binaryOutputStream = Cc[
          "@mozilla.org/binaryoutputstream;1"
        ].createInstance(Ci.nsIBinaryOutputStream);
        binaryOutputStream.setOutputStream(response.bodyOutputStream);
        binaryOutputStream.writeByteArray(
          /**
           * @type {any} - The type expects a number[], while we are passing a Uint8Array.
           */ (chunk)
        );
      };

      if (isHead) {
        response.finish();
        return;
      }

      if (interrupted) {
        let offset = 0;
        const pump = () => {
          if (offset === failAfterBytes) {
            response.finish();
            return;
          }
          const end = offset + interruptChunkSize;
          write(entry.bytes.subarray(offset, end));
          offset = end;
          setTimeout(pump, 0);
        };
        pump();
        return;
      }

      if (paused) {
        write(entry.bytes.subarray(0, pauseAfterBytes));
        entry.pauseGate ??= Promise.withResolvers();
        entry.pauseGate.promise.then(() => {
          // An aborted client may already be gone by the time this resumes, so wrap
          // everything in try/catch blocks.
          try {
            write(entry.bytes.subarray(pauseAfterBytes));
          } catch {}
          try {
            response.finish();
          } catch {}
        });
        return;
      }

      write(entry.bytes);
    };

    server.registerPrefixHandler("/", handler);

    return {
      /** @type {string} */
      rootUrl,

      /** @type {string} */
      urlTemplate,

      /**
       * Define a file on the hub.
       *
       * @param {MockModelHubFileSpec} spec
       * @returns {{url: string, etag: string, size: number, contentHash: string}}
       *   `contentHash` is the SHA-256 of the body, for tests asserting against
       *   the digest of what gets stored. It is not the ETag.
       */
      setFile(spec) {
        const {
          model,
          revision,
          file,
          content = "",
          failTimes = 0,
          failStatus = 500,
          failAfterBytes = null,
          pauseAfterBytes = null,
        } = spec;

        // Checked by typeof rather than `instanceof Uint8Array`, which is false
        // for a typed array constructed in the caller's global.
        const bytes =
          typeof content === "string"
            ? new TextEncoder().encode(content)
            : content;

        if (
          failAfterBytes !== null &&
          (failAfterBytes <= 0 ||
            failAfterBytes >= bytes.length ||
            failAfterBytes % interruptChunkSize !== 0)
        ) {
          throw new Error(
            `failAfterBytes must be a positive multiple of ${interruptChunkSize} ` +
              `below the ${bytes.length}-byte body, so the interruption point is ` +
              `exact. Got ${failAfterBytes}.`
          );
        }
        if (
          pauseAfterBytes !== null &&
          (pauseAfterBytes <= 0 || pauseAfterBytes >= bytes.length)
        ) {
          throw new Error(
            `pauseAfterBytes must be a positive number below the ${bytes.length}-byte ` +
              `body, so there is a remainder to resume. Got ${pauseAfterBytes}.`
          );
        }
        if (failAfterBytes !== null && pauseAfterBytes !== null) {
          throw new Error(
            "failAfterBytes and pauseAfterBytes cannot be combined."
          );
        }
        const etag = spec.etag ?? `"mock-etag-${++etagCounter}"`;

        const hasher = Cc["@mozilla.org/security/hash;1"].createInstance(
          Ci.nsICryptoHash
        );
        hasher.init(Ci.nsICryptoHash.SHA256);
        hasher.update(bytes, bytes.length);

        // finish(false) hands back the raw digest with one byte per code unit.
        const digest = hasher.finish(false);
        let contentHash = "";
        for (let i = 0; i < digest.length; i++) {
          contentHash += digest.charCodeAt(i).toString(16).padStart(2, "0");
        }

        entries.set(pathFor({ model, revision, file }), {
          bytes,
          etag,
          failTimes,
          failStatus,
          failAfterBytes,
          pauseAfterBytes,
          pauseGate: null,
          attempts: 0,
        });

        return {
          url: createFileUrl({ model, revision, file, rootUrl, urlTemplate }),
          etag,
          size: bytes.length,
          contentHash,
        };
      },

      /**
       * Remove a file, so the hub answers 404 for it.
       *
       * @param {object} triple
       * @param {string} triple.model
       * @param {string} triple.revision
       * @param {string} triple.file
       * @returns {boolean} Whether the file was defined.
       */
      removeFile({ model, revision, file }) {
        return entries.delete(pathFor({ model, revision, file }));
      },

      /**
       * Send the rest of a body paused by `pauseAfterBytes`.
       *
       * @param {object} triple
       * @param {string} triple.model
       * @param {string} triple.revision
       * @param {string} triple.file
       */
      resumeAfterPause({ model, revision, file }) {
        const entry = entries.get(pathFor({ model, revision, file }));
        if (!entry || entry.pauseAfterBytes === null) {
          throw new Error("That file has no pauseAfterBytes to resume.");
        }
        entry.pauseGate ??= Promise.withResolvers();
        entry.pauseGate.resolve();
      },

      /**
       * How many times a file was requested. Reads the request log rather than
       * per-file state, so it also counts requests the hub answered with a 404.
       *
       * @param {object} query
       * @param {string} query.model
       * @param {string} query.revision
       * @param {string} query.file
       * @param {string} [query.method] - Restrict to one method, e.g. "GET" or
       *   "HEAD". Counts every method when omitted.
       * @returns {number}
       */
      requestCount({ model, revision, file, method }) {
        const path = pathFor({ model, revision, file });
        return requests.filter(
          request =>
            request.path === path &&
            (method === undefined || request.method === method)
        ).length;
      },

      /**
       * @returns {Promise<void>}
       */
      async cleanup() {
        // Clean up any unresolved pause gates.
        for (const entry of entries.values()) {
          entry.pauseGate?.resolve();
        }
        await new Promise(resolve => server.stop(resolve));
      },
    };
  },
};
