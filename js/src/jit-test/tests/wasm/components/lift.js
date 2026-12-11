// |jit-test| skip-if: !wasmComponentsEnabled()

// Lifted functions exported to JS.

function instantiate(text) {
  return new WebAssembly.ComponentInstance(
    new WebAssembly.Component(wasmTextToBinary(text))).exports;
}

// Each integer type accepts exactly its range, after truncation toward zero.
for (const [type, min, max] of [
  ["s8", -128, 127],
  ["u8", 0, 255],
  ["s16", -32768, 32767],
  ["u16", 0, 65535],
  ["s32", -(2 ** 31), 2 ** 31 - 1],
  ["u32", 0, 2 ** 32 - 1],
]) {
  const { id } = instantiate(`(component
    (core module $m (func (export "id") (param i32) (result i32) local.get 0))
    (core instance $i (instantiate $m))
    (func $id (param "x" ${type}) (result ${type})
      (canon lift (core func $i "id")))
    (export "id" (func $id))
  )`);
  assertEq(id(min), min);
  assertEq(id(max), max);
  assertEq(id(min - 0.5), min);
  assertEq(id(max + 0.5), max);
  assertEq(id(min - 1), max);
  assertEq(id(max + 1), min);
}

// Lifting a result keeps only the bits of its type.
for (const [type, expected] of [
  ["s8", -1],
  ["u8", 255],
  ["s16", -1],
  ["u16", 65535],
  ["s32", -1],
  ["u32", 2 ** 32 - 1],
]) {
  const { f } = instantiate(`(component
    (core module $m (func (export "f") (result i32) i32.const -1))
    (core instance $i (instantiate $m))
    (func $f (result ${type}) (canon lift (core func $i "f")))
    (export "f" (func $f))
  )`);
  assertEq(f(), expected);
}
{
  const { f } = instantiate(`(component
    (core module $m (func (export "f") (result i32) i32.const 0x1ff))
    (core instance $i (instantiate $m))
    (func $f (result u8) (canon lift (core func $i "f")))
    (export "f" (func $f))
  )`);
  assertEq(f(), 0xff);
}

// A wasm exception thrown out of a lifted function traps, and locks down only
// the instance it came from.
{
  const text = `(component
    (core module $m
      (tag $t)
      (func (export "throw") throw $t)
      (func (export "ok") (result i32) i32.const 1))
    (core instance $i (instantiate $m))
    (func $throw (canon lift (core func $i "throw")))
    (func $ok (result u32) (canon lift (core func $i "ok")))
    (export "throw" (func $throw))
    (export "ok" (func $ok))
  )`;
  const a = instantiate(text);
  const b = instantiate(text);
  assertErrorMessage(() => a.throw(), WebAssembly.RuntimeError,
                     /exception thrown out of a lifted component function/);
  assertErrorMessage(() => a.ok(), WebAssembly.RuntimeError, /locked down/);
  assertEq(b.ok(), 1);
}

// A conversion error before calling into the guest does not lock down the
// instance.
{
  const { id } = instantiate(`(component
    (core module $m (func (export "id") (param i32) (result i32) local.get 0))
    (core instance $i (instantiate $m))
    (func $id (param "x" u32) (result u32) (canon lift (core func $i "id")))
    (export "id" (func $id))
  )`);
  assertErrorMessage(() => id(1n), TypeError, /BigInt/);
  assertEq(id(1), 1);
}

// Exporting an exported function creates a new JS function for the same
// lifted function.
{
  const { a, b } = instantiate(`(component
    (core module $m (func (export "f") (result i32) i32.const 7))
    (core instance $i (instantiate $m))
    (func $f (result u32) (canon lift (core func $i "f")))
    (export $a "a" (func $f))
    (export "b" (func $a))
  )`);
  assertEq(a(), 7);
  assertEq(b(), 7);
  assertEq(a === b, false);
  assertEq(b.name, "b");
}

// Unsupported types fail at instantiation.
assertErrorMessage(() => instantiate(`(component
  (type $r (resource (rep i32)))
  (core module $m (func (export "f") (result i32) i32.const 0))
  (core instance $i (instantiate $m))
  (func $f (result (own $r)) (canon lift (core func $i "f")))
  (export "f" (func $f))
)`), Error, /component function type is not supported yet/);

