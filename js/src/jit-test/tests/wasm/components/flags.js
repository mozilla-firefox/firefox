// |jit-test| skip-if: !wasmComponentsEnabled()

// Flags in component adapters.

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

// Flags lift to null-prototype objects with a Boolean for every label. Labels
// are read with Get, in declaration order, and converted with ToBoolean.
{
  const eight = ["read", "write", "exec", "isDir", "isFile", "hidden", "readOnly", "html"];
  const types = [["eight", `(flags "read" "write" "exec" "is-dir" "is-file" "hidden" "read-only" "HTML")`]];
  const flagsEcho = echo => valueEcho("$eight", "i32", echo, types);
  const only = set => Object.fromEntries(eight.map(l => [l, set.includes(l)]));
  let seen;
  const roundtrip = flagsEcho(x => (seen = x));

  const result = roundtrip({ read: true, isDir: true });
  for (const value of [result, seen]) {
    assertEq(Object.getPrototypeOf(value), null);
    assertDeepEq(Reflect.ownKeys(value), eight);
    assertLifted(value, only(["read", "isDir"]));
  }
  assertLifted(roundtrip({ read: "yes", write: 0, exec: "", isDir: [], isFile: null, hidden: {},
                           readOnly: NaN, html: 1n }),
               only(["read", "isDir", "hidden", "html"]));
  assertLifted(roundtrip({ read: true, extra: true, Read: true, "is-dir": true, HTML: true }),
               only(["read"]));
  assertLifted(roundtrip(Object.create({ hidden: true })), only(["hidden"]));

  const log = [];
  roundtrip(new Proxy({}, { get(t, key) { log.push(key); } }));
  assertDeepEq(log, eight);

  for (const value of [null, undefined, "read", 1, true, Symbol()]) {
    seen = "unchanged";
    assertThrowsInstanceOf(() => roundtrip(value), TypeError);
    assertEq(seen, "unchanged");
  }

  assertLifted(flagsEcho(() => ({ exec: 1 }))({}), only(["exec"]));
  assertThrowsInstanceOf(() => flagsEcho(() => null)({}), WebAssembly.RuntimeError);
}
for (const count of [1, 16, 32]) {
  const labels = Array.from({ length: count }, (_, i) => `b${i}`);
  const roundtrip = valueEcho("$f", "i32", x => x,
                              [["f", `(flags ${labels.map(l => `"${l}"`).join(" ")})`]]);
  const all = value => Object.fromEntries(labels.map(l => [l, value]));
  const alternating = Object.fromEntries(labels.map((l, i) => [l, i % 2 === 0]));
  assertDeepEq(Reflect.ownKeys(roundtrip({})), labels);
  assertLifted(roundtrip({}), all(false));
  assertLifted(roundtrip(all(true)), all(true));
  assertLifted(roundtrip(alternating), alternating);
  assertLifted(roundtrip({ [labels.at(-1)]: true }), { ...all(false), [labels.at(-1)]: true });
}
