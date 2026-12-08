// |jit-test| skip-if: !this.hasOwnProperty("oomAtAllocation") || !this.hasOwnProperty("resetOOMFailure")

var outer = newGlobal({newCompartment: true});
outer.eval(`
var g = newGlobal({newCompartment: true});
var dbg = new Debugger(g);

var savedEnv = null;

dbg.onEnterFrame = function(frame) {
    if (frame.callee && frame.callee.name === "f") {
        savedEnv = frame.environment;
    }
};

// This loop is an approximation of oomTest.
for (var allocPoint = 1; allocPoint < 500; allocPoint++) {
    // create new function each iteration
    g.eval(\`
        function f() {
            var x = 42;
            var y = {marker: 99};
            for (var i = 0; i < 50; i++) {
                x = i;
            }
            return x + y.marker;
        }
    \`);

    savedEnv = null;
    oomAtAllocation(allocPoint);
    var failed = false;
    try { g.f(); } catch(e) { failed = true; }
    resetOOMFailure();

    if (failed && savedEnv) {
        // Do variable access without crashing.
        try {
            savedEnv.getVariable("x");
            savedEnv.getVariable("y");
        } catch(e) {}
    }
}
`);
