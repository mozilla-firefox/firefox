// Copyright (C) 2026 Christian Sagstetter. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.
/*---
esid: sec-map.prototype.set
description: Maps consider all NaNs to be the same key
includes: [nans.js]
---*/

var nanMap = new Map();
NaNs.forEach(function(key, i) {
  var shouldHave = i > 0;
  assert.sameValue(nanMap.has(key), shouldHave, 'already present: NaNs[' + i + ']');
  assert.sameValue(nanMap.get(key), shouldHave ? i - 1 : undefined, 'previous value: NaNs[' + i + ']');
  nanMap.set(key, i);
  assert.sameValue(nanMap.size, 1, 'NaNs[' + i + ']');
  assert.sameValue(nanMap.get(NaN), i, 'NaNs[' + i + ']');
});
