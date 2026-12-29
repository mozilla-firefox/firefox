// Copyright (C) 2026 Christian Sagstetter. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.
/*---
esid: sec-set.prototype.add
description: Sets consider all NaNs to be the same value
includes: [nans.js]
---*/

var nanSet = new Set();
NaNs.forEach(function(value, i) {
  var shouldHave = i > 0;
  assert.sameValue(nanSet.has(value), shouldHave, 'already present: NaNs[' + i + ']');
  nanSet.add(value);
  assert.sameValue(nanSet.size, 1, 'NaNs[' + i + ']');
  assert.sameValue(nanSet.has(NaN), true);
});
