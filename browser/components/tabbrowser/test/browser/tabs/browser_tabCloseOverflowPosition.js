/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests that while clicking to close tabs in an overflowing tab strip, the
 * next tab takes the place of the closed one under the mouse.
 */

const tabContainer = gBrowser.tabContainer;
const arrowScrollbox = tabContainer.arrowScrollbox;
const scrollbox = arrowScrollbox.scrollbox;

add_setup(() => {
  gReduceMotionOverride = true;
  registerCleanupFunction(async () => {
    gReduceMotionOverride = undefined;
    await removeExtraTabs();
  });
});

function waitForRepaint() {
  return new Promise(resolve =>
    requestAnimationFrame(() => Services.tm.dispatchToMainThread(resolve))
  );
}

function furthestScrollPosition() {
  return scrollbox.scrollLeftMax - scrollbox.scrollLeftMin;
}

/**
 * @param {"start"|"nearEnd"} scrollTo
 *   "nearEnd" leaves half a tab width of scroll room.
 * @returns {MozTabbrowserTab[]} The tabs that are entirely in view.
 */
async function overflowAndScroll(scrollTo) {
  await BrowserTestUtils.overflowTabs(registerCleanupFunction, window, {
    overflowBy: 4,
  });
  await waitForRepaint();
  let position = 0;
  if (scrollTo == "nearEnd") {
    let tabWidth = gBrowser.tabs[1].getBoundingClientRect().width;
    position = furthestScrollPosition() - tabWidth / 2;
  }
  scrollbox.scrollTo({
    left: RTL_UI ? -position : position,
    behavior: "instant",
  });
  await waitForRepaint();
  ok(tabContainer.overflowing, "Tab strip should be overflowing");

  return gBrowser.tabs.filter(isEntirelyInView);
}

function isEntirelyInView(tab) {
  let scrollRect = scrollbox.getBoundingClientRect();
  let rect = tab.getBoundingClientRect();
  return rect.left >= scrollRect.left && rect.right <= scrollRect.right;
}

/**
 * Clicks at the same point over and over, expecting each click to close the
 * tab that took the place of the last one.
 *
 * @param {MozTabbrowserTab} tab
 * @param {object} options
 * @param {boolean} options.useCloseButton
 *   Whether to click the close button of the tab. Otherwise the tab is closed
 *   with a middle click.
 * @param {number} options.count
 * @param {boolean} [options.animate]
 */
async function closeTabsAtSamePoint(
  tab,
  { useCloseButton, count, animate = false }
) {
  if (useCloseButton) {
    gBrowser.selectedTab = tab;
    await waitForRepaint();
  }
  let expectedTabRect = tab.getBoundingClientRect();
  let targetRect = useCloseButton
    ? tab.closeButton.getBoundingClientRect()
    : expectedTabRect;
  let x = targetRect.left + targetRect.width / 2;
  let y = targetRect.top + targetRect.height / 2;
  EventUtils.synthesizeMouseAtPoint(x, y, { type: "mousemove" }, window);

  for (let i = 0; i < count; i++) {
    let target = document.elementFromPoint(x, y);
    is(target.closest(".tabbrowser-tab"), tab, "Expected tab is at the mouse");
    if (useCloseButton) {
      ok(
        target.closest(".tab-close-button"),
        "Close button of the tab is at the mouse"
      );
    }
    let tabRect = tab.getBoundingClientRect();
    is(
      Math.round(tabRect.left),
      Math.round(expectedTabRect.left),
      "Tab at the mouse is where the first tab was"
    );
    is(
      Math.round(tabRect.width),
      Math.round(expectedTabRect.width),
      "Tab at the mouse is as wide as the first tab was"
    );

    let nextTab = gBrowser.tabs[gBrowser.tabs.indexOf(tab) + 1];
    EventUtils.synthesizeMouseAtPoint(
      x,
      y,
      useCloseButton ? {} : { button: 1 },
      window
    );
    if (animate) {
      await BrowserTestUtils.waitForEvent(tab, "TabAnimationEnd");
    }
    ok(!tab.isConnected, "Tab is closed");
    await waitForRepaint();
    tab = nextTab;
  }
}

async function removeExtraTabs() {
  tabContainer._unlockTabSizing();
  while (gBrowser.tabs.length > 1) {
    BrowserTestUtils.removeTab(gBrowser.tabs.at(-1));
  }
  await TestUtils.waitForCondition(
    () => !tabContainer.overflowing,
    "Tab strip should stop overflowing"
  );
}

add_task(async function test_little_scroll_room_left() {
  let tabsInView = await overflowAndScroll("nearEnd");
  await closeTabsAtSamePoint(tabsInView[3], {
    useCloseButton: false,
    count: 3,
  });
  await removeExtraTabs();
});

add_task(async function test_scrolled_to_start() {
  let tab = (await overflowAndScroll("start"))[3];
  let count = Math.ceil(furthestScrollPosition() / tab.clientWidth) + 2;
  await closeTabsAtSamePoint(tab, { useCloseButton: true, count });
  ok(tabContainer.overflowing, "Tab strip is kept overflowing");

  info("Stop keeping the tabs in place, like when the mouse moves away");
  tabContainer._unlockTabSizing();
  await TestUtils.waitForCondition(
    () => !tabContainer.overflowing,
    "Tab strip should stop overflowing"
  );
  await removeExtraTabs();
});

add_task(async function test_next_tab_not_entirely_in_view() {
  let tab = (await overflowAndScroll("start")).at(-1);
  let nextTab = gBrowser.tabs[gBrowser.tabs.indexOf(tab) + 1];
  ok(!isEntirelyInView(nextTab), "Next tab is not entirely in view");

  await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 0]] });
  gReduceMotionOverride = false;
  await closeTabsAtSamePoint(tab, {
    useCloseButton: true,
    count: 2,
    animate: true,
  });
  gReduceMotionOverride = true;
  await SpecialPowers.popPrefEnv();
  await removeExtraTabs();
});
