/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { MockLLMEngine, MockedResponse } from "../../../../toolkit/components/ml/tests/MLTestUtils.sys.mjs"
 * @import { ModelFeature } from "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
 * @import { SmartbarAction } from "chrome://browser/content/aiwindow/components/input-cta.mjs"
 * @import { ChatConversation } from "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
 */

/* global content, ContentTaskUtils */

import { BrowserTestUtils } from "resource://testing-common/BrowserTestUtils.sys.mjs";
import { sinon } from "resource://testing-common/Sinon.sys.mjs";
import { MLTestUtils } from "resource://testing-common/MLTestUtils.sys.mjs";

import { AITabStore } from "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs";
import {
  AIWINDOW_EVENT,
  AIWINDOW_TOPIC,
} from "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs";
import { AIWindow } from "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs";
import { AIWindowUI } from "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs";
import { MESSAGE_ROLE } from "moz-src:///browser/components/aiwindow/ui/modules/ChatEnums.sys.mjs";
import { TestUtils } from "resource://testing-common/TestUtils.sys.mjs";
import { clearTimeout, setTimeout } from "resource://gre/modules/Timer.sys.mjs";
import { AuthProvider } from "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs";
import { Chat } from "moz-src:///browser/components/aiwindow/models/Chat.sys.mjs";
import { openAIEngine } from "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs";
import {
  FEATURE_MAJOR_VERSIONS,
  MODEL_FEATURES,
  PURPOSES,
  SERVICE_TYPES,
} from "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs";
import { ExaSearchProvider } from "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs";
import { MemoryStore } from "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs";
import { embeddingsGeneratorFactory } from "chrome://global/content/ml/EmbeddingsGenerator.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ChatConversation:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs",
  ChatStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs",
});

/**
 * @param {ModelFeature} feature
 * @returns {string} The prompt record version for the feature's current
 *   FEATURE_MAJOR_VERSIONS entry, e.g. "v12.0".
 */
export function promptRecordVersion(feature) {
  const major = FEATURE_MAJOR_VERSIONS[feature];
  if (major === undefined) {
    throw new Error(`No FEATURE_MAJOR_VERSIONS entry for "${feature}"`);
  }
  return `v${major}.0`;
}

/**
 * A bare chat conversation, as a tool call receives one.
 *
 * @returns {ChatConversation}
 */
export function newConversation() {
  return new lazy.ChatConversation({
    title: "",
    description: "",
    pageUrl: new URL("https://example.com"),
    pageMeta: {},
  });
}

/**
 * A conversation with a chat engine, ready for Chat.fetchWithHistory. Call it
 * while a MockEngineManager is installed so the engine is a mocked one.
 *
 * @returns {Promise<ChatConversation>}
 */
export async function newChatConversation() {
  const conversation = newConversation();
  conversation.engine = await openAIEngine.build({
    model: "test-model",
    serviceType: SERVICE_TYPES.AI,
    purpose: PURPOSES.CHAT,
    flowId: null,
    feature: MODEL_FEATURES.CHAT,
  });
  return conversation;
}

const testContext = {};

// Longer than browser.ml.pageExtractor.headlessTimeoutMs (15s).
const ENGINE_WAIT_TIMEOUT_MS = 20000;

// The harness stops a test that printed nothing for half its time limit. Logging
// the state sooner than that explains the hang.
const STUCK_SHARE_OF_LIMIT = 0.4;

/** @type {Set<MockEngineManager>} The managers whose mocks are installed. */
const gMockEngineManagers = new Set();
/** @type {Set<MockSearchManager>} */
const gMockSearchManagers = new Set();

function context() {
  if (!testContext.scope) {
    throw new Error(
      "AIWindowTestUtils.init(scope, window) must be called first"
    );
  }
  return testContext;
}

/**
 * Logs the state once for each task that runs for long enough to be stuck.
 *
 * @param {object} scope - The global scope where tests are being run.
 */
function watchForStuckTasks(scope) {
  const stuckAfterMs =
    Services.prefs.getIntPref("testing.browserTestHarness.timeout", 45) *
    1000 *
    STUCK_SHARE_OF_LIMIT;
  let task = null;
  let startedAt = 0;
  let logged = false;
  let timer = 0;
  const check = () => {
    const current = scope.SimpleTest._currentTaskName;
    if (current != task) {
      task = current;
      startedAt = Date.now();
      logged = false;
    } else if (task && !logged && Date.now() - startedAt > stuckAfterMs) {
      logged = true;
      AIWindowTestUtils.logState();
    }
    timer = setTimeout(check, 1000);
  };
  check();
  scope.registerCleanupFunction(() => clearTimeout(timer));
}

/**
 * Purposes a test can leave unanswered: the window sends the first two on its
 * own, and tests of the chat's input end before the reply.
 */
const MAY_STAY_PENDING = new Set([
  PURPOSES.CONVERSATION_STARTERS_SIDEBAR,
  PURPOSES.TITLE_GENERATION,
  PURPOSES.CHAT,
]);

/**
 * The `openAIEngine._createEngine` stub of the latest MockEngineManager, which
 * outlives `cleanupMocks()` so that a late request can't start a real engine.
 *
 * @type {sinon.SinonStub|null}
 */
let gCreateEngineStub = null;

/**
 * @param {sinon.SinonStub} stub - A MockEngineManager's `_createEngine` stub.
 */
function restoreCreateEngineStub(stub) {
  if (gCreateEngineStub == stub) {
    stub.restore();
    gCreateEngineStub = null;
  }
}

