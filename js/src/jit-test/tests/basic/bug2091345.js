var args = [undefined, "f.js", 1];
var desc = { value: 1, configurable: true, writable: true };
var protoA = { a0: 1 };
function CtorA() {}
CtorA.prototype = protoA;
var protoB = { b0: 1, b1: 2 };
function CtorB() {}
CtorB.prototype = protoB;
var proto = { c0: 1, c1: 2 };
function Ctor() {}
Ctor.prototype = proto;
var keep = [];
var fill = [];
var victim = null;
var counter = 0;
var cur = CtorA;
var tmp = null;

function make(c) {
  return Reflect.construct(Error, args, c);
}
function chunks() {
  return gcparam("totalChunks");
}
function fillChunk() {
  var start = chunks();
  while (chunks() == start) {
    for (var j = 0; j < 64; j++) {
      var o = {};
      o["p" + counter++] = 1;
      fill.push(o);
    }
  }
  for (var j = 0; j < 600; j++) {
    var o = {};
    o["p" + counter++] = 1;
    fill.push(o);
  }
}
function strip(e, p) {
  Object.setPrototypeOf(e, p);
  delete e.columnNumber;
  delete e.lineNumber;
  delete e.fileName;
}
function prime(e, p) {
  Object.defineProperty(e, "q", desc);
  delete e.q;
  p.tmp = 1;
}
function before(i) {
  cur = i == 2 ? CtorB : i >= 5 ? Ctor : CtorA;
  if (i == 6) {
    gczeal(2, 6);
    for (var k = 1; k < 6; k++) {
      tmp = [];
    }
    tmp = null;
  }
}
function after(i, e) {
  if (i == 6) {
    gczeal(0);
  }
  if (i == 0) {
    keep.push(e);
  }
  if (i == 1) {
    strip(e, protoB);
    prime(e, protoB);
  }
  if (i == 2) {
    delete protoB.tmp;
    for (var k = 0; k < 2300; k++) {
      keep.push(Object.create({}));
    }
  }
  if (i == 3) {
    victim = e;
    strip(victim, proto);
    gc();
    fillChunk();
  }
  if (i == 4) {
    prime(victim, proto);
  }
  if (i == 5) {
    delete proto.tmp;
    fillChunk();
    victim = null;
    fill = null;
  }
}
function step() {
  return make(cur);
}
for (var i = 0; i <= 6; i++) {
  before(i);
  var e = step();
  after(i, e);
  e = null;
}
