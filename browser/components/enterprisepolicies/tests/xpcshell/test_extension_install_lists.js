/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs"
);
const { AddonTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/AddonTestUtils.sys.mjs"
);

AddonTestUtils.init(this);
AddonTestUtils.overrideCertDB();
AddonTestUtils.appInfo = getAppInfo();
AddonTestUtils.usePrivilegedSignatures = false;
ExtensionTestUtils.init(this);

const server = AddonTestUtils.createHttpServer({ hosts: ["example.com"] });
const BASE_URL = "http://example.com/data";

const addonID = "policytest2@mozilla.com";

add_setup(async function setup() {
  await AddonTestUtils.promiseStartupManager();

  server.registerFile(
    "/data/policy_test.xpi",
    AddonTestUtils.createTempWebExtensionFile({
      manifest: {
        browser_specific_settings: { gecko: { id: addonID } },
      },
    })
  );

  // force_installed without an install_url goes to AMO, so point the lookup at
  // a local endpoint that never finds anything.
  server.registerPathHandler("/data/amo.json", (request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.write(JSON.stringify({ count: 0, results: [] }));
  });
  Services.prefs.setStringPref(
    "extensions.getAddons.get.url",
    `${BASE_URL}/amo.json?guid=%IDS%`
  );
});

add_task(async function test_merged_into_extension_settings() {
  await setupPolicyEngineWithJson({
    policies: {
      ExtensionInstallAllowlist: ["allowed@mozilla.com"],
      ExtensionInstallBlocklist: ["*", "blocked@mozilla.com"],
      // The URLs here aren't served; this test only covers the mapping.
      ExtensionInstallForcelist: [
        "amo@mozilla.com",
        `xpi@mozilla.com;${BASE_URL}/selfhosted.xpi?token=1`,
        `manifest@mozilla.com;${BASE_URL}/updates.json`,
      ],
    },
  });

  let settings = id => Services.policies.getExtensionSettings(id);
  equal(
    settings("allowed@mozilla.com").installation_mode,
    "allowed",
    "Allowlisted extension is allowed"
  );
  equal(
    settings("blocked@mozilla.com").installation_mode,
    "blocked",
    "Blocklisted extension is blocked"
  );
  equal(
    settings("amo@mozilla.com").installation_mode,
    "force_installed",
    "Forcelisted extension is force installed"
  );
  equal(
    settings("xpi@mozilla.com").install_url,
    `${BASE_URL}/selfhosted.xpi?token=1`,
    "A forcelist URL pointing at an XPI becomes install_url"
  );
  equal(
    settings("manifest@mozilla.com").update_url.href,
    `${BASE_URL}/updates.json`,
    "Any other forcelist URL becomes update_url"
  );
  equal(
    settings("anything@mozilla.com").installation_mode,
    "blocked",
    "* in the blocklist blocks everything else"
  );

  // Only the configured policies should show up in about:policies.
  equal(
    "ExtensionSettings" in Services.policies.getActivePolicies(),
    false,
    "The synthesized ExtensionSettings is not reported as an active policy"
  );
});

add_task(async function test_precedence() {
  await setupPolicyEngineWithJson({
    policies: {
      ExtensionInstallAllowlist: ["one@mozilla.com", "two@mozilla.com"],
      ExtensionInstallBlocklist: ["one@mozilla.com", "two@mozilla.com"],
      ExtensionInstallForcelist: ["two@mozilla.com"],
      ExtensionSettings: {
        "one@mozilla.com": { blocked_install_message: "Ask IT." },
        "two@mozilla.com": { installation_mode: "allowed" },
      },
    },
  });

  let one = Services.policies.getExtensionSettings("one@mozilla.com");
  equal(
    one.installation_mode,
    "blocked",
    "Blocklist wins over the allowlist for the same extension"
  );
  equal(
    one.blocked_install_message,
    "Ask IT.",
    "ExtensionSettings is merged per property rather than replacing the entry"
  );
  equal(
    Services.policies.getExtensionSettings("two@mozilla.com").installation_mode,
    "allowed",
    "ExtensionSettings wins over the forcelist"
  );
  deepEqual(
    Services.policies.getActivePolicies().ExtensionSettings,
    {
      "one@mozilla.com": { blocked_install_message: "Ask IT." },
      "two@mozilla.com": { installation_mode: "allowed" },
    },
    "about:policies reports the configured ExtensionSettings, not the merge"
  );
});

