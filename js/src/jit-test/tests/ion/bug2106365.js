var cases = 700;
var vars = 9;
var body = "var a = u[0], b = u[1];\n";
for (var v = 0; v < vars; v++) {
  body += "var v" + v + " = 0;\n";
}
body += "switch (x) {\n";
for (var i = 0; i < cases; i++) {
  body += "case " + i + ": ";
  for (var v = 0; v < vars; v++) {
    body += "v" + v + " = " + ((i >> v) & 1 ? "a" : "b") + "; ";
  }
  body += "break;\n";
}
body += "}\nreturn (v0 | 0)";
for (var v = 1; v < vars; v++) {
  body += " ^ (v" + v + " | 0)";
}
var f = Function("x", "u", body);
var u = new Uint32Array(2).fill(0xffffffff);
for (var j = 0; j < 1000; j++) {
  for (var i = 0; i <= cases; i++) {
    f(i, u);
  }
}
