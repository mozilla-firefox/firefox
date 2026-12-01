// |jit-test| allow-oom

function f(o) {
  try {
    var keys = Object.keys(o);
    return keys.length;
  } catch (e) {
    return -1;
  }
}

var o = {a: 1, b: 2, c: 3};
Object.setPrototypeOf(o, new Proxy({}, {})); // Uncacheable iterator.

// Warm up so f is Ion-compiled with the Object.keys scalar replacement.
for (var i = 0; i < 3000; i++) {
  f(o);
}

// Inject an OOM at each allocation index; one of them lands inside the
// ObjectToIterator VM call while f's Ion frame (with catch handler) is on
// the stack.
for (var k = 1; k < 1000; k++) {
  oomAtAllocation(k);
  try {
    f(o);
  } finally {
    resetOOMFailure();
  }
}
