/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ProfileDataUpgrader } = ChromeUtils.importESModule(
  "moz-src:///browser/components/ProfileDataUpgrader.sys.mjs"
);

add_setup(() => {
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("browser.fixup.alternate.enabled");
    Services.prefs.clearUserPref("browser.ipProtection.locationListCache");
    Services.prefs.clearUserPref("browser.ipProtection.hasSeenFeature");
    Services.prefs.clearUserPref("browser.ipProtection.l10nGateVersion");
    Services.prefs.clearUserPref("browser.migration.version");
  });
});

add_task(async function browser_fixup_alternate_enabled() {
  Services.prefs.setBoolPref("browser.fixup.alternate.enabled", true);

  ProfileDataUpgrader.upgrade(139, 140);

  Assert.ok(
    !Services.prefs.getBoolPref("browser.fixup.alternate.enabled", false),
    "browser.fixup.alternate.enabled pref should be cleared"
  );
});

add_task(async function browser_ipProtection_locationListCache() {
  Services.prefs.setCharPref("browser.ipProtection.locationListCache", "[]");

  ProfileDataUpgrader.upgrade(183, 184);

  Assert.ok(
    !Services.prefs.prefHasUserValue("browser.ipProtection.locationListCache"),
    "browser.ipProtection.locationListCache pref should be cleared"
  );
});

add_task(async function browser_ipProtection_l10nGate() {
  Services.prefs.setBoolPref("browser.ipProtection.hasSeenFeature", true);
  Services.prefs.setIntPref("browser.ipProtection.l10nGateVersion", 155);

  ProfileDataUpgrader.upgrade(185, 186);

  Assert.ok(
    !Services.prefs.prefHasUserValue("browser.ipProtection.hasSeenFeature"),
    "browser.ipProtection.hasSeenFeature pref should be cleared"
  );
  Assert.ok(
    !Services.prefs.prefHasUserValue("browser.ipProtection.l10nGateVersion"),
    "browser.ipProtection.l10nGateVersion pref should be cleared"
  );
});
