// |jit-test| skip-if: !wasmComponentsEnabled()

// Variants, enums and options in component adapters.

// A flattened variant whose cases have different flat types, which are joined
// to i32 i64. `roundtrip` passes it through the import `echo`.
const { roundtrip } = new WebAssembly.ComponentInstance(
  new WebAssembly.Component(wasmTextToBinary(`(component
    (type $v (variant (case "none") (case "f" f32) (case "d" f64) (case "l" u64)
                      (case "pair" (tuple f32 u32))))
    (import "v" (type $v' (eq $v)))
    (import "echo" (func $echo (param "x" $v') (result u32)))
    (core func $echo' (canon lower (func $echo)))
    (core module $m
      (import "" "echo" (func $echo (param i32 i64 i32) (result i32)))
      (func (export "roundtrip") (param i32 i64 i32) (result i32)
        (call $echo (local.get 0) (local.get 1) (local.get 2))))
    (core instance $i (instantiate $m (with "" (instance (export "echo" (func $echo'))))))
    (func $roundtrip (param "x" $v') (result u32) (canon lift (core func $i "roundtrip")))
    (export "roundtrip" (func $roundtrip))
  )`)), { echo: x => { seen = x; return 0; } }).exports;
let seen;
for (const value of [
  { kind: "none" },
  { kind: "f", value: 1.5 },
  { kind: "f", value: NaN },
  { kind: "d", value: -0.1 },
  { kind: "l", value: 2n ** 64n - 1n },
  { kind: "pair", value: [-2.5, 0xffffffff] },
]) {
  roundtrip(value);
  assertEq(JSON.stringify(seen, (k, v) => typeof v === "bigint" ? `${v}n` : v),
           JSON.stringify(value, (k, v) => typeof v === "bigint" ? `${v}n` : v));
  assertEq(Object.getPrototypeOf(seen), null);
}
assertErrorMessage(() => roundtrip(null), TypeError, /not a non-null object/);
assertErrorMessage(() => roundtrip({ kind: "None" }), WebAssembly.RuntimeError,
                   /invalid variant discriminant/);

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

