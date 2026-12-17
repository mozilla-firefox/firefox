/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { CustomKeys } = ChromeUtils.importESModule(
  "moz-src:///browser/components/customkeys/CustomKeys.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

/**
 * Test the behavior of assigning keys, resetting keys, etc. via the CustomKeys module. The UI is tested separately.
 */

add_setup(async function () {
  // We need to be sure that the foreground tab has fully loaded before running
  // any tests. Otherwise, when keyboard events are sent to the remote process,
  // there is a race condition where they sometimes won't be handled again in
  // the parent process afterward.
  const tab = await BrowserTestUtils.openNewForegroundTab(gBrowser);
  registerCleanupFunction(function () {
    CustomKeys.resetAll();
    BrowserTestUtils.removeTab(tab);
  });
});

// Test changing a key.
add_task(async function testChangeKey() {
  is(
    document.activeElement,
    gBrowser.selectedBrowser,
    "Tab document browser is focused"
  );

  is(
    CustomKeys.getDefaultKey("key_gotoHistory"),
    null,
    "key_gotoHistory is not customized"
  );
  info(`Changing key_gotoHistory to ${consts.unusedDisplay}`);
  CustomKeys.changeKey("key_gotoHistory", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  Assert.deepEqual(
    CustomKeys.getDefaultKey("key_gotoHistory"),
    { modifiers: consts.historyModifiers, key: "H" },
    "key_gotoHistory is customized"
  );
  info(`Pressing ${consts.unusedDisplay}`);
  let focused = BrowserTestUtils.waitForEvent(window, "SidebarFocused");
  EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, window);
  await focused;
  ok(true, "Sidebar got focus");
  is(
    SidebarController.currentID,
    "viewHistorySidebar",
    "History sidebar is open"
  );
  info(`Pressing ${consts.unusedDisplay}`);
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedBrowser, "focus");
  EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, window);
  await focused;
  ok(true, "Tab document browser got focus");

  is(
    CustomKeys.getDefaultKey("viewBookmarksSidebarKb"),
    null,
    "viewBookmarksSidebarKb is not customized"
  );
  info(`Changing viewBookmarksSidebarKb to ${consts.historyDisplay}`);
  CustomKeys.changeKey("viewBookmarksSidebarKb", {
    modifiers: consts.historyModifiers,
    key: "H",
  });
  Assert.deepEqual(
    CustomKeys.getDefaultKey("viewBookmarksSidebarKb"),
    { modifiers: "accel", key: "B" },
    "viewBookmarksSidebarKb is customized"
  );
  info(`Pressing ${consts.historyDisplay}`);
  focused = BrowserTestUtils.waitForEvent(window, "SidebarFocused");
  EventUtils.synthesizeKey("H", consts.historyOptions, window);
  await focused;
  ok(true, "Sidebar got focus");
  is(
    SidebarController.currentID,
    "viewBookmarksSidebar",
    "Bookmarks sidebar is open"
  );
  info(`Pressing ${consts.historyDisplay}`);
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedBrowser, "focus");
  EventUtils.synthesizeKey("H", consts.historyOptions, window);
  await focused;
  ok(true, "Tab document browser got focus");

  info("Resetting all keys");
  CustomKeys.resetAll();
});

