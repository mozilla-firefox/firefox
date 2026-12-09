/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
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

/**
 * Pushes prefs before each test of the enclosing describe and pops them after
 * it, once its nested describes' afterEach have run.
 *
 * @param {Array<[string, any]>} prefs
 */
function usePrefs(prefs) {
  let pushed = false;
  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv({ set: prefs });
    pushed = true;
  });
  afterEach(async () => {
    if (pushed) {
      await SpecialPowers.popPrefEnv();
      pushed = false;
    }
  });
}
