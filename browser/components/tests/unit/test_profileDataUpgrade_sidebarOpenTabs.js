/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ProfileDataUpgrader } = ChromeUtils.importESModule(
  "moz-src:///browser/components/ProfileDataUpgrader.sys.mjs"
);

const TOOLS_PREF = "sidebar.main.tools";
const OPEN_TABS_PREF = "sidebar.openTabsPanel.enabled";

function clearPrefs() {
  Services.prefs.clearUserPref(TOOLS_PREF);
  Services.prefs.clearUserPref(OPEN_TABS_PREF);
  Services.prefs.clearUserPref("browser.migration.version");
}

add_setup(() => {
  registerCleanupFunction(clearPrefs);
});

add_task(function test_opentabs_removed_when_not_opted_in() {
  Services.prefs.setCharPref(
    TOOLS_PREF,
    "opentabs,bookmarks,aichat,history,syncedtabs"
  );

  ProfileDataUpgrader.upgrade(186, 187);

  Assert.equal(
    Services.prefs.getCharPref(TOOLS_PREF),
    "bookmarks,aichat,history,syncedtabs",
    "opentabs is removed from the launcher tools"
  );

  clearPrefs();
});

add_task(function test_opentabs_kept_when_opted_in() {
  const tools = "bookmarks,opentabs,history";
  Services.prefs.setCharPref(TOOLS_PREF, tools);
  // A user value matching the default is only kept when it was set while the
  // default differed, as for users who enabled the panel before it shipped.
  const defaults = Services.prefs.getDefaultBranch("");
  defaults.setBoolPref(OPEN_TABS_PREF, false);
  Services.prefs.setBoolPref(OPEN_TABS_PREF, true);
  defaults.setBoolPref(OPEN_TABS_PREF, true);
  Assert.ok(Services.prefs.prefHasUserValue(OPEN_TABS_PREF));

  ProfileDataUpgrader.upgrade(186, 187);

  Assert.equal(
    Services.prefs.getCharPref(TOOLS_PREF),
    tools,
    "opentabs stays in the launcher for users who enabled the panel"
  );

  clearPrefs();
});

add_task(function test_tools_without_opentabs_untouched() {
  const tools = "bookmarks,history";
  Services.prefs.setCharPref(TOOLS_PREF, tools);

  ProfileDataUpgrader.upgrade(186, 187);

  Assert.equal(
    Services.prefs.getCharPref(TOOLS_PREF),
    tools,
    "Tools without opentabs are left as they were"
  );

  clearPrefs();
});
