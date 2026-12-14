/**
 * Decodes the single-frame quadrants test files and checks the resulting
 * VideoFrame. Shared by test_videoFrame_remote_decode.html and its worker.
 */
/* global WIDTH, HEIGHT, checkFormatMatchesPlanes */
const TEST_FILES = [
  {
    name: "vp9",
    src: "quadrants-vp9.ivf",
    codec: "vp09.00.10.08",
    chunk: parseSingleFrameIvf,
  },
  {
    name: "h264",
    src: "quadrants-h264.annexb",
    codec: "avc1.42001E",
    chunk: buffer => buffer,
  },
];

// The formats a software-decoded frame is expected to report per platform.
// VideoToolbox returns IOSurfaces even in software mode; they read back as RGB.
const EXPECTED_FORMATS = {
  Linux: { vp9: ["I420"], h264: ["I420"] },
  WINNT: { vp9: ["I420"], h264: ["I420"] },
  Darwin: { vp9: ["I420"], h264: ["BGRX"] },
};

function parseSingleFrameIvf(buffer) {
  const view = new DataView(buffer);
  is(
    String.fromCharCode(...new Uint8Array(buffer, 0, 4)),
    "DKIF",
    "IVF signature"
  );
  const headerSize = view.getUint16(6, true);
  const frameSize = view.getUint32(headerSize, true);
  return buffer.slice(headerSize + 12, headerSize + 12 + frameSize);
}

async function decodeTestFile(testFile) {
  const config = {
    codec: testFile.codec,
    codedWidth: WIDTH,
    codedHeight: HEIGHT,
    hardwareAcceleration: "prefer-software",
  };
  const support = await VideoDecoder.isConfigSupported(config);
  if (!support.supported) {
    info(`${testFile.name}: ${testFile.codec} is not supported here`);
    return null;
  }

  const response = await fetch(testFile.src);
  ok(response.ok, `${testFile.name}: ${testFile.src} loaded`);
  const data = testFile.chunk(await response.arrayBuffer());

  const frames = [];
  const errors = [];
  const decoder = new VideoDecoder({
    output: frame => frames.push(frame),
    error: e => errors.push(e),
  });
  decoder.configure(config);
  decoder.decode(new EncodedVideoChunk({ type: "key", timestamp: 0, data }));
  await decoder.flush();
  decoder.close();

  is(errors.length, 0, `${testFile.name}: no decoder errors`);
  is(frames.length, 1, `${testFile.name}: one decoded frame`);
  return frames[0];
}

// Returns false if the codec is not supported here.
async function checkFrameFromTestFile(testFile, expectedFormats, label) {
  const frame = await decodeTestFile(testFile);
  if (!frame) {
    return false;
  }
  info(`${label}: format ${frame.format}`);
  ok(
    expectedFormats.includes(frame.format),
    `${label}: format ${frame.format} is one of ${expectedFormats}`
  );
  is(frame.codedWidth, WIDTH, `${label}: coded width`);
  is(frame.codedHeight, HEIGHT, `${label}: coded height`);
  await checkFormatMatchesPlanes(frame, label);
  frame.close();
  return true;
}
