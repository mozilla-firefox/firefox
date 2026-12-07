/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

import { _lazyForTestMocking } from "chrome://global/content/ml/MLEngine.worker.mjs";

/**
 * @param {any} _consumer
 * @param {any} _wasm
 * @param {any} options
 */
async function getBackend(_consumer, _wasm, options) {
  if (options.modelRevision === "v0.0.0") {
    throw new Error("Intentionally failing engine initialization");
  }
  return {
    async run() {
      return { ok: true, metrics: {} };
    },
  };
}

/** @type {any} */ (_lazyForTestMocking).getBackend = getBackend;
