/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Canvas readback through APIs other than toDataURL(), toBlob(),
 * getImageData() and readPixels() is attributed to its own source in the
 * canvas fingerprinting telemetry.
 */

"use strict";

const EMPTY_PAGE =
  getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content",
    "https://example.com"
  ) + "empty.html";

// KnownText_3 in CanvasFeatureUsage, reported as the exponent of its bit.
const KNOWN_TEXT_KEY = "2";
const DRAW_KNOWN_TEXT = `
  function knownTextCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 200;
    const ctx = canvas.getContext("2d");
    ctx.font = "16pt Arial";
    ctx.fillText("<@nv45. F1n63r,Pr1n71n6!", 20, 40);
    return canvas;
  }
`;

// The source label of a page whose only canvas readback is one of the APIs
// below, as a decimal string of its CanvasUsageSource bit.
async function knownTextSourceCount(aPageScript, aSourceBit) {
  Services.fog.testResetFOG();
  const windowDestroyed = BrowserUtils.promiseObserved(
    "window-global-destroyed"
  );
  await BrowserTestUtils.withNewTab(EMPTY_PAGE, async browser => {
    await SpecialPowers.spawn(
      browser,
      [DRAW_KNOWN_TEXT + aPageScript],
      async src => {
        await content.eval(src);
      }
    );
  });
  await windowDestroyed;

  const metric =
    Glean.contentblocking.canvasFingerprintingTypeTextBySourcePerTab2;
  await TestUtils.waitForCondition(
    () => metric.get(KNOWN_TEXT_KEY, aSourceBit).testGetValue() > 0,
    `Waiting for source ${aSourceBit}`
  );
  return metric.get(KNOWN_TEXT_KEY, aSourceBit).testGetValue();
}

add_task(async function test_capture_stream() {
  is(
    await knownTextSourceCount(
      `window.stream = knownTextCanvas().captureStream();`,
      String(2 ** 40)
    ),
    1,
    "captureStream() is reported as MainThread_Canvas_captureStream"
  );
});
