// |jit-test| skip-if: !hasFunction["gczeal"] || helperThreadCount() === 0

const numObjects = 2000;
const numProps = 24;

function makeObject() {
  let obj = {};
  for (let i = 0; i < numProps; i++) {
    obj["p" + i] = i;
  }
  return obj;
}

function removeProps(obj, count) {
  for (let i = numProps - 1; i >= numProps - count; i--) {
    delete obj["p" + i];
  }
}

function addPropsKeyed(obj, start) {
  for (let i = start; i < numProps; i++) {
    obj["p" + i] = i * 2;
  }
}

function addPropsNamed(obj) {
  obj.q0 = 0;
  obj.q1 = 1;
  obj.q2 = 2;
  obj.q3 = 3;
  obj.q4 = 4;
  obj.q5 = 5;
  obj.q6 = 6;
  obj.q7 = 7;
  obj.q8 = 8;
  obj.q9 = 9;
  obj.q10 = 10;
  obj.q11 = 11;
  obj.q12 = 12;
  obj.q13 = 13;
  obj.q14 = 14;
  obj.q15 = 15;
}

function check(obj, start) {
  for (let i = 0; i < start; i++) {
    assertEq(obj["p" + i], i);
  }
  for (let i = start; i < numProps; i++) {
    assertEq(obj["p" + i], i * 2);
  }
  for (let i = 0; i < 16; i++) {
    assertEq(obj["q" + i], i);
  }
}

let filler = [];
for (let i = 0; i < 100000; i++) {
  filler.push({a: i, b: i + 1, c: [i, i]});
}

gczeal(0);
gczeal("ConcurrentMarking", 500);
gczeal("ConcurrentMarkingMutatorDelays");

for (let count of [numProps - 2, numProps - 4, 8, 4]) {
  let start = numProps - count;
  let objects = [];
  for (let i = 0; i < numObjects; i++) {
    let obj = makeObject();
    removeProps(obj, count);
    objects.push(obj);
    // Interleave objects with exact slot capacity.
    let fresh = {};
    for (let j = 0; j < start; j++) {
      fresh["p" + j] = j;
    }
    objects.push(fresh);
  }

  for (let obj of objects) {
    addPropsKeyed(obj, start);
    addPropsNamed(obj);
  }

  for (let obj of objects) {
    check(obj, start);
  }
}

gczeal(0);
gc();
