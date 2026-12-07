// |jit-test| skip-if: !hasFunction["gczeal"] || helperThreadCount() === 0

// Concurrent marking reads an object's shape and its slots pointer. If it
// were possible for the slots allocation to be shrunk during concurrent
// marking it could be possible to arrange for a previously valid slot index
// to refer to uninitialized memory. 
//
// An object with 4 fixed and 15 dynamic slots has a dynamic slots allocation
// with capacity 30, of which only the first 15 slots are initialized.
// Removing one property shrinks the allocation to capacity 14 (a new buffer),
// and adding two properties grows it back to capacity 30 with a span of
// 16. The marker might observe the original allocation together with the
// final shape.

const fixedSlots = 4;
const startProps = fixedSlots + 15;
const poolSize = 500;
const iterations = 5;
const rounds = 40;

function fill(o, from, to) {
  for (let i = from; i < to; i++) {
    o["p" + i] = {tag: i};
  }
}

let pool = [];
for (let i = 0; i < poolSize; i++) {
  let o = {};
  fill(o, 0, startProps);
  pool.push(o);
}

// Inflate the heap so concurrent marking is still in progress while we mutate.
let filler = [];
for (let i = 0; i < 100000; i++) {
  filler.push({a: i, b: i + 1, c: [i, i]});
}

for (let iter = 0; iter < iterations; iter++) {
  gczeal(0);
  gczeal("ConcurrentMarking", 500);
  gczeal("ConcurrentMarkingMarkerDelays");

  for (let round = 0; round < rounds; round++) {
    // 15 dynamic slots -> 14 (shrink to a new buffer) -> 16 (grow to a new
    // buffer).
    for (let o of pool) {
      delete o["p" + (startProps - 1)];
      fill(o, startProps - 1, startProps + 1);
    }
    // 16 dynamic slots -> 14 (shrink) -> 15 (grow). The new buffer has capacity
    // 30 with slots [15, 30) uninitialized, as at the start.
    for (let o of pool) {
      delete o["p" + startProps];
      delete o["p" + (startProps - 1)];
      delete o["p" + (startProps - 2)];
      fill(o, startProps - 2, startProps);
    }
  }

  gc();
  gc();
}

let bad = 0;
for (let o of pool) {
  for (let k of Object.keys(o)) {
    let v = o[k];
    if (typeof v !== "object" || v === null || typeof v.tag !== "number") {
      bad++;
    }
  }
}
if (bad > 0) {
  throw new Error("corruption detected in " + bad + " properties");
}
