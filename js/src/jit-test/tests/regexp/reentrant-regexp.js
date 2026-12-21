// |jit-test| --enable-regexp-global-mode-cache

const outer = /[a-z]+/gi;
const inner = /\d+/g;
const s = "abc123def456";
var result = s.replace(outer, (m) => {
  // Re-enter: run another regex while replace is mid-iteration
  const nums = (m.match(inner) || []).join("-");
  return nums ? `[${m}:${nums}]` : `[${m}]`;
});

assertEq(result, "[abc]123[def]456");

const re = /\w+/g;
result ="a b".replace(re, (m) => {
  // This mutates re.lastIndex and can mess up the outer iteration
  re.test("zzz");
  return m.toUpperCase();
});

assertEq(result, "A B");
