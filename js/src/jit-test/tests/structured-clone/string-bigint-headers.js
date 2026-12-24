function checkHeader(value, expected, scope = "DifferentProcess") {
    const clone = serialize(value, undefined, {scope});
    const data = new DataView(clone.arraybuffer).getUint32(8, true);
    assertEq(data, expected);
    const copy = deserialize(clone);
    assertEq(typeof copy, typeof value);
    assertEq(copy.valueOf(), value.valueOf());
}

checkHeader("abc", 0x80000003);
checkHeader("\u1234\uD800", 2);
checkHeader(Object("\u1234"), 1);

function checkBufferedString() {
    const str = newString("x".repeat(64), {newStringBuffer: true, tenured: true});
    checkHeader(str, 0xC0000040, "SameProcess");
    checkHeader(str, 0x80000040);
}
checkBufferedString();

checkHeader(0n, 0);
checkHeader(1n, 1);
checkHeader(Object(-1n), 0x80000001);

const digits = 16 / getBuildConfiguration("pointer-byte-size");
checkHeader(-(1n << 127n), 0x80000000 + digits);
