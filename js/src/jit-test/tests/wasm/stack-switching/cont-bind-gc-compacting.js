// |jit-test| slow; skip-if: !wasmStackSwitchingEnabled(); --gc-zeal=14,1

// A ref bound by cont.bind must stay valid when a compacting GC moves it.
// --gc-zeal=14,1 runs a compacting GC on every allocation.

let {run} = wasmEvalText(`(module
  (type $ft  (func (param externref) (result externref)))
  (type $ct  (cont $ft))
  (type $ft0 (func (result externref)))   ;; after binding the externref
  (type $ct0 (cont $ft0))
  (func $f (param externref) (result externref) (local.get 0))
  (elem declare func $f)
  (func (export "run") (param $o externref) (result externref)
    (local $k (ref null $ct0))
    local.get $o
    ref.func $f
    cont.new $ct
    cont.bind $ct $ct0
    local.set $k
    (resume $ct0 (local.get $k))))`).exports;

for (let n = 0; n < 20; n++) {
  let obj = { id: n };
  // Tenure obj so that a compacting GC can move it.
  gc();
  assertEq(run(obj), obj);
}
