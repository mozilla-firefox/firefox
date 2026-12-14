// |jit-test| skip-if: !wasmComponentsEnabled()

// Results in return position are mapped to returns and ComponentError throws
// in both directions. Elsewhere they are variants with "ok" and "error" cases.

const realloc = `
  (memory (export "mem") 1)
  (data (i32.const 1024) "boom")
  (global $next (mut i32) (i32.const 4096))
  (func $realloc (export "realloc") (param i32 i32) (param $align i32) (param $size i32) (result i32)
    (local $ptr i32)
    (local.set $ptr (i32.and (i32.add (global.get $next) (i32.sub (local.get $align) (i32.const 1)))
                             (i32.sub (i32.const 0) (local.get $align))))
    (global.set $next (i32.add (local.get $ptr) (local.get $size)))
    (local.get $ptr))`;
const opts = `(memory (core memory $m "mem")) (realloc (core func $m "realloc"))`;

// Each `call-*` export forwards to the import of the same shape, through a
// return area.
const component = new WebAssembly.Component(wasmTextToBinary(`(component
  (type $err (record (field "code" u32) (field "message" string)))
  (import "err" (type $err' (eq $err)))
  (import "fallible" (func $fallible (param "x" u32) (result (result u32 (error string)))))
  (import "fallible-u32" (func $fallible-u32 (result (result u32 (error u32)))))
  (import "fallible-no-error" (func $fallible-no-error (result (result u32))))
  (import "fallible-no-ok" (func $fallible-no-ok (result (result (error string)))))
  (import "fallible-record" (func $fallible-record (result (result (error $err')))))
  (import "nested" (func $nested (result (result (result u32 (error string)) (error string)))))
  (core module $Mem ${realloc})
  (core instance $m (instantiate $Mem))
  (core func $fallible' (canon lower (func $fallible) ${opts}))
  (core func $fallible-u32' (canon lower (func $fallible-u32) ${opts}))
  (core func $fallible-no-error' (canon lower (func $fallible-no-error) ${opts}))
  (core func $fallible-no-ok' (canon lower (func $fallible-no-ok) ${opts}))
  (core func $fallible-record' (canon lower (func $fallible-record) ${opts}))
  (core func $nested' (canon lower (func $nested) ${opts}))
  (core module $M
    (import "" "realloc" (func $realloc (param i32 i32 i32 i32) (result i32)))
    (import "" "fallible" (func $fallible (param i32 i32)))
    (import "" "fallible-u32" (func $fallible-u32 (param i32)))
    (import "" "fallible-no-error" (func $fallible-no-error (param i32)))
    (import "" "fallible-no-ok" (func $fallible-no-ok (param i32)))
    (import "" "fallible-record" (func $fallible-record (param i32)))
    (import "" "nested" (func $nested (param i32)))
    (import "" "mem" (memory 1))
    (func $alloc (result i32)
      (call $realloc (i32.const 0) (i32.const 0) (i32.const 8) (i32.const 16)))
    (func (export "call-fallible") (param i32) (result i32) (local $ret i32)
      (call $fallible (local.get 0) (local.tee $ret (call $alloc)))
      (local.get $ret))
    (func (export "call-fallible-u32") (result i32) (local $ret i32)
      (call $fallible-u32 (local.tee $ret (call $alloc)))
      (local.get $ret))
    (func (export "call-fallible-no-error") (result i32) (local $ret i32)
      (call $fallible-no-error (local.tee $ret (call $alloc)))
      (local.get $ret))
    (func (export "call-fallible-no-ok") (result i32) (local $ret i32)
      (call $fallible-no-ok (local.tee $ret (call $alloc)))
      (local.get $ret))
    (func (export "call-fallible-record") (result i32) (local $ret i32)
      (call $fallible-record (local.tee $ret (call $alloc)))
      (local.get $ret))
    (func (export "call-nested") (result i32) (local $ret i32)
      (call $nested (local.tee $ret (call $alloc)))
      (local.get $ret))
    ;; ok(7)
    (func (export "succeed") (result i32) (local $ret i32)
      (i32.store8 (local.tee $ret (call $alloc)) (i32.const 0))
      (i32.store offset=4 (local.get $ret) (i32.const 7))
      (local.get $ret))
    ;; error("boom")
    (func (export "fail") (result i32) (local $ret i32)
      (i32.store8 (local.tee $ret (call $alloc)) (i32.const 1))
      (i32.store offset=4 (local.get $ret) (i32.const 1024))
      (i32.store offset=8 (local.get $ret) (i32.const 4))
      (local.get $ret))
    ;; error with no payload, for result<u32>
    (func (export "fail-none") (result i32) (local $ret i32)
      (i32.store8 (local.tee $ret (call $alloc)) (i32.const 1))
      (local.get $ret))
    ;; ok with no payload, for result<_, string>
    (func (export "succeed-none") (result i32) (local $ret i32)
      (i32.store8 (local.tee $ret (call $alloc)) (i32.const 0))
      (local.get $ret))
    (func (export "result-param") (param i32 i32 i32) (result i32) (local.get 0)))
  (core instance $i (instantiate $M (with "" (instance
    (export "realloc" (func $m "realloc"))
    (export "mem" (memory $m "mem"))
    (export "fallible" (func $fallible'))
    (export "fallible-u32" (func $fallible-u32'))
    (export "fallible-no-error" (func $fallible-no-error'))
    (export "fallible-no-ok" (func $fallible-no-ok'))
    (export "fallible-record" (func $fallible-record'))
    (export "nested" (func $nested'))))))
  (func (export "call-fallible") (param "x" u32) (result (result u32 (error string)))
    (canon lift (core func $i "call-fallible") ${opts}))
  (func (export "call-fallible-u32") (result (result u32 (error u32)))
    (canon lift (core func $i "call-fallible-u32") ${opts}))
  (func (export "call-fallible-no-error") (result (result u32))
    (canon lift (core func $i "call-fallible-no-error") ${opts}))
  (func (export "call-fallible-no-ok") (result (result (error string)))
    (canon lift (core func $i "call-fallible-no-ok") ${opts}))
  (func (export "call-fallible-record") (result (result (error $err')))
    (canon lift (core func $i "call-fallible-record") ${opts}))
  (func (export "call-nested") (result (result (result u32 (error string)) (error string)))
    (canon lift (core func $i "call-nested") ${opts}))
  (func (export "succeed") (result (result u32 (error string)))
    (canon lift (core func $i "succeed") ${opts}))
  (func (export "fail") (result (result u32 (error string)))
    (canon lift (core func $i "fail") ${opts}))
  (func (export "fail-none") (result (result u32))
    (canon lift (core func $i "fail-none") ${opts}))
  (func (export "succeed-none") (result (result (error string)))
    (canon lift (core func $i "succeed-none") ${opts}))
  (func (export "result-param") (param "x" (result u32 (error string))) (result u32)
    (canon lift (core func $i "result-param") ${opts}))
)`));