/**
 * @param {object} options - The options the engine was requested with.
 * @returns {MockLLMEngine} An engine that rejects every request.
 */
function lateEngine(options) {
  const engine = new MLTestUtils.MockLLMEngine(options);
  const error = () =>
    new Error(`The "${options.purpose}" engine was used after cleanupMocks()`);
  engine.run = async () => {
    throw error();
  };
  engine.runWithGenerator = () => ({
    [Symbol.asyncIterator]() {
      return { next: () => Promise.reject(error()) };
    },
  });
  return engine;
}

/**
 * Whether `baseURL` is a test's own HTTP server, which a real engine can reach.
 *
 * @param {string} [baseURL]
 * @returns {boolean}
 */
function isMockServer(baseURL) {
  const url = URL.parse(baseURL ?? "");
  return url?.hostname == "localhost" && !!url.port && url.port != "0";
}

/**
 * This class manages the MockLLMEngine for Smart Window. Smart Window instantiates
 * multiple engines, each with a different "purpose". This class allows for
 * deterministically testing the behavior of a language model. For instance, this can be
 * used to test application behavior, or assert what happens when a language model has
 * been prompt injected by untrusted content.
 *
 * See browser/components/aiwindow/ui/test/browser/security/browser_security_chat.js for example usage.
 */
export class MockEngineManager {
  /** @type {Map<ModelFeature, MockLLMEngine>} */
  engines = new Map();
  #engineWaiters = new Map();
  /**
   * Holds the stubs `cleanupMocks()` restores, apart from sinon's default
   * sandbox so that a test's `sinon.restore()` leaves them alone.
   *
   * @type {sinon.SinonSandbox}
   */
  #sandbox = sinon.createSandbox();
  /**
   * Aborts every chat turn started while the mocks are installed, so none can
   * outlive them.
   *
   * @type {AbortController}
   */
  #abortController = new AbortController();
  /**
   * The chat turns still running.
   *
   * @type {Set<Promise<void>>}
   */
  #chatTurns = new Set();
  #cleanedUp = false;
  /** @type {string[]} The purposes a test is waiting for a request with. */
  #awaitedPurposes = [];
  /** @type {sinon.SinonStub} The `openAIEngine._createEngine` stub. */
  createEngine;
  /** @type {sinon.SinonStub} The `AuthProvider.getToken` stub. */
  getToken;
  /**
   * @type {sinon.SinonStub} `Chat.fetchWithHistory`, which still runs each chat
   *   turn against the mocked engines, so tests can read what was sent.
   */
  fetchWithHistory;
  #nextToolCallId = 0;

  /**
   * Install the mocks.
   */
  constructor() {
    gMockEngineManagers.add(this);
    const fetchWithHistory = this.#sandbox
      .stub(Chat, "fetchWithHistory")
      .callsFake(options => {
        const signal = options.signal
          ? AbortSignal.any([options.signal, this.#abortController.signal])
          : this.#abortController.signal;
        const turn = fetchWithHistory.wrappedMethod.call(Chat, {
          ...options,
          signal,
        });
        const settle = () => this.#chatTurns.delete(turn);
        turn.then(settle, settle);
        this.#chatTurns.add(turn);
        return turn;
      });
    this.fetchWithHistory = fetchWithHistory;
    gCreateEngineStub?.restore();
    // Not in #sandbox: this stub outlives cleanupMocks() so that later engines
    // fail on use, until the file ends or the next manager replaces it.
    const createEngine = sinon
      .createSandbox()
      .stub(openAIEngine, "_createEngine")
      .callsFake(options => {
        if (!this.#cleanedUp) {
          const purpose = options.purpose ?? "unknown";
          const engine = this.engines.getOrInsertComputed(
            purpose,
            () => new MLTestUtils.MockLLMEngine(options)
          );
          for (const { resolve, timer } of this.#engineWaiters.get(purpose) ??
            []) {
            clearTimeout(timer);
            resolve(engine);
          }
          this.#engineWaiters.delete(purpose);
          return engine;
        }
        if (isMockServer(options.baseURL)) {
          return createEngine.wrappedMethod.call(openAIEngine, options);
        }
        // A real engine starts the inference process, which can keep the
        // window alive until shutdown hangs (bug 2095679), so engines built
        // later, by leftover work or by a test without a manager, fail on use.
        return lateEngine(options);
      });
    gCreateEngineStub = createEngine;
    testContext.scope?.registerCleanupFunction(() =>
      restoreCreateEngineStub(createEngine)
    );
    this.createEngine = createEngine;
    this.getToken = this.#sandbox
      .stub(AuthProvider, "getToken")
      .resolves("mock-fxa-token");
  }

  /**
   * Answer the pending chat request with a call to a tool, as `respondTo()`
   * does with text.
   *
   * @param {object} options
   * @param {string} options.toolName
   * @param {object} options.toolParams - The arguments the model calls it with.
   * @returns {Promise<string>} The tool call id, which the tool's result message
   *   carries as `tool_call_id`.
   */
  async respondToWithToolCall({ toolName, toolParams }) {
    const id = `${toolName}_${this.#nextToolCallId++}`;
    await this.respondTo({
      purpose: PURPOSES.CHAT,
      response: {
        text: "",
        tokens: null,
        isPrompt: false,
        toolCalls: [
          {
            id,
            function: { name: toolName, arguments: JSON.stringify(toolParams) },
          },
        ],
      },
    });
    return id;
  }

  /**
   * Resolves when the code under test creates the engine.
   *
   * @param {ModelFeature} purpose
   * @returns {Promise<MockLLMEngine>}
   */
  async #waitForEngine(purpose) {
    const engine = this.engines.get(purpose);
    if (engine) {
      return engine;
    }
    const waiter = Promise.withResolvers();
    waiter.timer = setTimeout(
      () => waiter.reject(new Error(`Couldn't find the engine "${purpose}"`)),
      ENGINE_WAIT_TIMEOUT_MS
    );
    this.#engineWaiters.getOrInsertComputed(purpose, () => []).push(waiter);
    return waiter.promise;
  }

  /**
   * @param {ModelFeature} purpose
   * @param {(request: object) => boolean} [predicate]
   * @returns {Promise<{engine: MockLLMEngine, request: object, requestId: number}>}
   *   The engine and its first pending request that matches.
   */
  async #waitForRequest(purpose, predicate) {
    this.#awaitedPurposes.push(purpose);
    try {
      const engine = await this.#waitForEngine(purpose);
      const [requestId, { request }] =
        await engine.waitForRunRequest(predicate);
      return { engine, request, requestId };
    } finally {
      this.#awaitedPurposes.splice(this.#awaitedPurposes.indexOf(purpose), 1);
    }
  }

