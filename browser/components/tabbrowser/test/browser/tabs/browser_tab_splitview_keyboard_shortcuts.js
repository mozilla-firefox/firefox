/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { CustomKeys } = ChromeUtils.importESModule(
  "moz-src:///browser/components/customkeys/CustomKeys.sys.mjs"
);

async function tabIsInSplitView(tab) {
  const panel = document.getElementById(tab.linkedPanel);
  info("Waiting in tabIsInSplitView");
  await BrowserTestUtils.waitForMutationCondition(
    panel,
    { attributes: true },
    () => panel.classList.contains("split-view-panel")
  );
}

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.tabs.splitView.enabled", true]],
  });
  // Add keyboard shortcuts.
  CustomKeys.changeKey("key_addTabSplitView", {
    modifiers: "accel,alt",
    key: "A",
  });
  CustomKeys.changeKey("key_separateTabSplitView", {
    modifiers: "accel,alt",
    key: "S",
  });
  CustomKeys.changeKey("key_closeTabsSplitView", {
    modifiers: "accel,alt",
    key: "C",
  });
  CustomKeys.changeKey("key_reverseTabsSplitView", {
    modifiers: "accel,alt",
    key: "V",
  });
});

registerCleanupFunction(async () => {
  CustomKeys.resetKey("key_addTabSplitView");
  CustomKeys.resetKey("key_separateTabSplitView");
  CustomKeys.resetKey("key_closeTabsSplitView");
  CustomKeys.resetKey("key_reverseTabsSplitView");
});

function triggerKeyboardShortcut(command) {
  EventUtils.synthesizeKey(
    {
      add: "A",
      separate: "S",
      close: "C",
      reverse: "V",
    }[command],
    { accelKey: true, altKey: true }
  );
}

add_task(async function test_splitview_add() {
  const tab1 = BrowserTestUtils.addTab(gBrowser, "https://example.com");
  await BrowserTestUtils.browserLoaded(tab1.linkedBrowser);
  await BrowserTestUtils.switchTab(gBrowser, tab1);

  triggerKeyboardShortcut("add");
  await tabIsInSplitView(tab1);

  const splitView = tab1.splitview;
  Assert.ok(splitView, "Split view was created");
  Assert.equal(splitView.tabs.length, 2, "Split view has 2 tabs");
  Assert.equal(
    gBrowser.tabs.length,
    3,
    "1 initial tab plus 2 split view tabs are open"
  );

  const newTab = splitView.tabs.find(t => t !== tab1);
  await tabIsInSplitView(newTab);

  triggerKeyboardShortcut("add");
  Assert.equal(gBrowser.tabs.length, 3, "Additional add split view is a no-op");

  splitView.unsplitTabs();
  BrowserTestUtils.removeTab(tab1);
  BrowserTestUtils.removeTab(newTab);
  await BrowserTestUtils.waitForMutationCondition(
    gBrowser.tabContainer,
    { childList: true, subtree: true },
    () => gBrowser.tabs.length == 1,
    { msg: "All test tabs are removed" }
  );
});

add_task(async function test_splitview_separate() {
  const tab1 = BrowserTestUtils.addTab(gBrowser, "https://example.com");
  const tab2 = BrowserTestUtils.addTab(gBrowser, "https://example.org");
  await Promise.all([
    BrowserTestUtils.browserLoaded(tab1.linkedBrowser),
    BrowserTestUtils.browserLoaded(tab2.linkedBrowser),
  ]);
  await BrowserTestUtils.switchTab(gBrowser, tab1);

  // Add tabs to a split view
  gBrowser.addTabSplitView([tab1, tab2]);
  await tabIsInSplitView(tab1);
  await tabIsInSplitView(tab2);

  Assert.equal(
    gBrowser.tabs.length,
    3,
    "1 initial tab plus 2 split view tabs are open"
  );
  triggerKeyboardShortcut("separate");
  // Wait for split view to be removed
  await TestUtils.waitForCondition(
    () => !tab1.splitview && !tab2.splitview,
    "Waiting for split view to be separated"
  );

  Assert.equal(
    gBrowser.tabs.length,
    3,
    "Split view separation does not remove any tab"
  );
  BrowserTestUtils.removeTab(tab1);
  BrowserTestUtils.removeTab(tab2);
  await BrowserTestUtils.waitForMutationCondition(
    gBrowser.tabContainer,
    { childList: true, subtree: true },
    () => gBrowser.tabs.length == 1,
    { msg: "All test tabs are removed" }
  );
});

