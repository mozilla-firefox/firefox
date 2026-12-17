// |jit-test| module; skip-if: !wasmIsSupported() || getBuildConfiguration("release_or_beta"); --enable-wasm-esm-integration

// A wasm func import that resolves, through a JS re-export, to a JSON module's
// default export should fail to link rather than crash.

let error;
try {
  await import("wasm-import-json-reexport/import-fn.wasm");
} catch (e) {
  error = e;
}
assertEq(error instanceof WebAssembly.LinkError, true);
