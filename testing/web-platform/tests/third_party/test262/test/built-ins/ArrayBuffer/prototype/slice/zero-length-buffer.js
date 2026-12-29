// Copyright (C) 2026 Peter Lafreniere. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-arraybuffer.prototype.slice
description: slice on zero-element ArrayBuffer
---*/

const arrayBuffer = new ArrayBuffer(0);

assert.notSameValue(
  arrayBuffer.slice(),
  arrayBuffer,
  "slice on empty ArrayBuffer creates new object",
);

let result = arrayBuffer.slice(0);
assert.sameValue(result.byteLength, 0, "slice(0) on empty ArrayBuffer");

result = arrayBuffer.slice(0, 0);
assert.sameValue(result.byteLength, 0, "slice(0, 0) on empty ArrayBuffer");

result = arrayBuffer.slice(-100, 100);
assert.sameValue(result.byteLength, 0, "slice(-100, 100) on empty ArrayBuffer");
