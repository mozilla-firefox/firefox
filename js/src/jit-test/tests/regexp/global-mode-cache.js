// |jit-test| --enable-regexp-global-mode-cache; --fast-warmup

function referenceMatches(re, s) {
  var r = new RegExp(re.source, re.flags);
  var result = [];
  var m;
  while ((m = r.exec(s)) !== null) {
    result.push({ index: m.index, str: m[0] });
    if (m[0] === "") {
      r.lastIndex = m.index + 1;
    }
  }
  return result;
}

function referenceMatch(re, s) {
  var matches = referenceMatches(re, s);
  return matches.length ? matches.map(m => m.str) : null;
}

function referenceReplace(re, s, replacement) {
  var result = "";
  var pos = 0;
  for (var m of referenceMatches(re, s)) {
    result += s.substring(pos, m.index) + replacement;
    pos = m.index + m.str.length;
  }
  return result + s.substring(pos);
}

var many = "";
for (var i = 0; i < 300; i++) {
  many += "w" + i + (i % 7 == 0 ? "\n" : " ");
}

var cases = [
  [/\w+/g, many],
  [/(\w)(\d+)/g, many],
  [/(a)|(b)|(c)|(d)|(e)|(f)|(g)|(h)|(i)|(j)|(k)|(l)|(m)/g, "abcdefghijklm".repeat(30)],
  [new RegExp("(a)".repeat(65), "g"), ("a".repeat(65) + " ").repeat(65)],
  [/x*/g, "abxxcxdxxx".repeat(20)],
  [/\b/g, many],
  [/^w\d/gm, many],
  [/(?<=w)\d+/g, many],
  [/\d+(?= )/g, many],
  [/a|/g, "aab".repeat(50)],
  [/$/g, "abc"],
  [/^/g, ""],
  [/\w+$/g, many + "end"],
  [/[\uD800-\uDFFF]+/g, "a😀b😁".repeat(40)],
  [/\w+/g, "ሴ two-byte 噸 string ".repeat(30)],
  [/o/g, many],
];

for (var iter = 0; iter < 30; iter++) {
  for (var [re, s] of cases) {
    assertEq(String(s.match(re)), String(referenceMatch(re, s)));
    assertEq(s.replace(re, "#"), referenceReplace(re, s, "#"));
    assertEq(re.lastIndex, 0);
  }
}

// Interleave searches with the same regexp on different strings, and
// different regexps on the same string.
var re1 = /\d+/g;
var re2 = /\d+/g;
var s1 = many;
var s2 = many.replace(/\d/g, "9");
for (var i = 0; i < 100; i++) {
  assertEq(String(s1.match(re1)), String(referenceMatch(re1, s1)));
  assertEq(String(s2.match(re1)), String(referenceMatch(re1, s2)));
  assertEq(String(s1.match(re2)), String(referenceMatch(re2, s1)));
}

// RegExpStatics reflect the last match.
for (var i = 0; i < 100; i++) {
  "a1 b2 c3".replace(/(\w)(\d)/g, "x");
  assertEq(RegExp.lastMatch, "c3");
  assertEq(RegExp.$1, "c");
  assertEq(RegExp.$2, "3");
  assertEq(RegExp.leftContext, "a1 b2 ");

  many.match(/w(\d+)/g);
  assertEq(RegExp.$1, "299");
}

// Check global match and replace under frequent GC.
if (typeof gczeal === "function") {
  gczeal(2, 50);
  for (var i = 0; i < 20; i++) {
    var s = many + i;
    assertEq(String(s.match(/\w+/g)), String(referenceMatch(/\w+/g, s)));
    assertEq(s.replace(/(\w)(\d)/g, "#"), referenceReplace(/(\w)(\d)/g, s, "#"));
  }
  gczeal(0);
}
