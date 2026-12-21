/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_panManySVGShapes.js",
  description:
    "Audit a11y performance when panning an SVG workspace containing 2000 transformed groups, each with an ARIA labelled path. Modelled on the Blockly workspace in bug 2059322.",
});

const NAMESPACE_URI = "http://www.w3.org/2000/svg";
const NUM_PAN_STEPS = 20;
// We try to distribute the shapes evenly throughout the "workspace" so each
// pan causes the same number of new shapes to be painted.
const SHAPES_PER_ROW = 40;
const COLUMN_WIDTH = 15;
const ROW_HEIGHT = 8;
// This is the path describing a 10x5 rectangle
const SHAPE_PATH = "M0 0h10v5h-10z";

addAccessibleTask(
  `<svg id="workspace" width="600" height="400" viewBox="0 0 600 400"
        style="display:none;">
     <g id="canvas"></g>
   </svg>`,
  async function testPanManySVGShapes(browser) {
    info(`Adding ${MEDIUM_NODE_COUNT} shapes to the workspace`);
    const workspaceShown = waitForEvent(EVENT_SHOW, "workspace");
    // We populate the workspace while it is hidden so that we get a single show
    // event rather than one per shape. This keeps the cost of the show events
    // out of the panning measurement below.
    await invokeContentTask(
      browser,
      [
        NAMESPACE_URI,
        MEDIUM_NODE_COUNT,
        SHAPES_PER_ROW,
        COLUMN_WIDTH,
        ROW_HEIGHT,
        SHAPE_PATH,
      ],
      (namespaceURI, numShapes, shapesPerRow, columnWidth, rowHeight, path) => {
        const canvas = content.document.getElementById("canvas");
        for (let i = 0; i < numShapes; i++) {
          const group = content.document.createElementNS(namespaceURI, "g");
          // Lay the shapes out in a grid, left to right, top to bottom.
          const x = (i % shapesPerRow) * columnWidth;
          const y = Math.floor(i / shapesPerRow) * rowHeight;
          group.setAttribute("transform", `translate(${x}, ${y})`);
          const shape = content.document.createElementNS(namespaceURI, "path");
          shape.setAttribute("d", path);
          // This ensures each element gets an accessible
          shape.setAttribute("aria-label", `block ${i}`);
          group.append(shape);
          canvas.append(group);
        }
        content.document
          .getElementById("workspace")
          .style.removeProperty("display");
      }
    );
    info("Waiting for the workspace's show event");
    await workspaceShown;

    await timeThis(async () => {
      info(`Panning the workspace ${NUM_PAN_STEPS} times`);
      for (let step = 0; step < NUM_PAN_STEPS; step++) {
        await invokeContentTask(browser, [step], panStep => {
          const canvas = content.document.getElementById("canvas");
          // On each pan, translate the canvas so new shapes are in view
          canvas.setAttribute("transform", `translate(${panStep}, ${panStep})`);
        });
        // Each pan will generate a repaint. Wait for that paint to finish
        // before we pan again.
        await waitForContentPaint(browser);
      }
    });
  }
);
