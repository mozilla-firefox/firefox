/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const PREF_IS_DEFAULT_WINDOW = "browser.smartwindow.isDefaultWindow";

const gTestWindows = [];

/**
 * Has closeTestWindows close a window the current test opened or made the
 * product open.
 *
 * @param {ChromeWindow} win
 * @returns {ChromeWindow} The same window.
 */
function closeAfterTest(win) {
  gTestWindows.push(win);
  return win;
}

/**
 * Closes the windows passed to closeAfterTest, newest first. Call it from
 * afterEach.
 */
async function closeTestWindows() {
  for (const win of gTestWindows.splice(0).reverse()) {
    if (!win.closed) {
      await BrowserTestUtils.closeWindow(win);
    }
  }
}
