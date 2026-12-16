/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// gfx.webrender.debug.enable-capture is read once at startup, so this checks
// whichever value the build starts with.
add_task(async function test_each_window_registers_its_own_shortcuts() {
  let expected = Services.prefs.getBoolPref(
    "gfx.webrender.debug.enable-capture"
  )
    ? 1
    : 0;

  let win = await BrowserTestUtils.openNewBrowserWindow();
  await Promise.all([
    window.gBrowserInit.idleTasksFinished.promise,
    win.gBrowserInit.idleTasksFinished.promise,
  ]);

  for (let w of [window, win]) {
    Assert.equal(
      w.document.querySelectorAll("#gfxDebugKeyset").length,
      expected,
      "The window registers the capture shortcuts once, only when captures are enabled"
    );
  }

  await BrowserTestUtils.closeWindow(win);
});
