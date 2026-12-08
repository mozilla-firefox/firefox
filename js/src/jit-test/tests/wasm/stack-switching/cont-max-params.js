// |jit-test| skip-if: !wasmStackSwitchingEnabled() || !wasmSimdEnabled(); --setpref=wasm_cont_stack_size=0

// A continuation of a function with the maximum number of v128 params on the
// smallest continuation stack.

const N = 1000;
const params = Array(N).fill("v128").join(" ");
const args = Array.from({ length: N }, (_, i) => `(i32x4.splat (i32.const ${i}))`).join("\n");
const bound = Array.from({ length: N / 2 }, (_, i) => `(i32x4.splat (i32.const ${i}))`).join("\n");
const unbound = Array.from({ length: N / 2 }, (_, i) => `(i32x4.splat (i32.const ${i + N / 2}))`).join("\n");

const { run, runBound } = wasmEvalText(`(module
  (type $ft (func (param ${params}) (result i32)))
  (type $ct (cont $ft))
  (type $ftHalf (func (param ${Array(N / 2).fill("v128").join(" ")}) (result i32)))
  (type $ctHalf (cont $ftHalf))
  (func $f (type $ft)
    (i32.add
      (i32x4.extract_lane 0 (local.get 1))
      (i32.mul (i32x4.extract_lane 3 (local.get ${N - 1})) (i32.const 1000))))
  (elem declare func $f)
  (func (export "run") (result i32)
    ${args}
    (resume $ct (cont.new $ct (ref.func $f))))
  (func (export "runBound") (result i32)
    ${unbound}
    ${bound}
    (cont.bind $ct $ctHalf (cont.new $ct (ref.func $f)))
    (resume $ctHalf))
)`).exports;

assertEq(run(), 1 + (N - 1) * 1000);
assertEq(runBound(), 1 + (N - 1) * 1000);

// The maximum number of v128 params and results.
{
  const v128s = Array(N).fill("v128").join(" ");
  const { run } = wasmEvalText(`(module
    (type $ft (func (param ${v128s}) (result ${v128s})))
    (type $ct (cont $ft))
    (func $f (type $ft)
      ${Array.from({ length: N }, (_, i) => `(local.get ${N - 1 - i})`).join("\n")})
    (elem declare func $f)
    (func (export "run") (result i32)
      ${args}
      (resume $ct (cont.new $ct (ref.func $f)))
      ${"drop ".repeat(N - 1)}
      (i32x4.extract_lane 0))
  )`).exports;
  assertEq(run(), N - 1);
}
