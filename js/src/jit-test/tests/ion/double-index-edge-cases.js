// |jit-test| --fast-warmup

// Double-typed indices must only hit an element when they are exactly
// representable as an integer index.

const array = [];
const int8 = new Int8Array(4);
for (let i = 0; i < 4; i++) {
  array[i] = i + 10;
  int8[i] = i + 10;
}

function getArray(i) {
  return array[i];
}
function getTyped(i) {
  return int8[i];
}
function hasTyped(i) {
  return i in int8;
}
function toInt32Exact(f) {
  // Float32 input converted to an int32 index.
  return array[Math.fround(f)];
}

const misses = [
  0.5, 1.5, -0.5, 3.0000000000000004, 2.9999999999999996, NaN, Infinity,
  -Infinity, 2 ** 31, 2 ** 31 + 0.5, -(2 ** 31) - 1, 2 ** 32, 2 ** 32 + 1,
  2 ** 53, 2 ** 63, 2 ** 63 - 1024, -(2 ** 63), 2 ** 64, -(2 ** 64), 1e300,
  -1e300, 5e-324,
];
// Float64Array elements stay doubles, so -0 keeps its sign.
const hits = new Float64Array([0, -0, 1, 2, 3]);

for (let n = 0; n < 200; n++) {
  for (const i of hits) {
    assertEq(getArray(i), i + 10);
    assertEq(getTyped(i), i + 10);
    assertEq(hasTyped(i), true);
    assertEq(toInt32Exact(i), i + 10);
  }
  for (const i of misses) {
    assertEq(getArray(i), undefined);
    assertEq(getTyped(i), undefined);
    assertEq(hasTyped(i), false);
    const f = Math.fround(i);
    assertEq(toInt32Exact(i), hits.includes(f) ? f + 10 : undefined);
  }
}
