const options = {scope: "DifferentProcess"};

function checkPayload(value, expected) {
    const clone = serialize(value, undefined, options);
    assertEq(deserialize(clone), value);

    // Skip the clone header and the tag/length word.
    const bytes = new Uint8Array(clone.arraybuffer, 16);
    assertEq(bytes.length, (expected.length + 7) & ~7);
    for (let i = 0; i < bytes.length; i++) {
        assertEq(bytes[i], i < expected.length ? expected[i] : 0);
    }
}

checkPayload("", []);
checkPayload("\xE9", [0xE9]);
checkPayload(0n, []);
checkPayload(1n, [1]);
checkPayload(0x0123456789ABCDEFFEDCBA9876543210n, [
    0x10, 0x32, 0x54, 0x76, 0x98, 0xBA, 0xDC, 0xFE,
    0xEF, 0xCD, 0xAB, 0x89, 0x67, 0x45, 0x23, 0x01,
]);

const str = "\u1234\0\uD800\uDC00";
const bytes = [0x34, 0x12, 0, 0, 0, 0xD8, 0, 0xDC];
for (let n = 1; n <= str.length; n++) {
    checkPayload(str.slice(0, n), bytes.slice(0, 2 * n));
}

// Use distinct code units so a duplicated or misplaced segment is visible.
const units = Array.from({length: 4096}, (_, i) => 0x100 + i);
units.push(0xDC00);
const longString = String.fromCharCode(...units);
checkPayload(longString, units.flatMap(c => [c & 0xFF, c >> 8]));

const values = {[longString]: "a", b: "\u1234", c: 1n, tail: 42};
const copy = deserialize(serialize(values, undefined, options));
for (const key of Object.keys(values)) {
    assertEq(copy[key], values[key]);
}