function assertLifted(actual, expected) {
  assertEq(JSON.stringify(actual), JSON.stringify(expected));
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

// Variants read `kind` with ToString, then `value` only for cases with a
// payload. Lifted variants are null-prototype objects with `value` after
// `kind`, only for cases with a payload.
const shapeTypes = [["shape", `(variant (case "none-case") (case "num" u32) (case "text" string)
                                        (case "pair" (tuple u32 u32)) (case "undefined"))`]];
const shapeEcho = echo => valueEcho("$shape", "i32 i32 i32", echo, shapeTypes);
{
  let seen;
  const roundtrip = shapeEcho(x => (seen = x));
  for (const [input, expected] of [
    [{ kind: "none-case" }, { kind: "none-case" }],
    [{ kind: "none-case", value: 99 }, { kind: "none-case" }],
    [{ kind: "num", value: 7 }, { kind: "num", value: 7 }],
    [{ kind: "num", value: "8" }, { kind: "num", value: 8 }],
    [{ kind: "num" }, { kind: "num", value: 0 }],
    [{ kind: "text" }, { kind: "text", value: "undefined" }],
    [{ kind: "pair", value: [1, 2] }, { kind: "pair", value: [1, 2] }],
    [{ kind: { toString() { return "num"; } }, value: 1 }, { kind: "num", value: 1 }],
    [{ kind: "undefined" }, { kind: "undefined" }],
    [{}, { kind: "undefined" }],
    [{ kind: undefined }, { kind: "undefined" }],
  ]) {
    for (const value of [roundtrip(input), seen]) {
      assertEq(Object.getPrototypeOf(value), null);
      assertDeepEq(Reflect.ownKeys(value), Reflect.ownKeys(expected));
      assertLifted(value, expected);
    }
  }
  roundtrip({ kind: "pair", value: [1, 2] });
  assertEq(Object.getPrototypeOf(seen.value), Array.prototype);

  const log = [];
  const logging = target => new Proxy(target, { get(t, key) { log.push(key); return t[key]; } });
  roundtrip(logging({ kind: "num", value: 1 }));
  roundtrip(logging({ kind: "none-case", value: 1 }));
  assertDeepEq(log, ["kind", "value", "kind"]);

  for (const value of [{ kind: Symbol("num") }, { kind: "num", value: 1n }, { kind: "pair" },
                       null, undefined, "num", 1]) {
    seen = "unchanged";
    assertThrowsInstanceOf(() => roundtrip(value), TypeError);
    assertEq(seen, "unchanged");
  }
  for (const value of [{ kind: "other" }, { kind: "Num", value: 1 }, { kind: "noneCase" },
                       { kind: "NONE-CASE" }, { kind: "" }, { kind: "Undefined" }, { kind: null }]) {
    seen = "unchanged";
    assertErrorMessage(() => shapeEcho(x => (seen = x))(value), WebAssembly.RuntimeError,
                       /invalid variant discriminant/);
    assertEq(seen, "unchanged");
  }
  class MyError extends Error {}
  assertThrowsInstanceOf(() => roundtrip({ get kind() { throw new MyError(); } }), MyError);
  assertThrowsInstanceOf(() => roundtrip({ kind: "num", get value() { throw new MyError(); } }), MyError);

  assertLifted(shapeEcho(() => ({ kind: "text", value: 5 }))({ kind: "none-case" }),
               { kind: "text", value: "5" });
  assertThrowsInstanceOf(() => shapeEcho(() => ({ kind: "nope" }))({ kind: "none-case" }),
                         WebAssembly.RuntimeError);
}

// Top-level options are none for null and undefined, and lift none to
// undefined. Nested options use the variant form.
{
  for (const [type, flat, input, expected] of [
    ["u32", "i32 i32", null, undefined],
    ["u32", "i32 i32", undefined, undefined],
    ["u32", "i32 i32", 0, 0],
    ["u32", "i32 i32", "7", 7],
    ["u32", "i32 i32", NaN, 0],
    ["u32", "i32 i32", {}, 0],
    ["string", "i32 i32 i32", null, undefined],
    ["string", "i32 i32 i32", "", ""],
    ["string", "i32 i32 i32", false, "false"],
    ["bool", "i32 i32", null, undefined],
    ["bool", "i32 i32", false, false],
    ["bool", "i32 i32", 0, false],
    ["bool", "i32 i32", {}, true],
  ]) {
    let seen = "unchanged";
    assertEq(valueEcho(`(option ${type})`, flat, x => (seen = x))(input), expected);
    assertEq(seen, expected);
  }
  assertThrowsInstanceOf(() => valueEcho("(option u32)", "i32 i32", x => x)(1n), TypeError);
  assertThrowsInstanceOf(() => valueEcho("(option string)", "i32 i32 i32", x => x)(Symbol()), TypeError);
  assertEq(valueEcho("(option u32)", "i32 i32", () => undefined)(1), undefined);

  const nestedEcho = echo => valueEcho("(option (option u32))", "i32 i32 i32", echo);
  let seen;
  const nested = nestedEcho(x => (seen = x));
  for (const [input, expected] of [
    [null, undefined],
    [undefined, undefined],
    [{ kind: "none" }, { kind: "none" }],
    [{ kind: "none", value: 5 }, { kind: "none" }],
    [{ kind: "some", value: 0 }, { kind: "some", value: 0 }],
    [{ kind: "some", value: "x" }, { kind: "some", value: 0 }],
  ]) {
    for (const value of [nested(input), seen]) {
      if (expected === undefined) {
        assertEq(value, undefined);
      } else {
        assertEq(Object.getPrototypeOf(value), null);
        assertDeepEq(Reflect.ownKeys(value), Reflect.ownKeys(expected));
        assertLifted(value, expected);
      }
    }
  }
  for (const value of [3, "some", { kind: "some", value: 1n }]) {
    seen = "unchanged";
    assertThrowsInstanceOf(() => nested(value), TypeError);
    assertEq(seen, "unchanged");
  }
  for (const value of [{}, { kind: "None" }, { kind: "Some", value: 1 }, { kind: "other" }]) {
    seen = "unchanged";
    assertErrorMessage(() => nestedEcho(x => (seen = x))(value), WebAssembly.RuntimeError,
                       /invalid variant discriminant/);
    assertEq(seen, "unchanged");
  }
  assertEq(nestedEcho(() => null)({ kind: "none" }), undefined);
  assertThrowsInstanceOf(() => nestedEcho(() => 1)({ kind: "none" }), WebAssembly.RuntimeError);
}

// Compound types nested in each other.
{
  const types = [
    ["tagged", `(record (field "name" string) (field "tags" (list string)))`],
    ["point", `(record (field "x" u32) (field "y" u32))`],
    ["shape", `(variant (case "point" $point) (case "name" string))`],
  ];
  const obj = fields => Object.assign(Object.create(null), fields);
  for (const [type, flat, input, expected] of [
    ["(list $tagged)", "i32 i32",
     [{ name: "a", tags: ["x", "y"] }, { name: "b", tags: [] }],
     [obj({ name: "a", tags: ["x", "y"] }), obj({ name: "b", tags: [] })]],
    ["(list $tagged)", "i32 i32",
     new Set([{ name: "s", tags: new Set(["t"]) }]), [obj({ name: "s", tags: ["t"] })]],
    ["(option (list (option u32)))", "i32 i32 i32", [null, 1, undefined, 0], [undefined, 1, undefined, 0]],
    ["(option (list (option u32)))", "i32 i32 i32", [], []],
    ["$shape", "i32 i32 i32",
     { kind: "point", value: { x: 1, y: 2 } }, obj({ kind: "point", value: obj({ x: 1, y: 2 }) })],
    ["(tuple string (list u8) (option char))", "i32 i32 i32 i32 i32 i32",
     ["\u{1f600}", [255], "\u{1f600}"], ["\u{1f600}", new Uint8Array([255]), "\u{1f600}"]],
    ["(tuple string (list u8) (option char))", "i32 i32 i32 i32 i32 i32",
     ["", [], null], ["", new Uint8Array(), undefined]],
    ["(list (result $point (error (list string))))", "i32 i32",
     [{ kind: "ok", value: { x: 1, y: 2 } }, { kind: "error", value: ["a", "b"] }],
     [obj({ kind: "ok", value: obj({ x: 1, y: 2 }) }), obj({ kind: "error", value: ["a", "b"] })]],
  ]) {
    let seen;
    assertDeepEq(valueEcho(type, flat, x => (seen = x), types)(input), expected);
    assertDeepEq(seen, expected);
  }
  assertThrowsInstanceOf(() => valueEcho("$shape", "i32 i32 i32",
                                         () => ({ kind: "point", value: { x: 1, y: 1n } }), types)(
                           { kind: "name", value: "n" }),
                         WebAssembly.RuntimeError);
}

// Tuple payloads pad missing elements with undefined and ignore extras.
{
  const roundtrip = shapeEcho(x => x);
  assertLifted(roundtrip({ kind: "pair", value: [1] }), { kind: "pair", value: [1, 0] });
  assertLifted(roundtrip({ kind: "pair", value: [1, 2, 3] }), { kind: "pair", value: [1, 2] });
}
