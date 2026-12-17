// Copyright 2026 Igalia, S.L. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
description: >
  Sticky fullUnicode regexps match from the containing character when
  lastIndex is mid-pair.
esid: sec-regexpbuiltinexec
---*/

var re = /./uy;
var str = '\uD83D\uDE00';

re.lastIndex = 1;
var result = re.exec(str);

assert.notSameValue(result, null, 'exec should match');
assert.sameValue(result[0], str, 'match is the whole pair');
assert.sameValue(result.index, 0, 'index points at the pair start');
assert.sameValue(re.lastIndex, 2, 'lastIndex points after the pair');

reportCompare(0, 0);