// Test that a customization applies to a key element added to an existing
// keyset.
add_task(async function testAddedKey() {
  const id = "testAddedKey";
  CustomKeys.changeKey(id, {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  const keyEl = document.createXULElement("key");
  keyEl.id = id;
  document.getElementById("mainKeyset").append(keyEl);
  await BrowserTestUtils.waitForMutationCondition(
    keyEl,
    { attributeFilter: ["key"] },
    () => keyEl.getAttribute("key") == consts.unusedKey
  );
  info(`Pressing ${consts.unusedDisplay}`);
  const command = BrowserTestUtils.waitForEvent(keyEl, "command");
  EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, window);
  await command;
  ok(true, "The added key ran with its customized shortcut");
  keyEl.remove();
  CustomKeys.resetKey(id);
});

// Test that the app menu, panel items and toolbar button tooltips show a
// shortcut that changed while the window was open.
add_task(async function testShortcutLabelsFollowChanges() {
  const { CustomizableUITestUtils } = ChromeUtils.importESModule(
    "resource://testing-common/CustomizableUITestUtils.sys.mjs"
  );
  const cuiTestUtils = new CustomizableUITestUtils(window);
  const newTabButton = PanelMultiView.getViewNode(
    document,
    "appMenu-new-tab-button2"
  );
  const builtIn = ShortcutUtils.prettifyShortcut(
    document.getElementById("key_newNavigatorTab")
  );

  await cuiTestUtils.openMainMenu();
  is(
    newTabButton.getAttribute("shortcut"),
    builtIn,
    "The app menu shows the built-in shortcut"
  );
  await cuiTestUtils.hideMainMenu();

  CustomKeys.changeKey("key_newNavigatorTab", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  await cuiTestUtils.openMainMenu();
  is(
    newTabButton.getAttribute("shortcut"),
    consts.unusedDisplay,
    "The app menu shows the changed shortcut"
  );
  await cuiTestUtils.hideMainMenu();
  ok(
    DynamicShortcutTooltip.getText("tabs-newtab-button").includes(
      consts.unusedDisplay
    ),
    "The new tab button tooltip shows the changed shortcut"
  );

  const subviewItem = document.createXULElement("toolbarbutton");
  subviewItem.setAttribute("key", "key_newNavigatorTab");
  CustomizableUI.addShortcut(subviewItem);
  is(
    subviewItem.getAttribute("shortcut"),
    consts.unusedDisplay,
    "addShortcut uses the changed shortcut"
  );

  CustomKeys.resetKey("key_newNavigatorTab");
  CustomizableUI.addShortcut(subviewItem);
  is(
    subviewItem.getAttribute("shortcut"),
    builtIn,
    "addShortcut picks up the built-in shortcut again"
  );
  await cuiTestUtils.openMainMenu();
  is(
    newTabButton.getAttribute("shortcut"),
    builtIn,
    "The app menu shows the built-in shortcut again"
  );
  await cuiTestUtils.hideMainMenu();
  ok(
    DynamicShortcutTooltip.getText("tabs-newtab-button").includes(builtIn),
    "The new tab button tooltip shows the built-in shortcut again"
  );

  CustomKeys.clearKey("key_newNavigatorTab");
  const stopConsoleListener = TestUtils.listenForConsoleMessages();
  for (let i = 0; i < 2; i++) {
    await cuiTestUtils.openMainMenu();
    await cuiTestUtils.hideMainMenu();
  }
  CustomizableUI.addShortcut(subviewItem);
  DynamicShortcutTooltip.getText("tabs-newtab-button");
  const warnings = (await stopConsoleListener()).filter(message =>
    message.arguments?.some(
      arg => typeof arg == "string" && arg.includes('missing "key"')
    )
  );
  is(warnings.length, 0, "A cleared key doesn't log a warning");
  is(
    newTabButton.getAttribute("shortcut"),
    "",
    "The app menu shows no shortcut for a cleared key"
  );
  is(
    subviewItem.getAttribute("shortcut"),
    "",
    "addShortcut shows no shortcut for a cleared key"
  );
  CustomKeys.resetKey("key_newNavigatorTab");
});

// Test that toolbar button tooltips and the new tab button's accessible name
// show a shortcut once it changes.
add_task(async function testShortcutsInToolbarFollowChanges() {
  CustomizableUI.addWidgetToArea("find-button", CustomizableUI.AREA_NAVBAR);
  CustomizableUI.addWidgetToArea("zoom-controls", CustomizableUI.AREA_NAVBAR);
  registerCleanupFunction(() => {
    CustomizableUI.removeWidgetFromArea("find-button");
    CustomizableUI.removeWidgetFromArea("zoom-controls");
  });

  const l10nShortcut = id =>
    document.l10n.getAttributes(document.getElementById(id)).args?.shortcut;
  // These are updated synchronously when the shortcut changes.
  const cases = [
    {
      keyId: "key_find",
      name: "Find button tooltip",
      read: () => l10nShortcut("find-button"),
    },
    {
      keyId: "goBackKb",
      name: "Back button tooltip",
      read: () => l10nShortcut("back-button-tooltip-description"),
    },
    {
      keyId: "toggleSidebarKb",
      name: "Sidebar button tooltip",
      read: () => l10nShortcut("sidebar-button"),
    },
    {
      // With containers enabled, which is the default, the button's tooltip
      // differs from this name.
      keyId: "key_newNavigatorTab",
      name: "New tab button accessible name",
      read: () =>
        document
          .getElementById("tabs-newtab-button")
          .getAttribute("aria-label"),
      format: shortcut =>
        DynamicShortcutTooltip.l10n.formatValueSync(
          "dynamic-shortcut-tooltip-new-tab",
          { shortcut }
        ),
    },
  ];
  for (const { keyId, name, read, format = shortcut => shortcut } of cases) {
    const builtIn = ShortcutUtils.prettifyShortcut(
      document.getElementById(keyId)
    );
    CustomKeys.changeKey(keyId, {
      modifiers: consts.unusedModifiers,
      key: consts.unusedKey,
    });
    is(
      read(),
      format(consts.unusedDisplay),
      `${name} shows the changed shortcut`
    );
    CustomKeys.resetKey(keyId);
    is(read(), format(builtIn), `${name} shows the built-in shortcut again`);
  }

  // The Reset Zoom button's tooltip is formatted asynchronously.
  const zoomReset = document.getElementById("zoom-reset-button");
  const showsInTooltip = shortcut =>
    BrowserTestUtils.waitForMutationCondition(
      zoomReset,
      { attributeFilter: ["tooltiptext"] },
      () => zoomReset.getAttribute("tooltiptext")?.includes(shortcut)
    );
  const builtIn = ShortcutUtils.prettifyShortcut(
    document.getElementById("key_fullZoomReset")
  );
  await showsInTooltip(builtIn);
  CustomKeys.changeKey("key_fullZoomReset", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  await showsInTooltip(consts.unusedDisplay);
  CustomKeys.resetKey("key_fullZoomReset");
  await showsInTooltip(builtIn);
  ok(true, "The Reset Zoom button tooltip follows the shortcut");
});

// Test clearing a key.
add_task(async function testClearKey() {
  is(
    document.activeElement,
    gBrowser.selectedBrowser,
    "Tab document browser is focused"
  );
  // Move focus into chrome so that accel+l to focus the URL bar reliably occurs
  // immediately. We need this guarantee because we want to test when pressing
  // accel+l does nothing, so we can't rely on an event for that test.
  info("Focusing selected tab");
  let focused = BrowserTestUtils.waitForEvent(gBrowser.selectedTab, "focus");
  gBrowser.selectedTab.focus();
  await focused;
  ok(true, "Selected tab got focus");

  is(
    CustomKeys.getDefaultKey("focusURLBar"),
    null,
    "focusURLBar is not customized"
  );
  info("Pressing accel+L");
  EventUtils.synthesizeKey("L", { accelKey: true }, window);
  is(document.activeElement, gURLBar.inputField, "URL bar is focused");
  info("Focusing selected tab");
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedTab, "focus");
  gBrowser.selectedTab.focus();
  await focused;
  ok(true, "Selected tab got focus");

  info("Clearing focusURLBar");
  CustomKeys.clearKey("focusURLBar");
  Assert.deepEqual(
    CustomKeys.getDefaultKey("focusURLBar"),
    { modifiers: "accel", key: "L" },
    "focusURLBar is customized"
  );
  info("Pressing accel+L");
  EventUtils.synthesizeKey("L", { accelKey: true }, window);
  is(
    document.activeElement,
    gBrowser.selectedTab,
    "Selected tab still focused"
  );

  // The tab bar has focus now. We need to move focus back to the document
  // because otherwise, the focus will remain on the tab bar for the next test.
  info("Focusing tab document browser");
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedBrowser, "focus");
  gBrowser.selectedBrowser.focus();
  await focused;
  ok(true, "Tab document browser got focus");
  info("Resetting all keys");
  CustomKeys.resetAll();
});

// Test resetting a key.
add_task(async function testResetKey() {
  is(
    document.activeElement,
    gBrowser.selectedBrowser,
    "Tab document browser is focused"
  );

  is(
    CustomKeys.getDefaultKey("focusURLBar"),
    null,
    "focusURLBar is not customized"
  );
  info("Clearing focusURLBar");
  CustomKeys.clearKey("focusURLBar");
  Assert.deepEqual(
    CustomKeys.getDefaultKey("focusURLBar"),
    { modifiers: "accel", key: "L" },
    "focusURLBar is customized"
  );

  info("Resetting focusURLBar");
  CustomKeys.resetKey("focusURLBar");
  is(
    CustomKeys.getDefaultKey("focusURLBar"),
    null,
    "focusURLBar is not customized"
  );
  info("Pressing accel+L");
  let focused = BrowserTestUtils.waitForEvent(gURLBar.inputField, "focus");
  EventUtils.synthesizeKey("L", { accelKey: true }, window);
  await focused;
  ok(true, "URL bar got focus");
  info("Focusing tab document browser");
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedBrowser, "focus");
  gBrowser.selectedBrowser.focus();
  await focused;
  ok(true, "Tab document browser got focus");

  info("Resetting all keys");
  CustomKeys.resetAll();
});

