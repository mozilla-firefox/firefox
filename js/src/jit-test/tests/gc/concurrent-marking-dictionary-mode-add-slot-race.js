// |jit-test| skip-if: !hasFunction["gczeal"] || helperThreadCount() === 0

// For dictionary mode objects the slot span is stored in the slots header. When
// adding a property the mutator initializes the new slot and then increases
// the span. The concurrent marker must not see the increased span without the
// initialized slot contents.

const poolSize = 200;
const initialProps = 8;
const addedProps = 200;
const iterations = 2;

let sink;
function churn() {
  for (let i = 0; i < 20; i++) {
    sink = {a: i};
  }
}

function makeDictionaryObject() {
  let o = {};
  for (let i = 0; i < initialProps; i++) {
    o["p" + i] = {tag: i};
  }
  // Deleting a non-last property converts the object to dictionary mode.
  delete o.p1;
  return o;
}

let filler = [];
for (let i = 0; i < 20000; i++) {
  filler.push({a: i, b: i + 1, c: [i, i]});
}

gczeal(0);
gczeal("ConcurrentMarking", 2000);
gczeal("ConcurrentMarkingMarkerDelays");

for (let iter = 0; iter < iterations; iter++) {
  let pool = [];
  for (let i = 0; i < poolSize; i++) {
    pool.push(makeDictionaryObject());
  }

  for (let j = 0; j < addedProps; j++) {
    for (let o of pool) {
      o["q" + j] = {tag: j};
    }
    churn();
  }

  gc();

  for (let o of pool) {
    assertEq(o.p0.tag, 0);
    assertEq("p1" in o, false);
    for (let i = 2; i < initialProps; i++) {
      assertEq(o["p" + i].tag, i);
    }
    for (let j = 0; j < addedProps; j++) {
      assertEq(o["q" + j].tag, j);
    }
  }
}

gczeal(0);
gc();
