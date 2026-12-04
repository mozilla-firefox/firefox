function counts() {
  let r = getUseCounterResults();
  return [r.SuperCallInNestedClassHeritage, r.SuperCallInNestedClassComputedKey];
}

function check(body, heritage, classBody) {
  let code = `{ class B {} class O extends B { constructor() { ${body} } } }`;

  for (let [mode, opts] of [["lazy", {}], ["full", { forceFullParse: true }]]) {
    let [h0, b0] = counts();
    evaluate(code, opts);
    let [h1, b1] = counts();
    assertEq(h1 - h0, heritage, `${mode} heritage: ${body}`);
    assertEq(b1 - b0, classBody, `${mode} body: ${body}`);
  }

  let entry = cacheEntry(code);
  let [h0, b0] = counts();
  evaluate(entry, { saveBytecodeWithDelazifications: true });
  evaluate(entry, { loadBytecode: true });
  let [h1, b1] = counts();
  assertEq(h1 - h0, heritage * 2, `xdr heritage: ${body}`);
  assertEq(b1 - b0, classBody * 2, `xdr body: ${body}`);
}

check(`class I extends (super(), B) {}`, 1, 0);
check(`(class extends (super(), B) {});`, 1, 0);
check(`class I extends (() => (super(), B))() {}`, 1, 0);
check(`let f; class I extends (f = () => super(), B) {}`, 1, 0);
check(`let f; class I extends (f = () => super(), B) { #m() {} }`, 1, 0);
check(`class I extends (class { [(super(), "k")]() {} }) {}`, 1, 1);
check(`class I { [class extends (super(), B) {}]() {} }`, 1, 1);
check(`if (false) { class I extends (super(), B) {} } super();`, 1, 0);

check(`super();`, 0, 0);
check(`class I extends B { constructor() { super(); } } super();`, 0, 0);
check(`class I extends B {} super();`, 0, 0);
