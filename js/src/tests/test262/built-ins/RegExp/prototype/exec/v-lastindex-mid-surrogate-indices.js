// Copyright (C) 2026 Igalia, S.L. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
description: >
  The d flag's indices array reflects the pair start when lastIndex is
  mid-pair in fullUnicode mode (v flag).
esid: sec-regexpbuiltinexec
features: [regexp-match-indices, regexp-v-flag]
includes: [compareArray.js]
---*/

var re = /(.)/gvd;
var str = '\uD83D\uDE00';

re.lastIndex = 1;
var result = re.exec(str);

assert.notSameValue(result, null, 'exec should match');
assert.sameValue(result.index, 0);
assert.sameValue(result.indices.length, 2);
assert.compareArray(result.indices[0], [0, 2], 'full match indices span the pair');
assert.compareArray(result.indices[1], [0, 2], 'capture indices span the pair');

reportCompare(0, 0);