function instantiate(imports) {
  const unused = () => { throw new Error("unused"); };
  return new WebAssembly.ComponentInstance(component, {
    fallible: unused, fallibleU32: unused, fallibleNoError: unused,
    fallibleNoOk: unused, fallibleRecord: unused, nested: unused, ...imports,
  }).exports;
}

// Returns the ComponentError thrown by `f`.
function componentError(f) {
  try {
    f();
  } catch (e) {
    assertEq(e instanceof WebAssembly.ComponentError, true);
    return e;
  }
  throw new Error("expected a ComponentError");
}

// An exported result returns its ok payload or throws a ComponentError with
// its error payload. Missing payloads are undefined.
{
  const { succeed, fail, failNone, succeedNone } = instantiate({});
  assertEq(succeed(), 7);
  const error = componentError(fail);
  assertEq(Object.getPrototypeOf(error), WebAssembly.ComponentError.prototype);
  assertEq(error.data, "boom");
  assertEq(typeof error.message, "string");
  assertEq(Object.hasOwn(error, "data"), false);
  assertEq(componentError(failNone).data, undefined);
  assertEq(succeedNone(), undefined);
}

// An import returning produces ok, and throwing produces error with the thrown
// value converted to the error type.
{
  const { callFallible } = instantiate({ fallible: x => x + 1 });
  assertEq(callFallible(1), 2);
}
{
  const { callFallible } = instantiate({ fallible() { throw new Error("oops"); } });
  assertEq(componentError(() => callFallible(1)).data, "Error: oops");
}
{
  const { callFallibleU32 } = instantiate({ fallibleU32() { throw "42"; } });
  assertEq(componentError(callFallibleU32).data, 42);
}

