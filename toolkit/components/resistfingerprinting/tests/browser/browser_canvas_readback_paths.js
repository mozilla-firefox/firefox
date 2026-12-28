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
