// |jit-test| skip-if: !hasFunction["gczeal"] || helperThreadCount() === 0

// The concurrent marker reads both an object's shape and, separately, its
// slots pointer. If it were possible for the marker to observe a new shape
// with an old slots pointer while the slot span was being grown then it might
// attempt to read beyond the end of the slots allocation.
//
// The BufferRedzones zeal mode makes the buffer allocator add a poisoned
// redzone after allocations, so reading past the end of a buffer crashes.

gczeal(0);
gczeal("ConcurrentMarkingMarkerDelays");
gczeal("BufferRedzones");

const fixedSlots = 4;
const smallProps = fixedSlots + 270; // Dynamic slots capacity 510 (4 KB).
const bigProps = fixedSlots + 700;   // Dynamic slots capacity 1022.
const poolSize = 300;
const iterations = 3;
const rounds = 10;

const keys = [];
for (let i = 0; i < bigProps; i++) {
  keys.push("p" + i);
}

// Use non-GC values so the marker scans the whole slot range in one go without
// descending into children, which would make it re-read the object's fields.
// Allocate garbage to trigger zeal GCs.
let sink;
function churn() {
  for (let i = 0; i < 40; i++) {
    sink = {a: i};
  }
}

function fill(o, from, to) {
  for (let i = from; i < to; i++) {
    o[keys[i]] = i;
  }
}

let pool = [];
for (let i = 0; i < poolSize; i++) {
  let o = {};
  fill(o, 0, smallProps);
  pool.push(o);
}

// Inflate the heap so concurrent marking is still in progress while we mutate.
let filler = [];
for (let i = 0; i < 100000; i++) {
  filler.push({a: i, b: i + 1, c: [i, i]});
}

gczeal("ConcurrentMarking", 2000);

for (let iter = 0; iter < iterations; iter++) {
  for (let round = 0; round < rounds; round++) {
    // Grow every object past the capacity of its dynamic slots.
    for (let o of pool) {
      fill(o, smallProps, bigProps);
      churn();
    }
    // Shrink back so the next round can repeat.
    for (let o of pool) {
      for (let i = bigProps - 1; i >= smallProps; i--) {
        delete o[keys[i]];
      }
    }
  }
  gc();
  gc();
}

for (let o of pool) {
  let keysOfO = Object.keys(o);
  assertEq(keysOfO.length, smallProps);
  for (let i = 0; i < smallProps; i++) {
    assertEq(o[keys[i]], i);
  }
}
