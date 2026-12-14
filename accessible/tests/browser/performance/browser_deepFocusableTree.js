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
  name: "browser_deepFocusableTree.js",
  description:
    "Audit a11y performance when querying states in a deeply nested tree where all items are focusable.",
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

const DEPTH = 9;
const LEAF_COUNT = 4;
const ITERATIONS = 10000;

function buildTree() {
  let markup = "";
  for (let l = 0; l < LEAF_COUNT; ++l) {
    markup += `<div id="leaf${l}" role="treeitem" tabindex="0">l${l}</div>`;
  }
  for (let level = DEPTH - 1; level >= 0; --level) {
    markup =
      `<div role="treeitem" aria-expanded="true" tabindex="-1">a${level}` +
      `<div role="group">${markup}</div></div>`;
  }
  return `<div id="tree" role="tree">${markup}</div>`;
}

// Bug 2057395: Each focusable item walks its ancestors calling State() to
// propagate the unavailable state. When the ancestors are focusable too, this
// recurses through every ancestor.
addAccessibleTask(
  buildTree(),
  async function testDeepFocusableTree(browser, docAcc) {
    const leaves = [];
    for (let l = 0; l < LEAF_COUNT; ++l) {
      leaves.push(findAccessibleChildByID(docAcc, `leaf${l}`));
    }
    await timeThis(async () => {
      for (let i = 0; i < ITERATIONS; ++i) {
        for (const leaf of leaves) {
          leaf.getState({}, {});
        }
      }
    });
  }
);
