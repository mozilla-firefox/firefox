// |jit-test| --fast-warmup

function f1(a, b, c, d, e) {
  if (!(a && (++b, !!!c) || !!!(d-- || !e)) && (c, a || !!b)) {
    return 1;
  }
  return 0;
}

function f2(a, b, c, d, e) {
  return ((a++, b) || !(c && d), !(e || a) && --b || (c, !d)) ? 1 : 0;
}

function f3(a, b, c, d, e) {
  if (((a || b) && !(c || (++d, !e))) ||
      !(!(a && !c) || (b, e && !d)) && (e, !(b || c) || a && d)) {
    return 1;
  }
  return 0;
}

function f4(a, b, c, d, e) {
  var p, q;
  if ((p = a && b++, q = !c-- || d, !(p || q)) || (p = !p, q && p, e) && !(a, !b)) {
    return 1;
  }
  return 0;
}

function f5(a, b, c, d, e) {
  if (!a++ && (b || c) && !d) {
    return 1;
  } else if ((a, !b) || !(c || !e)) {
    return 2;
  } else if (!(d && e) && (a-- || (b, c))) {
    return 3;
  }
  return 0;
}

function f6(a, b, c, d, e) {
  return (!!!!!a || b && !!c || (d, !!!--e) && a || !(b || !!!!c || d) && e) ? 1 : 0;
}

function f7(a, b, c, d, e) {
  if (!(!(!!!(a || !b) && !(c && !!!++d)) || !!(e, !(!a, !!b)))) {
    return 1;
  }
  return 0;
}

function f8(a, b, c, d, e) {
  return ((a += b) && !(c -= d) || !(d *= e) && (b, !e)) ? 1 : 0;
}

function f9(a, b, c, d, e) {
  var n = 0;
  while (n < 5 && (!(n & 1) ? !(b-- && n) || (a, c) : (d, e && !(n > 2 || a)))) {
    n++;
  }
  return n;
}

function f10(a, b, c, d, e) {
  var n = 0, x = a;
  do {
    n++;
  } while (n < 6 && (x = !!!x, !!!(x || b) || (c && (d++, !!--e)) || (n === 2, !!x && d)));
  return n;
}

function f11(a, b, c, d, e) {
  var n = 0;
  for (var i = 0; !(i >= 4 || ((a && !b++, c--) && i > 1)) && (d || !e || i < 2); i++) {
    n += i;
  }
  return n;
}

function f12(a, b, c, d, e) {
  var n = 0;
  for (var i = 0; i < 3; i++) {
    if ((i, !!a--) && !!!(b || i === 1) || (c, !(!!d && i)) && (e || !!!!!i)) {
      n += 1 << i;
    }
  }
  return n;
}

function f13(a, b, c, d, e) {
  if (!(a, !(b, !(c, !(d++, ++e)))) && !(c, !(b, !!a)) ||
      !(!(e, !(d, b)), !(a, c)) && !(b, (d, b))) {
    return 1;
  }
  return 0;
}

function f14(a, b, c, d, e) {
  return (!!(!a++, (!!b, !!!(c, e - a))) || !(!(a, b), !!(c, !d)) && !!!(e, (a, !(b, c)))) ? 1 : 0;
}

function f15(a, b, c, d, e) {
  var n = 0;
  while (!!(n++, !(!(a, n < 2) && !!(b--, !(c, n > 3 + b))), !(d, e) || n < 3) && n < 5) {}
  return n;
}

function f16(a, b, c, d, e) {
  if ((!(a, b), !!!(c, !(d || (e, !a)))) && !(!!(b, c) && !(!!!(d, a), e)) &&
      !!!!(!(a, (b, (c, (d, !++e)))))) {
    return 1;
  }
  return 0;
}

function f17(a, b, c, d, e) {
  if (!(a++ || ++a) && (b--, !--b) || !!(c++, --c, c) && !(d += e, d) &&
      !(e--, !(e++, !(--e, ++e)))) {
    return 1;
  }
  return 0;
}

var tests = [
  [f1, "00100111001001110000000000100111"],
  [f2, "11111111000001001111111100000000"],
  [f3, "01010000010100000111000001110000"],
  [f4, "00001110000000000111111101100111"],
  [f5, "22131213223322332212121322222200"],
  [f6, "11101011101010111110101110101111"],
  [f7, "00100010001000100010001000100010"],
  [f8, "11111111111111110111000000000000"],
  [f9, "11111111111111112121313121313131"],
  [f10, "12116666662166661211662166216666"],
  [f11, "11111131111131131111111111111131"],
  [f12, "55115111551155117777777755115111"],
  [f13, "01011101010111010101110101001101"],
  [f14, "01000001000011110000100000101111"],
  [f15, "55555555555555553333333333333333"],
  [f16, "10100000111100001000101001101101"],
  [f17, "00001111000000000000000000000000"],
];

function test() {
  // Bit i of the mask determines whether argument i is non-zero. Use -1 so
  // that increments can produce zero.
  var nonZero = [1, -1, 2];
  var inputs = [];
  for (var mask = 0; mask < 32; mask++) {
    var args = [];
    for (var i = 0; i < 5; i++) {
      args.push((mask & (1 << i)) ? nonZero[(mask + i) % nonZero.length] : 0);
    }
    inputs.push(args);
  }

  for (var [f, expected] of tests) {
    for (var i = 0; i < 40; i++) {
      assertEq(inputs.map(args => f(...args)).join(""), expected);
    }
  }
}
test();
