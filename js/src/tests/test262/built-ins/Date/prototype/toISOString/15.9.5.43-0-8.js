// Copyright (c) 2012 Ecma International.  All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-date.prototype.toisostring
description: >
    Date.prototype.toISOString - RangeError is thrown when value of
    date is Date.UTC(1970, 0, -99999999, 0, 0, 0, -1)
---*/

var date = new Date(Date.UTC(1970, 0, -99999999, 0, 0, 0, -1));

assert.throws(RangeError, function() {
  date.toISOString();
});

reportCompare(0, 0);
