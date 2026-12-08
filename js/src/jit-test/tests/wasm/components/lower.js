// |jit-test| skip-if: !wasmComponentsEnabled()

// Lowered function imports.

// Calls the import `f` with the arguments of the export `call`.
const bytes = wasmTextToBinary(`(component
  (import "f" (func $f (param "a" u32) (param "b" s8) (result u32)))
  (core func $f' (canon lower (func $f)))
  (core module $m
    (import "" "f" (func $f (param i32 i32) (result i32)))
    (func (export "call") (param i32 i32) (result i32)
      (call $f (local.get 0) (local.get 1))))
  (core instance $i (instantiate $m (with "" (instance (export "f" (func $f'))))))
  (func $call (param "a" u32) (param "b" s8) (result u32)
    (canon lift (core func $i "call")))
  (export "call" (func $call))
)`);
const component = new WebAssembly.Component(bytes);
function instantiate(f) {
  return new WebAssembly.ComponentInstance(component, { f }).exports.call;
}

// The import is called with an undefined receiver and exactly one argument per
// parameter, converted with ToJSValue.
{
  let receiver, args;
  const call = instantiate(function () {
    "use strict";
    receiver = this;
    args = [...arguments];
    return 5;
  });
  assertEq(call(0xffffffff, -1, "extra"), 5);
  assertEq(receiver, undefined);
  assertDeepEq(args, [0xffffffff, -1]);
}

// A wasm function import is called like any other function, so its own
// signature does not matter.
{
  const { f } = wasmEvalText(`(module
    (func (export "f") (param f64) (result f64) (f64.add (local.get 0) (f64.const 0.5))))`).exports;
  assertEq(instantiate(f)(1, 0), 1);
}

// Exceptions from the import, and results that fail ToComponentValue, trap.
for (const f of [
  () => { throw new Error("host"); },
  () => 1n,
  () => ({ valueOf() { throw new Error("valueOf"); } }),
]) {
  const call = instantiate(f);
  assertErrorMessage(() => call(0, 0), WebAssembly.RuntimeError,
                     /exception thrown by a component function import/);
  assertErrorMessage(() => call(0, 0), WebAssembly.RuntimeError, /locked down/);
}

// A lowered function has one identity, however many times it is used.
{
  const i = new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (import "f" (func $f))
    (core func $f' (canon lower (func $f)))
    (core instance $a (export "f" (func $f')))
    (core instance $b (export "f" (func $f')))
  )`)), { f() {} });
  assertEq(wasmComponentCoreInstanceExports(i, 0).f,
           wasmComponentCoreInstanceExports(i, 1).f);
}

// Any callable can be imported.
for (const f of [
  (a, b) => a + b,
  function (a, b) { return a + b; },
  ((a, b) => a + b).bind(null),
  new Proxy((a, b) => a + b, {}),
]) {
  assertEq(instantiate(f)(2, 3), 5);
}
assertEq(instantiate(Math.abs)(4, 0), 4);

// The import is called, not constructed, so a class traps.
{
  let newTarget = "unset";
  instantiate(function () { newTarget = new.target; return 0; })(0, 0);
  assertEq(newTarget, undefined);

  const call = instantiate(class {});
  assertErrorMessage(() => call(0, 0), WebAssembly.RuntimeError,
                     /exception thrown by a component function import/);
}

// The result is converted with ToComponentValue, so a Promise converts like any
// other object.
assertEq(instantiate(() => "12")(0, 0), 12);
assertEq(instantiate(async () => 7)(0, 0), 0);

// Without a result type, the return value is ignored.
{
  const component = new WebAssembly.Component(wasmTextToBinary(`(component
    (import "f" (func $f (param "x" u32)))
    (core func $f' (canon lower (func $f)))
    (core module $m
      (import "" "f" (func $f (param i32)))
      (func (export "call") (param i32) (call $f (local.get 0))))
    (core instance $i (instantiate $m (with "" (instance (export "f" (func $f'))))))
    (func $call (param "x" u32) (canon lift (core func $i "call")))
    (export "call" (func $call))
  )`));
  for (const value of [Symbol(), {}, undefined, () => {}, 1n]) {
    let args;
    const { call } = new WebAssembly.ComponentInstance(component, {
      f(...rest) { args = rest; return value; },
    }).exports;
    assertEq(call(9), undefined);
    assertDeepEq(args, [9]);
  }
}

// A non-callable function import links a function that traps when called, and
// locks the instance down.
for (const f of [
  undefined, null, {}, 1, "x => x", Symbol(), new (class {})(),
  new WebAssembly.Module(wasmTextToBinary(`(module)`)),
]) {
  const call = instantiate(f);
  assertThrowsInstanceOf(() => call(0, 0), WebAssembly.RuntimeError);
  assertErrorMessage(() => call(0, 0), WebAssembly.RuntimeError, /locked down/);
}