// Test resetting all keys.
add_task(async function testResetAll() {
  is(
    document.activeElement,
    gBrowser.selectedBrowser,
    "Tab document browser is focused"
  );

  is(
    CustomKeys.getDefaultKey("key_gotoHistory"),
    null,
    "key_gotoHistory is not customized"
  );
  info(`Changing key_gotoHistory to ${consts.unusedDisplay}`);
  CustomKeys.changeKey("key_gotoHistory", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  Assert.deepEqual(
    CustomKeys.getDefaultKey("key_gotoHistory"),
    { modifiers: consts.historyModifiers, key: "H" },
    "key_gotoHistory is customized"
  );

  is(
    CustomKeys.getDefaultKey("focusURLBar"),
    null,
    "focusURLBar is not customized"
  );
  info("Clearing focusURLBar");
  CustomKeys.clearKey("focusURLBar");
  Assert.deepEqual(
    CustomKeys.getDefaultKey("focusURLBar"),
    { modifiers: "accel", key: "L" },
    "focusURLBar is customized"
  );

  info("Resetting all keys");
  CustomKeys.resetAll();

  info(`Pressing ${consts.historyDisplay}`);
  let focused = BrowserTestUtils.waitForEvent(window, "SidebarFocused");
  EventUtils.synthesizeKey("H", consts.historyOptions, window);
  await focused;
  ok(true, "Sidebar got focus");
  is(
    SidebarController.currentID,
    "viewHistorySidebar",
    "History sidebar is open"
  );
  info(`Pressing ${consts.historyDisplay}`);
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedBrowser, "focus");
  EventUtils.synthesizeKey("H", consts.historyOptions, window);
  await focused;
  ok(true, "Tab document browser got focus");

  info("Pressing accel+L");
  focused = BrowserTestUtils.waitForEvent(gURLBar.inputField, "focus");
  EventUtils.synthesizeKey("L", { accelKey: true }, window);
  await focused;
  ok(true, "URL bar got focus");
  info("Focusing tab document browser");
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedBrowser, "focus");
  gBrowser.selectedBrowser.focus();
  await focused;
  ok(true, "Tab document browser got focus");
});

