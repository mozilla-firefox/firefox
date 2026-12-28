/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TOOLS_PREF = "sidebar.main.tools";
const SYNCED_TABS_COMMAND = "viewTabsSidebar";

async function disableSyncedTabsTool() {
  const tools = Services.prefs
    .getStringPref(TOOLS_PREF)
    .split(",")
    .filter(name => name && name != "syncedtabs");
  await SpecialPowers.pushPrefEnv({
    set: [[TOOLS_PREF, tools.join()]],
  });
  await TestUtils.waitForCondition(
    () =>
      SidebarController.toolsAndExtensions.get(SYNCED_TABS_COMMAND).disabled,
    "Synced tabs tool is disabled"
  );
}

async function assertSyncedTabsSidebarShown() {
  await TestUtils.waitForCondition(
    () => SidebarController.currentID == SYNCED_TABS_COMMAND,
    "Synced tabs sidebar panel is open"
  );
  ok(
    Services.prefs.getStringPref(TOOLS_PREF).split(",").includes("syncedtabs"),
    "Synced tabs tool was added to the sidebar tools pref"
  );
  ok(
    !SidebarController.toolsAndExtensions.get(SYNCED_TABS_COMMAND).disabled,
    "Synced tabs tool is enabled"
  );
  const legacyPopup = document.getElementById("PanelUI-remotetabs");
  ok(
    !legacyPopup || BrowserTestUtils.isHidden(legacyPopup),
    "Remote tabs panel view was not shown"
  );
}

function watchRemoteTabsView() {
  let shown = false;
  let listener = event => {
    if (event.target.id == "PanelUI-remotetabs") {
      shown = true;
    }
  };
  window.addEventListener("ViewShowing", listener, true);
  registerCleanupFunction(() =>
    window.removeEventListener("ViewShowing", listener, true)
  );
  return () => shown;
}

add_setup(async function () {
  registerCleanupFunction(() => SidebarTestUtils.closePanel(window));
});

add_task(async function test_open_synced_tabs_panel_enables_disabled_tool() {
  await disableSyncedTabsTool();
  let remoteTabsViewShown = watchRemoteTabsView();

  gSync.openSyncedTabsPanel();

  await assertSyncedTabsSidebarShown(remoteTabsViewShown);
  SidebarTestUtils.closePanel(window);
  await SpecialPowers.popPrefEnv();
});
