/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */
/**
 * This test verifies behavior from bug 1732375:
 * https://bugzilla.mozilla.org/show_bug.cgi?id=1732375
 *
 * If there are multiple tabs selected, the 'Close' entry
 * under the File menu should correctly reflect the number of
 * selected tabs
 */
add_task(async function test_menu_close_tab_count() {
  // Window should have one tab open already, so we
  // just need to add one more to have a total of two
  info("Adding new tabs");
  // eslint-disable-next-line sdl/no-insecure-url
  await BrowserTestUtils.openNewForegroundTab(gBrowser, "http://example.com");

  info("Selecting all tabs");
  await gBrowser.selectAllTabs();
  is(gBrowser.multiSelectedTabsCount, 2, "Two (2) tabs are selected");

  let fileMenu = document.getElementById("menu_FilePopup");
  await simulateMenuOpen(fileMenu);

  let closeMenuEntry = document.getElementById("menu_close");
  let closeMenuL10nArgsObject = document.l10n.getAttributes(closeMenuEntry);

  is(
    closeMenuL10nArgsObject.args.tabCount,
    2,
    "Menu bar reflects multi-tab selection number (Close 2 Tabs)"
  );
  await simulateMenuClosed(fileMenu);

  let onClose = BrowserTestUtils.waitForEvent(
    gBrowser.tabContainer,
    "TabClose"
  );

  BrowserTestUtils.removeTab(gBrowser.selectedTab);

  await onClose;

  info("Tabs closed");
});

add_task(async function test_menu_close_items_with_vertical_tabs() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["sidebar.verticalTabs", true],
    ],
  });
  await BrowserTestUtils.waitForMutationCondition(
    gNavToolbox,
    { attributeFilter: ["tabs-hidden"] },
    () => gNavToolbox.hasAttribute("tabs-hidden")
  );

  let { closeTab, closeWindow } = await openFileMenu(window);
  ok(!closeWindow.hidden, "Close Window is shown with vertical tabs");
  is(closeTab.getAttribute("label"), "Close Tab", "Close Tab names the tab");
  await simulateMenuClosed(document.getElementById("menu_FilePopup"));

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_menu_close_items_in_popup() {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.disable_open_during_load", false]],
  });
  let newWin = BrowserTestUtils.waitForNewWindow();
  await SpecialPowers.spawn(gBrowser.selectedBrowser, [], () => {
    content.open("about:blank", "", "popup");
  });
  let win = await newWin;

  let { closeTab, closeWindow } = await openFileMenu(win);
  ok(closeWindow.hidden, "Close Window is hidden in a popup");
  is(closeTab.getAttribute("label"), "Close", "Close doesn't mention the tab");
  is(closeTab.getAttribute("accesskey"), "C", "Close has an access key");
  await simulateMenuClosed(win.document.getElementById("menu_FilePopup"));

  await BrowserTestUtils.closeWindow(win);
  await SpecialPowers.popPrefEnv();
});

add_task(
  {
    skip_if: () => AppConstants.platform != "macosx",
  },
  async function test_menu_close_all_windows_visibility() {
    let { closeWindow, closeAllWindows } = await openFileMenu(window);
    ok(!closeWindow.hidden, "Close Window is shown in a normal browser window");
    ok(closeAllWindows.hidden, "Close All Windows is hidden with one window");
    await simulateMenuClosed(document.getElementById("menu_FilePopup"));

    let otherWindow = await BrowserTestUtils.openNewBrowserWindow();
    try {
      ({ closeAllWindows } = await openFileMenu(window));
      ok(
        !closeAllWindows.hidden,
        "Close All Windows is shown with multiple windows"
      );
      is(
        closeAllWindows.getAttribute("alternate"),
        "true",
        "Close All Windows is an Option-key alternate"
      );
      await simulateMenuClosed(document.getElementById("menu_FilePopup"));
    } finally {
      await BrowserTestUtils.closeWindow(otherWindow);
    }
  }
);

