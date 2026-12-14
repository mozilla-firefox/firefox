// Flushes deferred actions on more registers than fit inline, with captures
// that must be restored or cleared on backtrack.

const kGroups = 40;
const body = '(.)'.repeat(kGroups);

function chars(offset) {
  let s = '';
  for (let i = 0; i < kGroups; i++) {
    s += String.fromCharCode(0x100 + offset + i);
  }
  return s;
}

const s1 = chars(0);
const s2 = chars(kGroups);

function check(re, subject, iteration, tail) {
  const m = re.exec(subject);
  assertEq(m !== null, true);
  assertEq(m.length, kGroups + 2);
  for (let i = 0; i < kGroups; i++) {
    assertEq(m[i + 1], iteration === undefined ? undefined : iteration[i]);
  }
  assertEq(m[kGroups + 1], tail);
}

const greedy = new RegExp('^(?:' + body + ')*(.{3})z$');
const lazy = new RegExp('^(?:' + body + ')*?(.{3})z$');

for (const re of [greedy, lazy]) {
  check(re, s1 + s2 + 'abcz', s2, 'abc');
  check(re, s1 + 'abcz', s1, 'abc');
  check(re, 'abcz', undefined, 'abc');
  assertEq(re.exec(s1 + s2 + 'abc'), null);
}
