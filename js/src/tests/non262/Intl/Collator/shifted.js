/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

var x = "\u0000";
var y = "\u2E30\u0000";
var z = "\u2E30\u0C82";
var coll = new Intl.Collator("th");
assertEq(coll.compare(x, y), 0);
assertEq(coll.compare(x, z), 0);
assertEq(coll.compare(y, z), 0);
assertEq(coll.compare(z, y), 0);

if (typeof reportCompare === "function")
  reportCompare(0, 0, "ok");