// Test that clearing all keys clears shortcuts that haven't been customized.
add_task(async function testClearAll() {
  // Move focus into chrome so that accel+l to focus the URL bar reliably occurs
  // immediately. We need this guarantee because we want to test when pressing
  // accel+l does nothing, so we can't rely on an event for that test.
  info("Focusing selected tab");
  let focused = BrowserTestUtils.waitForEvent(gBrowser.selectedTab, "focus");
  gBrowser.selectedTab.focus();
  await focused;

  is(
    CustomKeys.getDefaultKey("focusURLBar"),
    null,
    "focusURLBar is not customized"
  );
  // key_duplicateTab has no default shortcut, so clearing it is a no-op and it
  // must not be reported as customized.
  is(
    CustomKeys.getDefaultKey("key_duplicateTab"),
    null,
    "key_duplicateTab is not customized"
  );

  const copyKeyEl = document.getElementById("key_copy");
  const copyKey = copyKeyEl.getAttribute("key");
  ok(copyKey, "key_copy has a key attribute");

  info("Clearing all keys");
  CustomKeys.clearAll();
  Assert.deepEqual(
    CustomKeys.getDefaultKey("focusURLBar"),
    { modifiers: "accel", key: "L" },
    "focusURLBar is cleared"
  );
  is(
    CustomKeys.getDefaultKey("key_duplicateTab"),
    null,
    "key_duplicateTab is still not customized"
  );
  is(CustomKeys.getDefaultKey("key_copy"), null, "key_copy is not customized");
  is(
    copyKeyEl.getAttribute("key"),
    copyKey,
    "key_copy still has its key attribute"
  );

  info("Pressing accel+L");
  EventUtils.synthesizeKey("L", { accelKey: true }, window);
  is(
    document.activeElement,
    gBrowser.selectedTab,
    "Selected tab still focused"
  );

  info("Resetting all keys");
  CustomKeys.resetAll();
  // Restore focus to the document so the next test's precondition holds.
  focused = BrowserTestUtils.waitForEvent(gBrowser.selectedBrowser, "focus");
  gBrowser.selectedBrowser.focus();
  await focused;
});

// Test that key_duplicateTab (which has no default binding) can be assigned
// and triggers tab duplication.
add_task(async function testDuplicateTab() {
  is(
    document.activeElement,
    gBrowser.selectedBrowser,
    "Tab document browser is focused"
  );

  is(
    CustomKeys.getDefaultKey("key_duplicateTab"),
    null,
    "key_duplicateTab is not customized"
  );
  info(`Assigning key_duplicateTab to ${consts.unusedDisplay}`);
  CustomKeys.changeKey("key_duplicateTab", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });

  const originalTab = gBrowser.selectedTab;
  const originalUrl = originalTab.linkedBrowser.currentURI.spec;
  const newTabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    originalUrl,
    true
  );
  info(`Pressing ${consts.unusedDisplay}`);
  EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, window);
  const newTab = await newTabPromise;
  isnot(newTab, originalTab, "The new tab is different from the original");

  BrowserTestUtils.removeTab(newTab);
  info("Resetting all keys");
  CustomKeys.resetAll();
});

