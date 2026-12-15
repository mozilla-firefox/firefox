/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests that the "discarded" and "discarded-skip-on-close" attributes are
 * preserved when tabs are moved between windows via
 * swapBrowsersAndCloseOther and adoptTab.
 * This is a regression test for Bug 1984922.
 */

add_task(async function test_discarded_tab_swapBrowsersAndCloseOther() {
  info("Testing discarded attribute preservation in swapBrowsersAndCloseOther");

  // Create a tab and discard it
  let discardedTab = BrowserTestUtils.addTab(gBrowser, "https://example.com");

  // Make sure the tab is loaded first
  await BrowserTestUtils.browserLoaded(discardedTab.linkedBrowser);

  // Discard the tab to set the "discarded" attribute
  await gBrowser.prepareDiscardBrowser(discardedTab);
  gBrowser.discardBrowser(discardedTab, { forceDiscard: true });

  ok(
    discardedTab.hasAttribute("discarded"),
    "Tab should have discarded attribute"
  );
  ok(
    discardedTab.hasAttribute("discarded-skip-on-close"),
    "Tab should have discarded-skip-on-close attribute"
  );

  // Create a new tab to swap into
  let newTab = BrowserTestUtils.addTab(gBrowser, "about:blank");

  // Wait for TabAttrModified event to ensure the attribute is transferred
  let attrChangePromise = BrowserTestUtils.waitForEvent(
    newTab,
    "TabAttrModified",
    false,
    event =>
      event.detail.changed.includes("discarded") &&
      event.detail.changed.includes("discarded-skip-on-close")
  );

  // Swap the browsers
  let swapSuccess = gBrowser.swapBrowsersAndCloseOther(newTab, discardedTab);
  ok(swapSuccess, "swapBrowsersAndCloseOther should succeed");

  // Wait for the attribute change
  await attrChangePromise;

  // Verify the discarded attribute was transferred
  ok(
    newTab.hasAttribute("discarded"),
    "New tab should have the discarded attribute after swap"
  );
  ok(
    newTab.hasAttribute("discarded-skip-on-close"),
    "New tab should have the discarded-skip-on-close attribute after swap"
  );

  // Clean up
  BrowserTestUtils.removeTab(newTab);
});

add_task(async function test_discarded_tab_adoptTab() {
  info("Testing discarded attribute preservation in adoptTab");

  // Open a new window
  let newWin = await BrowserTestUtils.openNewBrowserWindow();

  // Create and discard a tab in the original window
  let discardedTab = BrowserTestUtils.addTab(
    gBrowser,
    "https://example.com/test"
  );

  // Make sure the tab is loaded first
  await BrowserTestUtils.browserLoaded(discardedTab.linkedBrowser);

  // Discard the tab
  await gBrowser.prepareDiscardBrowser(discardedTab);
  gBrowser.discardBrowser(discardedTab, { forceDiscard: true });

  ok(
    discardedTab.hasAttribute("discarded"),
    "Tab should have discarded attribute"
  );
  ok(
    discardedTab.hasAttribute("discarded-skip-on-close"),
    "Tab should have discarded-skip-on-close attribute"
  );

  // Adopt the tab into the new window
  let adoptedTab = newWin.gBrowser.adoptTab(discardedTab);

  ok(adoptedTab, "adoptTab should succeed");
  ok(
    adoptedTab.hasAttribute("discarded"),
    "Adopted tab should preserve the discarded attribute"
  );
  ok(
    adoptedTab.hasAttribute("discarded-skip-on-close"),
    "Adopted tab should preserve the discarded-skip-on-close attribute"
  );

  // Verify the original tab is gone (should be closed by adoptTab)
  ok(
    discardedTab.closing || !discardedTab.parentNode,
    "Original tab should be closed or removed"
  );

  // Clean up
  await BrowserTestUtils.closeWindow(newWin);
});

add_task(async function test_discarded_with_other_attributes() {
  info("Testing discarded attribute with other attributes during swap");

  // Create a tab and set multiple attributes
  let multiAttrTab = BrowserTestUtils.addTab(gBrowser, "https://example.com");

  // Load the tab first
  await BrowserTestUtils.browserLoaded(multiAttrTab.linkedBrowser);

  await gBrowser.prepareDiscardBrowser(multiAttrTab);
  gBrowser.discardBrowser(multiAttrTab, { forceDiscard: true }); // This sets discarded

  // Set another attribute (but do it after discarding the tab, otherwise it
  // will get removed when the tab is discarded)
  multiAttrTab.setAttribute("soundplaying", "true");
  ok(multiAttrTab.hasAttribute("discarded"), "Tab should be discarded");
  ok(
    multiAttrTab.hasAttribute("discarded-skip-on-close"),
    "Tab should have discarded-skip-on-close attribute"
  );

  // Create target tab for swap
  let targetTab = BrowserTestUtils.addTab(gBrowser, "about:blank");

  // Perform the swap
  let swapSuccess = gBrowser.swapBrowsersAndCloseOther(targetTab, multiAttrTab);
  ok(swapSuccess, "Swap should succeed");

  // Verify all attributes were transferred
  ok(
    targetTab.hasAttribute("discarded"),
    "Target tab should have discarded attribute"
  );
  ok(
    targetTab.hasAttribute("discarded-skip-on-close"),
    "Target tab should have discarded-skip-on-close attribute"
  );
  ok(
    targetTab.hasAttribute("soundplaying"),
    "Target tab should have soundplaying attribute"
  );

  // Clean up
  BrowserTestUtils.removeTab(targetTab);
});

add_task(async function test_discarded_with_extData_preserved() {
  info("Testing discarded tab preserves extData when moved to new window");

  // Create a tab and set extData
  let tabWithExtData = BrowserTestUtils.addTab(gBrowser, "https://example.com");
  await BrowserTestUtils.browserLoaded(tabWithExtData.linkedBrowser);
  SessionStore.setCustomTabValue(tabWithExtData, "some-data", "hello-moz");

  // Assert that the extData is there before the move
  is(
    SessionStore.getCustomTabValue(tabWithExtData, "some-data"),
    "hello-moz",
    "extData exists before the move"
  );

  await gBrowser.prepareDiscardBrowser(tabWithExtData);
  gBrowser.discardBrowser(tabWithExtData, { forceDiscard: true });

  is(
    JSON.parse(SessionStore.getTabState(tabWithExtData)).extData?.["some-data"],
    "hello-moz",
    "Discarded tab state has extData before the move"
  );

  let newWin = await BrowserTestUtils.openNewBrowserWindow();
  let adopted = newWin.gBrowser.adoptTab(tabWithExtData);

  is(
    newWin.SessionStore.getCustomTabValue(adopted, "some-data"),
    "hello-moz",
    "Adopted tab keeps its extData"
  );
  is(
    JSON.parse(newWin.SessionStore.getTabState(adopted)).extData?.["some-data"],
    "hello-moz",
    "Adopted tab state has extData after the move"
  );

  await BrowserTestUtils.closeWindow(newWin);
});
