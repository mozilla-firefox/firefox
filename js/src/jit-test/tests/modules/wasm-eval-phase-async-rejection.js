// |jit-test| module; skip-if: !wasmIsSupported() || getBuildConfiguration("release_or_beta"); --enable-wasm-esm-integration; error: Error: Wasm dependency rejected

await import("wasm-async-rejection/imports-reject.wasm");
