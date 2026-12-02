// |jit-test| --ion-offthread-compile=off; --ion-limit-script-size=off

var ctors = [];
for (var k = 0; k < 8; k++) {
  var F = Function("return function F" + k + "() { this.v = " + k + "; }")();
  F.prototype;
  ctors.push(F);
}

var holder = {p: 1.5};

var holes = "";
for (var i = 0; i < 240; i++) {
  holes += "    if (d0) { if (d1) return 1; }\n";
}

var g = Function("ctors",
  "return function g(x, a, c, d0, d1) {\n" +
  "  var t = a;\n" +
  "  var sum = 0;\n" +
  "  t.q;\n" +
  "  a = x.p;\n" +
  "  var o = new t();\n" +
  "  if (c) {\n" +
  "    a = 0.5;\n" +
  holes +
  "    sum = c.zz;\n" +
  "    for (var i = 0; i < 20000; i++) {\n" +
  "      if (i > 20 && i < 120) g(x, ctors[i & 7], 0);\n" +
  "      sum = ((i & 255) + a) | 0;\n" +
  "    }\n" +
  "  }\n" +
  "  return o;\n" +
  "}")(ctors);

g(holder, ctors[0], {zz: 1});
var r = g(holder, ctors[1], 0);
assertEq(r instanceof ctors[1], true);
assertEq(r.v, 1);
