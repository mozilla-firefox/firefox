// Copyright (C) 2026 Peter Lafreniere. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-sharedarraybuffer.prototype.slice
description: slice on zero-element SharedArrayBuffer
features: [SharedArrayBuffer]
---*/

const sharedArrayBuffer = new SharedArrayBuffer(0);

assert.notSameValue(
  sharedArrayBuffer.slice(),
  sharedArrayBuffer,
  "slice on empty SharedArrayBuffer creates new object",
);

var result = sharedArrayBuffer.slice(0);
assert.sameValue(result.byteLength, 0, "slice(0) on empty SharedArrayBuffer");

var result = sharedArrayBuffer.slice(0, 0);
assert.sameValue(
  result.byteLength,
  0,
  "slice(0, 0) on empty SharedArrayBuffer",
);

var result = sharedArrayBuffer.slice(-100, 100);
assert.sameValue(
  result.byteLength,
  0,
  "slice(-100, 100) on empty SharedArrayBuffer",
);
