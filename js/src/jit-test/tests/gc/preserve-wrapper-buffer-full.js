// Fill the pending wrapper preservation buffer past its capacity without
// triggering a minor GC in between.

function addProps(arr) {
  for (var i = 0; i < arr.length; i++) {
    arr[i].foo = i;
  }
}

function addPropsMegamorphic(arr, names) {
  for (var i = 0; i < arr.length; i++) {
    arr[i][names[i % names.length]] = i;
  }
}

function test() {
  var names = [];
  for (var i = 0; i < 20; i++) {
    names.push("prop" + i);
  }

  for (var iter = 0; iter < 4; iter++) {
    var arr = [];
    for (var i = 0; i < 10_000; i++) {
      arr.push(new FakeDOMObject());
    }
    if (iter % 2 == 0) {
      addProps(arr);
      for (var i = 0; i < arr.length; i += 101) {
        assertEq(arr[i].foo, i);
      }
    } else {
      addPropsMegamorphic(arr, names);
      for (var i = 0; i < arr.length; i += 101) {
        assertEq(arr[i][names[i % names.length]], i);
      }
    }
  }
}
test();
