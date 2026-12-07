/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const ITEM_ID = "test-single-menubar-item";
const KEY_ID = "test-single-menubar-key";

// Adds a menuitem with its own key element to the top of the Tools menu of
// win, and records the windows its command runs in.
function addTestItem(win, key, commandWindows) {
  let doc = win.document;
  let keyElement = doc.createXULElement("key");
  keyElement.id = KEY_ID;
  keyElement.setAttribute("key", key);
  keyElement.setAttribute("modifiers", "accel,alt,shift");
  doc.getElementById("mainKeyset").appendChild(keyElement);

  let item = doc.createXULElement("menuitem");
  item.id = ITEM_ID;
  item.setAttribute("label", "Single menubar test item");
  item.setAttribute("key", KEY_ID);
  item.addEventListener("command", () => commandWindows.push(win));
  let popup = doc.getElementById("menu_ToolsPopup");
  popup.insertBefore(item, popup.firstChild);
}

function removeTestItem(win) {
  win.document.getElementById(ITEM_ID)?.remove();
  win.document.getElementById(KEY_ID)?.remove();
}

function keyEquivalentSeenFrom(win) {
  return win.windowUtils.getNativeMenuItemKeyEquivalent(ITEM_ID);
}

// Focus follows the window becoming key, and no event says when AppKit made
// it main, which is when the menubar switches to it.
async function focusAndExpectMenubarOf(win, key, message) {
  await SimpleTest.promiseFocus(win);
  await TestUtils.waitForCondition(
    () => keyEquivalentSeenFrom(win) == `option,shift,command|${key}`,
    message
  );
}

// The location of the test item in the native menubar, for
// activateNativeMenuItemAt. The native menus only hold the visible items.
function testItemLocation(win) {
  let isShown = element =>
    !element.hidden && !element.hasAttribute("collapsed");
  let menus = Array.from(
    win.document.getElementById("main-menubar").children
  ).filter(child => child.localName == "menu" && isShown(child));
  let toolsIndex = menus.indexOf(win.document.getElementById("tools-menu"));
  return `${toolsIndex}|0`;
}

async function openBrowserWindow() {
  let win = await BrowserTestUtils.openNewBrowserWindow();
  await SimpleTest.promiseFocus(win);
  return win;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["widget.macos.single-menubar", true]],
  });
});

add_task(async function test_menubar_shows_the_main_window() {
  let first = await openBrowserWindow();
  let second = await openBrowserWindow();
  let commandWindows = [];
  addTestItem(first, "1", commandWindows);
  addTestItem(second, "2", commandWindows);

  await focusAndExpectMenubarOf(
    first,
    "1",
    "The menubar shows the first window's items while it is main"
  );
  first.windowUtils.activateNativeMenuItemAt(testItemLocation(first));
  Assert.deepEqual(
    commandWindows,
    [first],
    "The item runs in the first window"
  );

  await focusAndExpectMenubarOf(
    second,
    "2",
    "The menubar shows the second window's items while it is main"
  );
  second.windowUtils.activateNativeMenuItemAt(testItemLocation(second));
  Assert.deepEqual(
    commandWindows,
    [first, second],
    "The item runs in the second window"
  );

  removeTestItem(first);
  removeTestItem(second);
  await BrowserTestUtils.closeWindow(second);
  await BrowserTestUtils.closeWindow(first);
});

add_task(async function test_closing_the_main_window() {
  let first = await openBrowserWindow();
  let second = await openBrowserWindow();
  addTestItem(first, "1", []);
  addTestItem(second, "2", []);
  await focusAndExpectMenubarOf(
    first,
    "1",
    "The menubar shows the first window"
  );
  await focusAndExpectMenubarOf(
    second,
    "2",
    "The menubar shows the second window"
  );

  await BrowserTestUtils.closeWindow(second);
  await TestUtils.waitForCondition(
    () => keyEquivalentSeenFrom(first) == "option,shift,command|1",
    "The menubar shows the first window once the second one closed"
  );

  removeTestItem(first);
  await BrowserTestUtils.closeWindow(first);
});

add_task(async function test_library_window() {
  let browserWin = await openBrowserWindow();
  addTestItem(browserWin, "1", []);
  let library = browserWin.openDialog(
    "chrome://browser/content/places/places.xhtml",
    "",
    "chrome,toolbar=yes,dialog=no,resizable",
    "AllBookmarks"
  );
  await BrowserTestUtils.waitForEvent(library, "load");
  addTestItem(library, "3", []);

  // The menubar is rebuilt from a document when its window becomes main, so
  // the test items show from then on.
  await focusAndExpectMenubarOf(
    browserWin,
    "1",
    "The menubar shows the browser window's items"
  );
  await focusAndExpectMenubarOf(
    library,
    "3",
    "The menubar shows the Library window's items while it is main"
  );
  await focusAndExpectMenubarOf(
    browserWin,
    "1",
    "The menubar shows the browser window's items again"
  );

  removeTestItem(library);
  removeTestItem(browserWin);
  await BrowserTestUtils.closeWindow(library);
  await BrowserTestUtils.closeWindow(browserWin);
});

add_task(async function test_each_window_has_its_own_menubar_without_pref() {
  await SpecialPowers.pushPrefEnv({
    set: [["widget.macos.single-menubar", false]],
  });
  let first = await openBrowserWindow();
  let second = await openBrowserWindow();
  addTestItem(first, "1", []);
  addTestItem(second, "2", []);
  first.windowUtils.forceUpdateNativeMenuAt("");
  second.windowUtils.forceUpdateNativeMenuAt("");

  Assert.equal(
    keyEquivalentSeenFrom(first),
    "option,shift,command|1",
    "The first window has its own menubar"
  );
  Assert.equal(
    keyEquivalentSeenFrom(second),
    "option,shift,command|2",
    "The second window has its own menubar"
  );

  removeTestItem(first);
  removeTestItem(second);
  await BrowserTestUtils.closeWindow(second);
  await BrowserTestUtils.closeWindow(first);
  await SpecialPowers.popPrefEnv();
});
