/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async function () {
  await BrowserTestUtils.setReducedMotion(
    registerCleanupFunction,
    window,
    false
  );
});

async function testGroupTabWhileOpening(waitBeforeGrouping) {
  const tab = BrowserTestUtils.addTab(gBrowser, "about:blank");
  const animationEnd = BrowserTestUtils.waitForEvent(tab, "TabAnimationEnd");
  // Tabbrowser sets the fadein attribute in an animation frame callback; this
  // one runs after it.
  await new Promise(resolve => requestAnimationFrame(resolve));
  await waitBeforeGrouping();
  const group = gBrowser.addTabGroup([tab]);
  await animationEnd;
  Assert.ok(
    gBrowser.tabContainer.openAnimationFinished(tab),
    "The tab finished opening"
  );
  await removeTabGroup(group);
}

add_task(async function test_group_tab_before_opening_transition_starts() {
  await testGroupTabWhileOpening(() => {});
});

add_task(async function test_group_tab_before_opening_transition_events() {
  // Group the tab after the style flush that starts its transition, before
  // the next refresh tick dispatches the transition's first event.
  await testGroupTabWhileOpening(() => window.promiseDocumentFlushed(() => {}));
});
