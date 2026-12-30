/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [
      [VERTICAL_TABS_PREF, true],
      ["sidebar.visibility", "expand-on-hover"],
    ],
  });
  await SidebarController.promiseInitialized;
  await SidebarController.toggleExpandOnHover(true);
  await SidebarController.waitUntilStable();
});

registerCleanupFunction(async () => {
  await SidebarController.toggleExpandOnHover(false);
  await SidebarController.waitUntilStable();
  // Reset visibility so SidebarManager doesn't persist "expand-on-hover" when
  // popPrefEnv disables vertical tabs, leaking that state into the next test.
  Services.prefs.clearUserPref(SIDEBAR_VISIBILITY_PREF);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_escape_collapses_hover_expanded_sidebar() {
  // Disable non-test mouse events
  window.windowUtils.disableNonTestMouseEvents(true);

  EventUtils.synthesizeMouseAtCenter(
    document.getElementById("tabs-newtab-button"),
    { type: "mousemove" }
  );

  await TestUtils.waitForCondition(async () => {
    await SidebarController.waitUntilStable();
    return (
      SidebarController.sidebarContainer.hasAttribute(
        "sidebar-launcher-expanded"
      ) &&
      SidebarController.sidebarMain.expanded &&
      SidebarController._state.launcherExpanded &&
      window.getComputedStyle(SidebarController.sidebarContainer).position ===
        "absolute"
    );
  }, "The sidebar launcher is expanded on mouse over");

  info("The sidebar launcher is expanded, now pressing Escape");

  EventUtils.synthesizeKey("KEY_Escape", {}, window);

  await TestUtils.waitForCondition(async () => {
    await SidebarController.waitUntilStable();
    return (
      !SidebarController.sidebarContainer.hasAttribute(
        "sidebar-launcher-expanded"
      ) &&
      !SidebarController.sidebarMain.expanded &&
      !SidebarController._state.launcherExpanded
    );
  }, "The sidebar launcher is collapsed after Escape");

  ok(
    !SidebarController._state.launcherExpanded,
    "Sidebar is collapsed after pressing Escape even with mouse still hovering"
  );

  // Move the mouse away so the escaped hover state doesn't leak.
  EventUtils.synthesizeMouseAtCenter(SidebarController.contentArea, {
    type: "mousemove",
  });
  await SidebarController.waitUntilStable();
  ok(SidebarController._mouseLeftSinceEscape, "Mouse left the launcher.");

  window.windowUtils.disableNonTestMouseEvents(false);
});

add_task(async function test_escape_cancels_pending_hover_collapse() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.animation.expand-on-hover.collapse.delay-duration-ms", 60_000],
    ],
  });
  const { contentArea, _state: state } = SidebarController;
  const moveInside = () =>
    EventUtils.synthesizeMouseAtCenter(
      document.getElementById("tabs-newtab-button"),
      { type: "mousemove" }
    );
  const moveOutside = () =>
    EventUtils.synthesizeMouseAtCenter(contentArea, { type: "mousemove" });
  const waitForExpanded = (expanded, message) =>
    TestUtils.waitForCondition(async () => {
      await SidebarController.waitUntilStable();
      return state.launcherExpanded === expanded;
    }, message);

  window.windowUtils.disableNonTestMouseEvents(true);
  try {
    moveInside();
    await waitForExpanded(true, "The launcher expands");
    moveOutside();
    Assert.ok(
      SidebarController._hoverCollapseTask?.isArmed,
      "Pointer exit scheduled a collapse"
    );

    EventUtils.synthesizeKey("KEY_Escape", {}, window);
    await waitForExpanded(false, "Escape collapses the launcher immediately");
    Assert.ok(
      !SidebarController._hoverCollapseTask?.isArmed,
      "Escape canceled the pending hover collapse"
    );

    moveInside();
    await waitForExpanded(true, "The next pointer entry expands the launcher");
    EventUtils.synthesizeKey("KEY_Escape", {}, window);
    await waitForExpanded(false, "Escape still collapses while hovered");
    moveOutside();
  } finally {
    window.windowUtils.disableNonTestMouseEvents(false);
    await SpecialPowers.popPrefEnv();
  }
});
