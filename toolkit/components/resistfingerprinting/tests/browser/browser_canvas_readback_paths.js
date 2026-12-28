/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Pixels of a canvas get the same protections whichever API reads them back.
 */

"use strict";

const TOP = "https://example.com";
const emptyPage =
  getRootDirectory(gTestPath).replace("chrome://mochitests/content", TOP) +
  "empty.html";

const PROMPT_OVERRIDES =
  "-AllTargets,+CanvasImageExtractionPrompt," +
  "+CanvasExtractionFromThirdPartiesIsBlocked," +
  "+CanvasExtractionBeforeUserInputIsBlocked";

const RANDOMIZATION_OVERRIDES = "-AllTargets,+CanvasRandomization";

const EFFICIENT_OVERRIDES = "-AllTargets,+EfficientCanvasRandomization";

// Defines draw2d(), make2dCanvas() and classify() in the page.
const PAGE_HELPERS = `
  const W = 16, H = 16;
  function draw2d(ctx) {
    ctx.fillStyle = "rgb(255, 0, 0)";
    ctx.fillRect(0, 0, W / 2, H);
    ctx.fillStyle = "rgb(0, 0, 255)";
    ctx.fillRect(W / 2, 0, W / 2, H);
  }
  function make2dCanvas() {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    draw2d(c.getContext("2d"));
    return c;
  }
  // "exact", "randomized" (two lowest bits changed) or "placeholder".
  // aBGR is for BGRA ordered data.
  function classify(data, aBGR = false, aStride = W * 4) {
    let exact = true;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const left = x < W / 2;
        let exp = left ? [255, 0, 0, 255] : [0, 0, 255, 255];
        if (aBGR) {
          exp = [exp[2], exp[1], exp[0], exp[3]];
        }
        for (let c = 0; c < 4; c++) {
          const d = Math.abs(data[y * aStride + x * 4 + c] - exp[c]);
          if (d > 3) {
            return "placeholder";
          }
          exact &&= d == 0;
        }
      }
    }
    return exact ? "exact" : "randomized";
  }
`;

async function runInPage(browser, source) {
  const json = await SpecialPowers.spawn(
    browser,
    [PAGE_HELPERS + source],
    src => content.wrappedJSObject.eval(src)
  );
  return JSON.parse(json);
}

// Runs aTask with the given fingerprinting overrides. The prefs are popped and
// the canvas permissions removed even when aTask fails, so that a failure
// doesn't leak into the following tasks.
async function withOverrides(overrides, aTask) {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["privacy.baselineFingerprintingProtection", false],
      ["privacy.fingerprintingProtection", true],
      ["privacy.fingerprintingProtection.overrides", overrides],
    ],
  });
  try {
    await aTask();
  } finally {
    Services.perms.removeByType("canvas");
    await SpecialPowers.popPrefEnv();
  }
}

function setTopPermission(action) {
  Services.perms.addFromPrincipal(
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(TOP),
    "canvas",
    action
  );
}

add_task(async function test_transferred_canvas_encoding_is_randomized() {
  await withOverrides(EFFICIENT_OVERRIDES, async () => {
    await BrowserTestUtils.withNewTab(emptyPage, async browser => {
      const result = await runInPage(
        browser,
        `(async () => {
          const c = document.createElement("canvas");
          c.width = W;
          c.height = H;
          document.body.appendChild(c);
          const offscreen = c.transferControlToOffscreen();
          const worker = new Worker(URL.createObjectURL(new Blob([
            "onmessage = e => {" +
            "  const ctx = e.data.getContext('2d');" +
            "  ctx.fillStyle = 'rgb(255, 0, 0)'; ctx.fillRect(0, 0, 8, 16);" +
            "  ctx.fillStyle = 'rgb(0, 0, 255)'; ctx.fillRect(8, 0, 8, 16);" +
            "  postMessage(0);" +
            "};",
          ])));
          await new Promise(resolve => {
            worker.onmessage = resolve;
            worker.postMessage(offscreen, [offscreen]);
          });
          await new Promise(resolve => requestAnimationFrame(resolve));
          await new Promise(resolve => requestAnimationFrame(resolve));
          const png = atob(c.toDataURL("image/png").split(",")[1]);
          return JSON.stringify({ chunk: png.includes("deBG") });
        })()`
      );
      ok(
        result.chunk,
        "toDataURL() of a transferred canvas is randomized like other canvases"
      );
    });
  });
});

add_task(async function test_point_queries() {
  await withOverrides(PROMPT_OVERRIDES, async () => {
    const query = `(() => {
      const path = new Path2D();
      path.rect(0, 0, 8, 8);
      const ctx = make2dCanvas().getContext("2d");
      const offscreen = new OffscreenCanvas(W, H).getContext("2d");
      offscreen.rect(0, 0, 8, 8);
      return JSON.stringify({
        path2d: ctx.isPointInPath(path, 4, 4),
        stroke2d: ctx.isPointInStroke(path, 0, 4),
        offscreen: offscreen.isPointInPath(4, 4),
      });
    })()`;

    await BrowserTestUtils.withNewTab(emptyPage, async browser => {
      const result = await runInPage(browser, query);
      ok(!result.path2d, "isPointInPath(Path2D) is blocked without permission");
      ok(
        !result.stroke2d,
        "isPointInStroke(Path2D) is blocked without permission"
      );
      ok(!result.offscreen, "OffscreenCanvas isPointInPath() is blocked");
    });

    setTopPermission(Services.perms.ALLOW_ACTION);
    await BrowserTestUtils.withNewTab(emptyPage, async browser => {
      const result = await runInPage(browser, query);
      ok(result.path2d, "isPointInPath(Path2D) answers with permission");
      ok(result.stroke2d, "isPointInStroke(Path2D) answers with permission");
      ok(result.offscreen, "OffscreenCanvas isPointInPath() honors permission");
    });
  });
});

