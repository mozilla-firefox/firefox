// |jit-test| skip-if: !wasmComponentsEnabled()

// Lists in component adapters.

// `take(l: list<list<u16>>)` records the sizes that realloc was called with,
// which `sizes` returns.
const { take, sizes } = new WebAssembly.ComponentInstance(
  new WebAssembly.Component(wasmTextToBinary(`(component
    (core module $m
      (memory (export "mem") 1)
      (global $bump (mut i32) (i32.const 1024))
      (global $count (mut i32) (i32.const 0))
      (func (export "realloc") (param $old i32) (param $oldSize i32)
                               (param $align i32) (param $newSize i32) (result i32)
        (local $ptr i32)
        (i32.store (i32.add (i32.const 8) (i32.shl (global.get $count) (i32.const 2)))
                   (local.get $newSize))
        (global.set $count (i32.add (global.get $count) (i32.const 1)))
        (local.set $ptr
          (i32.and (i32.add (global.get $bump) (i32.sub (local.get $align) (i32.const 1)))
                   (i32.sub (i32.const 0) (local.get $align))))
        (global.set $bump (i32.add (local.get $ptr) (local.get $newSize)))
        (local.get $ptr))
      (func (export "take") (param i32 i32))
      (func (export "sizes") (result i32)
        (i32.store (i32.const 0) (i32.const 8))
        (i32.store (i32.const 4) (global.get $count))
        (global.set $count (i32.const 0))
        (i32.const 0)))
    (core instance $i (instantiate $m))
    (func $take (param "l" (list (list u16)))
      (canon lift (core func $i "take") (memory (core memory $i "mem"))
                  (realloc (core func $i "realloc"))))
    (export "take" (func $take))
    (func $sizes (result (list u32))
      (canon lift (core func $i "sizes") (memory (core memory $i "mem"))))
    (export "sizes" (func $sizes))
  )`))).exports;

// Each list is allocated once, at its final size, and the outer list before
// its elements. Empty lists are allocated too.
take([[1, 2, 3], [], [4]]);
assertDeepEq(sizes(), new Uint32Array([3 * 8, 3 * 2, 0, 1 * 2]));
take([]);
assertDeepEq(sizes(), new Uint32Array([0]));

// Lifting a list that is too large, out of bounds or misaligned traps.
function liftList(ptr, len, elem = "u32") {
  return new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (core module $m
      (memory (export "mem") 1)
      (func (export "f") (result i32)
        (i32.store (i32.const 0) (i32.const ${ptr}))
        (i32.store (i32.const 4) (i32.const ${len}))
        (i32.const 0)))
    (core instance $i (instantiate $m))
    (func $f (result (list ${elem})) (canon lift (core func $i "f") (memory (core memory $i "mem"))))
    (export "f" (func $f))
  )`))).exports.f;
}
assertDeepEq(liftList(8, 0)(), new Uint32Array());
assertErrorMessage(liftList(2, 1), WebAssembly.RuntimeError, /unaligned memory access/);
assertErrorMessage(liftList(0xfffc, 2), WebAssembly.RuntimeError, /index out of bounds/);
assertErrorMessage(liftList(8, 0x3ffffff), WebAssembly.RuntimeError, /index out of bounds/);
for (const len of [0x4000000, 0x40000000, -1]) {
  assertErrorMessage(liftList(8, len), WebAssembly.RuntimeError, /list is too large/);
}
assertErrorMessage(liftList(8, 0x3ffffff, "bool"), WebAssembly.RuntimeError, /index out of bounds/);
assertErrorMessage(liftList(8, 0x10000000, "bool"), WebAssembly.RuntimeError, /list is too large/);
assertErrorMessage(liftList(8, 0x1fffffff, "(tuple u32 u32)"), WebAssembly.RuntimeError, /list is too large/);
assertErrorMessage(liftList(8, -1, "(tuple u32 u32)"), WebAssembly.RuntimeError, /list is too large/);

// A memory with a bump allocator that grows the memory as needed, and holds
// `data` at offset 8.
function listMemory(data = "") {
  return `(core module $mem
      (memory (export "mem") 1)
      (data (i32.const 8) "${data}")
      (global $next (mut i32) (i32.const 64))
      (func (export "realloc") (param $old i32) (param $oldSize i32) (param $align i32) (param $size i32)
                               (result i32)
        (local $ptr i32) (local $pages i32)
        (local.set $ptr
          (i32.and (i32.add (global.get $next) (i32.sub (local.get $align) (i32.const 1)))
                   (i32.sub (i32.const 0) (local.get $align))))
        (global.set $next (i32.add (local.get $ptr) (local.get $size)))
        (local.set $pages
          (i32.sub (i32.shr_u (i32.add (global.get $next) (i32.const 65535)) (i32.const 16))
                   (memory.size)))
        (if (i32.gt_s (local.get $pages) (i32.const 0))
          (then (drop (memory.grow (local.get $pages)))))
        (memory.copy (local.get $ptr) (local.get $old)
                     (select (local.get $oldSize) (local.get $size)
                             (i32.lt_u (local.get $oldSize) (local.get $size))))
        (local.get $ptr)))
    (core instance $mem (instantiate $mem))`;
}

// `listEcho(elem, echo)` returns a function passing a `list<elem>` through
// the import `echo`.
function listEcho(elem, echo) {
  return new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (import "echo" (func $echo (param "x" (list ${elem})) (result (list ${elem}))))
    ${listMemory()}
    (core func $echo' (canon lower (func $echo) (memory (core memory $mem "mem"))
                      (realloc (core func $mem "realloc"))))
    (core module $m
      (import "" "realloc" (func $realloc (param i32 i32 i32 i32) (result i32)))
      (import "" "echo" (func $echo (param i32 i32 i32)))
      (func (export "roundtrip") (param i32 i32) (result i32)
        (local $ret i32)
        (local.set $ret (call $realloc (i32.const 0) (i32.const 0) (i32.const 4) (i32.const 8)))
        (call $echo (local.get 0) (local.get 1) (local.get $ret))
        (local.get $ret)))
    (core instance $i (instantiate $m (with "" (instance
      (export "realloc" (func $mem "realloc"))
      (export "echo" (func $echo'))))))
    (func $roundtrip (param "x" (list ${elem})) (result (list ${elem}))
      (canon lift (core func $i "roundtrip") (memory (core memory $mem "mem"))
                  (realloc (core func $mem "realloc"))))
    (export "roundtrip" (func $roundtrip))
  )`)), { echo }).exports.roundtrip;
}

