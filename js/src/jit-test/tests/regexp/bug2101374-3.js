// A negated class with more than 16 ranges (including one starting outside the
// BMP) is checked via a range array in native code.

const re = /a[^\u0001\u0003\u0005\u0007\u0009\u000b\u000d\u000f\u0011\u0013\u0015\u0017\u0019\u001b\u001d\u001f\ud800-\udfff\u{10000}-\u{10ffff}]/u;

assertEq(re.exec("aĀ")?.[0], "aĀ");
assertEq(re.exec("Āa\u0000")?.[0], "a\u0000");
assertEq(re.exec("Āa\u0001"), null);
assertEq(re.exec("Āa\u0002")?.[0], "a\u0002");
assertEq(re.exec("Āa\u001f"), null);
assertEq(re.exec("Āa\u0020")?.[0], "a\u0020");
assertEq(re.exec("a\ud7ff")?.[0], "a\ud7ff");
assertEq(re.exec("a\ud800"), null);
assertEq(re.exec("a\udfff"), null);
assertEq(re.exec("a\ue000")?.[0], "a\ue000");
assertEq(re.exec("a\uffff")?.[0], "a\uffff");
assertEq(re.exec("a\u{10000}"), null);
assertEq(re.exec("a\u{10ffff}"), null);
// One-byte subjects.
assertEq(re.exec("ab")?.[0], "ab");
assertEq(re.exec("a\u0001"), null);
