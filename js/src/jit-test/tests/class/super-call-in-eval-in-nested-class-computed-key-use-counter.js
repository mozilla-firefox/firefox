function count() {
  return getUseCounterResults().SuperCallInEvalInNestedClassComputedKey;
}

function check(body, expected) {
  let code = `{ class B {} class O extends B { constructor() { ${body} } } new O(); }`;

  for (let opts of [{}, { forceFullParse: true }]) {
    let before = count();
    evaluate(code, opts);
    assertEq(count() - before, expected, `${JSON.stringify(opts)}: ${body}`);
  }
}

check(`class I { #m() {} [(eval("super()"), "k")]() {} }`, 1);
check(`class I { static #m() {} [(eval("super()"), "k")]() {} }`, 1);
check(`class I { #x; [(eval("super()"), "k")]() {} }`, 1);
check(`class I { [(eval("super()"), "k")] = 1; }`, 1);
check(`class I { #m() {} [(eval("(() => super())()"), "k")]() {} }`, 1);
check(`class I { #m() {} [((() => eval("super()"))(), "k")]() {} }`, 1);
check(`class I { #m() {} [((() => eval("(() => super())()"))(), "k")]() {} }`, 1);
check(`class I { #m() {} [(eval("eval('super()')"), "k")]() {} }`, 1);
check(`class I { [class { #m() {} [(eval("super()"), "k")]() {} }]() {} }`, 1);
check(`class I { #m() {} [(eval("let f = () => super(); f()"), "k")]() {} }`, 1);

// Only classes with a class body scope are seen on the eval's scope chain.
check(`class I { [(eval("super()"), "k")]() {} }`, 0);
check(`class I { x = 1; [(eval("super()"), "k")]() {} }`, 0);

check(`eval("super()");`, 0);
check(`(() => eval("super()"))();`, 0);
check(`eval("class I { [super()]() {} }");`, 0);
check(`class I extends (eval("super()"), B) {}`, 0);
check(`class I { #m() {} [(eval("class J extends B { constructor() { super(); } } 1"), super(), "k")]() {} }`, 0);