// Exported functions are plain built-in functions named after the export, with
// one length per parameter.
{
  const exports = instantiate(`(component
    (core module $m
      (func (export "none"))
      (func (export "one") (param i32) (result i32)
        (i32.add (local.get 0) (i32.const 1)))
      (func (export "three") (param i32 i32 i32) (result i32)
        (i32.add (i32.add (local.get 0) (local.get 1)) (local.get 2))))
    (core instance $i (instantiate $m))
    (func $none (canon lift (core func $i "none")))
    (func $one (param "a" u32) (result u32) (canon lift (core func $i "one")))
    (func $three (param "a" u32) (param "b" u32) (param "c" u32) (result u32)
      (canon lift (core func $i "three")))
    (export "none" (func $none))
    (export "add-one" (func $one))
    (export "sum-3" (func $three))
  )`);
  for (const [key, length] of [["none", 0], ["addOne", 1], ["sum3", 3]]) {
    const f = exports[key];
    assertEq(typeof f, "function");
    assertEq(Object.getPrototypeOf(f), Function.prototype);
    assertDeepEq(Reflect.ownKeys(f).sort(), ["length", "name"]);
    assertDeepEq(Object.getOwnPropertyDescriptor(f, "name"),
                 { value: key, writable: false, enumerable: false, configurable: true });
    assertDeepEq(Object.getOwnPropertyDescriptor(f, "length"),
                 { value: length, writable: false, enumerable: false, configurable: true });
    assertEq(Function.prototype.toString.call(f).includes("[native code]"), true);
    assertErrorMessage(() => new f(), TypeError, /not a constructor/);
    assertErrorMessage(() => Reflect.construct(f, []), TypeError, /not a constructor/);
  }

  const { none, addOne, sum3 } = exports;
  assertEq(none(1, 2, 3), undefined);
  assertEq(addOne.call({}, 1), 2);
  assertEq(addOne.call(null, 1), 2);
  assertEq(Reflect.apply(sum3, "string", [1, 2, 3]), 6);
  assertEq(addOne.bind(undefined, 4)(), 5);
  assertEq(addOne(), 1);
  assertEq(addOne(undefined), 1);
  assertEq(sum3(1, 2), 3);
  assertEq(addOne(5, "x", Symbol()), 6);
}

// Arguments are converted left to right, extra arguments are never converted,
// and the first failing conversion stops the call. Its exception propagates
// unchanged.
{
  let calls = [];
  const { roundtrip } = new WebAssembly.ComponentInstance(
    new WebAssembly.Component(wasmTextToBinary(`(component
      (import "echo" (func $echo (param "a" u32) (param "b" u32) (param "c" u32) (result u32)))
      (core func $echo' (canon lower (func $echo)))
      (core module $m
        (import "" "echo" (func $echo (param i32 i32 i32) (result i32)))
        (func (export "roundtrip") (param i32 i32 i32) (result i32)
          (call $echo (local.get 0) (local.get 1) (local.get 2))))
      (core instance $i (instantiate $m (with "" (instance (export "echo" (func $echo'))))))
      (func $roundtrip (param "a" u32) (param "b" u32) (param "c" u32) (result u32)
        (canon lift (core func $i "roundtrip")))
      (export "roundtrip" (func $roundtrip))
    )`)),
    { echo(...args) { calls.push(args); return args[0]; } }).exports;

  let log = [];
  const tracked = (label, value) => ({ valueOf() { log.push(label); return value; } });
  class MyError extends Error {}

  for (const [args, expectedLog, expectedCalls, error] of [
    [[tracked("a", 1), tracked("b", 2), tracked("c", 3)], ["a", "b", "c"], [[1, 2, 3]]],
    [[tracked("a", 1), tracked("b", 2)], ["a", "b"], [[1, 2, 0]]],
    [[1, 2, 3, tracked("d", 4)], [], [[1, 2, 3]]],
    [[tracked("a", 1), Symbol(), tracked("c", 3)], ["a"], [], TypeError],
    [[tracked("a", 1), tracked("b", 2), 1n], ["a", "b"], [], TypeError],
    [[tracked("a", 1), { valueOf() { throw new MyError(); } }, tracked("c", 3)],
     ["a"], [], MyError],
  ]) {
    log = [];
    calls = [];
    if (error) {
      assertThrowsInstanceOf(() => roundtrip(...args), error);
    } else {
      assertEq(roundtrip(...args), expectedCalls[0][0]);
    }
    assertDeepEq(log, expectedLog);
    assertDeepEq(calls, expectedCalls);
  }

  const original = new MyError();
  let caught;
  try {
    roundtrip({ valueOf() { throw original; } });
  } catch (e) {
    caught = e;
  }
  assertEq(caught, original);
}

