"use strict";

const { ExtensionSettingsStore } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionSettingsStore.sys.mjs"
);
const { ExtensionParent } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionParent.sys.mjs"
);

AddonTestUtils.init(this);
AddonTestUtils.overrideCertDB();
AddonTestUtils.createAppInfo(
  "xpcshell@tests.mozilla.org",
  "XPCShell",
  "1",
  "42"
);

const ID = "@settings-shutdown";
const TYPE = "myType";
const KEY = "myKey";

// Disable and enable handlers of add-ons can still use the store after its
// JSONFile has been finalized by its profileBeforeChange blocker: they get an
// error saying so, rather than one about the store not being initialized yet.
add_task(async function test_access_after_finalize() {
  await AddonTestUtils.promiseStartupManager();
  // The add-on stays installed: uninstalling it would clear its storage.local
  // without waiting, racing the shutdown phase advanced below.
  await AddonTestUtils.promiseInstallFile(
    AddonTestUtils.createTempWebExtensionFile({
      manifest: { browser_specific_settings: { gecko: { id: ID } } },
    })
  );

  await ExtensionSettingsStore.initialize();
  await ExtensionSettingsStore.addSetting(ID, TYPE, KEY, "value");
  Assert.equal(
    ExtensionSettingsStore.getSetting(TYPE, KEY).value,
    "value",
    "The setting is stored before shutdown"
  );

  const FINALIZED = /accessed after it was finalized at shutdown/;

  // Mock an addSetting call racing the shutdown phases by advancing them from
  // its initialValueCallback, which addSetting awaits.
  await Assert.rejects(
    ExtensionSettingsStore.addSetting(ID, TYPE, "newKey", "value", () =>
      Services.startup.advanceShutdownPhase(
        Services.startup.SHUTDOWN_PHASE_APPSHUTDOWN
      )
    ),
    FINALIZED,
    "addSetting rejects when the store is finalized while it awaits the initial value"
  );

  Assert.throws(
    () => ExtensionSettingsStore.getSetting(TYPE, KEY),
    FINALIZED,
    "getSetting throws once the store is finalized"
  );
  Assert.throws(
    () => ExtensionSettingsStore.removeSetting(ID, TYPE, KEY),
    FINALIZED,
    "removeSetting throws once the store is finalized"
  );
  Assert.throws(
    () => ExtensionSettingsStore.getAllForExtension(ID, TYPE),
    FINALIZED,
    "getAllForExtension throws once the store is finalized"
  );
  await Assert.rejects(
    ExtensionSettingsStore.addSetting(ID, TYPE, KEY, "other"),
    FINALIZED,
    "addSetting rejects when called on a finalized store"
  );
  // The store's uninstall-complete listener must not throw on a finalized
  // JSONFile.
  await ExtensionParent.apiManager.emit("uninstall-complete", { id: ID });

  await AddonTestUtils.promiseShutdownManager();
});
