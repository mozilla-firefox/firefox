// |jit-test| --fast-warmup; --no-threads; skip-if: !wasmIsSupported() || typeof objectAddress !== "function"

const {make} = new WebAssembly.Instance(new WebAssembly.Module(wasmTextToBinary(`(module
  (type $s (struct))
  (func (export "make") (result anyref)
    (struct.new $s)))`))).exports;

// Find a tenured struct where reading fixed slot 0 crosses a chunk boundary.
const structs = [];
for (let i = 0; i < 200000; i++) {
  structs.push(make());
}
minorgc();
const target = structs.find(s => (parseInt(objectAddress(s), 16) + 24) % 0x100000 < 24);

// Resolve the intrinsics used on the slow paths of TypedArrayAt without
// executing those paths in TypedArrayAt itself.
const detached = new Int8Array(1);
detached.buffer.transfer();
for (const obj of [{}, detached]) {
  try {
    Int8Array.prototype.values.call(obj);
  } catch (e) {}
}

const at = Int8Array.prototype.at;

// Adding a property to an object with no free fixed slots changes its shape
// and stores to a dynamic slot. This keeps shape guards in the loop without
// aliasing fixed slot loads.
function f(obj, n, arr) {
  let res;
  for (let i = 0; i < n; i++) {
    arr[i].x = i;
    res = at.call(obj, 0);
  }
  return res;
}

const ta = new Int8Array(1);
for (let i = 0; i < 200; i++) {
  const arr = [];
  for (let j = 0; j < 10; j++) {
    arr.push({a0: 0, a1: 1, a2: 2, a3: 3, a4: 4, a5: 5, a6: 6, a7: 7, a8: 8,
              a9: 9, a10: 10, a11: 11, a12: 12, a13: 13, a14: 14, a15: 15});
  }
  assertEq(f(ta, 10, arr), 0);
}
assertEq(f(target, 0, []), undefined);