// A trap locks the instance down: every export traps afterwards, without
// running guest code or imports.
{
  let calls = 0;
  const { ok, trap, callPlain } = new WebAssembly.ComponentInstance(
    new WebAssembly.Component(wasmTextToBinary(`(component
      (import "plain" (func $plain (result u32)))
      (core func $plain' (canon lower (func $plain)))
      (core module $m
        (import "" "plain" (func $plain (result i32)))
        (global $calls (mut i32) (i32.const 0))
        (func (export "ok") (result i32)
          (global.set $calls (i32.add (global.get $calls) (i32.const 1)))
          (global.get $calls))
        (func (export "trap") unreachable)
        (func (export "call-plain") (result i32) (call $plain)))
      (core instance $i (instantiate $m (with "" (instance (export "plain" (func $plain'))))))
      (func $ok (result u32) (canon lift (core func $i "ok")))
      (func $trap (canon lift (core func $i "trap")))
      (func $call-plain (result u32) (canon lift (core func $i "call-plain")))
      (export "ok" (func $ok))
      (export "trap" (func $trap))
      (export "call-plain" (func $call-plain))
    )`)),
    { plain() { calls++; return 1; } }).exports;

  assertEq(ok(), 1);
  let error;
  try {
    trap();
  } catch (e) {
    error = e;
  }
  assertEq(Object.getPrototypeOf(error), WebAssembly.RuntimeError.prototype);
  assertEq(/unreachable/.test(error.message), true);
  for (const f of [ok, trap, callPlain]) {
    assertErrorMessage(f, WebAssembly.RuntimeError, /locked down/);
  }
  assertEq(calls, 0);
}

// Strings and records.

// A conversion failure locks the instance down only once the call has entered
// the guest by calling realloc. `s` needs realloc, `n` is converted after it.
{
  const text = `(component
    (type $point (record (field "s" string) (field "n" u32)))
    (export $point' "point" (type $point))
    (core module $m
      (memory (export "mem") 1)
      (global $next (mut i32) (i32.const 16))
      (global $reallocs (mut i32) (i32.const 0))
      (func (export "realloc") (param i32 i32 i32 i32) (result i32)
        (local $ptr i32)
        (global.set $reallocs (i32.add (global.get $reallocs) (i32.const 1)))
        (local.set $ptr (global.get $next))
        (global.set $next (i32.add (local.get $ptr) (local.get 3)))
        (local.get $ptr))
      (func (export "flat") (param i32) (result i32) (local.get 0))
      (func (export "take-point") (param i32 i32 i32) (result i32) (local.get 2))
      (func (export "reallocs") (result i32) (global.get $reallocs)))
    (core instance $i (instantiate $m))
    (func $flat (param "x" u32) (result u32) (canon lift (core func $i "flat")))
    (func $take-point (param "p" $point') (result u32)
      (canon lift (core func $i "take-point")
        (memory (core memory $i "mem")) (realloc (core func $i "realloc"))))
    (func $reallocs (result u32) (canon lift (core func $i "reallocs")))
    (export "flat" (func $flat))
    (export "take-point" (func $take-point))
    (export "reallocs" (func $reallocs))
  )`;

  {
    const { takePoint, flat, reallocs } = instantiate(text);
    assertErrorMessage(() => takePoint({ s: Symbol(), n: 1 }), TypeError, /symbol/);
    assertEq(reallocs(), 0);
    assertEq(takePoint({ s: "ok", n: 4 }), 4);
    assertEq(flat(1), 1);
  }

  {
    const { takePoint, flat, reallocs } = instantiate(text);
    assertErrorMessage(() => takePoint({ s: "ok", n: 1n }), TypeError, /BigInt/);
    for (const f of [() => flat(1), reallocs, () => takePoint({ s: "ok", n: 1 })]) {
      assertErrorMessage(f, WebAssembly.RuntimeError, /locked down/);
    }
  }

  {
    const { takePoint, flat } = instantiate(text);
    const log = [];
    const original = new Error("from n");
    let caught;
    try {
      takePoint({
        get s() { log.push("s"); return "ok"; },
        get n() { log.push("n"); throw original; },
      });
    } catch (e) {
      caught = e;
    }
    assertEq(caught, original);
    assertDeepEq(log, ["s", "n"]);
    assertErrorMessage(() => flat(1), WebAssembly.RuntimeError, /locked down/);
  }
}
