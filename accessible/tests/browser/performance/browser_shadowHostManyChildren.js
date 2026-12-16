/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_shadowHostManyChildren.js",
  description:
    "Audit a11y performance when updating a large shadow tree whose host has many unslotted children.",
  // Deterministic, and quadratic in the regression this guards.
  alertMetrics: ["A11Y_ContentRemovedNode_Count_content"],
});

addAccessibleTask(
  `<div id="host" role="group"></div>`,
  async function testShadowHostManyChildren(browser) {
    info(`Attaching a shadow tree of ${MEDIUM_NODE_COUNT} nodes`);
    let hostReordered = waitForEvent(EVENT_REORDER, "host");
    await invokeContentTask(browser, [MEDIUM_NODE_COUNT], count => {
      const doc = content.document;
      const host = doc.getElementById("host");
      // Light children that aren't slotted, like the options of a moz-select.
      for (let c = 0; c < count; ++c) {
        host.append(doc.createElement("span"));
      }
      const wrapper = doc.createElement("span");
      wrapper.id = "wrapper";
      for (let c = 0; c < count; ++c) {
        const child = doc.createElement("span");
        child.textContent = c;
        wrapper.append(child);
      }
      host.attachShadow({ mode: "open" }).append(wrapper);
    });
    await hostReordered;

    await timeThis(async () => {
      info("Adding a click listener inside the shadow tree");
      hostReordered = waitForEvent(EVENT_REORDER, "host");
      await invokeContentTask(browser, [], () => {
        content.document
          .getElementById("host")
          .shadowRoot.getElementById("wrapper")
          .addEventListener("click", () => {});
      });
      info("Waiting for the wrapper to be inserted");
      await hostReordered;
    });
  }
);
