// Sums whose high digits add up to all ones carry out only if the lower digits
// carry into them.
for (let digitBits of [32n, 64n]) {
  let max = (1n << digitBits) - 1n;
  for (let low = 1n; low <= 3n; low++) {
    let shift = digitBits * low;
    let lowMax = (1n << shift) - 1n;
    for (let high of [0n, 1n, 1n << (digitBits - 1n), max - 1n, max]) {
      for (let [a, b] of [[1n, 2n], [lowMax, 1n], [lowMax, lowMax], [0n, 0n]]) {
        let x = (high << shift) + a;
        let y = ((max - high) << shift) + b;
        let expected = (max << shift) + (a + b);
        for (let [p, q] of [[x, y], [y, x]]) {
          assertEq(p + q, expected);
          assertEq(-p + -q, -expected);
          assertEq(p - -q, expected);
          assertEq(-p - q, -expected);
          assertEq(expected - p, q);
        }
      }
      let x = (max << shift) + lowMax;
      for (let y of [1n, lowMax, lowMax - 1n]) {
        assertEq(x + y, (1n << (shift + digitBits)) + (y - 1n));
        assertEq(y + x, (1n << (shift + digitBits)) + (y - 1n));
      }
    }
  }
}
