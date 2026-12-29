/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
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
 * Waits for a Smart Window page's Smartbar.
 *
 * @param {MozBrowser} browser - The page's browser.
 * @returns {Promise<Element>} The page's Smartbar.
 */
async function waitForSmartbar(browser) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  return smartbar;
}
