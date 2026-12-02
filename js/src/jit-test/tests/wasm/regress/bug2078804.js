// |jit-test| test-also=--spectre-mitigations=on

function instantiate(body, result) {
  return wasmEvalText(`(module
    (table $a 1 1000 externref)
    (table $b 100 100 externref)
    (func (export "f") ${result}
      (local $x i32)
      (local.set $x (table.size $a))
      (drop (table.grow $a (ref.null extern) (i32.const 200)))
      ${body})
    (func (export "set") (param externref) (param i32)
      (table.set $b (local.get 1) (local.get 0))))`).exports;
}

const dropped = instantiate(`(drop (table.get $b (local.get $x)))`, ``);
dropped.f();

const used = instantiate(`(table.get $b (local.get $x))`, `(result externref)`);
used.set("one", 1);
assertEq(used.f(), "one");
