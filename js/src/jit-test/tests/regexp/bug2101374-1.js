var re = new RegExp("a[^\\uFF80\\uFF82\\uFF84\\uFF86\\uD800-\\uDFFF\\u{10000}-\\u{10FFFF}]", "u");
assertEq(re.test("aā"), true);
