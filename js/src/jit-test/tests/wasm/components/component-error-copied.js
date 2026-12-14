// |jit-test| skip-if: !wasmComponentsEnabled()

// Test that the ErrorCopier copies the data of WebAssembly.ComponentError.

let g = newGlobal({newCompartment: true});
g.eval(`
  var data = { a: 1 };
  var error = new WebAssembly.ComponentError("failed", data);
`);

let dbg = new Debugger(g);
let hits = 0;
dbg.onDebuggerStatement = function (frame) {
  hits++;

  let caught;
  try {
    frame.environment.getVariable("x");
  } catch (e) {
    caught = e;
  }

  assertEq(caught !== g.error, true);
  assertEq(caught instanceof WebAssembly.ComponentError, true);
  assertEq(caught.message, "failed");
  assertEq(caught.data, g.data);
};

let scope = {
  get x() {
    throw g.error;
  }
};

g.eval(`
  function f(scope) {
    with (scope) {
      debugger;
    }
  }
`);

g.f(scope);

assertEq(hits, 1);
