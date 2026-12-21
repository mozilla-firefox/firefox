// |jit-test| --enable-regexp-global-mode-cache; --fast-warmup

load(libdir + "eqArrayHelper.js");

function checkAtom(re, input, expectedMatches, expectedReplacement) {
  re.lastIndex = 1;
  assertEqArray(input.match(re), expectedMatches);
  assertEq(re.lastIndex, 0);

  re.lastIndex = 1;
  assertEq(input.replace(re, "#"), expectedReplacement);
  assertEq(re.lastIndex, 0);
}

const many = Array.from({ length: 300 }, (_, i) => "w" + i + " ").join("");
const twoByte = "\u0100w".repeat(65) + "\u0100";
const cases = [
  [/w/g, many, Array(300).fill("w"), many.split("w").join("#")],
  [/w1/g, many, Array(111).fill("w1"), many.split("w1").join("#")],
  [/aa/g, "aaaaa", ["aa", "aa"], "##a"],
  [/w/g, twoByte, Array(65).fill("w"), "\u0100#".repeat(65) + "\u0100"],
  [/\u0100w/g, twoByte, Array(65).fill("\u0100w"), "#".repeat(65) + "\u0100"],
  [/w/gu, "ww", ["w", "w"], "##"],
];

// End the input on a match just below, at, and above the cache capacity.
for (const count of [63, 64, 65]) {
  cases.push([
    /w/g,
    "w ".repeat(count - 1) + "w",
    Array(count).fill("w"),
    "# ".repeat(count - 1) + "#",
  ]);
}

function checkLastAtom() {
  assertEq(RegExp.lastMatch, "w1");
  assertEq(RegExp.leftContext, "left w1 gap ");
  assertEq(RegExp.rightContext, " right");
  assertEq(RegExp.$1, "");
}

const atom = /w1/g;
const input = "left w1 gap w1 right";
const noMatch = "no atom here";
for (let i = 0; i < 40; i++) {
  for (const [re, text, matches, replacement] of cases) {
    checkAtom(re, text, matches, replacement);
  }

  /(seed)/.exec("seed");
  assertEqArray(input.match(atom), ["w1", "w1"]);
  checkLastAtom();
  assertEq(input.replace(atom, "#"), "left # gap # right");
  checkLastAtom();

  assertEq(noMatch.match(atom), null);
  checkLastAtom();
  assertEq(noMatch.replace(atom, "#"), noMatch);
  checkLastAtom();
}
