/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const CHIPS = [
  { url: "https://example.com/1", label: "Page 1" },
  { url: "https://example.com/2", label: "Page 2" },
  { url: "https://example.com/3", label: "Page 3" },
];

const TRIP_PLANNING_GROUP = {
  type: "tabGroup",
  groupId: "group-1",
  label: "Trip planning",
  color: "blue",
};

/**
 * Makes a fresh Smart Window full page the window's only tab.
 *
 * @param {ChromeWindow} win
 * @returns {Promise<Element>} The page's Smartbar.
 */
async function openOnlyAIWindowSmartbar(win) {
  const aiWindow = await openOnlyAIWindowTab(win);
  return TestUtils.waitForCondition(
    () => aiWindow.smartbar,
    "Wait for Smartbar to be rendered"
  );
}
