// |jit-test| --fast-warmup; --no-threads
function f() {
  let j = 0, i = 0;
  do {
    const x = [...[]];
    j += 0x01010101;
    ++i;
  } while (i != 10);
  const b = BigInt(i);
  const r = b >= b;
  return r ? j : -1;
}
for (let k = 0; k < 500; k++) {
  assertEq(f(), 0x0a0a0a0a);
}
