// |jit-test| --fast-warmup

// A field that reads a static of its own class is initialized in the
// constructor. Check that values, ordering and error behavior match the
// behavior with a separate initializer function.

const log = [];

function checkValues() {
  class Pub {
    static d = 1;
    y = Pub.d;
  }
  class Priv {
    static #d = 2;
    y = Priv.#d;
  }
  class Mixed {
    static d = 3;
    static #e = 4;
    #f = Mixed.#e;
    g = Mixed.d;
    h() {
      return this.#f;
    }
  }
  assertEq(new Pub().y, 1);
  assertEq(new Priv().y, 2);
  const m = new Mixed();
  assertEq(m.g, 3);
  assertEq(m.h(), 4);
}

function checkStaticChangesAreSeen() {
  class A {
    static x = 1;
    y = A.x;
  }
  assertEq(new A().y, 1);
  A.x = 5;
  assertEq(new A().y, 5);
}

function checkInnerBinding() {
  class D {
    static x = 1;
    y = D.x;
  }
  const Saved = D;
  D = null;
  assertEq(new Saved().y, 1);

  const E = class Inner {
    static x = 2;
    y = Inner.x;
  };
  assertEq(new E().y, 2);
}

function checkConstructorDeclaresName() {
  class ParamHides {
    static x = 1;
    y = ParamHides.x;
    constructor(ParamHides) {
      this.p = ParamHides;
    }
  }
  class VarHides {
    static x = 1;
    y = VarHides.x;
    constructor() {
      var VarHides = 0;
      this.v = VarHides;
    }
  }
  class LetHides {
    static x = 1;
    y = LetHides.x;
    constructor() {
      let LetHides = 0;
      this.v = LetHides;
    }
  }
  class DestructuredHides {
    static x = 1;
    y = DestructuredHides.x;
    constructor({ DestructuredHides }) {
      this.p = DestructuredHides;
    }
  }
  class RestHides {
    static x = 1;
    y = RestHides.x;
    constructor(...RestHides) {
      this.p = RestHides;
    }
  }
  class DefaultHides {
    static x = 1;
    y = DefaultHides.x;
    constructor(DefaultHides = 7) {
      this.p = DefaultHides;
    }
  }
  class FunctionHides {
    static x = 1;
    y = FunctionHides.x;
    constructor() {
      function FunctionHides() {}
      this.f = FunctionHides;
    }
  }
  class ConstHides {
    static x = 1;
    y = ConstHides.x;
    constructor() {
      const ConstHides = 0;
      this.v = ConstHides;
    }
  }
  class NoDeclaration {
    static x = 1;
    y = NoDeclaration.x;
    constructor(a) {
      this.a = a;
    }
  }
  class ClosedOverParameter {
    static x = 1;
    y = ClosedOverParameter.x;
    constructor(a) {
      this.f = () => a;
    }
  }
  class ParameterExpression {
    static x = 1;
    y = ParameterExpression.x;
    constructor(a = 5) {
      this.a = a;
    }
  }
  class ExtraVarScope {
    static x = 1;
    y = ExtraVarScope.x;
    constructor(a = 5) {
      var ExtraVarScope = 0;
      this.a = a;
      this.v = ExtraVarScope;
    }
  }
  class UsesArguments {
    static x = 1;
    y = UsesArguments.x;
    constructor(a) {
      this.n = arguments.length;
    }
  }
  class DirectEval {
    static x = 1;
    y = DirectEval.x;
    constructor() {
      this.e = eval("2");
    }
  }
  assertEq(new ParamHides(undefined).y, 1);
  assertEq(new ParamHides(7).p, 7);
  assertEq(new VarHides().y, 1);
  assertEq(new VarHides().v, 0);
  assertEq(new LetHides().y, 1);
  assertEq(new LetHides().v, 0);
  assertEq(new DestructuredHides({ DestructuredHides: 3 }).y, 1);
  assertEq(new DestructuredHides({ DestructuredHides: 3 }).p, 3);
  assertEq(new RestHides(4, 5).y, 1);
  assertEq(new RestHides(4, 5).p.join(), "4,5");
  assertEq(new DefaultHides().y, 1);
  assertEq(new DefaultHides().p, 7);
  assertEq(new FunctionHides().y, 1);
  assertEq(typeof new FunctionHides().f, "function");
  assertEq(new ConstHides().y, 1);
  assertEq(new ConstHides().v, 0);
  assertEq(new NoDeclaration(9).y, 1);
  assertEq(new NoDeclaration(9).a, 9);
  assertEq(new ClosedOverParameter(6).y, 1);
  assertEq(new ClosedOverParameter(6).f(), 6);
  assertEq(new ParameterExpression().y, 1);
  assertEq(new ParameterExpression().a, 5);
  assertEq(new ExtraVarScope().y, 1);
  assertEq(new ExtraVarScope().v, 0);
  assertEq(new UsesArguments(1, 2, 3).y, 1);
  assertEq(new UsesArguments(1, 2, 3).n, 3);
  assertEq(new DirectEval().y, 1);
  assertEq(new DirectEval().e, 2);
}

function checkGetterOrder() {
  class G {
    static get g() {
      log.push("getter");
      return 7;
    }
    a = 1;
    b = G.g;
    c = (log.push("c"), 3);
  }
  log.length = 0;
  const o = new G();
  assertEq(JSON.stringify(Object.keys(o)), '["a","b","c"]');
  assertEq(o.b, 7);
  assertEq(log.join(), "getter,c");
}

function checkThrowingGetter() {
  class T {
    static get t() {
      throw new Error("boom");
    }
    a = 0;
    y = T.t;
    z = 2;
  }
  let caught;
  try {
    new T();
  } catch (e) {
    caught = e;
  }
  assertEq(caught.message, "boom");
}

function checkSubclassReadsOwnClass() {
  class Base {
    static x = 1;
    y = Base.x;
  }
  class Sub extends Base {
    static x = 2;
  }
  assertEq(new Sub().y, 1);
}

function checkConstructingDuringStaticInit() {
  const seen = [];
  class Early {
    static e = (() => {
      try {
        seen.push(new Early().y);
      } catch (err) {
        seen.push(err.constructor.name);
      }
    })();
    static #d = 1;
    y = Early.#d;
  }
  assertEq(seen.join(), "TypeError");

  let value;
  class InBlock {
    static {
      value = new InBlock().y;
    }
    static later = 5;
    y = InBlock.later;
  }
  assertEq(value, undefined);
}

function checkNameNotYetInitialized() {
  let threw = false;
  try {
    class T3 {
      [new T3()] = 1;
    }
  } catch (e) {
    threw = e instanceof ReferenceError;
  }
  assertEq(threw, true);
}

for (let i = 0; i < 50; i++) {
  checkValues();
  checkStaticChangesAreSeen();
  checkInnerBinding();
  checkConstructorDeclaresName();
  checkGetterOrder();
  checkThrowingGetter();
  checkSubclassReadsOwnClass();
  checkConstructingDuringStaticInit();
  checkNameNotYetInitialized();
}
