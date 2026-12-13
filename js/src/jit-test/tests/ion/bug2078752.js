// |jit-test| --fuzzing-safe

// Turn off concurrent marking GC zeal mode. This makes the test very slow due to
// constantly cancelling and restarting off-thread compilation.
if (gczeal() & (1 << 16)) {
  gczeal(0);
}

var body = "";
for (var i = 0; i < 900; i++) {
  body += "for (;;) { yield " + i + "; break; }\n";
}
var g = Function("return function* g() { try { yield 0; } catch (e) {\n" + body + "} }")();
for (var i = 0; i < 300000; i++) {
  for (var v of g()) {}
}
