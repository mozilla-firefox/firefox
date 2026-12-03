/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(async function test_each_window_gets_its_own_restart_shortcut() {
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let expected = AppConstants.MOZILLA_OFFICIAL ? 0 : 1;

  for (let w of [window, win]) {
    let { document } = w;
    Assert.equal(
      document.querySelectorAll("#menu_FileRestartItem").length,
      expected,
      "The window has one restart menu item, except in official builds"
    );
    Assert.equal(
      document.querySelectorAll("#key_quickRestart").length,
      expected,
      "The window has one restart shortcut, except in official builds"
    );
    Assert.equal(
      document.querySelectorAll("#cmd_quickRestart").length,
      expected,
      "The window has one restart command, except in official builds"
    );
  }

  await BrowserTestUtils.closeWindow(win);
});