// Without an ok payload the return value is ignored, and without an error
// payload the thrown value is discarded.
{
  const thrown = {};
  const { callFallibleNoError } = instantiate({ fallibleNoError() { throw thrown; } });
  const error = componentError(callFallibleNoError);
  assertEq(error.data, undefined);
  assertEq(error !== thrown, true);
}
{
  let fail = false;
  const { callFallibleNoOk } = instantiate({
    fallibleNoOk() {
      if (fail) {
        throw "no";
      }
      return 7;
    },
  });
  assertEq(callFallibleNoOk(), undefined);
  fail = true;
  assertEq(componentError(callFallibleNoOk).data, "no");
}

// A record error payload is converted field by field, so missing fields are
// converted from undefined.
for (const [thrown, code, message] of [
  [{ code: 4, message: "not found" }, 4, "not found"],
  [{ code: 4 }, 4, "undefined"],
]) {
  const { callFallibleRecord } = instantiate({ fallibleRecord() { throw thrown; } });
  const data = componentError(callFallibleRecord).data;
  assertEq(Object.getPrototypeOf(data), null);
  assertDeepEq(Reflect.ownKeys(data), ["code", "message"]);
  assertEq(data.code, code);
  assertEq(data.message, message);
}

// Values that can't be converted to the ok type, or an error field, trap.
{
  const { callFallible } = instantiate({ fallible: () => Symbol() });
  assertErrorMessage(() => callFallible(1), WebAssembly.RuntimeError,
                     /exception thrown by a component function import/);
  const { callFallibleRecord } =
    instantiate({ fallibleRecord() { throw { code: 1n, message: "m" }; } });
  assertErrorMessage(callFallibleRecord, WebAssembly.RuntimeError,
                     /exception thrown by a component function import/);
}

// Only the outermost result is unwrapped.
{
  const { callNested } = instantiate({ nested: () => ({ kind: "ok", value: 9 }) });
  const result = callNested();
  assertEq(Object.getPrototypeOf(result), null);
  assertDeepEq(Reflect.ownKeys(result), ["kind", "value"]);
  assertEq(result.kind, "ok");
  assertEq(result.value, 9);
}
{
  const { callNested } = instantiate({ nested: () => ({ kind: "error", value: "inner" }) });
  const result = callNested();
  assertEq(result.kind, "error");
  assertEq(result.value, "inner");
}
{
  const { callNested } = instantiate({ nested() { throw "outer"; } });
  assertEq(componentError(callNested).data, "outer");
}

// A result parameter is a variant with cases "ok" and "error".
{
  const { resultParam } = instantiate({});
  assertEq(resultParam({ kind: "ok", value: 3 }), 0);
  assertEq(resultParam({ kind: "error", value: "x" }), 1);
  assertErrorMessage(() => resultParam(3), TypeError, /./);
  for (const value of [{ kind: "err", value: "x" }, { kind: "Ok", value: 1 }]) {
    assertErrorMessage(() => instantiate({}).resultParam(value), WebAssembly.RuntimeError,
                       /invalid variant discriminant/);
  }
}

