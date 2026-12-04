// |jit-test| --fast-warmup

// Switch statements whose cases are all string literals can dispatch on the
// length of a string discriminant. Check that they behave like strict equality
// tests in source order.

load(libdir + "asserts.js");

function atomize(s) {
  return Object.keys({[s]: 0})[0];
}

function makeSwitch(labels, defaultPos) {
  var body = "switch (s) {\n";
  for (var i = 0; i <= labels.length; i++) {
    if (i === defaultPos) {
      body += "default: return -1;\n";
    }
    if (i < labels.length) {
      body += "case " + JSON.stringify(labels[i]) + ": return " + i + ";\n";
    }
  }
  body += "}\nreturn -2;";
  return new Function("s", body);
}

function expected(labels, defaultPos, s) {
  for (var i = 0; i < labels.length; i++) {
    if (labels[i] === s) {
      return i;
    }
  }
  return defaultPos >= 0 ? -1 : -2;
}

function makeInputs(labels) {
  var inputs = [];
  for (var label of labels) {
    inputs.push(label, label + "?", "?" + label, label.slice(1));
    if (label.length > 0) {
      var same = label.slice(0, -1) + label.slice(-1);
      inputs.push(atomize(same),
                  newString(label, {twoByte: true}),
                  "?" + label.slice(1), label.slice(0, -1) + "?");
    }
  }
  inputs.push(0, 1, -0, NaN, null, undefined, true, 1n, Symbol("a"), {}, [],
              new String(labels[0]), {
                get length() { throw new Error("length getter called"); },
                toString() { throw new Error("toString called"); },
              });
  return inputs;
}

var many = [];
for (var i = 0; i < 100; i++) {
  many.push("k".repeat((i * 7) % 40) + i);
}

var lengthDispatchLabelSets = [
  // Duplicates, the empty string and two-byte strings.
  ["a", "bb", "cc", "ddd", "a", "", "ሴ噸", "\uD800", "😀",
   "abc"],
  // Lengths with gaps.
  ["a", "bb", "dddd", "eeeee", "ffffff", "a1", "b2", "ggggggg", "hhhhhhhh"],
  // Long strings.
  ["x".repeat(40), "y".repeat(40), "x".repeat(41), "z".repeat(42),
   "ሴ".repeat(43), "x".repeat(44), "q".repeat(42), "ሴ".repeat(44),
   "w".repeat(45)],
  ["a", "bb", "ccc", "dddd", "eeeee", "ffffff", "ggggggg", "hhhhhhhh",
   "iiiiiiiii"],
  // One length holds exactly half of the cases.
  ["a", "b", "c", "d", "e", "ff", "gg", "hhh", "iii", "jjjj"],
  many,
];

// Cases which keep the sequential comparisons.
var sequentialLabelSets = [
  ["aa", "bb", "cc", "dd", "ee", "ff", "gg", "hh", "ii"],
  ["a", "bb", "ccc"],
  ["a", "bb", "ccc", "dddd"],
  ["a", "bb", "ccc", "dddd", "eeeee", "ffffff", "ggggggg"],
  // Fewer cases than the minimum.
  ["a", "bb", "ccc", "dddd", "eeeee", "ffffff", "ggggggg", "hhhhhhhh"],
  ["a", "b", "c", "d", "e", "f", "g", "h", "x".repeat(100)],
  // One length holds more than half of the cases.
  ["a", "b", "c", "d", "e", "ff", "gg", "hhh", "iii"],
  // The lengths are too sparse for a table.
  ["a", "b", "c", "d", "e".repeat(16), "f".repeat(16), "g".repeat(16),
   "h".repeat(16), "i".repeat(8)],
  ["a", "bb", "ccc", "dddd", "eeeee", "ffffff", "ggggggg", "hhhhhhhh",
   "x".repeat(40000)],
];

