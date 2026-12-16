// Debugger.Frame.prototype.eval currently doesn't support super() calls, also
// not in a derived class constructor or nested in an arrow function or eval.

var g = newGlobal({newCompartment: true});
var dbg = new Debugger(g);

var sources = [
  "super()",
  "eval('super()')",
  "eval(\"eval('super()')\")",
  "(() => super())()",
  "(() => eval('super()'))()",
  "class Inner { #m() {} [super()]() {} }",
];

var numFrames = 0;
dbg.onDebuggerStatement = frame => {
  numFrames++;
  for (let source of sources) {
    let completion = frame.eval(source);
    assertEq("throw" in completion, true, source);
    assertEq(completion.throw.class, "SyntaxError", source);
  }
};

g.evaluate(`
  class Base {}
  class Outer extends Base {
    #outerMethod() {}
    constructor() {
      debugger;
      (() => { debugger; })();
      class Inner {
        #innerMethod() {}
        [(() => { debugger; return "key"; })()]() {}
      }
      super();
      debugger;
    }
    static hasOuter(o) { return #outerMethod in o; }
  }
  class OuterBase {
    #outerMethod() {}
    constructor() {
      debugger;
    }
    static hasOuter(o) { return #outerMethod in o; }
  }
`);

assertEq(g.eval("Outer.hasOuter(new Outer())"), true);
assertEq(numFrames, 4);
assertEq(g.eval("OuterBase.hasOuter(new OuterBase())"), true);
assertEq(numFrames, 5);
