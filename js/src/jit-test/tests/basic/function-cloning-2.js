// |jit-test| skip-if: !hasFunction.oomAtAllocation

var a = [];
oomAtAllocation(1);
try {
    a.forEach();
} catch (e) {
}
resetOOMFailure();
a.forEach(()=>1);

