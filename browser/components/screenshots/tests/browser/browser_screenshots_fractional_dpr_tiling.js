/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MAX_SNAPSHOT_DIMENSION } = ChromeUtils.importESModule(
  "moz-src:///browser/components/screenshots/ScreenshotsUtils.sys.mjs"
);

const PAGE =
  "data:text/html,<body style='margin:0;background:white'>" +
  "<div style='background:rgb(255,0,0);width:5000px;height:5000px'></div>";

function findNonRedPixels(canvas) {
  let { width, height } = canvas;
  let data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
  let badColumns = new Set();
  let badRows = new Set();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let i = (y * width + x) * 4;
      if (data[i] != 255 || data[i + 1] != 0 || data[i + 2] != 0) {
        badColumns.add(x);
        badRows.add(y);
      }
    }
  }
  return { badColumns: [...badColumns], badRows: [...badRows] };
}

add_task(async function test_tiled_snapshot_fills_canvas() {
  for (let scale of ["1.02", "1.1", "1.5", "0.3"]) {
    info(`Testing scale: ${scale}`);
    await SpecialPowers.pushPrefEnv({
      set: [["layout.css.devPixelsPerPx", scale]],
    });
    await BrowserTestUtils.withNewTab(PAGE, async browser => {
      let devicePixelRatio = await SpecialPowers.spawn(
        browser,
        [],
        () => content.devicePixelRatio
      );

      let left = 13;
      let top = 7;
      let width = 2 * MAX_SNAPSHOT_DIMENSION + 52;
      let height = MAX_SNAPSHOT_DIMENSION + 76;
      let canvas = await ScreenshotsUtils.createCanvas(
        {
          left,
          top,
          right: left + width,
          bottom: top + height,
          width,
          height,
          devicePixelRatio,
        },
        browser
      );

      let { badColumns, badRows } = findNonRedPixels(canvas);
      Assert.deepEqual(
        badColumns,
        [],
        `No uncovered columns with devicePixelRatio ${devicePixelRatio} (canvas ${canvas.width}x${canvas.height})`
      );
      Assert.deepEqual(
        badRows,
        [],
        `No uncovered rows with devicePixelRatio ${devicePixelRatio} (canvas ${canvas.width}x${canvas.height})`
      );
    });
  }
});
