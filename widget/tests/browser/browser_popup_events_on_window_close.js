/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const DIALOG_URL = getRootDirectory(gTestPath) + "file_popup_dialog.xhtml";

// Opens a menu in aWin and records the hiding events it gets.
async function openMenu(aWin) {
  const menu = aWin.document.createXULElement("menupopup");
  menu.appendChild(aWin.document.createXULElement("menuitem"));
  aWin.document.documentElement.appendChild(menu);
  const events = [];
  for (const type of ["popuphiding", "popuphidden"]) {
    menu.addEventListener(type, () => events.push(type));
  }
  const shown = BrowserTestUtils.waitForEvent(menu, "popupshown");
  menu.openPopupAtScreen(100, 100, false);
  await shown;
  return { menu, events };
}

// The events can come after the window has closed, from the rollup that hiding
// the window started.
async function checkHidingEvents(aEvents, aWhen) {
  await TestUtils.waitForCondition(
    () => aEvents.length >= 2,
    "Waiting for the hiding events"
  );
  Assert.deepEqual(
    aEvents,
    ["popuphiding", "popuphidden"],
    `The menu got popuphiding and popuphidden when ${aWhen}`
  );
}

// A menu that is open when its window closes still gets popuphiding and
// popuphidden (bug 2089701).
add_task(async function test_popup_events_on_window_close() {
  const win = await BrowserTestUtils.openNewBrowserWindow();
  const { events } = await openMenu(win);

  await BrowserTestUtils.closeWindow(win);

  await checkHidingEvents(events, "its window closed");
});

// On Windows the menu doesn't get these events when its dialog closes.
add_task(
  { skip_if: () => AppConstants.platform == "win" },
  async function test_popup_events_on_dialog_close() {
    const win = window.openDialog(DIALOG_URL, "_blank", "chrome,dialog");
    await BrowserTestUtils.waitForEvent(win, "load");
    await SimpleTest.promiseFocus(win);
    const { events } = await openMenu(win);

    await BrowserTestUtils.closeWindow(win);

    await checkHidingEvents(events, "its dialog closed");
  }
);

// Closing a window in the background doesn't close a menu in another window.
// On macOS, hiding any top-level window rolls up all popups.
add_task(
  { skip_if: () => AppConstants.platform == "macosx" },
  async function test_menu_in_other_window_stays_open() {
    const win = await BrowserTestUtils.openNewBrowserWindow();
    await SimpleTest.promiseFocus(window);
    const { menu } = await openMenu(window);

    await BrowserTestUtils.closeWindow(win);

    is(menu.state, "open", "The menu in the other window is still open");
    if (menu.state == "open") {
      const hidden = BrowserTestUtils.waitForEvent(menu, "popuphidden");
      menu.hidePopup();
      await hidden;
    }
    menu.remove();
  }
);