add_task(async function test_splitview_close() {
  const tab1 = BrowserTestUtils.addTab(gBrowser, "https://example.com");
  const tab2 = BrowserTestUtils.addTab(gBrowser, "https://example.org");
  await Promise.all([
    BrowserTestUtils.browserLoaded(tab1.linkedBrowser),
    BrowserTestUtils.browserLoaded(tab2.linkedBrowser),
  ]);
  await BrowserTestUtils.switchTab(gBrowser, tab1);

  // Add tabs to a split view
  gBrowser.addTabSplitView([tab1, tab2]);
  await tabIsInSplitView(tab1);
  await tabIsInSplitView(tab2);

  // Wait for tabs to be removed
  const tabRemovedPromise = Promise.all([
    BrowserTestUtils.waitForTabClosing(tab1),
    BrowserTestUtils.waitForTabClosing(tab2),
  ]);

  Assert.equal(
    gBrowser.tabs.length,
    3,
    "1 initial tab plus 2 split view tabs are open"
  );
  triggerKeyboardShortcut("close");
  await tabRemovedPromise;
  await BrowserTestUtils.waitForMutationCondition(
    gBrowser.tabContainer,
    { childList: true, subtree: true },
    () => gBrowser.tabs.length == 1,
    { msg: "All test tabs are removed" }
  );
});

add_task(async function test_splitview_reverse() {
  const tab1 = BrowserTestUtils.addTab(gBrowser, "https://example.com");
  const tab2 = BrowserTestUtils.addTab(gBrowser, "https://example.org");
  await Promise.all([
    BrowserTestUtils.browserLoaded(tab1.linkedBrowser),
    BrowserTestUtils.browserLoaded(tab2.linkedBrowser),
  ]);
  await BrowserTestUtils.switchTab(gBrowser, tab1);

  // Add tabs to a split view
  gBrowser.addTabSplitView([tab1, tab2]);
  await tabIsInSplitView(tab1);
  await tabIsInSplitView(tab2);

  const splitView = tab1.splitview;

  // Store original order to verify reversal
  const originalTabs = [...splitView.tabs];
  const oldIndex = { tab1: tab1.index, tab2: tab2.index };

  Assert.equal(
    gBrowser.tabs.length,
    3,
    "1 initial tab plus 2 split view tabs are open"
  );
  triggerKeyboardShortcut("reverse");
  // Wait for tabs to be reversed
  await TestUtils.waitForCondition(
    () =>
      splitView.tabs[0] === originalTabs[1] &&
      splitView.tabs[1] === originalTabs[0],
    "Waiting for tabs to be reversed"
  );
  Assert.ok(
    tab1.index === oldIndex.tab2 && tab2.index === oldIndex.tab1,
    "Split view tab indexes are swapped"
  );
  Assert.equal(
    gBrowser.tabs.length,
    3,
    "Split view reverse does not remove any tabs"
  );
  BrowserTestUtils.removeTab(tab1);
  BrowserTestUtils.removeTab(tab2);
  await BrowserTestUtils.waitForMutationCondition(
    gBrowser.tabContainer,
    { childList: true, subtree: true },
    () => gBrowser.tabs.length == 1,
    { msg: "All test tabs are removed" }
  );
});

add_task(async function test_splitview_operations_context() {
  const tab1 = BrowserTestUtils.addTab(gBrowser, "https://example.com");
  await BrowserTestUtils.browserLoaded(tab1.linkedBrowser);
  await BrowserTestUtils.switchTab(gBrowser, tab1);

  Assert.ok(!tab1.splitview, "Tab1 is not in a split view was created");
  Assert.equal(gBrowser.tabs.length, 2, "2 tabs are open");

  const oldIndex = tab1.index;
  Assert.ok(tab1.index, "Tab1 has an index");
  triggerKeyboardShortcut("reverse");
  Assert.equal(
    tab1.index,
    oldIndex,
    "Tab1 index is not changed from a split view reverse operation"
  );
  triggerKeyboardShortcut("close");
  triggerKeyboardShortcut("separate");
  Assert.equal(
    gBrowser.tabs.length,
    2,
    "Separate/Reverse/Close split view operations are a no-op in a non split-view tab"
  );

  triggerKeyboardShortcut("add");
  await tabIsInSplitView(tab1);
  const splitview = tab1.splitview;
  const newTab = splitview.tabs.find(t => t !== tab1);
  await tabIsInSplitView(newTab);
  Assert.equal(
    gBrowser.tabs.length,
    3,
    "1 initial tab plus 2 split view tabs are open"
  );

  triggerKeyboardShortcut("add");
  Assert.equal(
    gBrowser.tabs.length,
    3,
    "Add split view is a no-op in a split-view tab"
  );

  splitview.unsplitTabs();
  BrowserTestUtils.removeTab(tab1);
  BrowserTestUtils.removeTab(newTab);
  await BrowserTestUtils.waitForMutationCondition(
    gBrowser.tabContainer,
    { childList: true, subtree: true },
    () => gBrowser.tabs.length == 1,
    { msg: "All test tabs are removed" }
  );
});