add_task(async function test_webgpu_copy_of_canvas() {
  await withOverrides(PROMPT_OVERRIDES, async () => {
    await BrowserTestUtils.withNewTab(emptyPage, async browser => {
      const result = await runInPage(
        browser,
        `(async () => {
          const adapter = navigator.gpu && (await navigator.gpu.requestAdapter());
          if (!adapter) {
            return JSON.stringify({ skip: true });
          }
          const device = await adapter.requestDevice();
          async function readThroughTexture(source) {
            const texture = device.createTexture({
              size: [W, H],
              format: "rgba8unorm",
              usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC |
                     GPUTextureUsage.RENDER_ATTACHMENT,
            });
            device.queue.copyExternalImageToTexture({ source }, { texture },
                                                    [W, H]);
            const bytesPerRow = 256;
            const buffer = device.createBuffer({
              size: bytesPerRow * H,
              usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
            });
            const encoder = device.createCommandEncoder();
            encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow },
                                        [W, H]);
            device.queue.submit([encoder.finish()]);
            await buffer.mapAsync(GPUMapMode.READ);
            const data = new Uint8Array(buffer.getMappedRange()).slice();
            buffer.unmap();
            return classify(data, false, bytesPerRow);
          }
          const canvas = make2dCanvas();
          return JSON.stringify({
            canvas: await readThroughTexture(canvas),
            bitmap: await readThroughTexture(await createImageBitmap(canvas)),
          });
        })()`
      );
      if (result.skip) {
        info("No WebGPU adapter is available");
        return;
      }
      is(result.canvas, "placeholder", "WebGPU copy of a canvas");
      is(result.bitmap, "placeholder", "WebGPU copy of an ImageBitmap of one");
    });
  });
});

const VIDEO_FRAME_SOURCES = `
  async function frameClass(source) {
    const frame = new VideoFrame(source, { timestamp: 0 });
    const buf = new Uint8Array(frame.allocationSize());
    const layout = await frame.copyTo(buf);
    const bgr = frame.format.startsWith("BGR");
    frame.close();
    return classify(buf, bgr, layout[0].stride);
  }
  async function allFrameClasses() {
    if (typeof VideoFrame == "undefined") {
      return { skip: true };
    }
    const canvas = make2dCanvas();
    const offscreen = new OffscreenCanvas(W, H);
    draw2d(offscreen.getContext("2d"));
    const transferred = new OffscreenCanvas(W, H);
    draw2d(transferred.getContext("2d"));
    const bitmap = await createImageBitmap(canvas);
    const pattern = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      pattern.set(i % W < W / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    }
    const imageData = new ImageData(pattern, W, H);
    return {
      canvas: await frameClass(canvas),
      offscreen: await frameClass(offscreen),
      bitmap: await frameClass(bitmap),
      bitmapOfBitmap: await frameClass(await createImageBitmap(bitmap)),
      transferred: await frameClass(transferred.transferToImageBitmap()),
      imageData: await frameClass(await createImageBitmap(imageData)),
    };
  }
`;

add_task(async function test_video_frames_of_canvases() {
  await withOverrides(PROMPT_OVERRIDES, async () => {
    await BrowserTestUtils.withNewTab(emptyPage, async browser => {
      const result = await runInPage(
        browser,
        VIDEO_FRAME_SOURCES +
          `allFrameClasses().then(r => JSON.stringify(r),
                                  e => JSON.stringify({ error: String(e) }))`
      );
      if (result.skip) {
        info("WebCodecs is unavailable");
        return;
      }
      ok(!result.error, `No exception: ${result.error}`);
      for (const source of [
        "canvas",
        "offscreen",
        "bitmap",
        "bitmapOfBitmap",
        "transferred",
      ]) {
        is(result[source], "placeholder", `VideoFrame of ${source}`);
      }
      is(result.imageData, "exact", "VideoFrame of pixels not from a canvas");
    });
  });

  await withOverrides(RANDOMIZATION_OVERRIDES, async () => {
    await BrowserTestUtils.withNewTab(emptyPage, async browser => {
      const result = await runInPage(
        browser,
        VIDEO_FRAME_SOURCES +
          `allFrameClasses().then(r => JSON.stringify(r),
                                  e => JSON.stringify({ error: String(e) }))`
      );
      if (result.skip) {
        return;
      }
      for (const source of ["canvas", "offscreen", "bitmap"]) {
        is(result[source], "randomized", `Randomized VideoFrame of ${source}`);
      }
    });
  });
});
