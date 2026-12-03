"use strict";

const isNode =
  typeof process !== "undefined" &&
  process.versions != null &&
  process.versions.node != null;

let mappingsWasm = null;
let cachedGlue = null;

if (isNode) {
  module.exports = function readWasm() {
    // The generated Node glue reads `mappings.wasm` off disk and instantiates it
    // itself, so requiring it lazily here is all the loading we need to do.
    return Promise.resolve(require("./mappings-glue.js"));
  };
} else {
  module.exports = function readWasm() {
    if (
      typeof mappingsWasm !== "string" &&
      !(mappingsWasm instanceof ArrayBuffer)
    ) {
      throw new Error(
        "You must provide the string URL or ArrayBuffer contents " +
        "of lib/mappings.wasm by calling " +
        "SourceMapConsumer.initialize({ 'lib/mappings.wasm': ... }) " +
        "before using SourceMapConsumer"
      );
    }

    if (cachedGlue) {
      return cachedGlue;
    }

    // The browser glue is an ES module; `import()` keeps this file loadable as
    // CommonJS. `default` is wasm-bindgen's async init, which accepts either a
    // URL to fetch or the module bytes directly.
    // The specifier has to be absolute: this module is also loaded from the
    // source map ChromeWorker, where a relative specifier would resolve against
    // resource://gre/modules/workers/ instead of this directory.
    // On the main thread, the DevTools loader evaluates this file with
    // loadSubScript, which has no module loader and so rejects `import()`.
    const glueURL =
      "resource://devtools/client/shared/vendor/source-map/lib/mappings-glue-browser.mjs";
    const isMainThread =
      typeof WorkerGlobalScope === "undefined" &&
      typeof ChromeUtils !== "undefined";
    const gluePromise = isMainThread
      ? Promise.resolve().then(() =>
          ChromeUtils.importESModule(glueURL, { global: "contextual" })
        )
      : import(glueURL);
    // Fetch the bytes here rather than letting the glue fetch the URL: the
    // glue's `instanceof Response` check fails when it lives in another global,
    // and resource:// serves wasm with a charset that breaks instantiateStreaming.
    const bytesPromise =
      typeof mappingsWasm === "string"
        ? fetch(mappingsWasm).then(response => response.arrayBuffer())
        : Promise.resolve(mappingsWasm);
    cachedGlue = Promise.all([gluePromise, bytesPromise])
      .then(([glue, bytes]) => {
        // On the main thread the glue lives in another global, where an object
        // literal from here fails its `Object.prototype` check for the options
        // bag, so pass the bytes directly.
        if (isMainThread) {
          return glue.default(bytes).then(() => glue);
        }
        // In workers using glue.default ends up calling
        // WebAssembly.instantiate, which compiles and instantiates two async
        // background tasks. Use glue.initSync instead to avoid the pending
        // async tasks when the worker is terminated (bug 2064988).
        glue.initSync({ module: bytes });
        return glue;
      })
      .catch(e => {
        cachedGlue = null;
        throw e;
      });

    return cachedGlue;
  };
}

module.exports.initialize = input => {
  mappingsWasm = input;
};
