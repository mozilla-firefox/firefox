/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

// Letterboxing must react to the find bar in a tab whose browser was still lazy
// when letterboxing attached to the window, as happens to session-restored tabs
// because RFPHelper initializes at idle startup.

const DEFAULT_URL = TEST_PATH + "file_dummy.html";

add_task(async function test_findbar_in_tab_lazy_at_attach() {
  let tab = gBrowser.addTab(DEFAULT_URL, {
    createLazyBrowser: true,
    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
  });
  ok(!tab.linkedPanel, "The tab's browser is lazy");

  await SpecialPowers.pushPrefEnv({
    set: [["privacy.resistFingerprinting.letterboxing", true]],
  });
  ok(!tab.linkedPanel, "Enabling letterboxing left the tab lazy");

  let restored = BrowserTestUtils.waitForEvent(tab, "SSTabRestored");
  gBrowser.selectedTab = tab;
  await restored;
  await window.promiseDocumentFlushed(() => {});

  let browser = tab.linkedBrowser;
  let stack = browser.parentElement;
  is(
    stack.style.getPropertyValue("--letterboxing-height"),
    "",
    "No extra UI constrains the browser before the find bar opens"
  );

  let findBarOpen = BrowserTestUtils.waitForEvent(window, "findbaropen");
  EventUtils.synthesizeKey("F", { accelKey: true });
  await findBarOpen;

  await BrowserTestUtils.waitForMutationCondition(
    stack,
    { attributeFilter: ["style"] },
    () => stack.style.getPropertyValue("--letterboxing-height") != ""
  );
  Assert.lessOrEqual(
    browser.getBoundingClientRect().bottom,
    stack.getBoundingClientRect().bottom,
    "The browser fits above the find bar"
  );

  BrowserTestUtils.removeTab(tab);
});
