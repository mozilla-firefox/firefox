// |jit-test| allow-oom
var s = ensureLinearString("ሴ".repeat((1 << 30) - 2));
var N = 1000;
var classes = "[b]".repeat(N);
var re = new RegExp("^(?<=a" + classes + ")");
var warm = "a" + "b".repeat(N) + "ሴ";
for (var i = 0; i < 50; i++) {
  assertEq(re.exec(warm), null);
}
for (var i = 0; i < 20; i++) {
  assertEq(re.exec(s), null);
}
