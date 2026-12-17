// |reftest| module
// Copyright (C) 2026 Kevin Gibbons. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.
/*---
description: asyncTest requires the async flag even in modules
flags: [module]
includes: [asyncHelpers.js]
---*/
assert.throws(Test262Error, function () {
  asyncTest(function () {
    throw new Error("this should not be called");
  });
});

reportCompare(0, 0);