for (var labels of [...lengthDispatchLabelSets, ...sequentialLabelSets]) {
  var inputs = makeInputs(labels);
  const ropeInputs = labels.filter(label => label.length >= 40).flatMap(
    label => [label, label + "?", label.slice(1), "?" + label.slice(1)]);
  for (var defaultPos of [-1, 0, labels.length >> 1, labels.length]) {
    var f = makeSwitch(labels, defaultPos);
    if (typeof disassemble === "function") {
      assertEq(disassemble(f).includes("TableSwitch"),
               lengthDispatchLabelSets.includes(labels));
    }
    var results = inputs.map(input => expected(labels, defaultPos, input));
    const ropeResults = ropeInputs.map(
      input => expected(labels, defaultPos, input));
    for (var iter = 0; iter < 20; iter++) {
      for (var j = 0; j < inputs.length; j++) {
        assertEq(f(inputs[j]), results[j]);
      }
      for (let j = 0; j < ropeInputs.length; j++) {
        // The reference comparison must not flatten the rope before the switch.
        const input = ropeInputs[j];
        assertEq(f(newRope(input[0], input.slice(1))), ropeResults[j]);
      }
    }
  }
}

function fallthrough(s) {
  var r = "";
  switch (s) {
    case "x":
      r += "x";
    case "yy":
      r += "y";
    default:
      r += "d";
    case "zzz":
      r += "z";
      break;
    case "fffff":
    case "gggggg":
    case "hhhhhhh":
    case "iiiiiiii":
    case "jjjjjjjjj":
    case "ww" + "ww":
      r += "w";
  }
  return r;
}

function lexical(s) {
  switch (s) {
    case "a":
    case "aaaaa":
      let x = "A";
      return () => x;
    case "bb":
    case "bbbbbb":
      return () => x;
    case "ccc":
    case "ccccccc":
      const y = "C";
      return () => y;
    case "dddd":
    case "dddddddd":
    case "ddddddddd":
      return () => y;
  }
  return null;
}

let caseEvaluations = 0;
function mixed(s) {
  switch (s) {
    case "a":
      return 1;
    case "bb":
      return 2;
    case (++caseEvaluations, "ccc"):
      return 3;
    case "dddd":
    case "eeeee":
    case "ffffff":
    case "ggggggg":
    case "hhhhhhhh":
    case "iiiiiiiii":
      return 4;
  }
  return 0;
}

function* generator(s, n) {
  yield "start";
  switch (s) {
    case "a":
    case "aaaaa":
      switch (n) {
        case 0:
          yield "a0";
        case 1:
          yield "a1";
          break;
        case 2:
          yield "a2";
      }
      break;
    case "bb":
    case "bbbbbb":
      yield "bb";
    case "ccc":
    case "ccccccc":
      yield "ccc";
      break;
    case "dddd":
    case "dddddddd":
    case "ddddddddd":
      yield "dddd";
  }
  yield "end";
}

for (var i = 0; i < 200; i++) {
  assertEq(fallthrough("x"), "xydz");
  assertEq(fallthrough("yy"), "ydz");
  assertEq(fallthrough("zzz"), "z");
  assertEq(fallthrough("wwww"), "w");
  assertEq(fallthrough("fffff"), "w");
  assertEq(fallthrough("ww"), "dz");
  assertEq(fallthrough(1), "dz");
  assertEq(fallthrough(undefined), "dz");

  assertEq(lexical("a")(), "A");
  assertEq(lexical("aaaaa")(), "A");
  assertEq(lexical("ccc")(), "C");
  assertThrowsInstanceOf(lexical("bb"), ReferenceError);
  assertThrowsInstanceOf(lexical("bbbbbb"), ReferenceError);
  assertThrowsInstanceOf(lexical("dddd"), ReferenceError);
  assertEq(lexical("eeeee"), null);

  caseEvaluations = 0;
  assertEq(mixed("a"), 1);
  assertEq(caseEvaluations, 0);
  assertEq(mixed("dddd"), 4);
  assertEq(caseEvaluations, 1);
  assertEq(mixed(null), 0);
  assertEq(caseEvaluations, 2);

  assertEq([...generator("a", 0)].join(), "start,a0,a1,end");
  assertEq([...generator("a", 1)].join(), "start,a1,end");
  assertEq([...generator("a", 2)].join(), "start,a2,end");
  assertEq([...generator("aaaaa", 2)].join(), "start,a2,end");
  assertEq([...generator("a", 3)].join(), "start,end");
  assertEq([...generator("bb")].join(), "start,bb,ccc,end");
  assertEq([...generator("ccc")].join(), "start,ccc,end");
  assertEq([...generator("dddd")].join(), "start,dddd,end");
  assertEq([...generator("dddddddd")].join(), "start,dddd,end");
  assertEq([...generator("eeeee")].join(), "start,end");
}