// A malformed URL drops only its own entry, so the extension is not installed
// from somewhere unintended and the rest of the policy still applies.
add_task(async function test_bad_forcelist_url() {
  await setupPolicyEngineWithJson({
    policies: {
      ExtensionInstallBlocklist: ["*"],
      ExtensionInstallForcelist: [
        "bad@mozilla.com;not a url",
        // Looks like an XPI but has no scheme, so it is reported against
        // install_url rather than the update_url the admin never named.
        "noscheme@mozilla.com;example.com/addon.xpi",
        // A placeholder the update checker would never expand. Rejected by
        // the update_url schema, which bug 2067819 added for exactly this.
        `placeholder@mozilla.com;${BASE_URL}/u.json?item=%ITEM_ID%`,
        `good@mozilla.com;${BASE_URL}/good.xpi`,
      ],
    },
  });

  equal(
    Services.policies.getExtensionSettings("*")?.installation_mode,
    "blocked",
    "The rest of the policy still applies"
  );
  for (let id of [
    "bad@mozilla.com",
    "noscheme@mozilla.com",
    "placeholder@mozilla.com",
  ]) {
    equal(
      Services.policies.getExtensionSettings(id)?.installation_mode,
      "blocked",
      `The entry with the bad URL (${id}) is dropped rather than force installed`
    );
  }
  equal(
    Services.policies.getExtensionSettings("good@mozilla.com")?.install_url,
    `${BASE_URL}/good.xpi`,
    "Other forcelist entries are unaffected"
  );
});

// A broken ExtensionSettings must not take the lists down with it, or blocking
// everything would quietly stop blocking anything.
add_task(async function test_broken_extension_settings_keeps_lists() {
  await setupPolicyEngineWithJson({
    policies: {
      ExtensionSettings: "{bad json",
      ExtensionInstallBlocklist: ["*"],
      ExtensionInstallAllowlist: ["allowed@mozilla.com"],
    },
  });

  equal(
    Services.policies.getExtensionSettings("*")?.installation_mode,
    "blocked",
    "The blocklist still applies"
  );
  equal(
    Services.policies.getExtensionSettings("allowed@mozilla.com")
      ?.installation_mode,
    "allowed",
    "The allowlist still applies"
  );
  equal(
    "ExtensionSettings" in Services.policies.getActivePolicies(),
    false,
    "The invalid ExtensionSettings is not reported as active"
  );
});

// install_url and update_url both say where an extension comes from, and
// install_url is consulted first, so a configured entry naming either must not
// leave the forcelist's URL to win on evaluation order.
add_task(async function test_configured_install_source_wins() {
  await setupPolicyEngineWithJson({
    policies: {
      ExtensionInstallForcelist: [`foo@mozilla.com;${BASE_URL}/forcelist.xpi`],
      ExtensionSettings: {
        "foo@mozilla.com": {
          installation_mode: "force_installed",
          update_url: `${BASE_URL}/configured.json`,
        },
      },
    },
  });

  let settings = Services.policies.getExtensionSettings("foo@mozilla.com");
  equal(
    settings.update_url.href,
    `${BASE_URL}/configured.json`,
    "The configured update_url is kept"
  );
  equal(
    settings.install_url,
    undefined,
    "The forcelist install_url does not override the configured source"
  );
});

add_task(async function test_allowlist_exempts_from_blocklist() {
  let install = await AddonManager.getInstallForURL(
    `${BASE_URL}/policy_test.xpi`
  );
  await install.install();

  await setupPolicyEngineWithJson({
    policies: {
      ExtensionInstallBlocklist: ["*"],
      ExtensionInstallAllowlist: [addonID],
    },
  });

  let addon = await AddonManager.getAddonByID(addonID);
  notEqual(addon, null, "Allowlisted addon is not uninstalled");
  equal(addon.appDisabled, false, "Allowlisted addon is not disabled");

  await Promise.all([
    AddonTestUtils.promiseAddonEvent("onUninstalled"),
    setupPolicyEngineWithJson({
      policies: { ExtensionInstallBlocklist: [addonID] },
    }),
  ]);
  equal(
    await AddonManager.getAddonByID(addonID),
    null,
    "Blocklisted addon is uninstalled"
  );
});

add_task(async function test_forcelist_install_url() {
  await Promise.all([
    AddonTestUtils.promiseInstallEvent("onInstallEnded"),
    setupPolicyEngineWithJson({
      policies: {
        ExtensionInstallBlocklist: ["*"],
        ExtensionInstallForcelist: [`${addonID};${BASE_URL}/policy_test.xpi`],
      },
    }),
  ]);

  let addon = await AddonManager.getAddonByID(addonID);
  notEqual(addon, null, "Force installed addon is installed");
  equal(addon.appDisabled, false, "Force installed addon is not disabled");
  equal(
    addon.permissions & AddonManager.PERM_CAN_UNINSTALL,
    0,
    "Force installed addon can't be uninstalled"
  );
  equal(
    addon.permissions & AddonManager.PERM_CAN_DISABLE,
    0,
    "Force installed addon can't be disabled"
  );

  await addon.uninstall();
});
