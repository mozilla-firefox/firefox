// |jit-test| skip-if: !wasmComponentsEnabled()

// ----------------------------------------------------------------------------
// Sanity check of type bounds

wasmValidateText(`(component
  (import "a" (type (sub resource)))
  (import "b" (type (eq 0)))
  (import "c" (type (eq 0)))
  (import "d" (type (eq 1)))
)`);

wasmFailValidateText(`(component
  (import "a" (type (eq 0)))
)`, /invalid type index/);

// ----------------------------------------------------------------------------
// Imported function types (including type bounds)

wasmValidateText(`(component
  (type $f (func (param "x" s32) (param "y" s32)))
  (import "ft" (type $f2 (eq $f)))
  (import "foo" (func $f2))
)`);

wasmValidateText(`(component
  (type $f (func (param "x" s32) (param "y" s32)))
  (import "ft" (type $f2 (eq $f)))

  (core module
    (func (export "foo") (param i32 i32))
  )
  (core instance (instantiate 0))
  (alias core export 0 "foo" (core func $foo))

  (func $Foo (type $f2) (canon lift (core func $foo)))
)`);

// ----------------------------------------------------------------------------
// Imported primitive / value types (including type bounds)

wasmValidateText(`(component
  (type $s_internal s32)
  (type $r_internal (record (field "s" $s_internal)))
  (import "s" (type $s2 (eq $s_internal)))
  (import "r" (type $r2 (eq $r_internal)))

  (export $s "s" (type $s_internal))
  (export $r "r" (type $r_internal))

  (core module
    (func (export "foo") (param i32 i32 i32 i32))
  )
  (core instance (instantiate 0))
  (alias core export 0 "foo" (core func $foo))

  (type $f (func
    (param "n" $s) (param "r" $r)
    (param "n2" $s2) (param "r2" $r2)
  ))
  (func (export "foo") (type $f) (canon lift (core func $foo)))
)`);

// ----------------------------------------------------------------------------
// Reading the imports object

const lookupComponent = new WebAssembly.Component(wasmTextToBinary(`(component
  (import "alpha" (func $alpha (result u32)))
  (import "bravo" (func $bravo (result u32)))
  (import "charlie-delta" (func $charlie-delta (result u32)))
  (core func $alpha' (canon lower (func $alpha)))
  (core func $bravo' (canon lower (func $bravo)))
  (core func $charlie-delta' (canon lower (func $charlie-delta)))
  (core module $m
    (import "" "alpha" (func $alpha (result i32)))
    (import "" "bravo" (func $bravo (result i32)))
    (import "" "charlie-delta" (func $charlie-delta (result i32)))
    (func (export "run") (result i32)
      (i32.add (i32.add (call $alpha) (call $bravo)) (call $charlie-delta))))
  (core instance $i (instantiate $m (with "" (instance
    (export "alpha" (func $alpha'))
    (export "bravo" (func $bravo'))
    (export "charlie-delta" (func $charlie-delta'))))))
  (func $run (result u32) (canon lift (core func $i "run")))
  (export "run" (func $run))
)`));
const lookupFuncs = { alpha: () => 1, bravo: () => 2, charlieDelta: () => 4 };

function loggingImports(target, log) {
  return new Proxy(target, {
    get(t, key, receiver) {
      log.push(`get ${String(key)}`);
      return Reflect.get(t, key, receiver);
    },
    getOwnPropertyDescriptor(t, key) {
      log.push(`getOwnPropertyDescriptor ${String(key)}`);
      return Reflect.getOwnPropertyDescriptor(t, key);
    },
    has(t, key) {
      log.push(`has ${String(key)}`);
      return Reflect.has(t, key);
    },
  });
}

// Each import is read once with [[Get]], in declaration order, under its
// camelCase name. Other properties, including the kebab-case name, are never
// read.
{
  const log = [];
  const imports = loggingImports(
    { ...lookupFuncs, extra: () => 0, "charlie-delta": () => 0 }, log);
  const { run } = new WebAssembly.ComponentInstance(lookupComponent, imports).exports;
  assertDeepEq(log, ["get alpha", "get bravo", "get charlieDelta"]);
  assertEq(run(), 7);
}

// The prototype chain is followed, and any object can be the imports object.
for (const imports of [
  Object.create(lookupFuncs),
  Object.assign(function () {}, lookupFuncs),
  Object.assign([], lookupFuncs),
]) {
  assertEq(new WebAssembly.ComponentInstance(lookupComponent, imports).exports.run(), 7);
}

// Imports are read once, at instantiation.
{
  const imports = { ...lookupFuncs };
  const { run } = new WebAssembly.ComponentInstance(lookupComponent, imports).exports;
  imports.alpha = () => 100;
  assertEq(run(), 7);
}

// An exception from a getter propagates unwrapped and stops the walk.
{
  const error = new Error("from getter");
  const imports = {
    alpha: lookupFuncs.alpha,
    get bravo() { throw error; },
    get charlieDelta() { throw new Error("charlieDelta must not be read"); },
  };
  let caught;
  try {
    new WebAssembly.ComponentInstance(lookupComponent, imports);
  } catch (e) {
    caught = e;
  }
  assertEq(caught, error);

  let rejected;
  WebAssembly.instantiate(lookupComponent, imports).then(
    () => { throw new Error("must reject"); },
    e => { rejected = e; });
  drainJobQueue();
  assertEq(rejected, error);
}

// Imports require an imports object.
for (const imports of [undefined, null, 42, "s"]) {
  assertErrorMessage(() => new WebAssembly.ComponentInstance(lookupComponent, imports),
                     TypeError, /second argument must be an object/);
}

// A missing import links a function that traps when called. Later imports are
// still read.
{
  const log = [];
  const imports = {
    get alpha() { log.push("alpha"); return lookupFuncs.alpha; },
    get bravo() { log.push("bravo"); return 2; },
    get charlieDelta() { log.push("charlieDelta"); return lookupFuncs.charlieDelta; },
  };
  const { run } = new WebAssembly.ComponentInstance(lookupComponent, imports).exports;
  assertDeepEq(log, ["alpha", "bravo", "charlieDelta"]);
  assertThrowsInstanceOf(run, WebAssembly.RuntimeError);

  const { run: run2 } = new WebAssembly.ComponentInstance(
    lookupComponent, { alpha: lookupFuncs.alpha, bravo: lookupFuncs.bravo }).exports;
  assertThrowsInstanceOf(run2, WebAssembly.RuntimeError);
}
