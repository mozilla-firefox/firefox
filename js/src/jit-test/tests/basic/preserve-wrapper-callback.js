// Test DOM wrapper preservation using FakeDOMObject.

class Ret {
  constructor(o) { return o; }
}
class Priv extends Ret {
  #p = 1;
}

var registry = new FinalizationRegistry(() => {});
var weakMap = new WeakMap();
var weakSet = new WeakSet();

var tests = [
  // [name, expectPreserved, fun]

  // These operations must preserve wrappers.
  ["addProperty", true, o => { o.foo = 1; }],
  ["addElement", true, o => { o[0] = 1; }],
  ["defineProperty", true, o => Object.defineProperty(o, "y", {value: 1})],
  ["privateField", true, o => new Priv(o)],
  ["setPrototypeOf", true, o => Object.setPrototypeOf(o, {})],
  ["reflectSetPrototypeOf", true, o => Reflect.setPrototypeOf(o, {})],
  ["protoSetter", true, o => { o.__proto__ = {}; }],
  ["preventExtensions", true, o => Object.preventExtensions(o)],
  ["seal", true, o => Object.seal(o)],
  ["freeze", true, o => Object.freeze(o)],
  ["weakRef", true, o => new WeakRef(o)],
  ["finalizationRegistry", true, o => registry.register(o, 1)],
  ["weakMapSet", true, o => weakMap.set(o, 1)],
  ["weakSetAdd", true, o => weakSet.add(o)],

  // These operations shouldn't preserve wrappers.
  ["getMissingProperty", false, o => o.foo],
  ["getProtoAccessor", false, o => o.x],
  ["setProtoAccessor", false, o => { o.x = 1; }],
  ["hasProperty", false, o => "foo" in o],
  ["deleteMissingProperty", false, o => delete o.foo],
  ["getPrototypeOf", false, o => Object.getPrototypeOf(o)],
  ["setPrototypeOfSame", false, o => Object.setPrototypeOf(o, Object.getPrototypeOf(o))],
  ["setPrototypeOfCycle", false, o => Reflect.setPrototypeOf(o, Object.create(o))],
  ["isExtensible", false, o => Object.isExtensible(o)],
  ["keys", false, o => Object.keys(o)],
  ["weakMapHas", false, o => weakMap.has(o)],
  ["weakMapGet", false, o => weakMap.get(o)],
  ["weakMapDelete", false, o => weakMap.delete(o)],
  ["weakSetHas", false, o => weakSet.has(o)],
  ["finalizationRegistryUnregister", false, o => registry.unregister(o)],
];

for (var i = 0; i < 20; i++) {
  for (var [name, expected, fun] of tests) {
    var o = new FakeDOMObject();
    assertEq(hasPreservedWrapper(o), false, name);
    fun(o);
    assertEq(hasPreservedWrapper(o), expected, name);
  }
}

// Cross-compartment wrappers of DOM objects.
var g = newGlobal({newCompartment: true});
for (var [name, expected, fun] of tests) {
  var o = g.eval("new FakeDOMObject()");
  assertEq(g.hasPreservedWrapper(o), false, name);
  fun(o);
  assertEq(g.hasPreservedWrapper(o), expected, name);
}
