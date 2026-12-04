/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const POLICY_PREFIX = "capability.policy.localfilelinks_policy";
const POLICYNAMES = "capability.policy.policynames";

function isAllowlisted(spec) {
  return Services.scriptSecurityManager.inFileURIAllowlist(
    Services.io.newURI(spec)
  );
}

add_task(async function test_local_file_links_prefs() {
  await setupPolicyEngineWithJson({
    policies: {
      LocalFileLinks: ["example.com", "https://secure.example.org"],
    },
  });

  ok(
    Services.prefs
      .getCharPref(POLICYNAMES)
      .split(" ")
      .includes("localfilelinks_policy"),
    "The policy name should be registered"
  );
  equal(
    Services.prefs.getCharPref(`${POLICY_PREFIX}.checkloaduri.enabled`),
    "allAccess",
    "checkloaduri should be allAccess"
  );
  equal(
    Services.prefs.getCharPref(`${POLICY_PREFIX}.sites`),
    "example.com https://secure.example.org",
    "The sites pref should contain the policy sites"
  );

  for (let pref of [
    POLICYNAMES,
    `${POLICY_PREFIX}.checkloaduri.enabled`,
    `${POLICY_PREFIX}.sites`,
  ]) {
    ok(Services.prefs.prefIsLocked(pref), `${pref} should be locked`);
  }
});

add_task(async function test_local_file_links_allowlist() {
  await setupPolicyEngineWithJson({
    policies: {
      LocalFileLinks: ["example.com", "https://secure.example.org"],
    },
  });

  ok(isAllowlisted("http://example.com/"), "Schemeless site matches http");
  ok(isAllowlisted("https://example.com/"), "Schemeless site matches https");
  ok(
    isAllowlisted("https://sub.example.com/"),
    "Subdomains of an allowlisted site match"
  );
  ok(
    isAllowlisted("https://secure.example.org/"),
    "A site with a scheme matches that scheme"
  );
  ok(
    !isAllowlisted("http://secure.example.org/"),
    "A site with a scheme does not match other schemes"
  );
  ok(!isAllowlisted("https://example.org/"), "Parent domains do not match");
  ok(
    !isAllowlisted("https://notexample.com/"),
    "Unrelated domains sharing a suffix do not match"
  );
});

add_task(async function test_local_file_links_preserves_policynames() {
  Services.prefs.unlockPref(POLICYNAMES);
  Services.prefs
    .getDefaultBranch("")
    .setCharPref(POLICYNAMES, "existing_policy");

  await setupPolicyEngineWithJson({
    policies: {
      LocalFileLinks: ["example.com"],
    },
  });

  deepEqual(
    Services.prefs.getCharPref(POLICYNAMES).split(" "),
    ["existing_policy", "localfilelinks_policy"],
    "Existing policy names should be kept"
  );
});
