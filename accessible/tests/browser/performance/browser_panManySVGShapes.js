/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_panManySVGShapes.js",
  description:
    "Audit a11y performance when panning an SVG workspace containing 2000 transformed groups nested in chains, each with an ARIA labelled path and a text label. Modelled on the Blockly workspace in bug 2059322.",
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
        const doc = content.document;
        const canvas = doc.getElementById("canvas");
        // Lay the shapes out in a grid, left to right, top to bottom. Each
        // column is a chain of nested groups, each translated relative to
        // the one above it, like connected Blockly blocks.
        //
        // cols is an array of the last row (deepest group) in each column.
        const cols = [];
        for (let i = 0; i < numShapes; i++) {
          const group = doc.createElementNS(namespaceURI, "g");
          const col = i % shapesPerRow;
          if (!cols[col]) {
            // First row for this column.
            group.setAttribute(
              "transform",
              `translate(${col * columnWidth}, 0)`
            );
            canvas.append(group);
          } else {
            // Row other than the first. Nest and translate below.
            group.setAttribute("transform", `translate(0, ${rowHeight})`);
            cols[col].append(group);
          }
          cols[col] = group;
          const shape = doc.createElementNS(namespaceURI, "path");
          shape.setAttribute("d", path);
          // This ensures each element gets an accessible
          shape.setAttribute("aria-label", `block ${i}`);
          group.append(shape);
          const label = doc.createElementNS(namespaceURI, "text");
          label.setAttribute("y", "4");
          label.setAttribute("font-size", "4");
          label.textContent = i;
          group.append(label);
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
