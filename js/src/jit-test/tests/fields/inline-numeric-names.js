// |jit-test| --setpref=experimental.inline_simple_field_initializers=true

// Fields with numeric names are not inlined into the constructor. The later
// field that is not inlinable makes the emitter skip the inlined ones.

function checkKeys(o, keys) {
  assertEq(JSON.stringify(Reflect.ownKeys(o)), JSON.stringify(keys));
}

function f() {
  return 7;
}

for (let i = 0; i < 10; i++) {
  class AboveMaxIndex {
    4294967296 = 1;
    b = Uint32Array;
  }
  let o = new AboveMaxIndex();
  checkKeys(o, ["4294967296", "b"]);
  assertEq(o[4294967296], 1);
  assertEq(o.b, Uint32Array);

  class JustAboveMaxIndex {
    4294967295 = 2;
    b = [1];
  }
  o = new JustAboveMaxIndex();
  checkKeys(o, ["4294967295", "b"]);
  assertEq(o[4294967295], 2);
  assertEq(o.b[0], 1);

  class Fractional {
    1.5 = 3;
    b = f();
  }
  o = new Fractional();
  checkKeys(o, ["1.5", "b"]);
  assertEq(o[1.5], 3);
  assertEq(o.b, 7);

  class MaxIndex {
    4294967294 = 4;
    b = f();
  }
  o = new MaxIndex();
  checkKeys(o, ["4294967294", "b"]);
  assertEq(o[4294967294], 4);

  class StringName {
    "4294967296" = 5;
    b = f();
  }
  o = new StringName();
  checkKeys(o, ["4294967296", "b"]);
  assertEq(o["4294967296"], 5);

  class NumericThenName {
    4294967296 = 6;
    a = 1;
    b = f();
  }
  o = new NumericThenName();
  checkKeys(o, ["4294967296", "a", "b"]);
  assertEq(o.a, 1);
}
