// Copyright (C) 2026 Divy Srivastava. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-array.fromasync
description: >
  When the mapping function throws, the promise returned by the asynchronous
  iterator's return method is awaited before the promise returned by
  Array.fromAsync is rejected.
info: |
  3.j.ii.6. If _mapping_ is *true*, then
    a. Let _mappedValue_ be Call(_mapfn_, _thisArg_, « _nextValue_, 𝔽(_k_) »).
    b. IfAbruptCloseAsyncIterator(_mappedValue_, _iteratorRecord_).

  AsyncIteratorClose ( iteratorRecord, completion )
    4.d. If _innerResult_ is a normal completion, set _innerResult_ to
         Completion(Await(_innerResult_.[[Value]])).
flags: [async]
includes: [asyncHelpers.js]
features: [Array.fromAsync]
---*/

let resolveReturn;
const iterator = {
  next() {
    return Promise.resolve({ value: 1, done: false });
  },
  return() {
    return new Promise((resolve) => {
      resolveReturn = resolve;
    });
  },
  [Symbol.asyncIterator]() {
    return this;
  }
};

asyncTest(async () => {
  let settled = false;
  const resultPromise = Array.fromAsync(iterator, () => {
    throw new Test262Error("mapfn throws");
  });
  resultPromise.then(() => { settled = true; }, () => { settled = true; });

  // spin a bit to make sure resultPromise would have time to settle if it was not awaiting the .return()
  for (let i = 0; i < 10; i++) {
    await 0;
  }

  assert.sameValue(typeof resolveReturn, "function", "return() should have been called");
  assert.sameValue(settled, false, "fromAsync must not settle until the promise from return() settles");

  resolveReturn({});

  await assert.throwsAsync(
    Test262Error,
    () => resultPromise,
    "fromAsync should reject with the mapfn error once return() settles"
  );
  assert(settled, "fromAsync should have settled");
});
