// |jit-test| allow-oom; skip-if: !hasFunction.oomAtAllocation; --fast-warmup; --no-threads

// Exercises the JS_OPTIMIZED_OUT path of the ResumeAfterObjectKeys bailout conversion.

// A live onExceptionUnwind hook makes the debuggee bail out Ion -> baseline
// in-place (debug-mode exception propagation) when an exception unwinds one of
// its Ion frames, without forcing it to run in baseline beforehand.
var g = newGlobal({newCompartment: true});
var dbg = new Debugger(g);
dbg.onExceptionUnwind = function (frame, value) { };

g.eval(`
  function f(obj) {
    Object.keys(obj);
    return 1;
  }
  function makeObj() {
    let o = {a: 1, b: 2, c: 3};
    o[0] = 0;
    return o;
  }
  var obj = makeObj();
  for (var i = 0; i < 200; i++) {
    f(obj);
  }
  for (var n = 1; n < 60; n++) {
    oomAtAllocation(n);
    try {
      f(obj);
    } catch (e) { }
    resetOOMFailure();
  }
`);
