// A negated class matching only non-surrogate BMP code points skips desugaring,
// so its stored ranges may still include a range starting outside the BMP.

{
  // The upper BMP page is checked through a lookup table.
  const re = /[^ﾁﾃﾅﾇ\u{10000}-\u{10ffff}\ud800-\udfff]a/u;
  assertEq(re.exec("ሴa")?.[0], "ሴa");
  assertEq(re.exec("ﾀa")?.[0], "ﾀa");
  assertEq(re.exec("ﾁa"), null);
  assertEq(re.exec("ﾂa")?.[0], "ﾂa");
  assertEq(re.exec("ﾇa"), null);
  assertEq(re.exec("ﾐa")?.[0], "ﾐa");
  assertEq(re.exec("\uffffa")?.[0], "\uffffa");
  assertEq(re.exec("\ud800a"), null);
  assertEq(re.exec("\u{10000}a"), null);
  assertEq(re.exec("ba")?.[0], "ba");
}

{
  const re = /a[^\u0000-\udfff\ue001\ue003\ue005\ue007\u{10000}-\u{10ffff}]/u;
  assertEq(re.exec("a\ue000")?.[0], "a\ue000");
  assertEq(re.exec("a\ue001"), null);
  assertEq(re.exec("a\ue100")?.[0], "a\ue100");
  assertEq(re.exec("a\uffff")?.[0], "a\uffff");
  assertEq(re.exec("ab"), null);
  assertEq(re.exec("a\u{10ffff}"), null);
}

{
  const re = /a[^\ud800-\udfff！＃％＇\u{10000}-\u{10ffff}]/u;
  assertEq(re.exec("a\uff00")?.[0], "a\uff00");
  assertEq(re.exec("a！"), null);
  assertEq(re.exec("aﾐ")?.[0], "aﾐ");
  assertEq(re.exec("ab")?.[0], "ab");
}

{
  // Only the non-BMP range lies above the surrogates.
  const re = /a[^\u0000-\udfff\u{10000}-\u{10ffff}]/u;
  assertEq(re.exec("a\ue000")?.[0], "a\ue000");
  assertEq(re.exec("a\uffff")?.[0], "a\uffff");
  assertEq(re.exec("a\udfff"), null);
  assertEq(re.exec("a\u{10000}"), null);
  assertEq(re.exec("ab"), null);
}
