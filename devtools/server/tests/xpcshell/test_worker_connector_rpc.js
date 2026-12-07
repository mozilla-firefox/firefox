/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Check that the worker connector only services rpc requests from workers
// running in the same process.

const {
  connectToWorker,
} = require("resource://devtools/server/connectors/worker-connector.js");

function createStubDebugger(isOutOfProcess) {
  const listeners = [];
  const { promise: rpcReply, resolve } = Promise.withResolvers();
  const dbg = {
    isClosed: false,
    isInitialized: false,
    isOutOfProcess,
    type: Ci.nsIWorkerDebugger.TYPE_SERVICE,
    url: "https://example.com/worker.js",
    id: "stub-worker",
    name: "",
    windowIDs: [],
    initialize() {
      this.isInitialized = true;
    },
    addListener(listener) {
      listeners.push(listener);
    },
    removeListener(listener) {
      listeners.splice(listeners.indexOf(listener), 1);
    },
    postMessage(message) {
      const packet = JSON.parse(message);
      if (packet.type == "rpc") {
        resolve(packet);
      }
    },
    setDebuggerReady() {},
  };
  return { dbg, listeners, rpcReply };
}

async function sendRpcFetch(isOutOfProcess) {
  const { dbg, listeners, rpcReply } = createStubDebugger(isOutOfProcess);
  connectToWorker({}, dbg, "prefix/", {}).catch(() => {});

  const rpcListener = listeners[0];
  ok(rpcListener, "The rpc listener was installed");

  const url = Services.io.newFileURI(do_get_file("head_dbg.js")).spec;
  rpcListener.onMessage(
    JSON.stringify({ type: "rpc", method: "fetch", params: [url, {}], id: 42 })
  );

  const reply = await rpcReply;
  equal(reply.id, 42, "Got the reply for the rpc request");
  return reply;
}

add_task(async function test_in_process_worker_rpc() {
  const reply = await sendRpcFetch(false);
  equal(reply.error, null, "The rpc request succeeded");
  ok(reply.result.content.length, "The file content was returned");
});

add_task(async function test_out_of_process_worker_rpc() {
  const reply = await sendRpcFetch(true);
  equal(reply.result, null, "No result was returned");
  equal(
    reply.error,
    "rpc is not supported for out-of-process workers",
    "The rpc request was rejected"
  );
});
