// |jit-test| skip-if: !hasFunction["gczeal"] || helperThreadCount() === 0

// When flattening a rope whose leftmost child is an extensible string with
// enough capacity, the child's buffer is reused and the child is changed into
// a dependent string. The mutator must store the child's base before changing
// its flags. Otherwise concurrent marking can observe a dependent string whose
// base field still holds the extensible string's capacity.
//
// Flattening pre-barriers the child before changing it so the marker can only
// observe this if it has already marked the child but not yet read its flags.
// The ConcurrentMarkingMutatorDelays and ConcurrentMarkingMarkerDelays zeal
// modes widen both these windows. The rope is stored before the child in the
// holder object so the marker reaches the child through the rope.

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
    let left = newString("left-" + round + "-" + i + "-" + "x".repeat(40),
                         {tenured: true, capacity: 200});
    let rope = newRope(left, "y".repeat(40), {nursery: false});
    holders.push({rope, left});
  }

  gczeal(0);
  gczeal("ConcurrentMarking", 10);
  gczeal("ConcurrentMarkingMutatorDelays");
  gczeal("ConcurrentMarkingMarkerDelays");

  for (let h of holders) {
    ensureLinearString(h.rope);
    sink = {};
  }

  gczeal(0);
  gc();

  for (let i = 0; i < numStrings; i++) {
    let left = "left-" + round + "-" + i + "-" + "x".repeat(40);
    assertEq(holders[i].left, left);
    assertEq(holders[i].rope, left + "y".repeat(40));
  }
}
