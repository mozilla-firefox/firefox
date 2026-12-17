// Copyright (C) 2018 Peter Wong. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.
/*---
esid: pending
description: Behavior when regexp[@@matchAll] is not callable
info: |
  String.prototype.matchAll ( regexp )
    [...]
    2. If regexp is neither undefined nor null, then
      a. Let matcher be ? GetMethod(regexp, @@matchAll).
features: [Symbol.matchAll, String.prototype.matchAll]
---*/

assert.sameValue(typeof String.prototype.matchAll, "function");

function checkNonCallable(value) {
  var regexp = /./g;
  var reads = 0;
  Object.defineProperty(regexp, Symbol.matchAll, {
    get: function() {
      reads++;
      return value;
    }
  });

  assert.throws(TypeError, function() {
    ''.matchAll(regexp);
  });
  assert.sameValue(reads, 1);
}

checkNonCallable(true);
checkNonCallable(5);
checkNonCallable('');
checkNonCallable(Symbol());

reportCompare(0, 0);
