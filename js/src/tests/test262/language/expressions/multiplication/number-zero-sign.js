// Copyright (C) 2026 Cornelius Emase. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-multiplicative-operators-runtime-semantics-evaluation
description: >
  Multiplication involving +0 or -0 and a nonzero operand yields
  the correct signed zero per IEEE 754-2019.
info: |
  Number::multiply ( x, y )

  ...
  4. If x is either +0𝔽 or -0𝔽, then
     a. If y is -0𝔽 or y < -0𝔽, return -x.
     b. Return x.
  5. If y is either +0𝔽 or -0𝔽, then
     a. If x < -0𝔽, return -y.
     b. Return y.
---*/

assert.sameValue(0 * -5, -0, "A positive zero multiplied by a negative number is negative zero");
assert.sameValue(-5 * 0, -0, "A negative number multiplied by a positive zero is negative zero");

reportCompare(0, 0);
