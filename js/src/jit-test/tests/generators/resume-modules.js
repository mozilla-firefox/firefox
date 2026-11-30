// |jit-test| --fast-warmup; --no-threads

var failure = null;
var count = 0;

function evaluate(source) {
  var m = parseModule(source);
  registerModule("m" + count++, m);
  moduleLoadAndLink(m);
  moduleEvaluate(m).catch(e => {
    failure = e;
  });
}

evaluate(`
  var s = 0;
  for (var i = 0; i < 2000; i++) {
    s += i;
    await 0;
  }
  assertEq(s, 1999000);
`);

evaluate(`
  var s = 0;
  for (var i = 0; i < 1000; i++) {
    s += 1;
    await 1;
    s += 2;
    await 2;
    s += 3;
    await 3;
    s += 4;
    await (await 4);
    await 5;
    s += 5;
    await 6;
    s += 6;
  }
  assertEq(s, 21000);
`);

evaluate(`
  var s = 0;
  for (var i = 0; i < 30; i++) {
    for (var j = 0; j < 30; j++) {
      s += i * j;
      await 0;
      s += i + j;
      await 1;
    }
  }
  assertEq(s, 215325);
`);

evaluate(`
  var s = 0;
  for (var i = 0; i < 500; i++) {
    if (i === 0) {
      await 0;
    }
    s += i % 10;
  }
  assertEq(s, 2250);
`);

evaluate(`
  var s = 0;
  for (var i = 0; i < 2000; i++) {
    s;
    s += i;
    await 0;
    s;
  }
  assertEq(s, 1999000);
  s;
`);

var rejection = null;
var m = parseModule(`
  for (var i = 0; i < 2000; i++) {
    await 0;
    if (i === 1500) {
      throw new Error("i: " + i);
    }
  }
`);
registerModule("throws", m);
moduleLoadAndLink(m);
moduleEvaluate(m).then(() => {
  rejection = "fulfilled";
}, e => {
  rejection = e;
});

drainJobQueue();
assertEq(failure, null);
assertEq(rejection instanceof Error, true);
assertEq(rejection.message, "i: 1500");
