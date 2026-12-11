// |jit-test| skip-if: !hasFunction["gczeal"] || helperThreadCount() === 0

// When appending a dense element the mutator must store the new element before
// increasing the initialized length. Otherwise concurrent marking can observe
// an initialized length that includes an uninitialized element.
//
// The ConcurrentMarkingMutatorDelays zeal mode makes JIT code for appending
// dense elements sleep between these two steps so the marker is likely to see
// the intermediate state. In debug builds uninitialized elements are poisoned,
// so marking one crashes.

const numArrays = 4;
const iterations = 400;

let arrays = [];
for (let i = 0; i < numArrays; i++) {
  arrays.push([]);
}

// Attaches an ArrayPush IC stub.
function push(a, v) {
  a.push(v);
}

// Attaches a StoreDenseElementHole IC stub that handles adding an element.
function setAtEnd(a, v) {
  a[a.length] = v;
}

let sink;

gczeal(0);
gczeal("ConcurrentMarking", 20);
gczeal("ConcurrentMarkingMutatorDelays");

for (let i = 0; i < iterations; i++) {
  for (let a of arrays) {
    push(a, i);
    setAtEnd(a, i);
    sink = {i};
  }
}

gczeal(0);

for (let a of arrays) {
  assertEq(a.length, iterations * 2);
  for (let i = 0; i < iterations; i++) {
    assertEq(a[i * 2], i);
    assertEq(a[i * 2 + 1], i);
  }
}
