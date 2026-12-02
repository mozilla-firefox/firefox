// |jit-test| skip-if: !('oomAtAllocation' in this)

var bindFn = Function.prototype.bind;
var iter = 0;

function dance(k1, k2) {
  iter++;
  var P = {};
  P["u" + iter] = 1;
  function t() {}
  Object.setPrototypeOf(t, P);

  oomAtAllocation(k1);
  try { bindFn.call(t, null); } catch (e) {}
  try { resetOOMFailure(); } catch (e) {}

  oomAtAllocation(k2);
  try { bindFn.call(t, null); } catch (e) {}
  try { resetOOMFailure(); } catch (e) {}

  P["x" + iter] = 1;
  try { bindFn.call(t, null); } catch (e) {}
  delete P["x" + iter];
  bindFn.call(t, null);
}

for (var k1 = 1; k1 <= 14; k1++) {
  for (var k2 = 1; k2 <= 14; k2++) {
    dance(k1, k2);
  }
}
