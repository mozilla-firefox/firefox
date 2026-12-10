load(libdir + "asserts.js");

// Corrupted offsets for ArrayBuffers transferred in the
// DifferentProcess scope must fail cleanly.

const opts = {scope: "DifferentProcess"};

function serializeTransferred() {
  const ab = new ArrayBuffer(7);
  new Uint8Array(ab).set([1, 2, 3, 4, 5, 6, 7]);
  return serialize(ab, [ab], opts);
}

function withBytes(cb, bytes) {
  cb.arraybuffer = bytes.buffer;
  return cb;
}

const valid = new Uint8Array(serializeTransferred().arraybuffer);
const ENTRY = 24;
const EXTRA_DATA = 40;
const offset = valid[EXTRA_DATA];
const tail = valid.slice(ENTRY + offset);

{
  const cb = withBytes(serializeTransferred(), valid.slice());
  const res = deserialize(cb, opts);
  assertEq(res.byteLength, 7);
  assertEq(new Uint8Array(res)[6], 7);
}

// Unaligned offset: shift the stored ArrayBuffer by one byte so that its
// contents end exactly at EOF without the trailing padding.
{
  const bytes = new Uint8Array(valid.length - 8);
  bytes.set(valid.subarray(0, ENTRY + offset - 8));
  bytes[EXTRA_DATA] = offset - 7;
  bytes.set(tail.subarray(0, 16 + 7), ENTRY + offset - 7);
  const cb = withBytes(serializeTransferred(), bytes);
  assertThrowsInstanceOf(() => deserialize(cb, opts), Error);
}

