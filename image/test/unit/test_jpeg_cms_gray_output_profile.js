/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// A grayscale JPEG with an embedded gray ICC profile, decoded with a gray
// output profile. qcms can't create a transform to a non-RGB output profile,
// so the image must be decoded without color management.

// Must run before the first image decode, because gfxPlatform reads these
// prefs once when it initializes color management.
Services.prefs.setBoolPref("layers.gpu-process.enabled", false);
Services.prefs.setBoolPref("gfx.color_management.force_srgb", false);
Services.prefs.setBoolPref("gfx.color_management.native_srgb", false);
Services.prefs.setIntPref("gfx.color_management.mode", 1);
Services.prefs.setStringPref(
  "gfx.color_management.display_profile",
  do_get_file("gray_gamma22.icc").path
);

const GRAY_LEVELS = [0, 85, 170, 255];

add_task(function test_gray_jpeg_with_gray_output_profile() {
  const imgTools = Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools);
  const file = do_get_file("gray_with_gray_icc.jpg");
  const fileStream = Cc[
    "@mozilla.org/network/file-input-stream;1"
  ].createInstance(Ci.nsIFileInputStream);
  fileStream.init(file, -1, 0, 0);
  const input = Cc["@mozilla.org/binaryinputstream;1"].createInstance(
    Ci.nsIBinaryInputStream
  );
  input.setInputStream(fileStream);
  const jpeg = new Uint8Array(input.readByteArray(input.available()));
  input.close();

  const container = imgTools.decodeImageFromArrayBuffer(
    jpeg.buffer,
    "image/jpeg"
  );
  const stream = imgTools.encodeImage(container, "image/bmp");
  const bin = Cc["@mozilla.org/binaryinputstream;1"].createInstance(
    Ci.nsIBinaryInputStream
  );
  bin.setInputStream(stream);
  const bmp = new Uint8Array(bin.readByteArray(stream.available()));
  const view = new DataView(bmp.buffer);
  const dataOffset = view.getUint32(10, true);
  const bytesPerPixel = view.getUint16(28, true) / 8;
  const pixels = GRAY_LEVELS.map((_, i) => {
    const o = dataOffset + i * bytesPerPixel;
    return [bmp[o + 2], bmp[o + 1], bmp[o]];
  });

  Assert.deepEqual(
    pixels,
    GRAY_LEVELS.map(g => [g, g, g]),
    "Gray JPEG is decoded without color management"
  );
});
