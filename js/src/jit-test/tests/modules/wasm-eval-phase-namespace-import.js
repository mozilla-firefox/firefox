// |jit-test| skip-if: !wasmIsSupported() || getBuildConfiguration("release_or_beta"); --enable-wasm-esm-integration; --enable-defer-import-eval

// A wasm import that resolves to a namespace re-exported by a JS module gets
// the module namespace object, see
// https://github.com/WebAssembly/esm-integration/issues/127.

function importNow(path) {
  let result = null;
  let error = null;
  import(path).then(
    (m) => {
      result = m;
    },
    (e) => {
      error = e;
    }
  );
  drainJobQueue();
  if (error) {
    throw error;
  }
  return result;
}

const reexport = importNow("namespace-import-reexport.js");
assertEq("deferredTargetEvaluated" in globalThis, false);

for (const name of ["jsNs", "wasmNs", "deferredNs"]) {
  const m = importNow(`namespace-import-${name}.wasm`);
  assertEq(m.ns, reexport[name]);
}
assertEq("deferredTargetEvaluated" in globalThis, false);

assertEq(reexport.jsNs.x, 1);
assertEq(reexport.wasmNs.f(), 2);
assertEq(reexport.deferredNs.x, 1);
assertEq(globalThis.deferredTargetEvaluated, true);
