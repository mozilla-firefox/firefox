;; Assembled with the JS shell:
;;   os.file.writeTypedArrayToFile("namespace-import-jsNs.wasm",
;;     wasmTextToBinary(os.file.readFile("namespace-import-jsNs.wat")))
(module
  (global (export "ns") (import "namespace-import-reexport.js" "jsNs") externref))
