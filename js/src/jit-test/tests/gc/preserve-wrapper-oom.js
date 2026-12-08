// |jit-test| skip-if: !('oomTest' in this)

function f() {
  gc(this, "shrinking");
  for (var i = 0; i < 20; i++) {
    var obj = new FakeDOMObject();
    obj.foo = i;
    assertEq(obj.foo, i);
  }
}
oomTest(f);
