// |jit-test| --fast-warmup; --no-threads

// Test for the ResumeMode::ResumeAfterObjectKeys bailout code.

gczeal(14, 500);

function f(obj) {
  var keys = Object.keys(obj);
  var len = keys.length;
  return len;
}

function makeObj() {
  let o = {a: 1, b: 2, c: 3};
  o[0] = 0; // Uncacheable iterator.
  return o;
}

function run() {
  let obj = makeObj();
  for (let i = 0; i < 10000; i++) {
    assertEq(f(obj), 4);
  }
}
run();
