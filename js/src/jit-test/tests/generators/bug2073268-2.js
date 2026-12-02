// |jit-test| --fast-warmup
function* f(a0, a1, a2, a3) {
  var esc = () => [a0, a1, a2, a3];
  var sum = 0;
  for (var i = 0; i < 4; i++) {
    sum += a3;
    if (i == 1) {
      let x = i;
      var esc2 = () => x;
      yield 1;
      break;
    }
  }
  return a3;
}
function run() {
  var gen = f(0, 0, 0, 7);
  gen.next();
  return gen.next().value;
}
for (var i = 0; i < 2000; i++) {
  assertEq(run(), 7);
}
