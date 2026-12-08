// |jit-test| skip-if: !wasmComponentsEnabled()

// `[get]`/`[set]` imports resolve to the getter or setter of an accessor
// property, found with [[GetOwnProperty]] along the prototype chain.

const propertyComponent = new WebAssembly.Component(wasmTextToBinary(`(component
  (import "[get]x" (func $get-x (result u32)))
  (import "[set]x" (func $set-x (param "value" u32)))
  (core func $get-x' (canon lower (func $get-x)))
  (core func $set-x' (canon lower (func $set-x)))
  (core module $m
    (import "" "get-x" (func $get-x (result i32)))
    (import "" "set-x" (func $set-x (param i32)))
    (func (export "get-x") (result i32) (call $get-x))
    (func (export "set-x") (param i32) (call $set-x (local.get 0))))
  (core instance $i (instantiate $m (with "" (instance
    (export "get-x" (func $get-x'))
    (export "set-x" (func $set-x'))))))
  (func (export "get-x") (result u32) (canon lift (core func $i "get-x")))
  (func (export "set-x") (param "value" u32) (canon lift (core func $i "set-x")))
)`));

function instantiateProperty(imports) {
  return new WebAssembly.ComponentInstance(propertyComponent, imports).exports;
}

function loggingProxy(target, log, label = "") {
  return new Proxy(target, {
    get(t, key, receiver) {
      log.push(`${label}get ${String(key)}`);
      return Reflect.get(t, key, receiver);
    },
    getOwnPropertyDescriptor(t, key) {
      log.push(`${label}getOwnPropertyDescriptor ${String(key)}`);
      return Reflect.getOwnPropertyDescriptor(t, key);
    },
  });
}

// The accessor is looked up with [[GetOwnProperty]] once per import, and not
// invoked until called.
{
  const log = [];
  let x = 3;
  const target = {
    get x() { log.push("get"); return x; },
    set x(v) { log.push(`set ${v}`); x = v; },
  };
  const { getX, setX } = instantiateProperty(loggingProxy(target, log));
  assertDeepEq(log, ["getOwnPropertyDescriptor x", "getOwnPropertyDescriptor x"]);
  log.length = 0;
  assertEq(getX(), 3);
  setX(30);
  assertEq(getX(), 30);
  assertDeepEq(log, ["get", "set 30", "get"]);
}

// An accessor on the prototype chain is found.
{
  const base = { get x() { return 7; }, set x(v) { base._x = v; } };
  const { getX, setX } = instantiateProperty(Object.create(base));
  assertEq(getX(), 7);
  setX(8);
  assertEq(base._x, 8);
}

// An exception from the getter traps, since the result type is not a result.
{
  let boom = false;
  const { getX } = instantiateProperty({
    get x() { if (boom) throw new Error("boom"); return 1; },
    set x(v) {},
  });
  assertEq(getX(), 1);
  boom = true;
  assertErrorMessage(getX, WebAssembly.RuntimeError,
                     /exception thrown by a component function import/);
  assertErrorMessage(getX, WebAssembly.RuntimeError, /locked down/);
}

// Accessors are called with an undefined receiver.
{
  const receivers = [];
  const { getX, setX } = instantiateProperty({
    get x() { "use strict"; receivers.push(this); return 1; },
    set x(v) { "use strict"; receivers.push(this); },
  });
  getX();
  setX(1);
  assertDeepEq(receivers, [undefined, undefined]);
}

// An import that doesn't find an accessor of the right kind links a function
// that traps when called.
{
  const accessorX = { get x() { return 3; }, set x(v) {} };
  const shadowed = Object.create(accessorX);
  Object.defineProperty(shadowed, "x", { value: 1 });
  for (const [imports, traps] of [
    [{}, ["getX", "setX"]],
    [{ x: 5 }, ["getX", "setX"]],
    [shadowed, ["getX", "setX"]],
    [{ get x() { return 1; } }, ["setX"]],
    [{ set x(v) {} }, ["getX"]],
  ]) {
    for (const name of ["getX", "setX"]) {
      const f = instantiateProperty(imports)[name];
      if (traps.includes(name)) {
        assertThrowsInstanceOf(() => f(1), WebAssembly.RuntimeError);
      } else {
        f(1);
      }
    }
  }
}