// Test that key_unloadTab (which has no default binding) can be assigned
// and unloads the selected tab(s).
add_task(async function testUnloadTab() {
  is(
    CustomKeys.getDefaultKey("key_unloadTab"),
    null,
    "key_unloadTab is not customized"
  );
  CustomKeys.changeKey("key_unloadTab", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  const spy = sinon.spy(gBrowser, "runBeforeUnloadForTabs");
  registerCleanupFunction(() => spy.restore());
  try {
    await BrowserTestUtils.withNewTab(
      "https://example.com/",
      async browser1 => {
        const tab1 = gBrowser.getTabForBrowser(browser1);
        ok(tab1.linkedPanel, "Tab1 is initially loaded");

        const discarded1 = BrowserTestUtils.waitForEvent(
          tab1,
          "TabBrowserDiscarded"
        );
        EventUtils.synthesizeKey(
          consts.unusedKey,
          consts.unusedOptions,
          window
        );
        await discarded1;
        ok(!tab1.linkedPanel, "Tab1 is unloaded");

        await BrowserTestUtils.withNewTab(
          "https://example.com/",
          async browser2 => {
            const tab2 = gBrowser.getTabForBrowser(browser2);
            await BrowserTestUtils.switchTab(gBrowser, tab1);
            await TestUtils.waitForCondition(
              () => tab1.linkedPanel,
              "Tab1 is loaded again"
            );
            gBrowser.addToMultiSelectedTabs(tab1);
            gBrowser.addToMultiSelectedTabs(tab2);
            const discardedBoth = Promise.all([
              BrowserTestUtils.waitForEvent(tab1, "TabBrowserDiscarded"),
              BrowserTestUtils.waitForEvent(tab2, "TabBrowserDiscarded"),
            ]);
            EventUtils.synthesizeKey(
              consts.unusedKey,
              consts.unusedOptions,
              window
            );
            await discardedBoth;
            ok(
              !tab1.linkedPanel && !tab2.linkedPanel,
              "Both multiselected tabs are unloaded"
            );
          }
        );
      }
    );

    await BrowserTestUtils.withNewTab(
      "https://example.com/",
      async browser1 => {
        const tab1 = gBrowser.getTabForBrowser(browser1);
        await BrowserTestUtils.withNewTab("about:robots", async browser2 => {
          const aboutTab = gBrowser.getTabForBrowser(browser2);
          spy.resetHistory();
          EventUtils.synthesizeKey(
            consts.unusedKey,
            consts.unusedOptions,
            window
          );
          await TestUtils.waitForTick();
          ok(
            spy.notCalled,
            "runBeforeUnloadForTabs is not called for non-remote tab"
          );
          is(
            gBrowser.selectedTab,
            aboutTab,
            "Pressing unload shortcut on non-remote tab does not switch tabs"
          );
          ok(aboutTab.linkedPanel, "Non-remote tab remains loaded");
        });
        ok(tab1.linkedPanel, "Other remote tab remains loaded");
      }
    );
  } finally {
    spy.restore();
    CustomKeys.resetAll();
  }
});

add_task(async function testCopyTabURL() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["privacy.query_stripping.strip_on_share.enabled", true],
      ["privacy.query_stripping.enabled", false],
    ],
  });
  await Cc["@mozilla.org/query-stripping-list-service;1"]
    .getService(Ci.nsIURLQueryStrippingListService)
    .testWaitForInit();
  CustomKeys.changeKey("key_copyTabURL", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  try {
    const url = "https://example.com/?copy=tab#fragment";
    const trackedURL =
      "https://example.com/?utm_source=shortcut&copy=tab&utm_medium=share&utm_campaign=test#fragment";
    await BrowserTestUtils.withNewTab(trackedURL, async () => {
      await SimpleTest.promiseClipboardChange(url, () =>
        EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, window)
      );
      await BrowserTestUtils.withNewTab("about:robots", async () => {
        await SimpleTest.promiseClipboardChange("about:robots", () =>
          EventUtils.synthesizeKey(
            consts.unusedKey,
            consts.unusedOptions,
            window
          )
        );
      });
    });
  } finally {
    CustomKeys.resetKey("key_copyTabURL");
  }
});

// Test that changes apply to other windows.
add_task(async function testOtherWindow() {
  // Test changing a key before a new window is opened.
  is(
    CustomKeys.getDefaultKey("key_gotoHistory"),
    null,
    "key_gotoHistory is not customized"
  );
  info(`Changing key_gotoHistory to ${consts.unusedDisplay}`);
  CustomKeys.changeKey("key_gotoHistory", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  Assert.deepEqual(
    CustomKeys.getDefaultKey("key_gotoHistory"),
    { modifiers: consts.historyModifiers, key: "H" },
    "key_gotoHistory is customized"
  );

  info("Opening new window");
  const newWin = await BrowserTestUtils.openNewBrowserWindow();
  is(
    newWin.document.activeElement,
    newWin.gURLBar.inputField,
    "URL bar is focused in new window"
  );

  info(`Pressing ${consts.unusedDisplay} in new window`);
  let focused = BrowserTestUtils.waitForEvent(newWin, "SidebarFocused");
  EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, newWin);
  await focused;
  ok(true, "Sidebar got focus in new window");
  is(
    newWin.SidebarController.currentID,
    "viewHistorySidebar",
    "History sidebar is open in new window"
  );
  info(`Pressing ${consts.unusedDisplay} in new window`);
  focused = BrowserTestUtils.waitForEvent(
    newWin.gBrowser.selectedBrowser,
    "focus"
  );
  EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, newWin);
  await focused;
  ok(true, "Tab document browser got focus in new window");

  // Test changing a key after a new window is opened.
  is(
    CustomKeys.getDefaultKey("viewBookmarksSidebarKb"),
    null,
    "viewBookmarksSidebarKb is not customized"
  );
  info(`Changing viewBookmarksSidebarKb to ${consts.historyDisplay}`);
  CustomKeys.changeKey("viewBookmarksSidebarKb", {
    modifiers: consts.historyModifiers,
    key: "H",
  });
  Assert.deepEqual(
    CustomKeys.getDefaultKey("viewBookmarksSidebarKb"),
    { modifiers: "accel", key: "B" },
    "viewBookmarksSidebarKb is customized"
  );
  info(`Pressing ${consts.historyDisplay} in new window`);
  focused = BrowserTestUtils.waitForEvent(newWin, "SidebarFocused");
  EventUtils.synthesizeKey("H", consts.historyOptions, newWin);
  await focused;
  ok(true, "Sidebar got focus in new window");
  is(
    newWin.SidebarController.currentID,
    "viewBookmarksSidebar",
    "Bookmarks sidebar is open"
  );
  info(`Pressing ${consts.historyDisplay} in new window`);
  focused = BrowserTestUtils.waitForEvent(
    newWin.gBrowser.selectedBrowser,
    "focus"
  );
  EventUtils.synthesizeKey("H", consts.historyOptions, newWin);
  await focused;
  ok(true, "Tab document browser got focus in new window");

  // Test resetting keys after a new window is opened.
  info("Resetting all keys");
  CustomKeys.resetAll();

  is(
    CustomKeys.getDefaultKey("key_gotoHistory"),
    null,
    "key_gotoHistory is not customized"
  );
  info(`Pressing ${consts.historyDisplay} in new window`);
  focused = BrowserTestUtils.waitForEvent(newWin, "SidebarFocused");
  EventUtils.synthesizeKey("H", consts.historyOptions, newWin);
  await focused;
  ok(true, "Sidebar got focus in new window");
  is(
    newWin.SidebarController.currentID,
    "viewHistorySidebar",
    "History sidebar is open in new window"
  );
  info(`Pressing ${consts.historyDisplay} in new window`);
  focused = BrowserTestUtils.waitForEvent(
    newWin.gBrowser.selectedBrowser,
    "focus"
  );
  EventUtils.synthesizeKey("H", consts.historyOptions, newWin);
  await focused;
  ok(true, "Tab document browser got focus in new window");

  info("Closing new window");
  await BrowserTestUtils.closeWindow(newWin);
});

