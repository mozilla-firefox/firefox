// This failed when run under ASAN.

// Nursery allocation is disabled while pre-barriers are being verified.
unsetgczeal("VerifierPre");

let size = 6;

let map = new Map();
assertEq(isNurseryAllocated(map), true);
for (let i = 0; i < size; i++) {
  map.set(i, {});
}

for (let i = 0; i < size - 1; i++) {
  map.delete(i);
}

for (let i = 0; i < size - 1; i++) {
  map.set(i, {});
}

map = undefined;
minorgc();
