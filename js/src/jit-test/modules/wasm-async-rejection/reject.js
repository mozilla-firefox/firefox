export function f() {}

await Promise.reject(new Error("Wasm dependency rejected"));
