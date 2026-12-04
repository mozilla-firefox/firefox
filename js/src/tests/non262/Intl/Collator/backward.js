/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

var x = "\u0303\u0001\u0001\u0300\u0303";
var y = "\u0303\u0001\u0001\u0001\u0303";
var coll = new Intl.Collator("fr-CA");
assertEq(coll.compare(x, y), -1);
assertEq(coll.compare("a" + x, "b" + y), -1);

if (typeof reportCompare === "function")
  reportCompare(0, 0, "ok");
