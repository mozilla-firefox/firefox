// |jit-test| --fast-warmup; --no-threads
//
// JSOp::CloneObject sources that don't take the shape-reuse stub: null and
// undefined, empty objects, dictionary-mode objects, and clones that survive
// minor GCs. Bug 2066388.

function keys(o) {
  return Reflect.ownKeys(o).join(",");
}

// `{...null}` and `{...undefined}` copy nothing, with or without trailing
// properties, and must still produce a fresh ordinary object.
function cloneNullish(o) { return {...o}; }
function cloneNullishTrailing(o) { return {...o, x: 1, y: 2}; }
for (var i = 0; i < 100; i++) {
  var src = (i & 1) ? null : undefined;
  var c = cloneNullish(src);
  assertEq(keys(c), "");
  assertEq(shapeOf(c), shapeOf({}));
  assertEq(Object.getPrototypeOf(c), Object.prototype);
  assertEq(Object.isExtensible(c), true);
  c.added = i;
  assertEq(c.added, i);

  var t = cloneNullishTrailing(src);
  assertEq(keys(t), "x,y");
  assertEq(t.y, 2);
}

// A site that sees both nullish and plain sources.
function cloneMixed(o) { return {...o, z: 0}; }
for (var i = 0; i < 100; i++) {
  var m = cloneMixed((i & 1) ? null : {a: i, b: 2});
  assertEq(keys(m), (i & 1) ? "z" : "a,b,z");
}

// An empty source can reuse its shape; a non-extensible empty source can't,
// and either way the copy is an ordinary extensible object.
function cloneEmpty(o) { return {...o, w: 1}; }
for (var i = 0; i < 100; i++) {
  var e = cloneEmpty({});
  assertEq(keys(e), "w");
  var n = cloneEmpty(Object.preventExtensions({}));
  assertEq(keys(n), "w");
  assertEq(Object.isExtensible(n), true);
}

// Keep clones alive across minor GCs, with nursery values in the copied slots.
// The JIT copies these slots without post barriers when the clone is allocated
// in the nursery; debug builds assert that this is sound, and the values must
// survive the collections. The count is kept small because every GC under
// --gc-zeal rescans |kept|.
function checkSurvivors(clone, make) {
  var kept = [];
  for (var i = 0; i < 1000; i++) {
    kept.push(clone(make(i)));
    if (i % 250 === 0) {
      minorgc();
    }
  }
  gc();
  for (var i = 0; i < kept.length; i += 37) {
    assertEq(kept[i].a.v, i);
    assertEq(kept[i].b[0], i);
  }
}

function clonePlain(o) { return {...o}; }
checkSurvivors(clonePlain, i => ({a: {v: i}, b: [i], c: "s" + i}));

// Enough properties for dynamic slots: more than the 16 fixed slots of the
// largest plain-object kind.
var wideKeys = [];
for (var j = 0; j < 18; j++) {
  wideKeys.push("p" + j);
}
function cloneWide(o) { return {...o}; }
checkSurvivors(cloneWide, i => {
  var o = {a: {v: i}, b: [i]};
  for (var j = 0; j < wideKeys.length; j++) {
    o[wideKeys[j]] = j;
  }
  return o;
});

// Sources that take the copy-properties stub.
class Point {
  constructor(i) {
    this.a = {v: i};
    this.b = [i];
  }
}
function cloneInstance(o) { return {...o}; }
checkSurvivors(cloneInstance, i => new Point(i));

function cloneFrozen(o) { return {...o}; }
checkSurvivors(cloneFrozen, i => Object.freeze({a: {v: i}, b: [i]}));

// Dictionary-mode sources are cloned in the VM; ordinary sources at the same
// site keep their own stubs, and both must clone correctly.
function makeDict(i) {
  var d = {x: 0, a: i, b: 2};
  delete d.x;
  return d;
}
function cloneDict(o) { return {...o, t: 1}; }
for (var i = 0; i < 100; i++) {
  var plainSrc = (i % 3 === 0);
  var d = cloneDict(plainSrc ? {a: i, b: 2} : makeDict(i));
  assertEq(keys(d), "a,b,t");
  assertEq(d.a, i);
}

function cloneDictHidden(o) { return {...o}; }
for (var i = 0; i < 100; i++) {
  var h = makeDict(i);
  Object.defineProperty(h, "hidden", {value: 1, enumerable: false});
  assertEq(keys(cloneDictHidden(h)), "a,b");
}

function cloneDictKeep(o) { return {...o}; }
checkSurvivors(cloneDictKeep, i => {
  var d = {x: 0, a: {v: i}, b: [i]};
  delete d.x;
  return d;
});

// A clone's shape must not depend on which tier made it: the first clone is
// made in the interpreter, the later ones in Baseline and Warp.
// |first| keeps its shape alive, so that a GC can't replace it.
function checkSameShapeInEveryTier(clone, makeSource) {
  var first = clone(makeSource());
  for (var i = 0; i < 300; i++) {
    assertEq(shapeOf(clone(makeSource())), shapeOf(first));
  }
}
class Pair {
  constructor() {
    this.a = 1;
    this.b = 2;
  }
}
checkSameShapeInEveryTier(o => ({...o}), () => ({a: 1, b: 2}));
checkSameShapeInEveryTier(o => ({...o, x: 1}), () => ({a: 1, b: 2}));
checkSameShapeInEveryTier(o => ({...o, x: 1, y: 2, z: 3}),
                          () => ({a: 1, b: 2, c: 3, d: 4, e: 5}));
checkSameShapeInEveryTier(o => ({...o}), () => null);
checkSameShapeInEveryTier(o => ({...o, x: 1}), () => undefined);
checkSameShapeInEveryTier(o => ({...o}), () => Object.freeze({a: 1, b: 2}));
checkSameShapeInEveryTier(o => ({...o, x: 1}), () => new Pair());
var tierExtra = {y1: 1, y2: 2};
var tierKey = "k";
var tierProto = {inherited: 1};
checkSameShapeInEveryTier(o => ({...o, ...tierExtra}), () => ({a: 1, b: 2}));
checkSameShapeInEveryTier(o => ({...o, [tierKey]: 1}), () => ({a: 1, b: 2}));
checkSameShapeInEveryTier(o => ({...o, __proto__: tierProto}),
                          () => ({a: 1, b: 2}));
checkSameShapeInEveryTier(o => ({...o, x: 1}),
                          () => new Proxy({a: 1, b: 2}, {}));
