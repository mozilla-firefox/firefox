// Copyright (c) 2012 Ecma International.  All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-date.prototype.toisostring
description: >
    Date.prototype.toISOString - RangeError is not thrown when value
    of date is Date.UTC(1970, 0, 100000001, 0, 0, 0, 0)
---*/

var date = new Date(Date.UTC(1970, 0, 100000001, 0, 0, 0, 0));

assert.sameValue(date.toISOString(), "+275760-09-13T00:00:00.000Z");

reportCompare(0, 0);
