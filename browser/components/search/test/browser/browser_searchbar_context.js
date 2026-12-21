/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/*
 * Tests the context menu for the search bar.
 */

"use strict";

let win;

XPCOMUtils.defineLazyServiceGetter(
  this,
  "clipboardHelper",
  "@mozilla.org/widget/clipboardhelper;1",
  Ci.nsIClipboardHelper
);

add_setup(async function () {
  await gCUITestUtils.addSearchBar();

  await SearchTestUtils.installSearchExtension({}, { setAsDefault: true });

  win = await BrowserTestUtils.openNewBrowserWindow();

  // Disable suggestions for this test, so that we are not attempting to hit
  // the network for suggestions when we don't need them.
  SpecialPowers.pushPrefEnv({
    set: [["browser.search.suggest.enabled", false]],
  });

  registerCleanupFunction(async function () {
    await BrowserTestUtils.closeWindow(win);
    gCUITestUtils.removeSearchBar();
  });
});

add_task(async function test_emptybar() {
  const searchbar = win.document.getElementById("searchbar");
  searchbar.focus();

  let contextMenu = searchbar.querySelector(".textbox-contextmenu");
  let contextMenuPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popupshown"
  );

  EventUtils.synthesizeMouseAtCenter(
    searchbar,
    { type: "contextmenu", button: 2 },
    win
  );
  await contextMenuPromise;

  Assert.ok(
    contextMenu.getElementsByAttribute("cmd", "cmd_cut")[0].disabled,
    "Should have disabled the cut menuitem"
  );
  Assert.ok(
    contextMenu.getElementsByAttribute("cmd", "cmd_copy")[0].disabled,
    "Should have disabled the copy menuitem"
  );
  Assert.ok(
    contextMenu.getElementsByAttribute("cmd", "cmd_delete")[0].disabled,
    "Should have disabled the delete menuitem"
  );

  let popupHiddenPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popuphidden"
  );
  contextMenu.hidePopup();
  await popupHiddenPromise;
});

add_task(async function test_text_in_bar() {
  const searchbar = win.document.getElementById("searchbar");
  searchbar.focus();

  searchbar.value = "Test";
  searchbar._textbox.editor.selectAll();

  let contextMenu = searchbar.querySelector(".textbox-contextmenu");
  let contextMenuPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popupshown"
  );

  EventUtils.synthesizeMouseAtCenter(
    searchbar,
    { type: "contextmenu", button: 2 },
    win
  );
  await contextMenuPromise;

  Assert.ok(
    !contextMenu.getElementsByAttribute("cmd", "cmd_cut")[0].disabled,
    "Should have enabled the cut menuitem"
  );
  Assert.ok(
    !contextMenu.getElementsByAttribute("cmd", "cmd_copy")[0].disabled,
    "Should have enabled the copy menuitem"
  );
  Assert.ok(
    !contextMenu.getElementsByAttribute("cmd", "cmd_delete")[0].disabled,
    "Should have enabled the delete menuitem"
  );

  let popupHiddenPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popuphidden"
  );
  contextMenu.hidePopup();
  await popupHiddenPromise;
});

add_task(async function test_unfocused_emptybar() {
  const searchbar = win.document.getElementById("searchbar");
  // clear searchbar value from previous test
  searchbar.value = "";

  // force focus onto another component
  win.gURLBar.focus();

  let contextMenu = searchbar.querySelector(".textbox-contextmenu");
  let contextMenuPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popupshown"
  );

  searchbar.focus();
  EventUtils.synthesizeMouseAtCenter(
    searchbar,
    { type: "contextmenu", button: 2 },
    win
  );
  await contextMenuPromise;

  Assert.ok(
    contextMenu.getElementsByAttribute("cmd", "cmd_cut")[0].disabled,
    "Should have disabled the cut menuitem"
  );
  Assert.ok(
    contextMenu.getElementsByAttribute("cmd", "cmd_copy")[0].disabled,
    "Should have disabled the copy menuitem"
  );
  Assert.ok(
    contextMenu.getElementsByAttribute("cmd", "cmd_delete")[0].disabled,
    "Should have disabled the delete menuitem"
  );

  let popupHiddenPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popuphidden"
  );
  contextMenu.hidePopup();
  await popupHiddenPromise;
});

add_task(async function test_text_in_unfocused_bar() {
  const searchbar = win.document.getElementById("searchbar");
  searchbar.value = "Test";

  // force focus onto another component
  win.gURLBar.focus();

  let contextMenu = searchbar.querySelector(".textbox-contextmenu");
  let contextMenuPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popupshown"
  );

  searchbar.focus();
  EventUtils.synthesizeMouseAtCenter(
    searchbar,
    { type: "contextmenu", button: 2 },
    win
  );
  await contextMenuPromise;

  Assert.ok(
    !contextMenu.getElementsByAttribute("cmd", "cmd_cut")[0].disabled,
    "Should have enabled the cut menuitem"
  );
  Assert.ok(
    !contextMenu.getElementsByAttribute("cmd", "cmd_copy")[0].disabled,
    "Should have enabled the copy menuitem"
  );
  Assert.ok(
    !contextMenu.getElementsByAttribute("cmd", "cmd_delete")[0].disabled,
    "Should have enabled the delete menuitem"
  );

  let popupHiddenPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popuphidden"
  );
  contextMenu.hidePopup();
  await popupHiddenPromise;
});

add_task(async function test_paste_and_go() {
  let tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser: win.gBrowser,
  });

  const searchbar = win.document.getElementById("searchbar");

  searchbar.value = "";
  searchbar.focus();

  const searchString = "test";

  await SimpleTest.promiseClipboardChange(searchString, () => {
    clipboardHelper.copyString(searchString);
  });

  let contextMenu = searchbar.querySelector(".textbox-contextmenu");
  let contextMenuPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popupshown"
  );
  EventUtils.synthesizeMouseAtCenter(
    searchbar,
    { type: "contextmenu", button: 2 },
    win
  );
  await contextMenuPromise;

  let popupHiddenPromise = BrowserTestUtils.waitForEvent(
    contextMenu,
    "popuphidden"
  );
  let p = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  searchbar.querySelector(".searchbar-paste-and-search").click();
  await p;
  contextMenu.hidePopup();
  await popupHiddenPromise;

  Assert.equal(
    tab.linkedBrowser.currentURI.spec,
    `https://example.com/?q=${searchString}`,
    "Should have loaded the expected search page."
  );
});

add_task(async function test_strip_on_share_count_stable() {
  const selector = '[anonid="strip-on-share"]';
  win.EditContextMenu.popup;
  let initialCount = win.document.querySelectorAll(selector).length;

  gCUITestUtils.removeSearchBar();
  Assert.equal(
    win.document.querySelectorAll(selector).length,
    initialCount,
    "Removing the search bar should not change the strip-on-share count"
  );

  await gCUITestUtils.addSearchBar();
  Assert.equal(
    win.document.querySelectorAll(selector).length,
    initialCount,
    "Adding the search bar back should not change the strip-on-share count"
  );

  let searchbar = win.document.getElementById("searchbar");
  Assert.ok(searchbar, "The search bar should be back in the window");
  Assert.ok(
    !searchbar.querySelector(selector),
    "The search bar should not have its own strip-on-share item"
  );
});