// Results outside return position, passed through the `echo-*` imports.
const valuesComponent = new WebAssembly.Component(wasmTextToBinary(`(component
  (type $outcome' (record
    (field "res" (result (error string)))
    (field "ok" (result u32))
    (field "plain" (result))))
  (import "outcome" (type $outcome (eq $outcome')))
  (import "echo-param" (func $echo-param (param "x" (result u32 (error string)))
                                         (result (option (result u32 (error string))))))
  (import "echo-list" (func $echo-list (param "x" (list (result u32 (error string))))
                                       (result (list (result u32 (error string))))))
  (import "echo-record" (func $echo-record (param "x" $outcome) (result $outcome)))
  (core module $Mem ${realloc})
  (core instance $m (instantiate $Mem))
  (core func $echo-param' (canon lower (func $echo-param) ${opts}))
  (core func $echo-list' (canon lower (func $echo-list) ${opts}))
  (core func $echo-record' (canon lower (func $echo-record) ${opts}))
  (core module $M
    (import "" "realloc" (func $realloc (param i32 i32 i32 i32) (result i32)))
    (import "" "echo-param" (func $echo-param (param i32 i32 i32 i32)))
    (import "" "echo-list" (func $echo-list (param i32 i32 i32)))
    (import "" "echo-record" (func $echo-record (param i32 i32 i32 i32 i32 i32 i32)))
    (func $alloc (result i32)
      (call $realloc (i32.const 0) (i32.const 0) (i32.const 8) (i32.const 64)))
    (func (export "roundtrip-param") (param i32 i32 i32) (result i32) (local $ret i32)
      (call $echo-param (local.get 0) (local.get 1) (local.get 2) (local.tee $ret (call $alloc)))
      (local.get $ret))
    (func (export "roundtrip-list") (param i32 i32) (result i32) (local $ret i32)
      (call $echo-list (local.get 0) (local.get 1) (local.tee $ret (call $alloc)))
      (local.get $ret))
    (func (export "roundtrip-record") (param i32 i32 i32 i32 i32 i32) (result i32) (local $ret i32)
      (call $echo-record (local.get 0) (local.get 1) (local.get 2) (local.get 3)
                         (local.get 4) (local.get 5) (local.tee $ret (call $alloc)))
      (local.get $ret)))
  (core instance $i (instantiate $M (with "" (instance
    (export "realloc" (func $m "realloc"))
    (export "echo-param" (func $echo-param'))
    (export "echo-list" (func $echo-list'))
    (export "echo-record" (func $echo-record'))))))
  (func (export "roundtrip-param") (param "x" (result u32 (error string)))
                                   (result (option (result u32 (error string))))
    (canon lift (core func $i "roundtrip-param") ${opts}))
  (func (export "roundtrip-list") (param "x" (list (result u32 (error string))))
                                  (result (list (result u32 (error string))))
    (canon lift (core func $i "roundtrip-list") ${opts}))
  (func (export "roundtrip-record") (param "x" $outcome) (result $outcome)
    (canon lift (core func $i "roundtrip-record") ${opts}))
)`));

function instantiateValues(echo) {
  return new WebAssembly.ComponentInstance(valuesComponent, {
    echoParam: echo, echoList: echo, echoRecord: echo,
  }).exports;
}

// Serializes a lifted value, including the prototypes and key order of
// objects.
function show(value) {
  if (Array.isArray(value)) {
    return `[${value.map(show).join(", ")}]`;
  }
  if (typeof value === "object" && value !== null) {
    assertEq(Object.getPrototypeOf(value), null);
    return `{${Reflect.ownKeys(value).map(k => `${k}: ${show(value[k])}`).join(", ")}}`;
  }
  return JSON.stringify(value);
}

{
  let received;
  const { roundtripParam, roundtripList, roundtripRecord } =
    instantiateValues(x => { received = x; return x; });

  for (const [input, expected] of [
    [{ kind: "ok", value: 1 }, `{kind: "ok", value: 1}`],
    [{ kind: "error", value: "bad" }, `{kind: "error", value: "bad"}`],
    [{ kind: "ok", value: "2" }, `{kind: "ok", value: 2}`],
    [{ kind: "error", value: 3 }, `{kind: "error", value: "3"}`],
    [{ kind: "error" }, `{kind: "error", value: "undefined"}`],
    [{ kind: "ok" }, `{kind: "ok", value: 0}`],
  ]) {
    assertEq(show(roundtripParam(input)), expected);
    assertEq(show(received), expected);
  }

  for (const input of [
    { kind: "ok", value: 1n },
    { kind: "error", value: Symbol() },
    null,
    1,
  ]) {
    received = "unchanged";
    assertErrorMessage(() => roundtripParam(input), TypeError, /./);
    assertEq(received, "unchanged");
  }
  for (const input of [{ kind: "err", value: "x" }, { kind: "Ok", value: 1 }]) {
    received = "unchanged";
    assertErrorMessage(() => instantiateValues(x => { received = x; return x; })
                               .roundtripParam(input),
                       WebAssembly.RuntimeError, /invalid variant discriminant/);
    assertEq(received, "unchanged");
  }

  const list = [{ kind: "ok", value: 1 }, { kind: "error", value: "x" }];
  const expected = `[{kind: "ok", value: 1}, {kind: "error", value: "x"}]`;
  assertEq(show(roundtripList(list)), expected);
  assertEq(show(received), expected);
  assertEq(show(roundtripList([])), "[]");

  // Cases without a payload have no `value`, and ignore one given.
  for (const [input, expected] of [
    [{ res: { kind: "ok" }, ok: { kind: "ok", value: 5 }, plain: { kind: "error" } },
     `{res: {kind: "ok"}, ok: {kind: "ok", value: 5}, plain: {kind: "error"}}`],
    [{ res: { kind: "error", value: "e" }, ok: { kind: "error" }, plain: { kind: "ok", value: 3 } },
     `{res: {kind: "error", value: "e"}, ok: {kind: "error"}, plain: {kind: "ok"}}`],
  ]) {
    assertEq(show(roundtripRecord(input)), expected);
    assertEq(show(received), expected);
  }
  for (const input of [
    { res: { kind: "ok" }, ok: { kind: "ok", value: 1n }, plain: { kind: "ok" } },
    { res: { kind: "error", value: Symbol() }, ok: { kind: "ok", value: 1 }, plain: { kind: "ok" } },
  ]) {
    assertErrorMessage(() => roundtripRecord(input), TypeError, /./);
  }
}

