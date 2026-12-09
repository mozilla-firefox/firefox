// |jit-test| skip-if: getBuildConfiguration("release_or_beta"); --enable-json-parse-options

load(libdir + "asserts.js");

const proto = Object.getPrototypeOf;

function checkFreeze() {
  let r = JSON.parse('{"a":[1,{"b":2}],"c":{}}', {freeze: true});
  assertEq(Object.isFrozen(r), true);
  assertEq(Object.isFrozen(r.a), true);
  assertEq(Object.isFrozen(r.a[1]), true);
  assertEq(Object.isFrozen(r.c), true);
  assertEq(Object.getOwnPropertyDescriptor(r.a, "length").writable, false);
  assertEq(Object.isFrozen(JSON.parse("[]", {freeze: true})), true);
  assertEq(Object.isFrozen(JSON.parse("{}", {freeze: true})), true);

  r = JSON.parse('{"a":[1,{"b":2}]}', {freeze: false});
  assertEq(Object.isFrozen(r), false);
  assertEq(Object.isFrozen(r.a), false);
  assertEq(Object.isFrozen(r.a[1]), false);
}
checkFreeze();

function checkPrototypes() {
  let text = '{"a":[{}],"b":{}}';
  for (let [options, objectProto] of [
    [{freeze: true}, null],
    [{freeze: true, nullPrototypeObjects: false}, Object.prototype],
    [{freeze: true, nullPrototypeObjects: true}, null],
    [{nullPrototypeObjects: true}, null],
    [{nullPrototypeObjects: false}, Object.prototype],
    [{freeze: false}, Object.prototype],
    [{}, Object.prototype],
  ]) {
    let r = JSON.parse(text, options);
    assertEq(proto(r), objectProto);
    assertEq(proto(r.b), objectProto);
    assertEq(proto(r.a[0]), objectProto);
    assertEq(proto(r.a), Array.prototype);
    assertEq(Object.isFrozen(r), !!options.freeze);
  }
}
checkPrototypes();

function checkKeys() {
  for (let options of [{freeze: true}, {nullPrototypeObjects: true}]) {
    let r = JSON.parse('{"__proto__":1,"a":1,"a":2,"0":3,"1":4}', options);
    assertEq(Object.getOwnPropertyDescriptor(r, "__proto__").value, 1);
    assertEq(r.a, 2);
    assertEq(r[0], 3);
    assertEq(r[1], 4);
    assertEq(proto(r), null);
    assertEq(Object.isFrozen(r), !!options.freeze);

    r = JSON.parse('{"__proto__":{"x":1}}', options);
    assertEq(proto(r), null);
    assertEq(Object.hasOwn(r, "__proto__"), true);

    r = JSON.parse("{}", options);
    assertEq(proto(r), null);
    assertEq(Object.isFrozen(r), !!options.freeze);
  }
}
checkKeys();

function checkDictionaryModeObject() {
  let o = {};
  for (let i = 0; i < 2000; i++) {
    o["k" + i] = i;
  }
  let r = JSON.parse(JSON.stringify(o), {freeze: true});
  assertEq(Object.isFrozen(r), true);
  assertEq(r.k1999, 1999);
  assertEq(proto(r), null);
}
checkDictionaryModeObject();

function checkAlternatingPrototypes() {
  for (let i = 0; i < 4; i++) {
    assertEq(proto(JSON.parse('{"a":1,"b":2}')), Object.prototype);
    assertEq(proto(JSON.parse('{"a":1,"b":2}', {nullPrototypeObjects: true})), null);
    if (typeof Intl !== "undefined") {
      assertEq(proto(new Intl.NumberFormat().resolvedOptions()), Object.prototype);
    }
    assertEq(proto(JSON.parse('{"a":1,"b":2}')), Object.prototype);
    assertEq(proto(JSON.parse('{"a":1,"b":2}', {freeze: true})), null);
  }
}
checkAlternatingPrototypes();