// `listSend(elem, data, lengths)` returns a function that lifts `data` as a
// `list<elem>` of each of `lengths` to an import, and returns what it got.
function listSend(elem, data, lengths) {
  const got = [];
  const { send } = new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (import "recv" (func $recv (param "x" (list ${elem}))))
    ${listMemory(data)}
    (core func $recv' (canon lower (func $recv) (memory (core memory $mem "mem"))))
    (core module $m
      (import "" "recv" (func $recv (param i32 i32)))
      (func (export "send")
        ${lengths.map(n => `(call $recv (i32.const 8) (i32.const ${n}))`).join("\n")}))
    (core instance $i (instantiate $m (with "" (instance (export "recv" (func $recv'))))))
    (func $send (canon lift (core func $i "send")))
    (export "send" (func $send))
  )`)), { recv: x => got.push(x) }).exports;
  return () => {
    got.length = 0;
    send();
    return got;
  };
}

function assertFreshTypedArray(actual, ctor, values) {
  assertEq(Object.getPrototypeOf(actual), ctor.prototype);
  assertEq(actual.byteOffset, 0);
  assertEq(actual.buffer.byteLength, values.length * ctor.BYTES_PER_ELEMENT);
  assertEq(actual.buffer.resizable, false);
  assertDeepEq(actual, new ctor(values));
}

function assertDenseArray(actual, expected) {
  assertEq(Object.getPrototypeOf(actual), Array.prototype);
  assertDeepEq(Object.keys(actual), expected.map((_, i) => `${i}`));
  assertDeepEq(actual, expected);
}

// Lists of scalars lift to fresh typed arrays of the matching class. A typed
// array of that class is copied without being iterated.
for (const [elem, ctor, values] of [
  ["s8", Int8Array, [-128, -1, 0, 127]],
  ["u8", Uint8Array, [0, 1, 255]],
  ["s16", Int16Array, [-32768, -1, 0, 32767]],
  ["u16", Uint16Array, [0, 1, 65535]],
  ["s32", Int32Array, [-(2 ** 31), -1, 0, 2 ** 31 - 1]],
  ["u32", Uint32Array, [0, 1, 2 ** 32 - 1]],
  ["s64", BigInt64Array, [-(2n ** 63n), -1n, 0n, 2n ** 63n - 1n]],
  ["u64", BigUint64Array, [0n, 1n, 2n ** 64n - 1n]],
  ["f32", Float32Array, [-0, 1.5, Infinity, -Infinity, NaN]],
  ["f64", Float64Array, [-0, 0.1, Number.MAX_VALUE, -Infinity, NaN]],
]) {
  let seen;
  const roundtrip = listEcho(elem, x => (seen = x));

  const input = new ctor(values);
  input[Symbol.iterator] = () => { throw new Error("must not iterate"); };
  const result = roundtrip(input);
  assertFreshTypedArray(result, ctor, values);
  assertFreshTypedArray(seen, ctor, values);
  assertEq(result.buffer !== seen.buffer, true);

  assertFreshTypedArray(roundtrip(values), ctor, values);
  assertFreshTypedArray(roundtrip(new Set(values)), ctor, [...new Set(values)]);
  assertFreshTypedArray(roundtrip([]), ctor, []);

  const view = new ctor(new ArrayBuffer(4 * ctor.BYTES_PER_ELEMENT), ctor.BYTES_PER_ELEMENT, 2);
  view.set(values.slice(0, 2));
  assertFreshTypedArray(roundtrip(view), ctor, values.slice(0, 2));
  assertFreshTypedArray(roundtrip(new ctor(values).subarray(1)), ctor, values.slice(1));

  const detached = new ctor(2);
  detached.buffer.transfer();
  assertThrowsInstanceOf(() => roundtrip(detached), TypeError);
}

// Other values convert like the scalar type.
assertFreshTypedArray(listEcho("s8", x => x)([255, 128, -129, 1.9, "2", null]), Int8Array,
                      [-1, -128, 127, 1, 2, 0]);
assertFreshTypedArray(listEcho("u16", x => x)(new Int32Array([-1, 65536])), Uint16Array, [65535, 0]);
assertFreshTypedArray(listEcho("s64", x => x)([2n ** 63n, "5", true]), BigInt64Array,
                      [-(2n ** 63n), 5n, 1n]);
assertFreshTypedArray(listEcho("f32", x => x)([0.1, "1e40"]), Float32Array,
                      [Math.fround(0.1), Infinity]);
assertFreshTypedArray(listEcho("u32", x => x)(new Float32Array([1.5])), Uint32Array, [1]);
assertThrowsInstanceOf(() => listEcho("s64", x => x)([1]), TypeError);
assertThrowsInstanceOf(() => listEcho("u32", x => x)([1n]), TypeError);
assertThrowsInstanceOf(() => listEcho("s64", x => x)(new Int32Array([1])), TypeError);
assertThrowsInstanceOf(() => listEcho("u32", x => x)(new BigUint64Array([1n])), TypeError);

// Other lists lift to dense Arrays.
{
  const strings = ["", "a", "héllo", "\u{1f600}"];
  let seen;
  const roundtrip = listEcho("string", x => (seen = x));
  assertDenseArray(roundtrip(strings), strings);
  assertDenseArray(seen, strings);
  assertDenseArray(roundtrip([, "a", , ]), ["undefined", "a", "undefined"]);
  assertDenseArray(roundtrip("abc"[Symbol.iterator]()), ["a", "b", "c"]);
  assertDenseArray(listEcho("(list u32)", x => x)([[], [1], [2, 3]]),
                   [new Uint32Array(), new Uint32Array([1]), new Uint32Array([2, 3])]);
}

// A 50-deep list of lists.
{
  const nest = (depth, leaf) => {
    for (let i = 1; i < depth; i++) {
      leaf = [leaf];
    }
    return leaf;
  };
  const elem = "(list ".repeat(49) + "u32" + ")".repeat(49);
  let seen;
  const roundtrip = listEcho(elem, x => (seen = x));
  const expected = nest(50, new Uint32Array([1, 2, 3]));
  assertDeepEq(roundtrip(nest(50, [1, 2, 3])), expected);
  assertDeepEq(seen, expected);
  assertDeepEq(roundtrip([]), []);
  assertDeepEq(roundtrip(nest(25, [])), nest(25, []));
  assertDeepEq(roundtrip([nest(49, [7]), nest(49, [])]),
               [nest(49, new Uint32Array([7])), nest(49, new Uint32Array())]);
  for (const input of [nest(49, [1]), nest(50, [1n])]) {
    assertThrowsInstanceOf(() => listEcho(elem, x => x)(input), TypeError);
  }
}

// list<u8> arguments are copied before the import runs, and the import's
// result is copied after it returns.
{
  const input = new Uint8Array([1, 2, 3]);
  const result = listEcho("u8", x => {
    input[0] = 99;
    x[1] = 42;
    return x;
  })(input);
  assertDeepEq(result, new Uint8Array([1, 42, 3]));
  assertDeepEq(input, new Uint8Array([99, 2, 3]));
}

// Resizable, out-of-bounds and shared views.
{
  let seen;
  const roundtrip = listEcho("u8", x => (seen = x));
  const buffer = new ArrayBuffer(8, { maxByteLength: 16 });
  const tracking = new Uint8Array(buffer);
  tracking.set([1, 2, 3, 4, 5, 6, 7, 8]);
  const offset = new Uint8Array(buffer, 4);
  assertFreshTypedArray(roundtrip(tracking), Uint8Array, [1, 2, 3, 4, 5, 6, 7, 8]);
  buffer.resize(3);
  assertFreshTypedArray(roundtrip(tracking), Uint8Array, [1, 2, 3]);
  seen = "unchanged";
  assertThrowsInstanceOf(() => roundtrip(offset), TypeError);
  assertEq(seen, "unchanged");

  const shared = new Uint8Array(new SharedArrayBuffer(3));
  shared.set([7, 8, 9]);
  assertFreshTypedArray(roundtrip(shared), Uint8Array, [7, 8, 9]);
  assertEq(Object.getPrototypeOf(seen.buffer), ArrayBuffer.prototype);

  for (const input of [new ArrayBuffer(4), new DataView(new ArrayBuffer(4))]) {
    assertThrowsInstanceOf(() => roundtrip(input), TypeError);
  }
}

// Any iterable object converts, consumed with the iterator protocol.
{
  const roundtrip = listEcho("u32", x => x);
  for (const [input, expected] of [
    [new Set([1, 2, 2, 3]), [1, 2, 3]],
    [(function* () { yield 4; yield 5; })(), [4, 5]],
    [{ *[Symbol.iterator]() { yield 6; } }, [6]],
    [new Map([[1, 2]]).keys(), [1]],
    [new Int32Array([8, -1]), [8, 0xffffffff]],
    [["1", true, null, [2], undefined, -1, 2 ** 32 + 1], [1, 1, 0, 2, 0, 0xffffffff, 1]],
    [[1, , 3], [1, 0, 3]],
  ]) {
    assertFreshTypedArray(roundtrip(input), Uint32Array, expected);
  }

  let reads = 0;
  roundtrip({ get [Symbol.iterator]() { reads++; return function* () { yield 1; }; } });
  assertEq(reads, 1);

  const error = new Error("oops");
  assertThrowsValue(() => roundtrip({ [Symbol.iterator]() { return { next() { throw error; } }; } }),
                    error);
  assertThrowsValue(() => roundtrip({ get [Symbol.iterator]() { throw error; } }), error);

  let closed = 0;
  const closing = values => ({
    [Symbol.iterator]() {
      return {
        next() { return values.length ? { value: values.shift(), done: false } : { done: true }; },
        return() { closed++; return {}; },
      };
    },
  });
  assertFreshTypedArray(roundtrip(closing([1, 2])), Uint32Array, [1, 2]);
  assertThrowsInstanceOf(() => listEcho("u32", x => x)(closing([1, 1n, 2])), TypeError);
  assertEq(closed, 0);

  // The iterator is exhausted before any element is converted.
  const visited = [];
  const logging = { *[Symbol.iterator]() { for (const v of [1, 1n, 2]) { visited.push(v); yield v; } } };
  assertThrowsInstanceOf(() => listEcho("u32", x => x)(logging), TypeError);
  assertDeepEq(visited, [1, 1n, 2]);
}

// A value that isn't an iterable object is rejected before anything is
// allocated, so the instance isn't locked down. An element that fails to
// convert is found after realloc, which locks it down.
{
  let seen = "unchanged";
  const roundtrip = listEcho("u32", x => (seen = x));
  for (const input of [
    "abc", 42, null, undefined, true, Symbol.iterator, {}, { length: 1, 0: 1 },
    { [Symbol.iterator]: 1 },
    { [Symbol.iterator]() { return 1; } },
    { [Symbol.iterator]() { return { next: 1 }; } },
    { [Symbol.iterator]() { return { next() { return 1; } }; } },
  ]) {
    assertThrowsInstanceOf(() => roundtrip(input), TypeError);
  }
  assertEq(seen, "unchanged");
  assertFreshTypedArray(roundtrip([1]), Uint32Array, [1]);

  for (const input of [[1n], [Symbol()]]) {
    const fresh = listEcho("u32", x => (seen = x));
    seen = "unchanged";
    assertThrowsInstanceOf(() => fresh(input), TypeError);
    assertEq(seen, "unchanged");
    assertErrorMessage(() => fresh([]), WebAssembly.RuntimeError, /locked down/);
  }
  for (const input of [[[1], 2], [[1], [1n]], ["ab"]]) {
    assertThrowsInstanceOf(() => listEcho("(list u32)", x => x)(input), TypeError);
  }
}

// The import's result converts like an argument, and traps if it can't.
assertFreshTypedArray(listEcho("u32", () => new Set([1, 2]))([]), Uint32Array, [1, 2]);
for (const value of [5, "ab", undefined, {}, [1n]]) {
  assertThrowsInstanceOf(() => listEcho("u32", () => value)([]), WebAssembly.RuntimeError);
}

// Each lifted list gets its own buffer.
{
  const [a, b] = listSend("u8", "\\00\\01\\7f\\80\\fe\\ff", [6, 0])();
  assertFreshTypedArray(a, Uint8Array, [0, 1, 127, 128, 254, 255]);
  assertFreshTypedArray(b, Uint8Array, []);
  assertEq(a.buffer !== b.buffer, true);
}
