/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

const { AMGuardApprovals } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs"
);
const { GuardSets } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionPermissions.sys.mjs"
);

createAppInfo("xpcshell@tests.mozilla.org", "XPCShell", "42", "42");

function getApprovals() {
  return [...GuardSets.fxaApprovedIds].sort();
}

async function setRecords(records) {
  let { client } = AMGuardApprovals;
  await client.db.clear();
  if (records.length) {
    await client.db.importChanges({}, Date.now(), records);
  }
  await client.emit("sync", { data: {} });
}

add_setup(async () => {
  await AddonTestUtils.promiseStartupManager();
});

add_task(async function test_approvals_from_remote_settings() {
  ok(AMGuardApprovals.client, "Got a client");

  Services.prefs.setStringPref("extensions.guards.fxa", "guard.example.com");
  const uri = Services.io.newURI("https://guard.example.com/");
  let extension = ExtensionTestUtils.loadExtension({
    manifest: {
      browser_specific_settings: { gecko: { id: "two@test" } },
      permissions: ["<all_urls>"],
    },
  });
  await extension.startup();
  let policy = WebExtensionPolicy.getByID("two@test");
  equal(policy.checkGuarded(uri), "mozilla-fxa", "Guarded before approval");

  await setRecords([
    { id: "approval-1", addon_id: "one@test" },
    { id: "approval-2", addon_id: "two@test" },
  ]);
  Assert.deepEqual(
    getApprovals(),
    ["one@test", "two@test"],
    "Approvals published"
  );
  equal(policy.checkGuarded(uri), null, "Approved extension not guarded");

  await setRecords([{ id: "approval-1", addon_id: "one@test" }]);
  Assert.deepEqual(getApprovals(), ["one@test"], "Removed record revoked");
  equal(policy.checkGuarded(uri), "mozilla-fxa", "Guarded after revoking");

  Services.prefs.clearUserPref("extensions.guards.fxa");
  equal(policy.checkGuarded(uri), null, "Not guarded after clearing the pref");
  await extension.unload();

  info("Clear the published approvals and restart");
  GuardSets.updateFxaApprovedIds([]);
  await AddonTestUtils.promiseRestartManager({ earlyStartup: false });
  await AMGuardApprovals.client.get();
  Assert.deepEqual(getApprovals(), [], "Not applied before delayed startup");
  AddonTestUtils.notifyEarlyStartup();
  await TestUtils.waitForCondition(
    () => getApprovals().length,
    "Wait for the approvals from the local RemoteSettings database"
  );
  Assert.deepEqual(getApprovals(), ["one@test"], "Restart re-applies");

  await setRecords([]);
  Assert.deepEqual(getApprovals(), [], "No records, no approvals");
});