function checkPrimitiveResults() {
  assertEq(JSON.parse("1", {freeze: true}), 1);
  assertEq(JSON.parse('"s"', {freeze: true}), "s");
  assertEq(JSON.parse("null", {freeze: true}), null);
  assertEq(JSON.parse("true", {nullPrototypeObjects: true}), true);
}
checkPrimitiveResults();

function checkInvalidOptionValues() {
  for (let bad of ["true", 1, null, {}, Symbol()]) {
    assertThrowsInstanceOf(() => JSON.parse("{}", {freeze: bad}), TypeError);
    assertThrowsInstanceOf(() => JSON.parse("{}", {nullPrototypeObjects: bad}), TypeError);
  }
  assertEq(proto(JSON.parse("{}", {freeze: undefined})), Object.prototype);
  assertEq(proto(JSON.parse("{}", {nullPrototypeObjects: undefined})), Object.prototype);
}
checkInvalidOptionValues();

function checkOptionsAreReadBeforeParsing() {
  assertThrowsInstanceOf(() => JSON.parse("{", {freeze: 1}), TypeError);
  assertThrowsInstanceOf(() => JSON.parse("{", {nullPrototypeObjects: 1}), TypeError);
  assertThrowsInstanceOf(() => JSON.parse("{", {freeze: true}), SyntaxError);

  let options = {get freeze() { throw new RangeError("from getter"); }};
  assertThrowsInstanceOf(() => JSON.parse("{", options), RangeError);
  assertThrowsInstanceOf(() => JSON.parse("{}", options), RangeError);
}
checkOptionsAreReadBeforeParsing();

function checkOrderOfSideEffects() {
  let log = [];
  let options = {
    get freeze() { log.push("freeze"); return false; },
    get nullPrototypeObjects() { log.push("nullPrototypeObjects"); return false; },
  };
  let text = {toString() { log.push("toString"); return "{}"; }};
  JSON.parse(text, options);
  assertEq(log.join(), "toString,freeze,nullPrototypeObjects");

  log = [];
  options = {
    get freeze() { log.push("freeze"); return "bad"; },
    get nullPrototypeObjects() { log.push("nullPrototypeObjects"); return true; },
  };
  assertThrowsInstanceOf(() => JSON.parse("{}", options), TypeError);
  assertEq(log.join(), "freeze");
}
checkOrderOfSideEffects();

function checkGCDuringOptionsRead() {
  let options = {
    get freeze() { gc(); return true; },
  };
  let r = JSON.parse('{"a":[1,2,{"b":"c"}]}', options);
  assertEq(r.a[2].b, "c");
  assertEq(Object.isFrozen(r.a[2]), true);
}
checkGCDuringOptionsRead();

function checkReviverTakesPrecedence() {
  let read = false;
  let reviver = function(k, v) { return v; };
  Object.defineProperty(reviver, "freeze", {get() { read = true; return true; }});
  let r = JSON.parse('{"a":1}', reviver);
  assertEq(read, false);
  assertEq(Object.isFrozen(r), false);
  assertEq(proto(r), Object.prototype);

  let p = new Proxy(function() {}, {
    get() { read = true; return true; },
  });
  JSON.parse("{}", p);
  assertEq(read, false);
}
checkReviverTakesPrecedence();

function checkNonObjectSecondArgument() {
  for (let v of [undefined, null, 1, "x", true]) {
    assertEq(proto(JSON.parse("{}", v)), Object.prototype);
  }
}
checkNonObjectSecondArgument();

function checkRawJSONIsUnaffected() {
  if (!JSON.rawJSON) {
    return;
  }
  let raw = JSON.rawJSON("1");
  assertEq(JSON.isRawJSON(raw), true);
  assertEq(JSON.stringify([raw]), "[1]");
  assertEq(JSON.stringify(JSON.parse("[1]", {freeze: true})), "[1]");
}
checkRawJSONIsUnaffected();
