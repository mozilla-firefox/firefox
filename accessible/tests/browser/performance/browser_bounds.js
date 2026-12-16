/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_bounds.js",
  description:
    "Audit a11y performance when computing bounds for a framed (non-display:contents) accessible with 10000 children. Baseline counterpart to browser_displayContentsBounds.js.",
});

addAccessibleTask(
  `<div id="container" role="group" style="display:none;"></div>`,
  async function testBounds(browser, accDoc) {
    info(`Adding ${LARGE_NODE_COUNT} children to framed container`);
    const containerShown = waitForEvent(EVENT_SHOW, "container");
    // We add the nodes to the container while it is hidden to
    // ensure we produce a single show event.
    // This makes the perf comparison more straightforward, i.e.
    // the perf cost of this test isn't drowned out by the show event cost.
    await invokeContentTask(browser, [LARGE_NODE_COUNT], count => {
      const container = content.document.getElementById("container");
      for (let c = 0; c < count; ++c) {
        const child = content.document.createElement("div");
        child.textContent = c;
        container.append(child);
      }
      container.style.removeProperty("display");
    });
    await containerShown;
    info("Container shown, starting bounds measurement");

    const container = findAccessibleChildByID(accDoc, "container");
    await timeThis(async () => {
      const x = {};
      const y = {};
      const w = {};
      const h = {};
      for (let i = 0; i < 100; i++) {
        // Query bounds on the container to exercise the child traversal
        // Do this 100 times to exacerbate the effect :)
        container.getBounds(x, y, w, h);
      }
    });
  }
);
