// |jit-test| skip-if: !wasmComponentsEnabled()

// Records and tuples in component adapters, flattened and in memory.

// `roundtrip` passes a record, flattened, and a list of them, in memory,
// through the import `echo`.
const component = new WebAssembly.Component(wasmTextToBinary(`(component
  (type $point (record (field "x" s32) (field "y-coord" f64)))
  (type $shape (record (field "name" string) (field "points" (list $point))))
  (import "point" (type $point' (eq $point)))
  (import "shape" (type $shape' (eq $shape)))
  (import "echo" (func $echo (param "s" $shape') (result $shape')))
  (core module $mem
    (memory (export "mem") 1)
    (global $bump (mut i32) (i32.const 16))
    (func (export "realloc") (param i32 i32) (param $align i32) (param $size i32) (result i32)
      (local $ptr i32)
      (local.set $ptr
        (i32.and (i32.add (global.get $bump) (i32.sub (local.get $align) (i32.const 1)))
                 (i32.sub (i32.const 0) (local.get $align))))
      (global.set $bump (i32.add (local.get $ptr) (local.get $size)))
      (local.get $ptr)))
  (core instance $mem (instantiate $mem))
  (core func $echo' (canon lower (func $echo) (memory (core memory $mem "mem"))
                    (realloc (core func $mem "realloc"))))
  (core module $m
    (import "" "echo" (func $echo (param i32 i32 i32 i32 i32)))
    (import "" "realloc" (func $realloc (param i32 i32 i32 i32) (result i32)))
    (func (export "roundtrip") (param i32 i32 i32 i32) (result i32)
      (local $ret i32)
      (local.set $ret (call $realloc (i32.const 0) (i32.const 0) (i32.const 4) (i32.const 16)))
      (call $echo (local.get 0) (local.get 1) (local.get 2) (local.get 3) (local.get $ret))
      (local.get $ret)))
  (core instance $i (instantiate $m (with "" (instance
    (export "echo" (func $echo'))
    (export "realloc" (func $mem "realloc"))))))
  (func $roundtrip (param "s" $shape') (result $shape')
    (canon lift (core func $i "roundtrip") (memory (core memory $mem "mem"))
                (realloc (core func $mem "realloc"))))
  (export "roundtrip" (func $roundtrip))
)`));

let seen;
const { roundtrip } = new WebAssembly.ComponentInstance(component, {
  echo: s => (seen = s),
}).exports;

const shape = { name: "tri", points: [{ x: -1, yCoord: 0.5 }, { x: 2, yCoord: -3 }] };
const result = roundtrip(shape);
assertEq(JSON.stringify(result), JSON.stringify(shape));
assertEq(JSON.stringify(seen), JSON.stringify(shape));
assertEq(Object.getPrototypeOf(result), null);
assertEq(Object.getPrototypeOf(result.points[0]), null);
assertDeepEq(Object.keys(result.points[0]), ["x", "yCoord"]);

// Fields are read in declaration order, with their JS names.
const log = [];
const logged = new Proxy({ name: "p", points: [] }, {
  get(target, key) { log.push(key); return target[key]; },
});
roundtrip(logged);
assertDeepEq(log, ["name", "points"]);

// A field that is missing, even if it's present in kebab-case, is undefined.
assertEq(roundtrip({ name: "p", points: [{ x: 1, "y-coord": 1 }] }).points[0].yCoord, NaN);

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
// Tuples lift to fresh Arrays, and convert from any iterable.
const tupleEcho = echo => valueEcho("(tuple u32 string bool)", "i32 i32 i32 i32", echo);
{
  let seen;
  const roundtrip = tupleEcho(x => (seen = x));
  const input = [1, "a", true];
  const result = roundtrip(input);
  assertEq(Object.getPrototypeOf(result), Array.prototype);
  assertEq(result !== input, true);
  assertDeepEq(result, input);
  assertDeepEq(seen, input);
  assertDeepEq(roundtrip(["7", 3, 0]), [7, "3", false]);
  assertDeepEq(roundtrip(new Set([2, "b", false])), [2, "b", false]);
  assertDeepEq(roundtrip((function* () { yield 3; yield "c"; yield 1; })()), [3, "c", true]);

  for (const value of ["abc", { 0: 1, 1: "a", 2: true, length: 3 }, null, undefined]) {
    seen = "unchanged";
    assertThrowsInstanceOf(() => roundtrip(value), TypeError);
    assertEq(seen, "unchanged");
  }
  for (const value of [[1n, "a", true], [1, Symbol(), true]]) {
    assertThrowsInstanceOf(() => tupleEcho(x => x)(value), TypeError);
  }

  assertDeepEq(tupleEcho(() => ["9", 9, 9])(input), [9, "9", true]);
  for (const value of [5, [1n, "a", true]]) {
    assertThrowsInstanceOf(() => tupleEcho(() => value)(input), WebAssembly.RuntimeError);
  }
}

