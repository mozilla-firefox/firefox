/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

const { AddonTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/AddonTestUtils.sys.mjs"
);
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs"
);

AddonTestUtils.init(this);
AddonTestUtils.overrideCertDB();
AddonTestUtils.appInfo = getAppInfo();

const SYSTEM_ID = "system@mozilla.org";
const PRIVILEGED_ID = "privileged@mozilla.org";
AddonTestUtils.usePrivilegedSignatures = id =>
  id === SYSTEM_ID ? "system" : id === PRIVILEGED_ID;

function createXPI(id, permissions = []) {
  return AddonTestUtils.createTempWebExtensionFile({
    manifest: { browser_specific_settings: { gecko: { id } }, permissions },
  });
}

async function installBoth(permissions) {
  await setupPolicyEngineWithJson({});
  for (const id of [SYSTEM_ID, PRIVILEGED_ID]) {
    await AddonTestUtils.promiseInstallFile(createXPI(id, permissions));
  }
}

async function assertOnlySystemSignedSurvives(wildcard) {
  await installBoth();
  const uninstalled = AddonTestUtils.promiseAddonEvent(
    "onUninstalled",
    addon => addon.id === PRIVILEGED_ID
  );
  await setupPolicyEngineWithJson({
    policies: { ExtensionSettings: { "*": wildcard } },
  });
  await uninstalled;

  const addon = await AddonManager.getAddonByID(SYSTEM_ID);
  ok(addon?.isActive, "The system-signed add-on is still installed and active");
}

add_setup(async function () {
  await AddonTestUtils.promiseStartupManager();
});

add_task(async function test_blocked_wildcard() {
  await assertOnlySystemSignedSurvives({ installation_mode: "blocked" });
});

add_task(async function test_allowed_types_wildcard() {
  await assertOnlySystemSignedSurvives({ allowed_types: ["theme"] });
});

add_task(async function test_blocked_permissions_wildcard() {
  await installBoth(["tabs"]);
  await setupPolicyEngineWithJson({
    policies: {
      ExtensionSettings: { "*": { blocked_permissions: ["tabs"] } },
    },
  });

  const privileged = await AddonManager.getAddonByID(PRIVILEGED_ID);
  ok(privileged.appDisabled, "The privileged add-on is appDisabled");
  const system = await AddonManager.getAddonByID(SYSTEM_ID);
  ok(system.isActive, "The system-signed add-on is still active");
});

add_task(async function test_system_signed_addon_blocked_by_id() {
  const uninstalled = AddonTestUtils.promiseAddonEvent(
    "onUninstalled",
    addon => addon.id === SYSTEM_ID
  );
  await setupPolicyEngineWithJson({
    policies: {
      ExtensionSettings: { [SYSTEM_ID]: { installation_mode: "blocked" } },
    },
  });
  await uninstalled;

  await AddonTestUtils.promiseInstallFile(createXPI(SYSTEM_ID));
  const addon = await AddonManager.getAddonByID(SYSTEM_ID);
  ok(
    !addon?.isActive,
    "A per-id block still applies to a system-signed add-on"
  );
});

add_task(async function cleanup() {
  await setupPolicyEngineWithJson({});
  for (const id of [SYSTEM_ID, PRIVILEGED_ID]) {
    await (await AddonManager.getAddonByID(id))?.uninstall();
  }
  await AddonTestUtils.promiseShutdownManager();
});
