// |jit-test| test-also=--setpref=wasm_stack_switching=true; skip-if: !wasmDebuggingEnabled()
// Locals of types that have no representation in JS are reported as optimized
// out.

var g = newGlobal({newCompartment: true});
var dbg = new Debugger(g);

var locals;
dbg.onEnterFrame = function(frame) {
  if (frame.type != "call" || frame.callee.name != "inspect") {
    return;
  }
  var env = frame.older.environment;
  locals = env.names().map(name => env.getVariable(name));
};

function run(types, body) {
  locals = null;
  g.eval(`
    function inspect() {}
    new WebAssembly.Instance(new WebAssembly.Module(wasmTextToBinary(\`(module
      ${types}
      (import "" "inspect" (func $inspect))
      (tag $e)
      (func (export "run") ${body} (call $inspect))
    )\`)), {"": {inspect}}).exports.run();
  `);
  return locals;
}

function assertOptimizedOut(value) {
  assertEq(value.optimizedOut, true);
}

// Exception references, both caught and null.
var [caught, nullExn, nullNoExn, extern] = run("", `
  (local exnref) (local exnref) (local nullexnref) (local externref)
  (block $h (result exnref)
    (try_table (catch_all_ref $h) (throw $e))
    unreachable)
  (local.set 0)`);
assertOptimizedOut(caught);
assertOptimizedOut(nullExn);
assertOptimizedOut(nullNoExn);
assertEq(extern, null);

// Vectors.
if (wasmSimdEnabled()) {
  var [vec] = run("", "(local v128)");
  assertOptimizedOut(vec);
}

// Continuation references.
if (wasmStackSwitchingEnabled()) {
  var [cont, nocont, func] = run(
    "(type $ft (func)) (type $ct (cont $ft))",
    "(local (ref null $ct)) (local nullcontref) (local funcref)");
  assertOptimizedOut(cont);
  assertOptimizedOut(nocont);
  assertEq(func, null);
}
