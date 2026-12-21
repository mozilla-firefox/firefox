/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Entering fullscreen collapses the nav toolbox wherever focus is in the chrome,
// moving focus to the page if it was inside the toolbox.

const { CustomizableUITestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/CustomizableUITestUtils.sys.mjs"
);
let gCUITestUtils = new CustomizableUITestUtils(window);

async function toggleFullscreen() {
  let onFullscreen = BrowserTestUtils.waitForEvent(window, "fullscreen");
  document.getElementById("View:FullScreen").doCommand();
  await onFullscreen;
}

async function enterFullscreenAndWaitForHiddenToolbox() {
  let onToolboxHidden = TestUtils.topicObserved(
    "fullscreen-nav-toolbox",
    (subject, data) => data == "hidden"
  );
  await toggleFullscreen();
  await onToolboxHidden;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.fullscreen.autohide", true]],
  });
});

add_task(async function test_urlbar_focused() {
  gURLBar.focus();
  ok(gURLBar.focused, "urlbar is focused");

  await enterFullscreenAndWaitForHiddenToolbox();

  ok(FullScreen.navToolboxHidden, "Nav toolbox is collapsed");
  ok(!gURLBar.focused, "urlbar is no longer focused");
  is(document.activeElement, gBrowser.selectedBrowser, "The page has focus");

  await toggleFullscreen();
});

add_task(async function test_searchbar_focused() {
  let searchbar = await gCUITestUtils.addSearchBar();
  registerCleanupFunction(() => gCUITestUtils.removeSearchBar());

  searchbar.focus();
  ok(
    gNavToolbox.contains(document.commandDispatcher.focusedElement),
    "searchbar is focused"
  );

  await enterFullscreenAndWaitForHiddenToolbox();

  ok(FullScreen.navToolboxHidden, "Nav toolbox is collapsed");
  is(document.activeElement, gBrowser.selectedBrowser, "The page has focus");

  await toggleFullscreen();
});

add_task(async function test_findbar_keeps_focus() {
  let findbar = await gBrowser.getFindBar();
  findbar.open();
  findbar._findField.focus();
  is(
    document.commandDispatcher.focusedElement,
    findbar._findField,
    "findbar is focused"
  );

  await enterFullscreenAndWaitForHiddenToolbox();

  ok(FullScreen.navToolboxHidden, "Nav toolbox is collapsed");
  is(
    document.commandDispatcher.focusedElement,
    findbar._findField,
    "findbar keeps focus"
  );

  await toggleFullscreen();
  findbar.close(true);
});

add_task(async function test_urlbar_keeps_focus_without_autohide() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.fullscreen.autohide", false]],
  });

  gURLBar.focus();

  await toggleFullscreen();

  ok(gURLBar.focused, "urlbar keeps focus when toolbars don't autohide");

  await toggleFullscreen();
  await SpecialPowers.popPrefEnv();
});
