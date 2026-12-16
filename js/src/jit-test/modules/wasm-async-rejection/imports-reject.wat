;; Assembled with the JS shell:
;;   os.file.writeTypedArrayToFile("imports-reject.wasm",
;;     wasmTextToBinary(os.file.readFile("imports-reject.wat")))
(module
  (import "./reject.js" "f" (func))
  (global (export ".generator") (mut i32) (i32.const 0)))
