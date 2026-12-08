// |jit-test| skip-if: !wasmComponentsEnabled()

// Every scalar type round trips through a lifted export and a lowered import.

const flatTypes = {
  bool: "i32", s8: "i32", u8: "i32", s16: "i32", u16: "i32", s32: "i32",
  u32: "i32", s64: "i64", u64: "i64", f32: "f32", f64: "f64", char: "i32",
};

function roundtrip(type, echo) {
  const flat = flatTypes[type];
  return new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (import "echo" (func $echo (param "x" ${type}) (result ${type})))
    (core func $echo' (canon lower (func $echo)))
    (core module $m
      (import "" "echo" (func $echo (param ${flat}) (result ${flat})))
      (func (export "roundtrip") (param ${flat}) (result ${flat})
        (call $echo (local.get 0))))
    (core instance $i (instantiate $m (with "" (instance (export "echo" (func $echo'))))))
    (func $roundtrip (param "x" ${type}) (result ${type})
      (canon lift (core func $i "roundtrip")))
    (export "roundtrip" (func $roundtrip))
  )`)), { echo }).exports.roundtrip;
}

for (const [type, values] of Object.entries({
  bool: [true, false],
  s8: [-128, 127], u8: [0, 255], s16: [-32768, 32767], u16: [0, 65535],
  s32: [-(2 ** 31), 2 ** 31 - 1], u32: [0, 2 ** 32 - 1],
  s64: [-(2n ** 63n), 2n ** 63n - 1n], u64: [0n, 2n ** 64n - 1n],
  f32: [1.5, -0, Infinity, NaN], f64: [0.1, -0, -Infinity, NaN],
  char: ["a", "\u{10ffff}"],
})) {
  let seen;
  const f = roundtrip(type, x => (seen = x));
  for (const value of values) {
    assertEq(f(value), value);
    assertEq(seen, value);
  }
}

// f32 values are rounded, integers wrap, and 64-bit integers don't accept
// Numbers.
assertEq(roundtrip("f32", x => x)(0.1), Math.fround(0.1));
assertEq(roundtrip("s8", x => x)(128), -128);
assertEq(roundtrip("u32", x => x)(-1), 2 ** 32 - 1);
assertEq(roundtrip("u64", x => x)(-1n), 2n ** 64n - 1n);
assertEq(roundtrip("s64", x => x)(2n ** 63n), -(2n ** 63n));
assertErrorMessage(() => roundtrip("s64", x => x)(-5), TypeError, /BigInt/);

// A lifted char must be a Unicode scalar value.
{
  const f = new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (core module $m (func (export "f") (result i32) i32.const 0xd800))
    (core instance $i (instantiate $m))
    (func $f (result char) (canon lift (core func $i "f")))
    (export "f" (func $f))
  )`))).exports.f;
  assertErrorMessage(() => f(), WebAssembly.RuntimeError, /bad codepoint/);
}

// `echoes[type]` round trips through an import that records its argument in
// `echoed` and returns it.
let echoed;
const echoes = {};
for (const type of Object.keys(flatTypes)) {
  echoes[type] = roundtrip(type, x => (echoed = x));
}

function assertConverts(type, input, expected) {
  echoed = "unchanged";
  const result = echoes[type](input);
  assertEq(Object.is(result, expected), true, `${type}: got ${String(result)}`);
  assertEq(Object.is(echoed, expected), true);
}

function assertRejects(type, input, ctor) {
  echoed = "unchanged";
  assertThrowsInstanceOf(() => echoes[type](input), ctor);
  assertEq(echoed, "unchanged");
}

// `liftScalars(type, values)` returns a function that lifts each of the core
// wasm constant expressions `values` to an import, and returns what it got.
function liftScalars(type, values) {
  const flat = flatTypes[type];
  const got = [];
  const { send } = new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (import "recv" (func $recv (param "x" ${type})))
    (core func $recv' (canon lower (func $recv)))
    (core module $m
      (import "" "recv" (func $recv (param ${flat})))
      (func (export "send")
        ${values.map(v => `(call $recv ${v})`).join("\n")}))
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

// bool uses ToBoolean, which never calls valueOf or toString.
for (const input of [0, -0, 0n, "", null, undefined, NaN]) {
  assertConverts("bool", input, false);
}
for (const input of [1, -1, 1n, "0", "false", {}, [], Symbol(), () => {}, Infinity]) {
  assertConverts("bool", input, true);
}
{
  let calls = 0;
  assertConverts("bool", { valueOf() { calls++; return 0; }, toString() { calls++; return ""; } }, true);
  assertEq(calls, 0);
  assertEq(roundtrip("bool", () => "yes")(false), true);
  assertEq(roundtrip("bool", () => undefined)(true), false);
  assertDeepEq(liftScalars("bool", ["(i32.const 0)", "(i32.const 1)", "(i32.const 2)", "(i32.const -1)"])(),
               [false, true, true, true]);
}

// char uses ToString once, and must then be exactly one scalar value.
for (const value of ["\0", "é", "퟿", "", "￿", "\u{10000}", "\u{1f600}"]) {
  assertConverts("char", value, value);
}
assertConverts("char", 7, "7");
assertConverts("char", { toString() { return "x"; } }, "x");
assertConverts("char", ["y"], "y");
for (const input of ["", "ab", "\ud800", "\udc00", "\udc00\ud800", "\u{1f600}a", 42, true, null,
                     undefined, Symbol(), {}]) {
  assertRejects("char", input, TypeError);
}
{
  let calls = 0;
  echoes.char({ toString() { calls++; return "z"; } });
  assertEq(calls, 1);
  assertEq(roundtrip("char", () => 5)("a"), "5");
  for (const value of ["", "ab", "\ud800", Symbol()]) {
    assertThrowsInstanceOf(() => roundtrip("char", () => value)("a"), WebAssembly.RuntimeError);
  }
  assertDeepEq(liftScalars("char", ["(i32.const 0)", "(i32.const 0xd7ff)", "(i32.const 0xe000)",
                                    "(i32.const 0x1f600)"])(),
               ["\0", "퟿", "", "\u{1f600}"]);
  assertErrorMessage(liftScalars("char", ["(i32.const 0x110000)"]), WebAssembly.RuntimeError,
                     /bad codepoint/);
}

// Floats use ToNumber, and f32 rounds to nearest, ties to even.
for (const type of ["f32", "f64"]) {
  for (const [input, expected] of [
    ["1.5", 1.5], ["  -2.5\n", -2.5], ["0x10", 16], ["Infinity", Infinity], ["", 0],
    [true, 1], [false, 0], [null, 0], [[], 0], [["2.5"], 2.5], [{ valueOf() { return 0.5; } }, 0.5],
    [undefined, NaN], ["abc", NaN], [{}, NaN], [[1, 2], NaN],
  ]) {
    assertConverts(type, input, expected);
  }
  assertRejects(type, 1n, TypeError);
  assertRejects(type, Symbol(), TypeError);
  let calls = 0;
  echoes[type]({ valueOf() { calls++; return 1; } });
  assertEq(calls, 1);
}
for (const value of [Number.MAX_VALUE, Number.MIN_VALUE, 1e300, -1e-300]) {
  assertConverts("f64", value, value);
}
for (const value of [16777217, 16777219, 1 + 2 ** -24, 1 + 3 * 2 ** -24, 1e-46, -1e-46, 1e-39,
                     2 ** -140, 3.4028235677973366e38, 2 ** 128, -(2 ** 128), Number.MAX_VALUE]) {
  assertConverts("f32", value, Math.fround(value));
}
assertEq(roundtrip("f64", () => "2.5")(0), 2.5);
assertEq(roundtrip("f32", () => undefined)(0), NaN);
assertThrowsInstanceOf(() => roundtrip("f64", () => 1n)(0), WebAssembly.RuntimeError);
{
  const f32 = liftScalars("f32", [
    "(f32.reinterpret_i32 (i32.const 0x7fc00001))", "(f32.reinterpret_i32 (i32.const 0xffa00000))",
    "(f32.const -0)", "(f32.reinterpret_i32 (i32.const 1))", "(f32.reinterpret_i32 (i32.const 0x7f7fffff))",
  ])();
  assertDeepEq(f32, [NaN, NaN, -0, 1.401298464324817e-45, 3.4028234663852886e38]);
  const f64 = liftScalars("f64", [
    "(f64.reinterpret_i64 (i64.const 0x7ff8000000000001))", "(f64.reinterpret_i64 (i64.const 0xfff4000000000000))",
    "(f64.const -0)", "(f64.reinterpret_i64 (i64.const 1))",
  ])();
  assertDeepEq(f64, [NaN, NaN, -0, 5e-324]);
}

// Integers that flatten to i32 use ToNumber, then truncate and wrap.
for (const [type, min, max] of [
  ["s8", -0x80, 0x7f], ["u8", 0, 0xff], ["s16", -0x8000, 0x7fff], ["u16", 0, 0xffff],
  ["s32", -0x80000000, 0x7fffffff], ["u32", 0, 0xffffffff],
]) {
  const span = max - min + 1;
  for (const [input, expected] of [
    [-0, 0], ["1", 1], [" 1 ", 1], ["0x1", 1], ["", 0], [true, 1], [false, 0], [null, 0], [[], 0],
    [[1], 1], [{ valueOf() { return 1; } }, 1], [`${max}`, max], [`${min}`, min],
    [max + span * 3 + 1, max + 1 - span], [2 ** 53, 0], [NaN, 0], [Infinity, 0], [-Infinity, 0],
    [undefined, 0], ["abc", 0], [{}, 0], [[1, 2], 0],
  ]) {
    assertConverts(type, input, expected);
  }
  assertRejects(type, 1n, TypeError);
  assertRejects(type, Symbol(), TypeError);
  let calls = 0;
  echoes[type]({ valueOf() { calls++; return 1; } });
  assertEq(calls, 1);
  assertEq(roundtrip(type, () => max + 1)(0), min);
  assertEq(roundtrip(type, () => "9")(0), 9);
  assertThrowsInstanceOf(() => roundtrip(type, () => 1n)(0), WebAssembly.RuntimeError);
}

// 64-bit integers use ToBigInt64 or ToBigUint64.
for (const [type, min, max] of [["s64", -(2n ** 63n), 2n ** 63n - 1n], ["u64", 0n, 2n ** 64n - 1n]]) {
  for (const [input, expected] of [
    ["12", 12n], ["0x10", 16n], ["", 0n], [true, 1n], [false, 0n], [[], 0n],
    [{ valueOf() { return 7n; } }, 7n], [min - 1n, max], [max + 2n ** 64n + 1n, min],
  ]) {
    assertConverts(type, input, expected);
  }
  for (const input of ["abc", "1n", {}, "1.5"]) {
    assertRejects(type, input, SyntaxError);
  }
  for (const input of [0, 1, 2 ** 53, NaN, Infinity, undefined, null, { valueOf() { return 7; } },
                       Symbol()]) {
    assertRejects(type, input, TypeError);
  }
  let calls = 0;
  echoes[type]({ valueOf() { calls++; return 1n; } });
  assertEq(calls, 1);
}
assertConverts("u64", "-1", 2n ** 64n - 1n);
assertConverts("s64", 2n ** 64n - 1n, -1n);
assertEq(roundtrip("u64", () => 2n ** 64n)(0n), 0n);
assertThrowsInstanceOf(() => roundtrip("s64", () => 5)(0n), WebAssembly.RuntimeError);
assertThrowsInstanceOf(() => roundtrip("s64", () => "x")(0n), WebAssembly.RuntimeError);
