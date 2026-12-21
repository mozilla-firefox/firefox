/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* import-globals-from ../../mochitest/role.js */
loadScripts({ name: "role.js", dir: MOCHITESTS_DIR });

/**
 * Test that SVG elements get generic Accessibles for transforms when they have
 * children, but not for other styles that force generic Accessibles in HTML.
 */
addAccessibleTask(
  `
<svg id="svg" width="400" height="300">
  <g id="transformed" transform="translate(100, 50)">
    <rect aria-label="a" width="20" height="10"/>
  </g>
  <g id="untransformed">
    <rect aria-label="b" width="20" height="10"/>
  </g>
  <rect id="transformedNoChildren" aria-label="c" width="20" height="10"
        transform="translate(100, 100)"/>
  <foreignObject width="60" height="20">
    <div xmlns="http://www.w3.org/1999/xhtml"></div>
  </foreignObject>
</svg>
  `,
  async function testTransform(browser, docAcc) {
    const svg = findAccessibleChildByID(docAcc, "svg");
    testAccessibleTree(svg, {
      DIAGRAM: [
        { TEXT_CONTAINER: [{ GRAPHIC: [] }] },
        { GRAPHIC: [] },
        { GRAPHIC: [] },
      ],
    });

    info("Adding transform to untransformed");
    await contentSpawnMutation(
      browser,
      { expected: [[EVENT_REORDER, "svg"]] },
      () => {
        content.document
          .getElementById("untransformed")
          .setAttribute("transform", "translate(0, 100)");
      }
    );
    testAccessibleTree(svg, {
      DIAGRAM: [
        { TEXT_CONTAINER: [{ GRAPHIC: [] }] },
        { TEXT_CONTAINER: [{ GRAPHIC: [] }] },
        { GRAPHIC: [] },
      ],
    });
  },
  { chrome: true, topLevel: true }
);

/**
 * Test that adding a viewBox to an inner <svg> creates generic Accessibles for
 * its children which have children, since layout then transforms them.
 */
addAccessibleTask(
  `
<svg width="400" height="300">
  <svg id="inner" width="100" height="100">
    <g>
      <rect aria-label="a" width="20" height="10"/>
    </g>
  </svg>
</svg>
  `,
  async function testInnerViewBox(browser, docAcc) {
    const inner = findAccessibleChildByID(docAcc, "inner");
    testAccessibleTree(inner, {
      DIAGRAM: [{ GRAPHIC: [] }],
    });

    info("Adding viewBox to inner <svg>");
    await contentSpawnMutation(
      browser,
      { expected: [[EVENT_REORDER, "inner"]] },
      () => {
        content.document
          .getElementById("inner")
          .setAttribute("viewBox", "0 0 50 50");
      }
    );
    testAccessibleTree(inner, {
      DIAGRAM: [{ TEXT_CONTAINER: [{ GRAPHIC: [] }] }],
    });
  },
  { chrome: true, topLevel: true }
);
