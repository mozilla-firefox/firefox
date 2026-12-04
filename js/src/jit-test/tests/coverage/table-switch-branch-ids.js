// |jit-test| --code-coverage

// Each branch in the lcov output must have its own branch ID, including a
// branch that follows a table switch on the same line.
const g = newGlobal();
g.eval(`
function f(x) { switch (x) { case 0: x++; break; case 1: x--; break; } if (x) { x = 2; } return x; }
f(0);
f(1);
f(2);
`);

// Each line has the form BRDA:<line>,<branch id>,<arm>,<hits>.
const branches = getLcovInfo(g).split("\n").filter(
  line => line.startsWith("BRDA:"));
const branchKeys = branches.map(line => line.slice(0, line.lastIndexOf(",")));

// Two table entries and the default, then both arms of the if.
assertEq(branchKeys.length, 5);
assertEq(new Set(branchKeys).size, branchKeys.length);
