/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

Services.scriptloader.loadSubScript(
  getRootDirectory(gTestPath) + "head_EyeDropper.js",
  this
);

/**
 * Runs aTask with a new tab in a new window, so that resizing the window
 * doesn't affect other tests.
 *
 * @param {string} aUrl
 * @param {(aBrowser: XULBrowserElement, aWin: Window) => Promise} aTask
 */
async function withNewWindowAndTab(aUrl, aTask) {
  const win = await BrowserTestUtils.openNewBrowserWindow();
  await BrowserTestUtils.withNewTab(
    { gBrowser: win.gBrowser, url: aUrl },
    browser => aTask(browser, win)
  );
  await BrowserTestUtils.closeWindow(win);
}

async function resizeWindowBy(aWin, aDeltaX, aDeltaY) {
  const resized = BrowserTestUtils.waitForEvent(aWin, "resize");
  aWin.resizeTo(aWin.outerWidth + aDeltaX, aWin.outerHeight + aDeltaY);
  await resized;
}

function pickAt(aBrowser, aX, aY, aWin) {
  // XXX disable the accessibility for now.
  AccessibilityUtils.setEnv({
    mustHaveAccessibleRule: false,
  });
  EventUtils.synthesizeMouse(aBrowser, aX, aY, {}, aWin);
  AccessibilityUtils.resetEnv();
}

add_task(async function stay_open_when_resizing_window() {
  await withNewWindowAndTab(PAGE_URL, async (browser, win) => {
    EventUtils.synthesizeMouse(browser, 100, 100, { type: "mousemove" }, win);
    const { eyeDropper, pickedResult } = await openEyeDropper(browser);

    info("check the displayed color on initial position");
    await checkMagnifierPosition(eyeDropper, browser, 100, 100);
    await checkEyeDropperDisplayedColor(eyeDropper, RED);

    info("resize window");
    await resizeWindowBy(win, -100, -100);
    await waitForEyeDropperOpen(browser.ownerDocument);
    ok(getActiveEyeDropperForTests(win), "The eyedropper is still opened");

    for (const [x, y, color] of [
      [300, 100, GREEN],
      [100, 300, BLUE],
      [300, 300, YELLOW],
      [100, 100, RED],
    ]) {
      info(`Move cursor to (${x}, ${y}) and check the displayed color`);
      EventUtils.synthesizeMouse(browser, x, y, { type: "mousemove" }, win);
      await checkMagnifierPosition(eyeDropper, browser, x, y);
      await checkEyeDropperDisplayedColor(eyeDropper, color);
    }

    EventUtils.synthesizeKey("KEY_Escape", {}, win);
    is(await pickedResult, null, "Nothing was picked");
    ok(!getActiveEyeDropperForTests(win), "The eyedropper is dismissed");
  });
});

add_task(async function stay_open_when_resizing_page_without_window() {
  await withNewWindowAndTab(PAGE_URL, async (browser, win) => {
    const { eyeDropper, pickedResult } = await openEyeDropper(browser);

    const { width, height } = browser.getBoundingClientRect();
    info("check the displayed color on initial position");
    await checkMagnifierPosition(eyeDropper, browser, width / 2, height / 2);
    await checkEyeDropperDisplayedColor(eyeDropper, YELLOW);

    // The sidebar takes room from the page, but not from the window.
    await win.SidebarController.show("viewBookmarksSidebar");
    await waitForEyeDropperOpen(browser.ownerDocument);
    const browserRect = browser.getBoundingClientRect();
    ok(
      browserRect.width != width || browserRect.height != height,
      "The page was resized"
    );
    ok(getActiveEyeDropperForTests(win), "The eyedropper is still opened");

    info("The eyedropper still covers the page");
    await checkMagnifierPosition(
      eyeDropper,
      browser,
      browserRect.width / 2,
      browserRect.height / 2
    );
    await checkEyeDropperDisplayedColor(eyeDropper, YELLOW);

    info("The eyedropper keeps working once the page is resized");
    for (const [x, y, color] of [
      [100, 100, RED],
      [300, 100, GREEN],
      [100, 300, BLUE],
      [300, 300, YELLOW],
    ]) {
      info(`Move cursor to (${x}, ${y}) and check the displayed color`);
      EventUtils.synthesizeMouse(browser, x, y, { type: "mousemove" }, win);
      await checkMagnifierPosition(eyeDropper, browser, x, y);
      await checkEyeDropperDisplayedColor(eyeDropper, color);
    }

    pickAt(browser, 100, 100, win);
    Assert.deepEqual(await pickedResult, RED, "Picked the color on the cursor");
    ok(!getActiveEyeDropperForTests(window), "The eyedropper should be closed");

    win.SidebarController.hide();
  });
});

add_task(async function take_new_screenshot_after_resizing() {
  const RED_PAGE_URL =
    "data:text/html," +
    encodeURIComponent(`<!doctype html>
    <style>html { background: rgb(255, 0, 0); }</style>`);

  await withNewWindowAndTab(RED_PAGE_URL, async (browser, win) => {
    info("Make the page blue once it is narrower than it is now");
    await SpecialPowers.spawn(browser, [], () => {
      const style = content.document.createElement("style");
      style.textContent = `@media (max-width: ${content.innerWidth - 50}px) {
        html { background: rgb(0, 128, 255); }
      }`;
      content.document.head.append(style);
    });

    EventUtils.synthesizeMouse(browser, 100, 100, { type: "mousemove" }, win);
    const { eyeDropper, pickedResult } = await openEyeDropper(browser);

    info("check the displayed color on initial position");
    await checkMagnifierPosition(eyeDropper, browser, 100, 100);
    await checkEyeDropperDisplayedColor(eyeDropper, RED);

    info("resize window");
    await resizeWindowBy(win, -100, 0);
    await waitForEyeDropperOpen(browser.ownerDocument);
    ok(getActiveEyeDropperForTests(win), "The eyedropper is still opened");

    info("The magnifier shows the page as it is at the new size");
    await checkMagnifierPosition(eyeDropper, browser, 100, 100);
    await checkEyeDropperDisplayedColor(eyeDropper, BLUE);

    pickAt(browser, 100, 100, win);
    Assert.deepEqual(
      await pickedResult,
      BLUE,
      "Picked the color from the new screenshot"
    );
    ok(!getActiveEyeDropperForTests(window), "The eyedropper should be closed");
  });
});
