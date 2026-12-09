/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

async function enterFullscreen() {
  let onFullscreen = BrowserTestUtils.waitForEvent(window, "fullscreen");
  document.getElementById("View:FullScreen").doCommand();
  await onFullscreen;
  await TestUtils.waitForTick();
}

async function exitFullscreen() {
  if (!window.fullScreen) {
    return;
  }
  let onFullscreen = BrowserTestUtils.waitForEvent(window, "fullscreen");
  document.getElementById("View:FullScreen").doCommand();
  await onFullscreen;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.fullscreen.autohide", false]],
  });
});

add_task(async function test_buttonsFollowMenubarShift() {
  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: TEST_PAGE,
    },
    async browser => {
      await enterFullscreen();
      try {
        await SimpleTest.promiseFocus(window);
        ok(!FullScreen.navToolboxHidden, "The toolbox is shown");

        let helper = new ScreenshotsHelper(browser);
        helper.triggerUIFromToolbar();
        await helper.waitForOverlay();

        let visiblePageButton = await helper.getPanelButton("#visible-page");
        // Measured from the tab panels, which the menubar shift doesn't move,
        // so the window settling into fullscreen doesn't skew the result.
        let buttonOffset = () =>
          visiblePageButton.getBoundingClientRect().top -
          gBrowser.tabpanels.getBoundingClientRect().top;
        let offset = buttonOffset();

        FullScreen.shiftMacToolbarDown(20);
        await new Promise(resolve => requestAnimationFrame(resolve));
        is(
          Math.round(buttonOffset() - offset),
          20,
          "The buttons move down with the shifted toolbox"
        );
        Assert.greaterOrEqual(
          Math.round(visiblePageButton.getBoundingClientRect().top),
          Math.round(gNavToolbox.getBoundingClientRect().bottom),
          "The shifted toolbox doesn't cover the buttons"
        );

        FullScreen.shiftMacToolbarDown(0);
        await new Promise(resolve => requestAnimationFrame(resolve));
        is(
          Math.round(buttonOffset()),
          Math.round(offset),
          "The buttons move back once the menubar is gone"
        );

        EventUtils.synthesizeKey("KEY_Escape");
        await helper.waitForOverlayClosed();
      } finally {
        FullScreen.shiftMacToolbarDown(0);
        if (window.fullScreen) {
          await exitFullscreen();
        }
      }
    }
  );
});