// Test a key whose shortcut the operating system assigned, as the user can do
// for a menu item in macOS System Settings. The assignment sits above a
// customization: the customization goes into the built-in layer and applies
// once the assignment is gone. The key element used here is not shown by any
// menu item, so that on macOS the widget code, which mirrors real assignments
// for menu items, leaves the simulated one alone.
add_task(async function testSystemAssignedKey() {
  const keyEl = document.getElementById("key_selectTab1");
  const originalKey = keyEl.getAttribute("key");
  const originalModifiers = keyEl.getAttribute("modifiers");
  is(originalKey, "1", "key_selectTab1 selects with the 1 key");

  simulateSystemAssignment(keyEl, "accel,alt,shift", "Y");
  ok(CustomKeys.isSystemAssigned(keyEl), "key_selectTab1 is system assigned");
  is(
    keyEl.getAttribute("data-builtin-key"),
    originalKey,
    "The built-in key is kept"
  );
  is(
    keyEl.getAttribute("data-builtin-modifiers"),
    originalModifiers,
    "The built-in modifiers are kept"
  );

  info(`Customizing key_selectTab1 to ${consts.unusedDisplay} while assigned`);
  CustomKeys.changeKey("key_selectTab1", {
    modifiers: consts.unusedModifiers,
    key: consts.unusedKey,
  });
  Assert.deepEqual(
    CustomKeys.getDefaultKey("key_selectTab1"),
    { modifiers: originalModifiers, key: originalKey },
    "The default is the built-in shortcut, not the assigned one"
  );
  is(keyEl.getAttribute("key"), "Y", "The assigned key is untouched");
  is(
    keyEl.getAttribute("modifiers"),
    "accel,alt,shift",
    "The assigned modifiers are untouched"
  );
  is(
    keyEl.getAttribute("data-builtin-key"),
    consts.unusedKey,
    "The customization went into the built-in key"
  );
  is(
    keyEl.getAttribute("data-builtin-modifiers"),
    consts.unusedModifiers,
    "The customization went into the built-in modifiers"
  );

  info("Removing the assignment");
  simulateSystemAssignmentRemoval(keyEl);
  ok(
    !CustomKeys.isSystemAssigned(keyEl),
    "key_selectTab1 is no longer assigned"
  );
  is(keyEl.getAttribute("key"), consts.unusedKey, "The customization applies");
  is(
    keyEl.getAttribute("modifiers"),
    consts.unusedModifiers,
    "The customized modifiers apply"
  );
  isnot(
    gBrowser.selectedTab,
    gBrowser.tabs[0],
    "The first tab is not selected"
  );
  info(`Pressing ${consts.unusedDisplay}`);
  const selected = BrowserTestUtils.waitForEvent(
    gBrowser.tabContainer,
    "TabSelect"
  );
  EventUtils.synthesizeKey(consts.unusedKey, consts.unusedOptions, window);
  await selected;
  is(gBrowser.selectedTab, gBrowser.tabs[0], "The first tab is selected");
  gBrowser.selectedTab = gBrowser.tabs[gBrowser.tabs.length - 1];

  info("Assigning again and resetting the customization underneath");
  simulateSystemAssignment(keyEl, "accel,alt,shift", "Y");
  CustomKeys.resetKey("key_selectTab1");
  is(
    CustomKeys.getDefaultKey("key_selectTab1"),
    null,
    "key_selectTab1 is no longer customized"
  );
  is(keyEl.getAttribute("key"), "Y", "The assigned key is still untouched");
  is(
    keyEl.getAttribute("data-builtin-key"),
    originalKey,
    "The built-in key is back"
  );
  is(
    keyEl.getAttribute("data-builtin-modifiers"),
    originalModifiers,
    "The built-in modifiers are back"
  );
  simulateSystemAssignmentRemoval(keyEl);
  is(keyEl.getAttribute("key"), originalKey, "The original key is back");
  is(
    keyEl.getAttribute("modifiers"),
    originalModifiers,
    "The original modifiers are back"
  );
});

