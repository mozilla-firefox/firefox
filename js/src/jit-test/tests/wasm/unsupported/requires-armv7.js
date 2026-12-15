// |jit-test| skip-if: !getBuildConfiguration("arm"); --arm-hwcap=vfp

// Wasm should be unavailable in this configuration: floating point without
// armv7, and armv7 is required for the JIT backend.
assertEq(typeof WebAssembly, "undefined");