// Inside an option, an import returning null is none, and an import throwing
// traps instead of producing an error.
assertEq(instantiateValues(() => null).roundtripParam({ kind: "ok", value: 1 }), undefined);
assertErrorMessage(() => instantiateValues(() => { throw new Error("boom"); })
                           .roundtripParam({ kind: "ok", value: 1 }),
                   WebAssembly.RuntimeError,
                   /exception thrown by a component function import/);

// A result without payloads, lowered and lifted.
{
  const component = new WebAssembly.Component(wasmTextToBinary(`(component
    (import "f" (func $f (result (result))))
    (core func $lf (canon lower (func $f)))
    (core module $m
      (import "" "f" (func $f (result i32)))
      (func (export "g") (result i32) (call $f)))
    (core instance $i (instantiate $m (with "" (instance (export "f" (func $lf))))))
    (func (export "g") (result (result)) (canon lift (core func $i "g")))
  )`));
  const ok = new WebAssembly.ComponentInstance(component, { f() {} });
  assertEq(ok.exports.g(), undefined);
  const error = new WebAssembly.ComponentInstance(component, { f() { throw 1; } });
  assertThrowsInstanceOf(() => error.exports.g(), WebAssembly.ComponentError);
}

// A lifted function that returns a result error throws a ComponentError with
// the payload as its data. A host function returning a result that throws
// returns the error case with the thrown value as its payload.
{
  const component = new WebAssembly.Component(wasmTextToBinary(`(component
    (import "check" (func $check (param "x" u32) (result (result u32 (error string)))))
    (core module $mem
      (memory (export "mem") 1)
      (global $bump (mut i32) (i32.const 16))
      (func (export "realloc") (param i32 i32 i32) (param $size i32) (result i32)
        (local $ptr i32)
        (local.set $ptr (global.get $bump))
        (global.set $bump (i32.add (global.get $bump) (i32.and (i32.add (local.get $size) (i32.const 3)) (i32.const -4))))
        (local.get $ptr)))
    (core instance $mem (instantiate $mem))
    (core func $check' (canon lower (func $check) (memory (core memory $mem "mem"))
                       (realloc (core func $mem "realloc"))))
    (core module $m
      (import "" "check" (func $check (param i32 i32)))
      (func (export "run") (param i32) (result i32)
        (call $check (local.get 0) (i32.const 0x100))
        (i32.const 0x100)))
    (core instance $i (instantiate $m (with "" (instance (export "check" (func $check'))))))
    (func $run (param "x" u32) (result (result u32 (error string)))
      (canon lift (core func $i "run") (memory (core memory $mem "mem"))))
    (export "run" (func $run))
  )`));
  const { run } = new WebAssembly.ComponentInstance(component, {
    check(x) {
      if (x === 0) {
        throw "zero";
      }
      if (x === 1) {
        throw { toString() { throw new Error("can't convert"); } };
      }
      if (x === 2) {
        throw new WebAssembly.Exception(new WebAssembly.Tag({ parameters: [] }), []);
      }
      return x * 2;
    },
  }).exports;
  assertEq(run(4), 8);
  try {
    run(0);
    assertEq(true, false);
  } catch (e) {
    assertEq(e instanceof WebAssembly.ComponentError, true);
    assertEq(e.data, "zero");
  }
  // A wasm exception is caught like any other.
  try {
    run(2);
    assertEq(true, false);
  } catch (e) {
    assertEq(e.data, "[object WebAssembly.Exception]");
  }
  // A thrown value that can't be converted to the error type traps.
  assertErrorMessage(() => run(1), WebAssembly.RuntimeError,
                     /exception thrown by a component function import/);
}