add_task(
  {
    skip_if: () => AppConstants.platform != "macosx",
  },
  async function test_close_all_windows_stops_when_close_is_vetoed() {
    let otherWindow = await BrowserTestUtils.openNewBrowserWindow();
    let calls = [];
    let originals = new Map();
    try {
      for (let win of [window, otherWindow]) {
        let commands = win.BrowserCommands;
        originals.set(win, commands.tryToCloseWindow);
        commands.tryToCloseWindow = () => {
          calls.push(win);
          return false;
        };
      }

      BrowserCommands.closeAllWindows();

      is(calls.length, 1, "No more windows are asked to close after a veto");
    } finally {
      for (let [win, original] of originals) {
        win.BrowserCommands.tryToCloseWindow = original;
      }
      await BrowserTestUtils.closeWindow(otherWindow);
    }
  }
);

add_task(
  {
    skip_if: () => AppConstants.platform != "macosx",
  },
  async function test_close_all_windows_native_dispatch() {
    const NativeKeyConstants = {};
    Services.scriptloader.loadSubScript(
      "chrome://mochikit/content/tests/SimpleTest/NativeKeyCodes.js",
      NativeKeyConstants
    );

    let otherWindow = await BrowserTestUtils.openNewBrowserWindow();
    await SimpleTest.promiseFocus(window);
    let calls = 0;
    let original = BrowserCommands.closeAllWindows;
    BrowserCommands.closeAllWindows = () => calls++;
    try {
      await new Promise(resolve =>
        EventUtils.synthesizeNativeKey(
          EventUtils.KEYBOARD_LAYOUT_EN_US,
          NativeKeyConstants.MAC_VK_ANSI_W,
          { metaKey: true, altKey: true },
          "\u2211",
          "w",
          resolve
        )
      );
      await TestUtils.waitForTick();
      is(calls, 1, "Cmd+Option+W runs Close All Windows once");

      calls = 0;
      let utils = window.windowUtils;
      utils.forceUpdateNativeMenuAt("0");
      let closeAllWindows = document.getElementById("menu_closeAllWindows");
      ok(!closeAllWindows.hidden, "Close All Windows is in the native menu");
      let nativeItems = Array.from(
        document.getElementById("menu_FilePopup").children
      ).filter(
        item =>
          ["menu", "menuitem", "menuseparator", "menucaption"].includes(
            item.localName
          ) &&
          !item.hidden &&
          !item.collapsed
      );
      utils.activateNativeMenuItemAt(
        `0|${nativeItems.indexOf(closeAllWindows)}`
      );
      await TestUtils.waitForTick();
      is(calls, 1, "The native menu item runs Close All Windows once");
    } finally {
      BrowserCommands.closeAllWindows = original;
      await BrowserTestUtils.closeWindow(otherWindow);
    }
  }
);

async function openFileMenu(win) {
  let doc = win.document;
  await simulateMenuOpen(doc.getElementById("menu_FilePopup"));
  if (doc.hasPendingL10nMutations) {
    await BrowserTestUtils.waitForEvent(doc, "L10nMutationsFinished");
  }
  return {
    closeTab: doc.getElementById("menu_close"),
    closeWindow: doc.getElementById("menu_closeWindow"),
    closeAllWindows: doc.getElementById("menu_closeAllWindows"),
  };
}

async function simulateMenuOpen(menu) {
  let { MouseEvent } = menu.documentGlobal;
  return new Promise(resolve => {
    menu.addEventListener("popupshown", resolve, { once: true });
    menu.dispatchEvent(new MouseEvent("popupshowing", { bubbles: true }));
    menu.dispatchEvent(new MouseEvent("popupshown", { bubbles: true }));
  });
}

async function simulateMenuClosed(menu) {
  let { MouseEvent } = menu.documentGlobal;
  return new Promise(resolve => {
    menu.addEventListener("popuphidden", resolve, { once: true });
    menu.dispatchEvent(new MouseEvent("popuphiding", { bubbles: true }));
    menu.dispatchEvent(new MouseEvent("popuphidden", { bubbles: true }));
  });
}