  /**
   * @returns {{awaited: string[], unanswered: object}} The purposes a test is
   *   waiting for a request with, and the number of unanswered requests of each
   *   purpose.
   */
  describeRequests() {
    const unanswered = {};
    for (const [purpose, engine] of this.engines) {
      if (engine.runRequests.size) {
        unanswered[purpose] = engine.runRequests.size;
      }
    }
    return { awaited: [...this.#awaitedPurposes], unanswered };
  }

  /**
   * Provide the response for an engine. The engine purpose is the "purpose" provided
   * to the PipelineOptions when creating an engine. The MockedResponse can be
   * a simple string or the actual response values provided by the engine.
   *
   * @param {object} options
   * @param {ModelFeature} options.purpose
   * @param {MockedResponse} options.response
   * @returns {void}
   */
  async respondTo({ purpose, response }) {
    dump(
      `[MockEngineManager] Waiting for the run request for the engine with purpose "${purpose}"\n`
    );
    const { engine, requestId } = await this.#waitForRequest(purpose);
    if (typeof response === "string") {
      dump(
        `[MockEngineManager] Responding to "${purpose}" engine: ${response}\n`
      );
    } else {
      dump(`[MockEngineManager] Responding to "${purpose}" engine:\n`);
      console.log(response);
    }
    engine.respond(requestId, response);
  }

  /**
   * Wait for a pending run request on the engine with the given purpose and
   * return both the captured request and a `respond` callback, without
   * resolving it. Unlike `respondTo`, this hands the raw request to the test so
   * it can assert on what the real code actually sent to the model (the
   * messages in `request.args`, the `request.tools` array, etc.) before
   * deciding how the model should reply. This is what keeps a test cheat-proof:
   * the assertions are made against real inputs produced by real code, not
   * against values the test itself fed into a stub.
   *
   * @param {object} options
   * @param {ModelFeature} options.purpose
   * @param {(request: object) => boolean} [options.predicate] - Matches the requested input.
   * @returns {Promise<{request: object, respond: (response: MockedResponse) => void, reject: (error: Error) => void}>}
   */
  async captureRequest({ purpose, predicate }) {
    const { engine, request, requestId } = await this.#waitForRequest(
      purpose,
      predicate
    );
    return {
      request,
      respond: response => engine.respond(requestId, response),
      reject: error => engine.reject(requestId, error),
    };
  }

  /**
   * Waits for a request that isn't streamed, runs `abort`, and throws when that
   * leaves the request pending, as when the abort signal wasn't passed on to
   * the engine.
   *
   * @param {ModelFeature} purpose
   * @param {() => any} abort - Aborts the call that sent the request.
   * @returns {Promise<any>} What `abort` returned.
   */
  async abortRequest(purpose, abort) {
    const { engine, requestId } = await this.#waitForRequest(purpose);
    const result = await abort();
    if (engine.runRequests.has(requestId)) {
      throw new Error(`The aborted "${purpose}" request is still pending`);
    }
    return result;
  }

  /**
   * Reject all outstanding engine requests, and abort the chat turns still
   * running, rejecting their requests until they finish. Never throws, so
   * cleanup can await it without wrapping it; a turn that doesn't finish fails
   * the test instead.
   */
  async #rejectAllRequests() {
    try {
      this.#abortController.abort();
      this.#rejectPendingRequests();
      if (this.#chatTurns.size) {
        let settled = false;
        Promise.allSettled(this.#chatTurns).then(() => (settled = true));
        // An aborted turn can still make one more request before it returns, so
        // keep rejecting until every turn is done.
        await TestUtils.waitForCondition(
          () => {
            this.#rejectPendingRequests();
            return settled;
          },
          "The chat turns didn't finish after their requests were rejected",
          100,
          200
        );
      }
    } catch (error) {
      const assert = testContext.scope?.Assert;
      if (assert) {
        assert.ok(false, String(error));
      } else {
        console.error(error);
      }
    } finally {
      this.#abortController = new AbortController();
    }
  }

  #rejectPendingRequests() {
    for (const [purpose, engine] of this.engines) {
      if (engine.runRequests.size) {
        dump(
          `[MockEngineManager] Intentionally rejecting any pending requests for engine "${purpose}"\n`
        );
        engine.rejectAllRequests();
      }
    }
  }

