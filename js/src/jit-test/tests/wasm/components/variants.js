// |jit-test| skip-if: !wasmComponentsEnabled()

// Enums in component adapters.

// Lifting a discriminant that is not a case traps.
{
  const f = new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    (core module $m (func (export "f") (result i32) i32.const 3))
    (core instance $i (instantiate $m))
    (type $e (enum "a" "b" "c"))
    (export $e' "e" (type $e))
    (func $f (result $e') (canon lift (core func $i "f")))
    (export "f" (func $f))
  )`))).exports.f;
  assertErrorMessage(f, WebAssembly.RuntimeError, /invalid variant discriminant/);
}

// `valueEcho(type, flat, echo, types)` returns a function passing a `type`
// through the import `echo`. `flat` is the flattening of `type` (at most 16
// core types), and `types` are [name, definition] pairs of the named types
// that `type` refers to, each imported as `$name`.
function valueEcho(type, flat, echo, types = []) {
  const flats = flat.split(" ");
  const args = flats.map((_, i) => `(local.get ${i})`).join(" ");
  const core = flats.length === 1
    ? `(import "" "echo" (func $echo (param ${flat}) (result ${flat})))
       (func (export "roundtrip") (param ${flat}) (result ${flat}) (call $echo ${args}))`
    : `(import "" "echo" (func $echo (param ${flat} i32)))
       (func (export "roundtrip") (param ${flat}) (result i32)
         (local $ret i32)
         (local.set $ret (call $realloc (i32.const 0) (i32.const 0) (i32.const 8) (i32.const 256)))
         (call $echo ${args} (local.get $ret))
         (local.get $ret))`;
  return new WebAssembly.ComponentInstance(new WebAssembly.Component(wasmTextToBinary(`(component
    ${types.map(([name, def]) => `(type $${name}-def ${def})
                                  (import "${name}" (type $${name} (eq $${name}-def)))`).join("\n")}
    (import "echo" (func $echo (param "x" ${type}) (result ${type})))
    (core module $mem
      (memory (export "mem") 1)
      (global $next (mut i32) (i32.const 16))
      (func (export "realloc") (param $old i32) (param $oldSize i32) (param $align i32) (param $size i32)
                               (result i32)
        (local $ptr i32)
        (local.set $ptr
          (i32.and (i32.add (global.get $next) (i32.sub (local.get $align) (i32.const 1)))
                   (i32.sub (i32.const 0) (local.get $align))))
        (global.set $next (i32.add (local.get $ptr) (local.get $size)))
        (memory.copy (local.get $ptr) (local.get $old)
                     (select (local.get $oldSize) (local.get $size)
                             (i32.lt_u (local.get $oldSize) (local.get $size))))
        (local.get $ptr)))
    (core instance $mem (instantiate $mem))
    (core func $echo' (canon lower (func $echo) (memory (core memory $mem "mem"))
                      (realloc (core func $mem "realloc"))))
    (core module $m
      (import "" "realloc" (func $realloc (param i32 i32 i32 i32) (result i32)))
      ${core})
    (core instance $i (instantiate $m (with "" (instance
      (export "realloc" (func $mem "realloc"))
      (export "echo" (func $echo'))))))
    (func $roundtrip (param "x" ${type}) (result ${type})
      (canon lift (core func $i "roundtrip") (memory (core memory $mem "mem"))
                  (realloc (core func $mem "realloc"))))
    (export "roundtrip" (func $roundtrip))
  )`)), { echo }).exports.roundtrip;
}

// Enums convert with ToString, and labels are case-sensitive and verbatim.
{
  const labels = ["red", "green", "blue", "dark-blue", "HTML", "a1-b2"];
  const types = [["color", `(enum ${labels.map(l => `"${l}"`).join(" ")})`]];
  const enumEcho = echo => valueEcho("$color", "i32", echo, types);
  let seen;
  const roundtrip = enumEcho(x => (seen = x));
  for (const label of labels) {
    assertEq(roundtrip(label), label);
    assertEq(seen, label);
  }
  assertEq(roundtrip({ toString() { return "blue"; } }), "blue");
  assertEq(roundtrip(new String("green")), "green");
  assertEq(roundtrip(["red"]), "red");
  assertEq(roundtrip({ [Symbol.toPrimitive]() { return "dark-blue"; } }), "dark-blue");
  for (const value of ["purple", "Red", "html", "darkBlue", "dark_blue", " red", "", 1, null,
                       undefined, {}, ["red", "green"], Symbol("red")]) {
    seen = "unchanged";
    assertThrowsInstanceOf(() => roundtrip(value), WebAssembly.RuntimeError);
    assertEq(seen, "unchanged");
  }
  assertEq(enumEcho(() => "a1-b2")("red"), "a1-b2");
  assertThrowsInstanceOf(() => enumEcho(() => "Red")("red"), WebAssembly.RuntimeError);
}
