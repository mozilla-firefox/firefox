// |jit-test| --no-threads; --fast-warmup; --enable-stub-frame-pointers; skip-if: !wasmIsSupported()

const bytes = new Uint8Array([0,97,115,109,1,0,0,0,1,6,1,96,1,127,1,127,3,2,1,0,7,5,1,1,102,0,0,10,6,1,4,0,32,0,11]);
const f = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports.f;
const fs = Array.from({length:16}, (_,i) => new Function('x', `return x; ${i};`));
function call(f, x) { return f(x); }
for (let i = 0; i < 2000; i++) call(fs[i % fs.length], i);
call(f, 42);