  /**
   * Fails the test when it leaves a request pending that it didn't answer and
   * that wasn't withdrawn, or only logs it for the purposes in
   * `MAY_STAY_PENDING` and without `AIWindowTestUtils.init()`.
   */
  #checkPendingRequests() {
    const { scope } = testContext;
    const { unanswered } = this.describeRequests();
    const purposes = Object.keys(unanswered);
    if (!purposes.length) {
      return;
    }
    const message = `Requests left pending: ${JSON.stringify(unanswered)}`;
    if (purposes.every(purpose => MAY_STAY_PENDING.has(purpose))) {
      scope?.info(message);
    } else if (scope) {
      scope.Assert.ok(false, message);
    } else {
      console.error(message);
    }
  }

  /**
   * Reject the pending requests, restore the mocks, and keep rejecting until the
   * chat turns still running finish. Pending requests fail the test, except for
   * the purposes in `MAY_STAY_PENDING`. Engines requested afterwards are rejected,
   * so the window can close before or after this.
   *
   * @returns {Promise<void>}
   */
  cleanupMocks() {
    this.#checkPendingRequests();
    this.#cleanedUp = true;
    gMockEngineManagers.delete(this);
    for (const { timer } of [...this.#engineWaiters.values()].flat()) {
      clearTimeout(timer);
    }
    this.#engineWaiters.clear();
    const settled = this.#rejectAllRequests();
    this.#sandbox.restore();
    if (!testContext.scope) {
      // Nothing restores the stub at the end of the file without
      // AIWindowTestUtils.init(), so it can't outlive cleanup.
      return settled.then(() => restoreCreateEngineStub(this.createEngine));
    }
    return settled;
  }

  /**
   * Log all of the outstanding engine requests. This is useful for debugging a test.
   *
   * @param {bool} truncateRequest By default truncate the request object as they can
   *   be quite large.
   */
  logAllOutstandingRequests(truncateRequest = true) {
    if (!this.engines.size) {
      console.log("No engines were mocked");
      return;
    }
    for (const [purpose, engine] of this.engines) {
      console.log(`Outstanding requests for engine with purpose "${purpose}"`);
      if (!engine.runRequests.size) {
        console.log(" - No outstanding requests");
      }
      for (const runRequest of engine.runRequests) {
        if (truncateRequest) {
          let request = JSON.stringify(runRequest);
          if (request.length > 100) {
            request =
              request.slice(0, 100) + " … " + request[request.length - 1];
          }
          console.log(` - Request for "${purpose}":`, request);
        } else {
          console.log(` - Request for "${purpose}":`, runRequest);
        }
      }
    }
  }

  /**
   * Nicely assert that all requests to the engine were handled. When a request
   * is not handled it will be output to the console for easier debugging.
   */
  assertAllRequestsHandled() {
    let foundRequest = false;
    for (const [purpose, engine] of this.engines) {
      for (const runRequest of engine.runRequests) {
        foundRequest = true;
        console.error(
          `A run request was not handled for the engine with purpose ${purpose}`,
          runRequest
        );
      }
    }
    if (foundRequest) {
      throw new Error("A request was not handled for an engine.");
    }
  }
}

/**
 * This class is a mock for Search Endpoints for Smart Window. It mocks only the fetch function used by the ExaSearchProvider.
 * It allows for deterministically testing the behavior of a search endpoint.
 */
export class MockSearchManager {
  /** @type {object[]} */
  requests = [];
  #requestArrived = Promise.withResolvers();
  mock;

  constructor() {
    gMockSearchManagers.add(this);
    this.mock = sinon
      .stub(ExaSearchProvider, "_fetch")
      .callsFake((url, options) => {
        const { promise, resolve, reject } = Promise.withResolvers();
        this.requests.push({
          request: { url, options },
          resolve,
          reject,
        });
        this.#requestArrived.resolve();
        this.#requestArrived = Promise.withResolvers();
        return promise;
      });
  }

  /**
   * Respond to the next pending search endpoint request.
   *
   * @param {object} options
   * @param {object} options.response
   * @param {number} [options.status]
   * @param {string} [options.statusText]
   * @param {boolean} [options.jsonThrows] - Fail the body parse, for a
   *   response with a usable status but an unparseable payload.
   */
  async respondTo({ response, status = 200, statusText, jsonThrows = false }) {
    const request = await this.captureRequest();
    request.respond(response, { status, statusText, jsonThrows });
  }

  /**
   * Capture the next request to the search endpoint.
   *
   * @returns {Promise<{request: {url: string, options: RequestInit}, respond: (response: object, options?: {status?: number, statusText?: string, jsonThrows?: boolean}) => void, reject: (reason: any) => void}>}
   */
  async captureRequest() {
    while (!this.requests.length) {
      await this.#requestArrived.promise;
    }
    const pendingRequest = this.requests[0];
    const settle = callback => {
      const index = this.requests.indexOf(pendingRequest);
      if (index === -1) {
        throw new Error("The search endpoint request was already handled");
      }
      this.requests.splice(index, 1);
      callback();
    };
    return {
      request: pendingRequest.request,
      respond: (
        response,
        { status = 200, statusText, jsonThrows = false } = {}
      ) =>
        settle(() =>
          pendingRequest.resolve({
            ok: status >= 200 && status < 300,
            status,
            statusText:
              statusText ?? (status >= 200 && status < 300 ? "OK" : "Error"),
            json: async () => {
              if (jsonThrows) {
                throw new SyntaxError(
                  "JSON.parse: unexpected character at line 1 column 1"
                );
              }
              return response;
            },
            text: async () =>
              typeof response === "string"
                ? response
                : JSON.stringify(response),
          })
        ),
      reject: reason => settle(() => pendingRequest.reject(reason)),
    };
  }