// Tuples pad missing elements with undefined and ignore extra elements.
{
  let seen;
  const roundtrip = tupleEcho(x => (seen = x));
  for (const [input, expected] of [
    [[], [0, "undefined", false]],
    [[1, "a"], [1, "a", false]],
    [[1, "a", true, 0], [1, "a", true]],
    [new Set([4]), [4, "undefined", false]],
  ]) {
    assertDeepEq(roundtrip(input), expected);
    assertDeepEq(seen, expected);
  }
  assertDeepEq(tupleEcho(() => [1, "a"])([]), [1, "a", false]);
  assertDeepEq(tupleEcho(() => [1, "a", true, 0])([]), [1, "a", true]);
}

{
  const types = [["person", `(record (field "first-name" string) (field "age" u32)
                                      (field "nick-name" (option string))
                                      (field "maybe" (option (option u32))))`]];
  const person = echo => valueEcho("$person", "i32 i32 i32 i32 i32 i32 i32 i32 i32", echo, types);
  let seen;
  const roundtrip = person(x => (seen = x));
  const keys = ["firstName", "age", "nickName", "maybe"];
  const full = { firstName: "Ada", age: 36, nickName: "ada", maybe: { kind: "some", value: 3 } };

  // Records lift to extensible null-prototype objects, in declaration order.
  for (const result of [roundtrip(full), seen]) {
    assertEq(Object.getPrototypeOf(result), null);
    assertEq(Object.isExtensible(result), true);
    assertDeepEq(Reflect.ownKeys(result), keys);
    assertEq(JSON.stringify(result), JSON.stringify(full));
  }

  // Missing fields are undefined, but null is a value.
  {
    const result = roundtrip({ age: undefined });
    assertDeepEq(Reflect.ownKeys(result), keys);
    assertEq(result.firstName, "undefined");
    assertEq(result.age, 0);
    assertEq(result.nickName, undefined);
    assertEq(result.maybe, undefined);
  }
  {
    const result = roundtrip({ ...full, firstName: null, age: null, nickName: null, maybe: null });
    assertEq(result.firstName, "null");
    assertEq(result.age, 0);
    assertEq(Object.hasOwn(result, "nickName"), true);
    assertEq(result.nickName, undefined);
    assertEq(result.maybe, undefined);
  }

  // Fields are found with Get, so inherited properties and Proxy get traps are
  // honoured. Other properties, including Symbol keys, are ignored.
  assertEq(JSON.stringify(roundtrip(Object.create(full))), JSON.stringify(full));
  assertEq(JSON.stringify(roundtrip(new Proxy({}, { get: (_, key) => full[key] }))),
           JSON.stringify(full));
  {
    const result = roundtrip({ ...full, extra: 1, [Symbol.iterator]: null, "first-name": "x" });
    assertDeepEq(Reflect.ownKeys(result), keys);
    assertEq(result.firstName, "Ada");
  }

  for (const value of [null, undefined, "firstName", 1, true, Symbol(), 1n]) {
    seen = "unchanged";
    assertThrowsInstanceOf(() => roundtrip(value), TypeError);
    assertEq(seen, "unchanged");
  }

  // Field conversion failures are found after `first-name` is allocated, so
  // each case uses a fresh instance.
  class MyError extends Error {}
  for (const [fields, ctor] of [
    [{ ...full, firstName: Symbol() }, TypeError],
    [{ ...full, age: 1n }, TypeError],
    [{ ...full, maybe: 1 }, TypeError],
    [{ ...full, get age() { throw new MyError(); } }, MyError],
  ]) {
    seen = "unchanged";
    assertThrowsInstanceOf(() => person(x => (seen = x))(fields), ctor);
    assertEq(seen, "unchanged");
  }

  assertEq(JSON.stringify(person(() => ({ firstName: 1, age: "2" }))(full)),
           JSON.stringify({ firstName: "1", age: 2 }));
  assertThrowsInstanceOf(() => person(() => ({ ...full, age: 1n }))(full), WebAssembly.RuntimeError);
}

// Records require an object, which primitives are not.
{
  const types = [["point", `(record (field "x" u32))`]];
  const roundtrip = valueEcho("$point", "i32", x => x, types);
  assertEq(roundtrip({ x: 1 }).x, 1);
  for (const value of [null, undefined, "x", 1, true, Symbol(), 1n]) {
    assertThrowsInstanceOf(() => roundtrip(value), TypeError);
  }
}
