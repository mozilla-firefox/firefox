// |jit-test| skip-if: !hasFunction["gczeal"] || helperThreadCount() === 0

// When replacing a string with an atom ref the mutator must store the base
// before changing the string's flags. Otherwise concurrent marking can observe
// an atom ref whose base field still holds the capacity of the extensible
// string it was converted from.
//
// The ConcurrentMarkingMutatorDelays zeal mode makes the mutator sleep between
// these two steps so the marker is likely to see the intermediate state.

const numStrings = 500;
const rounds = 3;
let sink;

let filler = [];
for (let i = 0; i < 50000; i++) {
  filler.push({a: i, b: [i]});
}

for (let round = 0; round < rounds; round++) {
  let holders = [];
  for (let i = 0; i < numStrings; i++) {
    let chars = "atom-ref-" + round + "-" + i + "-" + "x".repeat(40);
    holders.push({s: newString(chars, {tenured: true, capacity: 200})});
  }

  gczeal(0);
  gczeal("ConcurrentMarking", 10);
  gczeal("ConcurrentMarkingMutatorDelays");

  let obj = {};
  for (let h of holders) {
    obj[h.s] = 1;
    sink = {};
  }

  gczeal(0);
  gc();

  for (let i = 0; i < numStrings; i++) {
    assertEq(holders[i].s, "atom-ref-" + round + "-" + i + "-" + "x".repeat(40));
  }
}
