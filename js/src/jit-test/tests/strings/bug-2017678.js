// |jit-test| allow-oom

// Attempt to create a string longer than max string length of ~1 billion
// characters.

const name = "a".repeat(2000000);
const count = 2000;

let a = [];
for (let i = 0; i < count; i++) {
  let o = {};
  o[name] = 1;
  a.push(o);
}

var didThrow = false;
try {
  JSON.stringify(a);
} catch (e) {
  // We're really going for InternalError, but on 32-bit systems we
  // may run out of memory before reaching the limit.
  if (!(e instanceof InternalError)) {
    throw e;
  }
  didThrow = true;
}
assertEq(didThrow, true);