// Test that tooltips built in code use a node's own name once its shortcut is
// cleared, since their strings include the shortcut.
add_task(async function testTooltipsWithoutShortcut() {
  CustomKeys.clearKey("key_reload");
  is(
    DynamicShortcutTooltip.getText("reload-button"),
    document.getElementById("reload-button").getAttribute("label"),
    "The Reload button tooltip is its label"
  );
  CustomKeys.resetKey("key_reload");
  ok(
    DynamicShortcutTooltip.getText("reload-button").includes(
      ShortcutUtils.prettifyShortcut(document.getElementById("key_reload"))
    ),
    "The Reload button tooltip shows the shortcut again"
  );

  CustomKeys.clearKey("key_toggleReaderMode");
  is(
    DynamicShortcutTooltip.getText("reader-mode-button-icon"),
    "",
    "A node without a name has no tooltip"
  );
  CustomKeys.resetKey("key_toggleReaderMode");

  const newTabButton = document.getElementById("tabs-newtab-button");
  CustomKeys.clearKey("key_newNavigatorTab");
  ok(
    !newTabButton.hasAttribute("aria-label"),
    "The new tab button is named by its label"
  );
  CustomKeys.resetKey("key_newNavigatorTab");
  ok(
    newTabButton
      .getAttribute("aria-label")
      .includes(
        ShortcutUtils.prettifyShortcut(
          document.getElementById("key_newNavigatorTab")
        )
      ),
    "The new tab button's name shows the shortcut again"
  );
});

// Test that toolbar buttons use their messages without the shortcut while it
// is cleared, both when it changes and when the button is created afterwards.
add_task(async function testToolbarButtonsWithoutShortcut() {
  CustomizableUI.addWidgetToArea("find-button", CustomizableUI.AREA_NAVBAR);
  CustomizableUI.addWidgetToArea("zoom-controls", CustomizableUI.AREA_NAVBAR);
  registerCleanupFunction(() => {
    CustomizableUI.removeWidgetFromArea("find-button");
    CustomizableUI.removeWidgetFromArea("zoom-controls");
  });
  const plainZoomReset = await document.l10n.formatValue(
    "toolbar-button-zoom-reset-without-shortcut-tooltip"
  );
  const check = async (win, state) => {
    const find = win.document.getElementById("find-button");
    is(
      win.document.l10n.getAttributes(find).id,
      "toolbar-button-find-without-shortcut",
      `${state}: the Find button uses its message without the shortcut`
    );
    const zoomReset = win.document.getElementById("zoom-reset-button");
    await BrowserTestUtils.waitForMutationCondition(
      zoomReset,
      { attributeFilter: ["tooltiptext"] },
      () => zoomReset.getAttribute("tooltiptext") == plainZoomReset
    );
    ok(true, `${state}: the Reset Zoom tooltip has no shortcut`);
  };

  CustomKeys.clearKey("key_find");
  CustomKeys.clearKey("key_fullZoomReset");
  await check(window, "Cleared while open");

  const newWin = await BrowserTestUtils.openNewBrowserWindow();
  await check(newWin, "Created after clearing");
  await BrowserTestUtils.closeWindow(newWin);

  CustomKeys.resetKey("key_find");
  CustomKeys.resetKey("key_fullZoomReset");
  is(
    document.l10n.getAttributes(document.getElementById("find-button")).id,
    "toolbar-button-find",
    "The Find button uses its message with the shortcut again"
  );
});

// Test that the Back tooltip, the bookmark star, the Picture-in-Picture button
// and the sidebar button use their messages without the shortcut while it is
// cleared.
add_task(async function testMoreTooltipsWithoutShortcut() {
  const l10nId = el => document.l10n.getAttributes(el).id;

  const back = document.getElementById("back-button-tooltip-description");
  CustomKeys.clearKey("goBackKb");
  is(
    l10nId(back),
    "navbar-tooltip-back-without-shortcut",
    "The Back tooltip has no shortcut"
  );
  CustomKeys.resetKey("goBackKb");
  is(l10nId(back), "navbar-tooltip-back-3", "The Back tooltip has it again");

  CustomKeys.clearKey("addBookmarkAsKb");
  BookmarkingUI._updateStar();
  is(
    l10nId(BookmarkingUI.starBox),
    "urlbar-star-add-bookmark-without-shortcut",
    "The bookmark star has no shortcut"
  );
  CustomKeys.resetKey("addBookmarkAsKb");
  BookmarkingUI._updateStar();
  is(
    l10nId(BookmarkingUI.starBox),
    "urlbar-star-add-bookmark",
    "The bookmark star has it again"
  );

  const pipButton = document.getElementById("picture-in-picture-button");
  CustomKeys.clearKey("key_togglePictureInPicture");
  PictureInPicture.updateUrlbarHoverText(
    document,
    pipButton,
    "picture-in-picture-urlbar-button-open"
  );
  is(
    l10nId(pipButton),
    "picture-in-picture-urlbar-button-open-without-shortcut",
    "The Picture-in-Picture button has no shortcut"
  );
  CustomKeys.resetKey("key_togglePictureInPicture");
  PictureInPicture.updateUrlbarHoverText(
    document,
    pipButton,
    "picture-in-picture-urlbar-button-open"
  );
  is(
    l10nId(pipButton),
    "picture-in-picture-urlbar-button-open",
    "The Picture-in-Picture button has it again"
  );

  const sidebarButton = SidebarController.toolbarButton;
  if (sidebarButton) {
    CustomKeys.clearKey("toggleSidebarKb");
    ok(
      sidebarButton.dataset.l10nId.endsWith("-without-shortcut"),
      `The sidebar button has no shortcut: ${sidebarButton.dataset.l10nId}`
    );
    CustomKeys.resetKey("toggleSidebarKb");
    ok(
      !sidebarButton.dataset.l10nId.endsWith("-without-shortcut"),
      "The sidebar button has it again"
    );
  }
});

