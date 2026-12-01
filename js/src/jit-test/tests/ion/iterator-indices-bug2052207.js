function firstKey(object) {
  for (const key in object) {
    return key;
  }
  throw 1;
}

function readClosed(object) {
  const key = firstKey(object);
  return object[key];
}

function writeClosed(object, value) {
  const key = firstKey(object);
  object[key] = value;
}

function mk(i) {
  let o = {};
  let n = i % 12;
  o["t" + n] = 1000 + n;
  for (let j = 0; j < (i % 5); j++) {
    o["pad" + j] = 7;
  }
  return o;
}

function test() {
  for (let i = 0; i < 2000; i++) {
    let n = i % 12;
    let o = mk(i);
    assertEq(readClosed(o), 1000 + n);
    writeClosed(o, 2000 + n);
    assertEq(o["t" + n], 2000 + n);
  }
}
test();
