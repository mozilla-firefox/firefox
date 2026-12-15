// |jit-test| error:Unhandled rejection

with (newGlobal()) {
  enableLastWarning();
  function f() {
    Promise.try();
    this.interruptTest(f, {expectExceptionOnFailure: false });
  }
  f();
}