// Test that the context menu's Back item has no shortcut while it is cleared.
// macOS uses plain menu items there, without the shortcut.
add_task(async function testContextMenuBackWithoutShortcut() {
  if (AppConstants.platform == "macosx") {
    ok(true, "The context menu shows no shortcut on macOS");
    return;
  }
  const contextMenu = document.getElementById("contentAreaContextMenu");
  const openBackItem = async () => {
    const shown = BrowserTestUtils.waitForPopupEvent(contextMenu, "shown");
    await BrowserTestUtils.synthesizeMouseAtCenter(
      "#target",
      { type: "contextmenu", button: 2 },
      gBrowser.selectedBrowser
    );
    await shown;
    const id = document.l10n.getAttributes(
      document.getElementById("context-back")
    ).id;
    const hidden = BrowserTestUtils.waitForPopupEvent(contextMenu, "hidden");
    contextMenu.hidePopup();
    await hidden;
    return id;
  };
  const url =
    "data:text/html,<div id='target' style='height: 100px'>Context menu</div>";
  await BrowserTestUtils.withNewTab(url, async () => {
    CustomKeys.clearKey("goBackKb");
    is(
      await openBackItem(),
      "main-context-menu-back-without-shortcut",
      "The Back item has no shortcut"
    );
    CustomKeys.resetKey("goBackKb");
    is(
      await openBackItem(),
      "main-context-menu-back-3",
      "The Back item has it again"
    );
  });
});

// Test that the shortcut tooltip already has the right text when it opens,
// and doesn't briefly show the text from the previous button.
add_task(async function testDynamicShortcutTooltipOpensWithText() {
  const tooltip = document.getElementById("dynamic-shortcut-tooltip");
  const reloadLabel = document
    .getElementById("reload-button")
    .getAttribute("label");
  // Runs after the handler in main-popupset.js, before the tooltip opens.
  let labelWhenShowing;
  const onShowing = event => {
    if (event.target == tooltip) {
      labelWhenShowing = tooltip.getAttribute("label");
    }
  };
  registerCleanupFunction(() => {
    window.removeEventListener("popupshowing", onShowing);
    window.windowUtils.disableNonTestMouseEvents(false);
    CustomKeys.resetKey("key_reload");
  });
  const hover = async (id, expected, description) => {
    const node = document.getElementById(id);
    labelWhenShowing = undefined;
    window.addEventListener("popupshowing", onShowing);
    window.windowUtils.disableNonTestMouseEvents(true);
    try {
      const shown = BrowserTestUtils.waitForPopupEvent(tooltip, "shown");
      EventUtils.synthesizeMouse(node, 1, 1, { type: "mouseover" });
      EventUtils.synthesizeMouse(node, 2, 2, { type: "mousemove" });
      EventUtils.synthesizeMouse(node, 3, 3, { type: "mousemove" });
      EventUtils.synthesizeMouse(node, 4, 4, { type: "mousemove" });
      await shown;
      is(labelWhenShowing, expected, description);
      const hidden = BrowserTestUtils.waitForPopupEvent(tooltip, "hidden");
      EventUtils.synthesizeMouse(node, 0, 0, { type: "mouseout" });
      EventUtils.synthesizeMouseAtCenter(document.documentElement, {
        type: "mousemove",
      });
      tooltip.hidePopup();
      await hidden;
    } finally {
      window.removeEventListener("popupshowing", onShowing);
      window.windowUtils.disableNonTestMouseEvents(false);
    }
  };

  await hover(
    "reload-button",
    DynamicShortcutTooltip.getText("reload-button"),
    "The Reload button tooltip opens with its text"
  );
  await hover(
    "tabs-newtab-button",
    DynamicShortcutTooltip.getText("tabs-newtab-button"),
    "The tooltip opens with the new tab button text after the Reload button"
  );
  CustomKeys.clearKey("key_reload");
  await hover(
    "reload-button",
    reloadLabel,
    "The Reload button tooltip opens with its label without a shortcut"
  );
  CustomKeys.resetKey("key_reload");
});
