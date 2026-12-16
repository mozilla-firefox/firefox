/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

let collator = new Intl.Collator("en");
assertEq(collator.compare("\u2DF4\u1DCA", "s"), -1);
assertEq(collator.compare("x\u2DF4\u1DCA", "xs"), -1);

if (typeof reportCompare === "function")
  reportCompare(0, 0, "ok");
