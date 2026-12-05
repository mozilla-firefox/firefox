// |jit-test| --fast-warmup

// &&, ||, ! and the comma operator in conditions are compiled as branches.
// Check the result and evaluation order against value context.

var exprs = [
  "!t(0)",
  "!!t(0)",
  "!!!!!t(0)",
  "t(0) && t(1)",
  "t(0) || t(1)",
  "t(0) && t(1) && t(2)",
  "t(0) || t(1) || t(2)",
  "t(0) && t(1) || t(2)",
  "t(0) || t(1) && t(2)",
  "t(0) && (t(1) || t(2))",
  "t(0) || (t(1) && t(2))",
  "!(t(0) && t(1))",
  "!(t(0) || t(1))",
  "!t(0) && !t(1)",
  "!t(0) || !t(1)",
  "!!t(0) && !!!t(1)",
  "!(t(0) && !t(1)) || !t(2)",
  "(t(0) || t(1)) && (t(2) || t(0))",
  "(t(0) ?? t(1)) || t(2)",
  "!((t(0) && t(1)) || !t(2))",
  "!(!(!t(0) || t(1)) && !t(2))",
  "((t(0) || t(1)) && t(2)) || (t(0) && !t(1))",
  "t(0) && (t(1) || (t(2) && (t(0) || !t(1))))",
  "t(0), t(1)",
  "t(0), t(1) && t(2)",
  "t(0), t(1) || t(2)",
  "(t(0), t(1)) && t(2)",
  "t(0) || (t(1), t(2))",
  "!(t(0), !t(1) && t(2))",
  "t(0), (t(1), t(2) || t(0))",
  "t(0) && t(1), t(2)",
  "(t(0) || t(1), t(2)) && t(0)",
  "t(0) || !(t(1), t(2) && (t(0), !t(1) || t(2)))",
  "t(0), t(1), t(2), t(0), t(1) || t(2)",
  "t(0), t(1), !(t(2) || t(0))",
  "p = t(0), q = t(1), r = t(2), p && q && r",
  "p = t(0), q = !t(1), r = t(2), p || q && !r",
  "!(p = t(0), q = t(1), !p || q) && (r = t(2), r)",
];

// Falsy and truthy values of different types.
var values = [0, "x", null, {}];

// Each entry is the values returned by t(0), t(1) and t(2).
var inputs = [];
for (var x of values) {
  for (var y of values) {
    for (var z of values) {
      inputs.push([x, y, z]);
    }
  }
}

// Return the value of leaf |i| and log it, to check which leaves are evaluated
// and in which order.
var vals, log;
function t(i) {
  log.push(i);
  return vals[i];
}

function check(expr) {
  var ref = Function("t", `var v = (${expr}); return Boolean(v)|0;`);
  var fs = [
    `if (${expr}) return 1; return 0;`,
    `return (${expr}) ? 1 : 0;`,
    `var n = 0; while (${expr}) { n++; break; } return n;`,
    `var n = 0; for (; ${expr}; ) { n++; break; } return n;`,
    `var n = 0; do { if (n++) break; } while (${expr}); return n - 1;`,
  ].map(body => Function("t", body));

  // Test all inputs twice to help test IC/JIT behavior.
  for (var i = 0; i < 2; i++) {
    for (vals of inputs) {
      log = [];
      var expected = ref(t);
      var expectedLog = log.join();
      for (var f of fs) {
        log = [];
        assertEq(f(t), expected);
        assertEq(log.join(), expectedLog);
      }
    }
  }
}
for (var expr of exprs) {
  check(expr);
}

// A short-circuited operand must not skip the TDZ check for |x| after it.
var tdzTests = [
  "if (a || x) {} x;",
  "if (!(a && x)) {} x;",
  "while (!a && x) {} x;",
  "do {} while (!(a || x)); x;",
  "for (; a && x; ) {} x;",
  "(a || x) ? 1 : 2; x;",
  "if ((a || x, x)) {}",
  "if ((0, a || x)) {} x;",
  "if (!(a || x, x)) {}",
];
for (var body of tdzTests) {
  var f = Function("a", `
    try {
      ${body}
    } catch (e) {
      return e instanceof ReferenceError;
    }
    let x = 1;
  `);
  for (var i = 0; i < 50; i++) {
    assertEq(f(true), true);
    assertEq(f(false), true);
  }
}
