/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["sidebar.verticalTabs", true],
      ["sidebar.visibility", "expand-on-hover"],
      ["sidebar.expandOnHover", true],
    ],
  });
  await SidebarController.toggleExpandOnHover(true);
  await SidebarController.waitUntilStable();
});

registerCleanupFunction(async () => {
  await SidebarController.toggleExpandOnHover(false);
  await SidebarController.waitUntilStable();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_hover_tracking_paused_during_tab_drag() {
  let tab1 = BrowserTestUtils.addTab(gBrowser, "about:blank");
  let tab2 = BrowserTestUtils.addTab(gBrowser, "about:blank");

  ok(
    MousePosTracker._listeners.has(SidebarController),
    "Hover tracking is registered before the drag"
  );

  EventUtils.startDragSession(window, "move");
  let [result, dataTransfer] = EventUtils.synthesizeDragOver(
    tab1,
    tab2,
    null,
    "move",
    window,
    window
  );
  ok(
    !MousePosTracker._listeners.has(SidebarController),
    "Hover tracking is paused while a tab is dragged"
  );

  EventUtils.synthesizeDropAfterDragOver(result, dataTransfer, tab2);
  EventUtils._getDOMWindowUtils(window).dragSession.endDragSession(true);
  await TestUtils.waitForCondition(
    () => !gBrowser.tabContainer.hasAttribute("movingtab"),
    "Wait for the tab strip to leave drag mode"
  );
  ok(
    MousePosTracker._listeners.has(SidebarController),
    "Hover tracking is registered again after the drop"
  );

  BrowserTestUtils.removeTab(tab1);
  BrowserTestUtils.removeTab(tab2);
});
