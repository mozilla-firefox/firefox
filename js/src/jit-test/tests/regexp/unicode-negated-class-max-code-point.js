// The complement of a class ending at U+10FFFE is U+10FFFF.

assertEq(/[^\u{0}-\u{10fffe}]/u.test("\u{10ffff}"), true);
assertEq(/[^\u{0}-\u{10fffe}]/u.test("\u{10fffe}"), false);
assertEq(/[^\u{0}-\u{10fffe}]/u.test("a"), false);
assertEq(/[^\u{0}-\u{10fffe}]/v.test("\u{10ffff}"), true);
assertEq(/[^\u{0}-\u{10fffe}]/v.test("\u{10fffe}"), false);
assertEq(/^[^\u{0}-\u{10fffe}]$/u.test("\u{10ffff}"), true);
assertEq(/^[^\u{0}-\u{10fffe}]$/u.test("\udbff"), false);
assertEq(/[^\u{0}-\u{10fffe}]/u.test("\udfff"), false);

// Adjacent to another atom.
assertEq(/a[^\u0080-\u{10fffe}]/u.exec("a\u{10ffff}")?.[0], "a\u{10ffff}");
assertEq(/a[^\u0080-\u{10fffe}]/u.exec("ab")?.[0], "ab");
assertEq(/a[^\u0080-\u{10fffe}]/u.exec("a\u{10fffe}"), null);
assertEq(/a[^\u0080-\u{10fffe}]/u.exec("a\u0080"), null);
assertEq(/a[^\ud800-\udfff\u{10000}-\u{10fffe}]/u.exec("a\u{10ffff}")?.[0],
         "a\u{10ffff}");
assertEq(/a[^\ud800-\udfff\u{10000}-\u{10fffe}]/u.exec("a\u{10fffe}"), null);
assertEq(/a[^\ud800-\udfff\u{10000}-\u{10fffe}]/u.exec("a\uffff")?.[0],
         "a\uffff");
