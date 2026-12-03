// |jit-test| --fast-warmup

// Tests for instanceof where the right-hand side is a cross-compartment
// wrapper.

load(libdir + "asserts.js");

function newG() {
  let g = newGlobal({newCompartment: true});
  g.eval("var A = class {}; var B = class extends A {}; var C = class {};");
  return g;
}

function checkBasic(g) {
  let a = new g.A, b = new g.B, c = new g.C;
  for (let i = 0; i < 20; i++) {
    assertEq(a instanceof g.A, true);
    assertEq(b instanceof g.A, true);
    assertEq(b instanceof g.B, true);
    assertEq(a instanceof g.B, false);
    assertEq(c instanceof g.A, false);
    assertEq({} instanceof g.A, false);
    assertEq(1 instanceof g.A, false);
    assertEq(undefined instanceof g.A, false);
    assertEq(new (class {}) instanceof g.A, false);
    assertEq(Object.create(g.A.prototype) instanceof g.A, true);
  }
}

// Basic cases.
{
  let g = newG();
  checkBasic(g);
}

// Run enough iterations from a single site to reach the JIT tiers.
function hot(a, A, expected) {
  for (let i = 0; i < 2000; i++) {
    assertEq(a instanceof A, expected);
  }
}

// Changes that happen after the check has been seen to take the fast path are
// observed.
{
  let g = newG();
  let a = new g.A;
  hot(a, g.A, true);
  g.eval("Object.defineProperty(A, Symbol.hasInstance, {value: v => false})");
  hot(a, g.A, false);
}
{
  let g = newG();
  let log = [];
  g.log = log;
  let a = new g.A;
  hot(a, g.A, true);
  assertEq(log.length, 0);
  g.eval(`
    Object.setPrototypeOf(A, new Proxy(Function.prototype, {
      get(t, k, r) { log.push(k); return Reflect.get(t, k, r); }
    }));
  `);
  hot(a, g.A, true);
  assertEq(log.length >= 2000, true);
}
{
  // Defining @@hasInstance on an unrelated object doesn't affect the target.
  let g = newG();
  let a = new g.A;
  hot(a, g.A, true);
  g.eval("var unrelated = {[Symbol.hasInstance]: 1}");
  hot(a, g.A, true);
}

// Targets with other interesting symbol properties take the generic path and
// still give correct answers, before and after @@hasInstance is defined.
{
  let g = newG();
  g.eval(`
    var T = class { static get [Symbol.toStringTag]() { return "T"; } };
    var U = class { static [Symbol.toPrimitive]() { return 1; } };
  `);
  let t = new g.T, u = new g.U;
  hot(t, g.T, true);
  hot(u, g.U, true);
  hot(t, g.U, false);
  g.eval("Object.defineProperty(T, Symbol.hasInstance, {value: v => false})");
  hot(t, g.T, false);
  hot(u, g.U, true);
}

// The own @@hasInstance of a different function in the same realm does not
// affect targets without one, and a function defined later is honored.
{
  let g = newG();
  g.eval("var X = class {}; var Y = class {};");
  let x = new g.X, y = new g.Y;
  hot(x, g.X, true);
  g.eval("Object.defineProperty(Y, Symbol.hasInstance, {value: v => true})");
  hot(x, g.X, true);
  hot(x, g.Y, true);
  hot(y, g.Y, true);
  hot(x, g.X, true);
}

// Script in the prototype chain of the left-hand side runs exactly once.
{
  let g = newG();
  let calls = 0;
  let p = new Proxy({}, {
    getPrototypeOf() {
      calls++;
      return calls == 1 ? g.A.prototype : null;
    }
  });
  assertEq(p instanceof g.A, true);
  assertEq(calls, 1);
}

// Objects from the same compartment as the target.
{
  let g = newG();
  let h = g.eval("({a: new A, b: new B, c: new C})");
  assertEq(h.a instanceof g.A, true);
  assertEq(h.b instanceof g.A, true);
  assertEq(h.c instanceof g.A, false);
}

// Bound wrapper to function and CCW to bound function.
{
  let g = newG();
  let bound = g.A.bind();
  assertEq(new g.A instanceof bound, true);
  assertEq({} instanceof bound, false);
  let gb = g.eval("A.bind()");
  assertEq(new g.A instanceof gb, true);
  assertEq({} instanceof gb, false);
}

// Non-function targets.
{
  let g = newG();
  let o = g.eval("({})");
  assertThrowsInstanceOf(() => ({}) instanceof o, TypeError);
  let o2 = g.eval("({[Symbol.hasInstance](v) { return v === 1; }})");
  assertEq(1 instanceof o2, true);
  assertEq(2 instanceof o2, false);
}

// An own @@hasInstance on the target is honored.
{
  let g = newG();
  g.eval("var D = class { static [Symbol.hasInstance](v) { return v === 42; } }");
  assertEq(42 instanceof g.D, true);
  assertEq({} instanceof g.D, false);
  checkBasic(g);
}

// @@hasInstance defined on an intermediate prototype is honored.
{
  let g = newG();
  g.eval(`
    var P = Object.create(Function.prototype, {
      [Symbol.hasInstance]: {value(v) { return v === 'p'; }}
    });
    var E = class {};
    Object.setPrototypeOf(E, P);
  `);
  assertEq('p' instanceof g.E, true);
  assertEq(new g.E instanceof g.E, false);
}

// Defining @@hasInstance in one realm doesn't affect another realm.
{
  let g1 = newG(), g2 = newG();
  g1.eval("Object.defineProperty(A, Symbol.hasInstance, {value: v => true})");
  assertEq({} instanceof g1.A, true);
  assertEq({} instanceof g2.A, false);
  assertEq(new g2.A instanceof g2.A, true);
}

// A scripted proxy as the prototype of the target must have its traps run.
{
  let g = newG();
  let log = [];
  g.log = log;
  g.eval(`
    var F = class {};
    Object.setPrototypeOf(F, new Proxy(Function.prototype, {
      get(t, k, r) { log.push(typeof k === 'symbol' ? k.description : k); return Reflect.get(t, k, r); }
    }));
  `);
  assertEq(new g.F instanceof g.F, true);
  assertEq(log.includes("Symbol.hasInstance"), true);
}

// A prototype from another realm.
{
  let g = newG(), other = newG();
  other.eval("var Q = Object.create(Function.prototype, {[Symbol.hasInstance]: {value: v => 'yes'}})");
  g.other = other;
  g.eval("var G2 = class {}; Object.setPrototypeOf(G2, other.Q);");
  assertEq(1 instanceof g.G2, true);
}

// The function's .prototype changing is observed.
{
  let g = newG();
  g.eval("var H = function() {}");
  let h = new g.H;
  assertEq(h instanceof g.H, true);
  g.H.prototype = {};
  assertEq(h instanceof g.H, false);
  g.H.prototype = 1;
  assertThrowsInstanceOf(() => h instanceof g.H, g.TypeError);
}

// Security wrappers use the generic path and still give correct results.
{
  let g = newGlobal({newCompartment: true, securityWrappers: true});
  g.eval("var A = class {}; var B = class extends A {};");
  let b = new g.B;
  for (let i = 0; i < 20; i++) {
    assertEq(b instanceof g.A, true);
    assertEq({} instanceof g.A, false);
  }
}

// Dead wrappers throw.
{
  let g = newG();
  let A = g.A;
  nukeAllCCWs();
  assertThrowsInstanceOf(() => ({}) instanceof A, TypeError);
}
