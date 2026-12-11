// |jit-test| skip-if: !wasmJSPromiseIntegrationEnabled()

// Debugger::getFrame holds a FrameMap::AddPtr across DebuggerFrame::create,
// which can GC. GC finalization of a suspended wasm ContObject removes entries
// from Debugger::frames via terminateDebuggerFrame, invalidating the AddPtr.
// Re-validating it must keep the hash table consistent.

gczeal(2, 1);

var g = newGlobal({newCompartment: true});
var dbg = new Debugger(g);
dbg.onEnterFrame = function(f) {
  if (f.type === "wasmcall") {
    f.onStep = function() {};
  }
};

g.eval(`
  globalThis.doIt = function() {
    var s = new WebAssembly.Suspending(() => new Promise(() => {}));
    var inst = new WebAssembly.Instance(new WebAssembly.Module(wasmTextToBinary(\`(module
      (import "" "s" (func $imp (result i32)))
      (func (export "entry") (result i32) (call $imp))
    )\`)), {"": {s}});
    WebAssembly.promising(inst.exports.entry)();
  };
`);

for (let i = 0; i < 30; i++) {
  g.doIt();
}
print("ok");
