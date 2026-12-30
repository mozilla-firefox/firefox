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
    // The detection is sent to the parent after a main thread runnable, and
    // is only counted for the tab if it arrives before the tab closes. Another
    // round trip over the same channel makes sure it has arrived.
    await SpecialPowers.spawn(browser, [], () => {});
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

async function pageHas(aGlobalName) {
  return BrowserTestUtils.withNewTab(EMPTY_PAGE, browser =>
    SpecialPowers.spawn(
      browser,
      [aGlobalName],
      name => typeof content.wrappedJSObject[name] != "undefined"
    )
  );
}

add_task(async function test_video_frame() {
  if (!(await pageHas("VideoFrame"))) {
    ok(true, "WebCodecs is unavailable");
    return;
  }
  const source = String(2 ** 41);
  is(
    await knownTextSourceCount(
      `new VideoFrame(knownTextCanvas(), { timestamp: 0 }).close();`,
      source
    ),
    1,
    "A VideoFrame of a 2D canvas is reported as AnyThread_AnyCanvas_2D_VideoFrame"
  );
  is(
    await knownTextSourceCount(
      `(() => {
        const offscreen = new OffscreenCanvas(200, 200);
        const ctx = offscreen.getContext("2d");
        ctx.font = "16pt Arial";
        ctx.fillText("<@nv45. F1n63r,Pr1n71n6!", 20, 40);
        new VideoFrame(offscreen, { timestamp: 0 }).close();
      })()`,
      source
    ),
    1,
    "A VideoFrame of a 2D OffscreenCanvas is reported the same way"
  );
});

add_task(async function test_webgpu_copy_external_image() {
  const hasAdapter = await BrowserTestUtils.withNewTab(EMPTY_PAGE, browser =>
    SpecialPowers.spawn(browser, [], async () => {
      const gpu = content.navigator.gpu;
      return !!gpu && !!(await gpu.requestAdapter());
    })
  );
  if (!hasAdapter) {
    ok(true, "WebGPU has no adapter here");
    return;
  }
  const copyFrom = source => `(async () => {
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter.requestDevice();
    const texture = device.createTexture({
      size: [200, 200],
      format: "rgba8unorm",
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture({ source: ${source} }, { texture }, [
      200, 200,
    ]);
    await device.queue.onSubmittedWorkDone();
  })()`;
  const source = String(2 ** 45);
  is(
    await knownTextSourceCount(copyFrom("knownTextCanvas()"), source),
    1,
    "copyExternalImageToTexture() of a 2D canvas is reported as AnyThread_AnyCanvas_2D_WebGPUCopyExternalImage"
  );
  is(
    await knownTextSourceCount(
      copyFrom(`(() => {
        const offscreen = new OffscreenCanvas(200, 200);
        const ctx = offscreen.getContext("2d");
        ctx.font = "16pt Arial";
        ctx.fillText("<@nv45. F1n63r,Pr1n71n6!", 20, 40);
        return offscreen;
      })()`),
      source
    ),
    1,
    "copyExternalImageToTexture() of a 2D OffscreenCanvas is reported the same way"
  );
});
