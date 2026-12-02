var tagged = (valueAsRawBits("x") & ~0xffffffffn) | 0x41410000n;
function* resumeScope(a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12,
                      value) {
  var result = "";
  for (var i = 0; i < 8; i++) {
    result = value[1];
    if (i == 2) {
      let captured = new BigUint64Array(1);
      captured[0] = tagged;
      yield () => captured;
      return result;
    }
  }
}
function run(warm) {
  let generator = resumeScope(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, "abc");
  generator.next();
  if (!warm) {
    generator.next();
  }
}
for (let i = 0; i < 3000; i++) {
  run(i > 80);
}
for (let i = 0; i < 100; i++) {
  run(false);
}
