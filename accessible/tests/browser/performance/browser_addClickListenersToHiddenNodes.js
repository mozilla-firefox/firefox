/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const A11Y_FEATURES = [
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
  name: "browser_addClickListenersToHiddenNodes.js",
  description:
    "Audit a11y performance when adding click listeners to 10000 hidden nodes.",
  options: {
    default: {
      extra_args: ["headless"],
      manifest: "perftest.toml",
      manifest_flavor: "browser-chrome",
      perfherder: true,
      perfherder_metrics: [
        { name: "A11Y_TotalTime", unit: "ms", shouldAlert: true },
        ...["parent", "content"].flatMap(process => [
          ...A11Y_FEATURES.map(feature => ({
            name: `A11Y_${feature}_${process}`,
            unit: "ms",
            shouldAlert: false,
          })),
          ...A11Y_FEATURES.map(feature => ({
            name: `A11Y_${feature}_Count_${process}`,
            unit: "iterations",
            shouldAlert: false,
          })),
        ]),
      ],
      try_platform: ["linux", "mac", "win"],
      verbose: true,
    },
  },
};

addAccessibleTask(``, async function testClickListenersOnHiddenNodes(browser) {
  info("Setting up many hidden nodes");
  let showEvt = waitForEvent(EVENT_SHOW, "container");
  await invokeContentTask(browser, [LARGE_NODE_COUNT], count => {
    content.document.body.innerHTML =
      `<div id="container" role="group">` +
      `<div style="display: none;">` +
      Array.from(new Array(count), () => `<span>hidden</span>`).join(" ") +
      `</div><span id="sentinel">sentinel</span></div>`;
  });
  info("Waiting for show event");
  await showEvt;

  await timeThis(async () => {
    info("Adding click listeners to hidden nodes, then to a rendered one");
    // The listener changes are processed in the order they were made, so the
    // sentinel's show event means the hidden nodes have been processed.
    const sentinelShown = waitForEvent(EVENT_SHOW, "sentinel");
    await invokeContentTask(browser, [], () => {
      for (const span of content.document.querySelectorAll(
        "#container > div > span"
      )) {
        span.addEventListener("click", () => {});
      }
      content.document
        .getElementById("sentinel")
        .addEventListener("click", () => {});
    });
    await sentinelShown;
    info("Done adding click listeners");
  });
});
