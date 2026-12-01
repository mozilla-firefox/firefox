/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PERFSTATS_METRICS = [
  "DoInitialUpdate",
  "ProcessQueuedCacheUpdate",
  "ContentRemovedNode",
  "ContentRemovedAcc",
  "PruneOrInsertSubtree",
  "ShutdownChildrenInSubtree",
  "ShowEvent",
  "RecvCache",
  "ProcessShowEvent",
  "CoalesceEvents",
  "CoalesceMutationEvents",
  "ProcessHideEvent",
  "SendCache",
  "WillRefresh",
  "AccessibilityServiceInit",
  "PlatformShowHideEvent",
];

// eslint-disable-next-line no-unused-vars
const perfMetadata = {
  owner: "Accessibility Team",
  name: "browser_shadowHostManyChildren.js",
  description:
    "Audit a11y performance when updating a large shadow tree whose host has many unslotted children.",
  options: {
    default: {
      extra_args: ["headless"],
      manifest: "perftest.toml",
      manifest_flavor: "browser-chrome",
      perfherder: true,
      perfherder_metrics: [
        // Total time for the entire run (this probe is not process specific)
        { name: "A11Y_TotalTime", unit: "ms", shouldAlert: true },
        ...["parent", "content"].flatMap(process =>
          PERFSTATS_METRICS.flatMap(metric => [
            {
              name: `A11Y_${metric}_${process}`,
              unit: "ms",
              shouldAlert: false,
            },
            {
              name: `A11Y_${metric}_Count_${process}`,
              unit: "iterations",
              // Deterministic, and quadratic in the regression this guards.
              shouldAlert:
                metric == "ContentRemovedNode" && process == "content",
            },
          ])
        ),
      ],
      try_platform: ["linux", "mac", "win"],
      verbose: true,
    },
  },
};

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
