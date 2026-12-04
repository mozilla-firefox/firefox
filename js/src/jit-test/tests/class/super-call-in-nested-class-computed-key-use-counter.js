function count() {
  return getUseCounterResults().SuperCallInNestedClassComputedKey;
}

function check(body, expected) {
  let code = `{ class B {} class O extends B { constructor() { ${body} } } }`;

  let before = count();
  evaluate(code);
  assertEq(count() - before, expected, "lazy: " + body);

  before = count();
  evaluate(code, { forceFullParse: true });
  assertEq(count() - before, expected, "full: " + body);

  let entry = cacheEntry(code);
  before = count();
  evaluate(entry, { saveBytecodeWithDelazifications: true });
  evaluate(entry, { loadBytecode: true });
  assertEq(count() - before, expected * 2, "xdr: " + body);
}

check(`class I { [(super(), "k")]() {} }`, 1);
check(`class I { static [(super(), "k")]() {} }`, 1);
check(`class I { [(super(), "k")] = 1; }`, 1);
check(`class I { get [(super(), "k")]() {} }`, 1);
check(`(class { [(super(), "k")]() {} });`, 1);
check(`class I { #m() {} [(super(), this.#m, "k")]() {} }`, 1);
check(`class I { [(() => super())()]() {} }`, 1);
check(`let f; class I { [(f = () => super(), "k")]() {} }`, 1);
check(`let f; class I { [(f = () => () => super(), "k")]() {} }`, 1);
check(`let f; class I { #m() {} [(f = () => super(), "k")]() {} }`, 1);
check(`let f; class I { x = 1; [(f = () => super(), "k")]() {} }`, 1);
check(`class I { [class { [(super(), "k")]() {} }]() {} }`, 1);
check(`if (false) { class I { [(super(), "k")]() {} } } super();`, 1);

check(`super();`, 0);
check(`(() => super())();`, 0);
check(`class I { [() => 1]() {} } super();`, 0);
check(`class I extends B { constructor() { super(); } } super();`, 0);
check(`class I { m() { return () => 1; } } super();`, 0);
check(`class I extends (super(), B) {}`, 0);