  /**
   * Reject all outstanding search endpoint requests. This can help ensure that a test
   * run is clean before asserting specific behavior.
   */
  rejectAllRequests() {
    for (const { reject } of this.requests) {
      reject(new Error("Intentionally rejecting search endpoint request"));
    }
    this.requests = [];
  }

  cleanupMocks() {
    gMockSearchManagers.delete(this);
    this.mock.restore();
  }

  logAllOutstandingRequests() {
    if (!this.requests.length) {
      console.log("No search endpoint requests were mocked");
      return;
    }
    for (const { request } of this.requests) {
      console.log("Outstanding request to the search endpoint", request);
    }
  }

  assertAllRequestsHandled() {
    for (const { request } of this.requests) {
      console.error("A search endpoint request was not handled", request);
    }
    if (this.requests.length) {
      throw new Error("A search endpoint request was not handled.");
    }
  }
}

/**
 * This class makes relevant memories retrieval deterministic for tests. The
 * embedding model can't run in a test, so it stands in for the model with a bag
 * of words. Everything above the model - the memory store, the embeddings cache,
 * the similarity search and the ranking - is the real code.
 */
export class MockMemoriesRetrieval {
  #dimensions = new Map();
  #embeddingSize;
  #realEmbeddingsGenerator;

  /**
   * Install the mock.
   */
  constructor() {
    const embeddingsGenerator = embeddingsGeneratorFactory.forGeneral();
    this.#embeddingSize = embeddingsGenerator.embeddingSize;
    embeddingsGenerator.setEngine({
      run: async request => {
        const texts = Array.isArray(request.args[0])
          ? request.args[0]
          : request.args;
        return texts.map(text => this.#embed(text));
      },
    });

    this.#realEmbeddingsGenerator = MemoryStore.embeddingsGenerator;
    MemoryStore.embeddingsGenerator = embeddingsGenerator;
    MemoryStore._clearEmbeddingsCache();
  }

  #embed(text) {
    const vector = new Array(this.#embeddingSize).fill(0);
    for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
      if (!this.#dimensions.has(word)) {
        if (this.#dimensions.size === this.#embeddingSize) {
          throw new Error(
            `Test corpus exceeds ${this.#embeddingSize} distinct words`
          );
        }
        this.#dimensions.set(word, this.#dimensions.size);
      }
      vector[this.#dimensions.get(word)] = 1;
    }
    return vector;
  }

  /**
   * Replace everything in the memory store with `memories`, so each test picks
   * the memories retrieval runs against.
   *
   * @param {Array<{id: string, memory_summary: string}>} memories
   */
  async seedMemories(memories) {
    await this.clearMemories();
    for (const memory of memories) {
      await MemoryStore.addMemory(memory);
    }
    MemoryStore._clearEmbeddingsCache();
  }

  /**
   * Empty the memory store, leaving retrieval nothing to match.
   */
  async clearMemories() {
    for (const memory of await MemoryStore.getMemories({
      includeSoftDeleted: true,
    })) {
      await MemoryStore.hardDeleteMemory(memory.id);
    }
  }

  async cleanupMocks() {
    MemoryStore.embeddingsGenerator = this.#realEmbeddingsGenerator;
    MemoryStore._clearEmbeddingsCache();
    await this.clearMemories();
  }
}

export const AIWindowTestUtils = {
  AIWINDOW_URL: "chrome://browser/content/aiwindow/aiWindow.html",

  /**
   * Captures the model continuation after a failed search triggers a sidebar
   * handoff.
   *
   * @param {MockEngineManager} engineManager - The mocked model endpoint.
   * @param {MockSearchManager} searchManager - The mocked search endpoint.
   * @param {string} query - The requested search query.
   * @returns {ReturnType<MockEngineManager["captureRequest"]>}
   */
  async captureSearchHandoff(engineManager, searchManager, query) {
    const { Assert } = context().scope;
    const handoffId = await engineManager.respondToWithToolCall({
      toolName: "search_the_web",
      toolParams: { query },
    });
    await searchManager.respondTo({
      response: "upstream exploded",
      status: 503,
    });
    const continuation = await engineManager.captureRequest({
      purpose: "chat",
    });

    Assert.ok(
      continuation.request.streamOptions.enabled,
      "The continuation requests streaming"
    );
    Assert.ok(
      continuation.request.args.some(
        message =>
          message.role === "tool" &&
          message.tool_call_id === handoffId &&
          message.content === JSON.stringify("Mock search results")
      ),
      "The continuation includes the completed handoff tool result"
    );

    return continuation;
  },

  /**
   * Completes the sidebar response and verifies its generated title and text.
   *
   * @param {MockEngineManager} engineManager - The mocked model endpoint.
   * @param {MozBrowser} browser - The sidebar browser.
   * @param {Awaited<ReturnType<MockEngineManager["captureRequest"]>>} continuation
   *   The pending post-handoff request.
   * @param {string} response - The expected assistant response.
   * @returns {Promise<void>}
   */
  async completeSearchHandoff(engineManager, browser, continuation, response) {
    const { Assert } = context().scope;
    const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
    await aiWindow.updateComplete;
    Assert.ok(aiWindow.isGenerating, "The chat turn is still generating");
    const { conversation } = aiWindow;
    const generationFinished = BrowserTestUtils.waitForEvent(
      aiWindow,
      AIWINDOW_EVENT.TURN_FINISHED,
      false,
      event => event.detail.conversationId === conversation.id
    );
    const titleSaved = TestUtils.topicObserved(
      AIWINDOW_TOPIC.CONVERSATION_SAVED,
      (_, id) =>
        id === conversation.id && conversation.title === "Mock search title"
    );

    continuation.respond(response);
    const { detail } = await generationFinished;
    Assert.equal(detail.outcome, "completed", "The continued turn completes");
    await engineManager.respondTo({
      purpose: "title-generation",
      response: "Mock search title",
    });
    await titleSaved;
    const stored = await lazy.ChatStore.findConversationById(conversation.id);
    Assert.equal(
      stored.title,
      "Mock search title",
      "The generated title from the title engine is saved"
    );
    Assert.equal(
      aiWindow.conversation.messages.findLast(
        message =>
          message.role === MESSAGE_ROLE.ASSISTANT &&
          message.content.type === "text"
      )?.content.body,
      response,
      "The final assistant response is delivered"
    );
    await AIWindowTestUtils.assertRenderedSidebarResponse(browser, response);
  },

  /**
   * Releases the search test window and mocks after outstanding chat work settles.
   *
   * @param {object} options
   * @param {Window} [options.win] - The test window, if it opened successfully.
   * @param {MockEngineManager} options.engineManager - The mocked model endpoint.
   * @param {MockSearchManager} options.searchManager - The mocked search endpoint.
   * @param {sinon.SinonSandbox} options.sandbox - The owned handoff stubs.
   * @returns {Promise<void>}
   */
  async cleanupSearchHandoff({ win, engineManager, searchManager, sandbox }) {
    searchManager.rejectAllRequests();
    try {
      if (win) {
        await BrowserTestUtils.closeWindow(win);
      }
    } finally {
      await engineManager.cleanupMocks();
      searchManager.cleanupMocks();
      sandbox.restore();
    }
  },

  /**
   * Checks that a completed assistant response is visible in the sidebar.
   *
   * @param {MozBrowser} browser - The browser displaying the conversation.
   * @param {string} response - The expected rendered assistant response.
   * @returns {Promise<void>}
   */
  async assertRenderedSidebarResponse(browser, response) {
    const { Assert } = context().scope;
    const { SpecialPowers } = context().window;
    const aiWindow = browser.contentDocument.querySelector("ai-window");
    await aiWindow.updateComplete;
    const chatBrowser = aiWindow.renderRoot.querySelector("#aichat-browser");
    Assert.ok(
      BrowserTestUtils.isVisible(browser),
      "The sidebar browser is visible"
    );
    Assert.ok(
      BrowserTestUtils.isVisible(chatBrowser),
      "The chat browser is visible"
    );
    const renderedResponse = await SpecialPowers.spawn(
      chatBrowser,
      [response],
      async expected => {
        await ContentTaskUtils.waitForMutationCondition(
          content.document.documentElement,
          { childList: true, subtree: true },
          () => content.document.querySelector("ai-chat-content")
        );
        const chat = content.document.querySelector("ai-chat-content");
        await chat.updateComplete;
        let message;

        await ContentTaskUtils.waitForMutationCondition(
          chat.shadowRoot,
          { childList: true, subtree: true },
          () => {
            message = Array.from(
              chat.shadowRoot.querySelectorAll("ai-chat-message")
            ).findLast(element => {
              const messageElement = element.wrappedJSObject || element;

              return messageElement.role === "assistant";
            });

            return !!message;
          }
        );
        const messageElement = message.wrappedJSObject || message;
        await messageElement.updateComplete;

        await ContentTaskUtils.waitForMutationCondition(
          message.shadowRoot,
          { childList: true, subtree: true, characterData: true },
          () => {
            const element =
              message.shadowRoot.querySelector(".message-assistant");

            return element?.textContent.trim() === expected;
          }
        );
        const rendered = message.shadowRoot.querySelector(".message-assistant");
        Assert.ok(
          ContentTaskUtils.isVisible(rendered),
          "The assistant response is visible"
        );
        Assert.ok(
          rendered.getBoundingClientRect().width > 0 &&
            rendered.getBoundingClientRect().height > 0,
          "The assistant response occupies visible space"
        );

        return rendered.textContent.trim();
      }
    );
    Assert.equal(
      renderedResponse,
      response,
      "The sidebar renders the response"
    );
  },

  /**
   * Gives the helpers access to test scope globals such as info and
   * SimpleTest, and to window globals such as SpecialPowers. Call once at the
   * top of head.js.
   *
   * @param {object} scope - The global scope where tests are being run.
   * @param {Window} win - The browser window running the tests.
   */
  init(scope, win) {
    if (!scope || !win) {
      throw new Error(
        "AIWindowTestUtils.init() must be called with a scope and a window"
      );
    }
    testContext.scope = scope;
    testContext.window = win;
    watchForStuckTasks(scope);
    scope.registerCleanupFunction(() => {
      delete testContext.scope;
      delete testContext.window;
    });
  },

  /**
   * The SpecialPowers of the window passed to `init()`.
   *
   * @returns {object}
   */
  get specialPowers() {
    return context().window.SpecialPowers;
  },

  async toggleAIWindowPref(SpecialPowers, enabled) {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.enabled", enabled]],
    });
  },

  isAIWindow(win) {
    return win.document.documentElement.hasAttribute("ai-window");
  },

  /**
   * Opens a browser window without waiting for it to be ready. Prefer
   * openReadyAIWindow when the test needs a focused AI window.
   *
   * @param {boolean} [aiWindow] - Whether to open an AI window or a regular one.
   * @returns {Promise<Window>}
   */
  async openAIWindow(aiWindow = true) {
    return BrowserTestUtils.openNewBrowserWindow({
      openerWindow: null,
      aiWindow,
    });
  },

  /**
   * Opens a new AI Window and waits until it is focused and flagged as an AI
   * window.
   *
   * @param {object} [options]
   * @param {string} [options.waitForTabURL] - URL to wait for, or empty string
   *   to skip waiting.
   * @returns {Promise<Window>}
   */
  async openReadyAIWindow({
    waitForTabURL = AIWindowTestUtils.AIWINDOW_URL,
  } = {}) {
    const { info, SimpleTest } = context().scope;
    info("Opening new AI Window");
    const win = await BrowserTestUtils.openNewBrowserWindow({
      aiWindow: true,
      waitForTabURL,
    });
    info("Waiting for AI window attr");
    await BrowserTestUtils.waitForMutationCondition(
      win.document.documentElement,
      { attributes: true },
      () => win.document.documentElement.hasAttribute("ai-window")
    );
    info("Promising focus");
    await SimpleTest.promiseFocus(win);
    return win;
  },

  /**
   * Waits for the hosted chat document to be ready for actor messages.
   *
   * @param {object} browser - The chrome browser element hosting ai-window
   * @returns {Promise<object>} The aichat browser element
   */
  async getAichatBrowser(browser) {
    const aiWindow = await AIWindowUI.waitForAiWindow(browser);
    const aichatBrowser = await aiWindow?.waitForChatBrowser();
    if (!aichatBrowser) {
      throw new Error("Smart Window closed before its chat document was ready");
    }
    return aichatBrowser;
  },

  /**
   * Observes reply text gap queries until an active turn and its queries settle.
   *
   * @param {MozBrowser} browser - The chat content browser.
   * @param {sinon.SinonSandbox} sandbox - The sandbox that owns the actor spy.
   * @returns {{gapQuerySpy: sinon.SinonSpy, replyTextGapQueriesSettled: Promise<void>}} The observed
   *   queries and a promise that resolves after generation and their replies.
   */
  observeReplyTextGapQueries(browser, sandbox) {
    const actor =
      browser.browsingContext.currentWindowGlobal.getActor("AIChatContent");
    const gapQuerySpy = sandbox.spy(actor, "takeMaxReplyTextUpdateGap");
    const replyTextGapQueriesSettled = BrowserTestUtils.waitForContentEvent(
      browser,
      "aiChatContentActor:set-generating",
      false,
      event => event.detail.isGenerating === false,
      true
    ).then(async () => {
      await Promise.allSettled(gapQuerySpy.returnValues);
    });

    return { gapQuerySpy, replyTextGapQueriesSettled };
  },

  /**
   * Submits a smartbar value with the specified action.
   *
   * @param {MozBrowser} browser - The browser hosting the AI window.
   * @param {string} value - The submitted prompt or query.
   * @param {SmartbarAction} action - The selected smartbar action.
   * @returns {Promise<void>}
   */
  async dispatchSmartbarCommit(browser, value, action) {
    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
    const { ownerDocument } = smartbar;
    ownerDocument.dispatchEvent(
      new ownerDocument.defaultView.CustomEvent("smartbar-commit", {
        detail: { value, action },
        bubbles: true,
        composed: true,
      })
    );
  },

  /**
   * Waits for and asserts keyboard focus in the sidebar smartbar.
   *
   * @param {Window} win - The AI window containing the sidebar.
   * @param {string} message - The assertion's scenario description.
   * @returns {Promise<void>}
   */
  async assertSidebarSmartbarFocused(win, message) {
    const { Assert } = context().scope;
    const sidebarBrowser = win.document.getElementById(AIWindowUI.BROWSER_ID);
    const { smartbar, shadowRoot } =
      await AIWindowUI.waitForAiWindowReady(sidebarBrowser);
    const isSmartbarFocused = () => smartbar.contains(shadowRoot.activeElement);
    if (!isSmartbarFocused()) {
      await BrowserTestUtils.waitForEvent(
        smartbar,
        "focusin",
        false,
        isSmartbarFocused
      );
    }
    const focusedElement = Services.focus.focusedElement;
    Assert.ok(
      focusedElement === sidebarBrowser ||
        focusedElement?.ownerDocument === sidebarBrowser.contentDocument,
      `${message}: the sidebar browser receives focus`
    );
    Assert.ok(isSmartbarFocused(), `${message}: the Smartbar receives focus`);
  },

  /**
   * Leaves the sidebar preloaded and closed, with the AI tab selected.
   *
   * @param {Window} win - The AI window containing the sidebar.
   * @param {MozTabbrowserTab} aiTab - The tab to select after preloading.
   * @returns {Promise<void>}
   */
  async preloadAndCloseSidebar(win, aiTab) {
    const preloadTab = await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      "https://example.com/"
    );

    try {
      await AIWindowUI.openSidebar(win);
      await AIWindowUI.focusSidebar(win);
      await AIWindowTestUtils.assertSidebarSmartbarFocused(
        win,
        "Preloaded sidebar"
      );
    } finally {
      AIWindowUI.closeSidebar(win, "test");
      await BrowserTestUtils.removeTab(preloadTab);
      win.gBrowser.selectedTab = aiTab;
    }
  },

  /**
   * @param {MozBrowser} browser - The tab receiving the mock search results.
   * @returns {Promise<string>} The loaded results URL.
   */
  loadSearchResults(browser) {
    const url = "https://example.com/search_results";
    const loaded = BrowserTestUtils.browserLoaded(browser, { wantLoad: url });
    BrowserTestUtils.startLoadingURIString(browser, url);
    return loaded;
  },

  /**
   * Performs a search handoff to the sidebar with a local test results page.
   *
   * @param {BrowsingContext} browsingContext - The tab receiving search results.
   * @returns {Promise<string>} The mock search result returned to the model.
   */
  async runSearchWithSidebarHandoff(browsingContext) {
    const browser = browsingContext.embedderElement;
    const win = browsingContext.topChromeWindow;
    const tab = win.gBrowser.getTabForBrowser(browser);

    await AIWindow.moveConversationToSidebar(win, tab);
    await AIWindowTestUtils.loadSearchResults(browser);
    browser.focus();
    await AIWindow.focusSidebar(win);
    await AIWindowTestUtils.assertSidebarSmartbarFocused(
      win,
      "Search completed handoff"
    );

    return "Mock search results";
  },

  /**
   * Deletes every stored AI tab page. Unlike destroyDatabase, it leaves the
   * database open: creating it again can take seconds on a worker with a slow
   * disk, which the next test's waits would have to cover.
   */
  async clearAITabStore() {
    await AITabStore.ensureDatabase();
    await AITabStore.connection.execute("DELETE FROM aitab_pages");
  },

  /**
   * Logs what each window shows, what has focus and which model and search
   * requests are pending. The log only prints it when the test fails.
   */
  logState() {
    const { info } = context().scope;
    const describePage = browser => {
      const aiWindow = browser && AIWindowUI.findAiWindow(browser);
      return (
        aiWindow && {
          generating: aiWindow.isGenerating,
          input: aiWindow.smartbar?.value,
          messages: aiWindow.conversation?.messageCount,
        }
      );
    };
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      const focused = [];
      for (
        let el = win.document.activeElement;
        el;
        el = el.shadowRoot?.activeElement ?? el.contentDocument?.activeElement
      ) {
        focused.push(el.id ? `${el.localName}#${el.id}` : el.localName);
      }
      info(
        `State of a window: ${JSON.stringify({
          active: Services.focus.activeWindow == win,
          focused,
          page: describePage(win.gBrowser?.selectedBrowser),
          sidebar:
            AIWindowUI.isSidebarOpen(win) &&
            describePage(win.document.getElementById(AIWindowUI.BROWSER_ID)),
          url: win.gBrowser?.selectedBrowser.currentURI?.spec,
        })}`
      );
    }
    info(
      `State of the mocks: ${JSON.stringify({
        models: Array.from(gMockEngineManagers, manager =>
          manager.describeRequests()
        ),
        searches: Array.from(gMockSearchManagers, manager =>
          manager.requests.map(({ request }) => request.options.body)
        ),
      })}`
    );
  },

  /**
   * Opens a panel-list in a parent-process page, again if it closes before the
   * test can use it: a new window that resizes or loses focus hides it, and a
   * panel-list hidden before it paints never sends "shown".
   *
   * @param {Element} panelList - A closed panel-list.
   * @param {Function} press - Presses the button that opens it.
   * @returns {Promise<Element>} The panel-list, once shown.
   */
  async openPanelList(panelList, press) {
    const { info } = context().scope;
    let event;
    do {
      const settled = new Promise(resolve => {
        panelList.addEventListener("shown", resolve, { once: true });
        panelList.addEventListener("hidden", resolve, { once: true });
      });
      if (!panelList.open) {
        press();
      }
      event = await settled;
      info(`openPanelList: ${event.type}, open: ${panelList.open}`);
    } while (event.type != "shown" || !panelList.open);
    return panelList;
  },

  /**
   * Select an explicit action from the smartbar CTA dropdown menu.
   *
   * @param {object} browser - The browser element
   * @param {string} action - The action to select
   */
  async selectExplicitSmartbarAction(browser, action) {
    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
    const inputCta = smartbar.querySelector("input-cta");
    const mozButton = inputCta.shadowRoot.querySelector("moz-button");
    const chevronButton = await BrowserTestUtils.waitForMutationCondition(
      mozButton.shadowRoot,
      { childList: true, subtree: true },
      () => mozButton.shadowRoot.querySelector("#chevron-button"),
      { msg: "Wait for the chevron button" }
    );
    const panelList = await AIWindowTestUtils.openPanelList(
      inputCta.shadowRoot.querySelector("panel-list"),
      () => chevronButton.click()
    );
    panelList.querySelector(`panel-item[icon="${action}"]`).click();
  },

  /**
   * Wait for the smartbar action to be set.
   *
   * @param {object} browser - The browser element
   * @param {string} expectedAction - The expected action value
   */
  async waitForSmartbarAction(browser, expectedAction) {
    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
    await BrowserTestUtils.waitForMutationCondition(
      smartbar,
      { attributes: true, attributeFilter: ["smartbar-action"] },
      () => smartbar.smartbarAction === expectedAction,
      { msg: `Wait for smartbar action to be "${expectedAction}"` }
    );
  },
};
