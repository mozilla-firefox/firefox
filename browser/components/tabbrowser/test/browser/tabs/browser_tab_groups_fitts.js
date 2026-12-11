/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// A tab group label has to toggle its group from the edge of the tab strip
// and from the gap next to it, like a tab can be selected from there (Fitts's
// law).

/**
 * How far in from the start edge of the tab strip (top in a horizontal strip,
 * inline start in a vertical one) hit testing starts landing on an element.
 *
 * @param {Element} element
 * @param {(hit: ?Element) => boolean} isHit
 * @returns {?number}
 *   Distance in CSS pixels, or null if the element is never hit.
 */
function hitDistanceFromStripStart(element, isHit) {
  let { tabContainer } = gBrowser;
  let strip = tabContainer.getBoundingClientRect();
  let rect = element.getBoundingClientRect();
  let vertical = tabContainer.verticalMode;
  let limit = (vertical ? strip.width : strip.height) / 2;
  for (let distance = 0; distance < limit; distance++) {
    let x = vertical ? strip.left + distance : rect.left + rect.width / 2;
    let y = vertical ? rect.top + rect.height / 2 : strip.top + distance;
    if (isHit(document.elementFromPoint(x, y))) {
      return distance;
    }
  }
  return null;
}

/**
 * Checks that a tab group label is reachable as close to the start edge of
 * the tab strip as a tab outside the group, and from the gap the label
 * container's start margin leaves between it and the previous tab.
 *
 * @param {MozTabbrowserTabGroup} group
 * @param {MozTabbrowserTab} referenceTab
 *   A tab outside the group, right before it.
 */
function checkLabelClickTarget(group, referenceTab) {
  let label = group.labelElement;
  let state = group.collapsed ? "collapsed" : "expanded";

  let expected = hitDistanceFromStripStart(
    referenceTab,
    hit => hit?.closest(".tabbrowser-tab") == referenceTab
  );
  Assert.notStrictEqual(
    expected,
    null,
    "A tab outside the group is reachable from the start edge of the tab strip"
  );
  Assert.equal(
    hitDistanceFromStripStart(label, hit => hit == label),
    expected,
    `The ${state} group's label is reachable as close to the start edge of the tab strip as a tab`
  );

  let container = group.labelContainerElement;
  let containerRect = container.getBoundingClientRect();
  let labelRect = label.getBoundingClientRect();
  let containerStyle = getComputedStyle(container);
  let vertical = gBrowser.tabContainer.verticalMode;
  let point = vertical
    ? {
        x: labelRect.left + labelRect.width / 2,
        y: containerRect.top - parseFloat(containerStyle.marginBlockStart),
      }
    : {
        x: containerRect.left - parseFloat(containerStyle.marginInlineStart),
        y: labelRect.top + labelRect.height / 2,
      };
  Assert.equal(
    document.elementFromPoint(point.x, point.y),
    label,
    `The ${state} group's label is reachable from the gap before its container`
  );

  if (group.collapsed) {
    return;
  }
  let lineStyle = getComputedStyle(container, "::after");
  let linePoint = vertical
    ? {
        x:
          containerRect.left +
          parseFloat(lineStyle.left) +
          parseFloat(lineStyle.width) / 2,
        y: labelRect.top + labelRect.height / 2,
      }
    : {
        x: labelRect.left + labelRect.width / 2,
        y:
          containerRect.bottom -
          parseFloat(lineStyle.bottom) -
          parseFloat(lineStyle.height) / 2,
      };
  Assert.equal(
    document.elementFromPoint(linePoint.x, linePoint.y),
    label,
    `The ${state} group's label is reachable from the group line`
  );
}

/**
 * @param {boolean} verticalTabs
 */
async function runTestWithOrientation(verticalTabs) {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.verticalTabs", verticalTabs],
      ["sidebar.animation.enabled", false],
    ],
  });
  await SidebarController.waitUntilStable();
  if (verticalTabs) {
    await SidebarController.updateUIState({ launcherExpanded: false });
  }
  Assert.equal(
    gBrowser.tabContainer.verticalMode,
    verticalTabs,
    `The tab strip is ${verticalTabs ? "vertical" : "horizontal"}`
  );
  Assert.ok(
    !gBrowser.tabContainer.hasAttribute("expanded"),
    "The tab strip is not expanded"
  );

  let referenceTab = gBrowser.selectedTab;
  let group = gBrowser.addTabGroup([
    BrowserTestUtils.addTab(gBrowser, "about:blank"),
  ]);

  try {
    for (let collapsed of [false, true]) {
      group.collapsed = collapsed;
      await window.promiseDocumentFlushed(() => {});
      checkLabelClickTarget(group, referenceTab);
    }
  } finally {
    await removeTabGroup(group);
    await SpecialPowers.popPrefEnv();
  }
}

add_task(async function test_tab_group_label_fitts_horizontal_tabs() {
  await runTestWithOrientation(false);
});

add_task(async function test_tab_group_label_fitts_collapsed_vertical_tabs() {
  await runTestWithOrientation(true);
});
