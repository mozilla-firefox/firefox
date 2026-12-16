// |jit-test| skip-if: getBuildConfiguration("release_or_beta")

// Without the pref, the second argument behaves as it did before: only a
// callable value is used, and anything else is ignored without being read.
// This relies on javascript.options.experimental.json_parse_options being off
// by default.

let read = false;
let options = {
  get freeze() { read = true; return true; },
  get nullPrototypeObjects() { read = true; return true; },
};
let r = JSON.parse('{"a":{"b":[1]}}', options);
assertEq(read, false);
assertEq(Object.isFrozen(r), false);
assertEq(Object.isFrozen(r.a), false);
assertEq(Object.getPrototypeOf(r), Object.prototype);
assertEq(Object.getPrototypeOf(r.a), Object.prototype);

JSON.parse("{}", {freeze: "not a boolean", nullPrototypeObjects: 1});

let revived = JSON.parse('{"a":1}', (k, v) => (k === "a" ? v + 1 : v));
assertEq(revived.a, 2);
