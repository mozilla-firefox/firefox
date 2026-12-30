/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const { IPPUsageHelper, UsageStates } = ChromeUtils.importESModule(
  "moz-src:///browser/components/ipprotection/IPPUsageHelper.sys.mjs"
);

const { BANDWIDTH } = ChromeUtils.importESModule(
  "chrome://browser/content/ipprotection/ipprotection-constants.mjs"
);

const BANDWIDTH_ENABLED_PREF = "browser.ipProtection.bandwidth.enabled";

/**
 * Fires an IPPProxyManager:UsageChanged event with the given remaining/max bytes
 * and waits for IPPUsageHelper to process it.
 *
 * @param {number} remaining - Remaining bytes.
 * @param {number} max - Maximum bytes.
 */
async function fireUsageChanged(remaining, max) {
  const usage = new ProxyUsage(
    String(max),
    String(remaining),
    "2026-12-31T00:00:00.000Z"
  );
  let stateChangedPromise = BrowserTestUtils.waitForEvent(
    IPPUsageHelper,
    "IPPUsageHelper:StateChanged"
  );
  IPPProxyManager.dispatchEvent(
    new CustomEvent("IPPProxyManager:UsageChanged", {
      bubbles: true,
      composed: true,
      detail: { usage },
    })
  );
  await stateChangedPromise;
}

/**
 * Tests that IPPUsageHelper enters the 75% warning state when 25% or less
 * bandwidth remains.
 */
add_task(async function test_usage_state_warning_75_percent() {
  const maxBytes = BANDWIDTH.MAX_IN_GB * BANDWIDTH.BYTES_IN_GB;
  // 25% remaining triggers WARNING_75_PERCENT
  const remainingWarning = maxBytes * BANDWIDTH.SECOND_THRESHOLD;

  await fireUsageChanged(remainingWarning, maxBytes);

  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.WARNING_75_PERCENT,
    "IPPUsageHelper should be in WARNING_75_PERCENT state"
  );

  // Reset IPPUsageHelper state
  await fireUsageChanged(maxBytes, maxBytes);

  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.NONE,
    "IPPUsageHelper should be reset to NONE state"
  );
});

/**
 * Tests that IPPUsageHelper keeps the bandwidth.enabled pref in sync with the
 * usage's unlimited flag.
 */
add_task(async function test_bandwidth_enabled_pref_tracks_usage() {
  const maxBytes = BANDWIDTH.MAX_IN_GB * BANDWIDTH.BYTES_IN_GB;
  const remainingWarning = maxBytes * BANDWIDTH.SECOND_THRESHOLD;

  Services.prefs.setBoolPref(BANDWIDTH_ENABLED_PREF, true);

  // An unlimited usage event disables the pref and keeps state at NONE.
  IPPProxyManager.dispatchEvent(
    new CustomEvent("IPPProxyManager:UsageChanged", {
      bubbles: true,
      composed: true,
      detail: { usage: new ProxyUsage(null, null, null, true) },
    })
  );
  await TestUtils.waitForTick();

  Assert.equal(
    Services.prefs.getBoolPref(BANDWIDTH_ENABLED_PREF),
    false,
    "Pref is disabled for an unlimited usage"
  );
  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.UNLIMITED,
    "State is UNLIMITED for an unlimited usage"
  );

  // A limited usage event re-enables the pref and updates the warning state.
  await fireUsageChanged(remainingWarning, maxBytes);

  Assert.equal(
    Services.prefs.getBoolPref(BANDWIDTH_ENABLED_PREF),
    true,
    "Pref is enabled for a limited usage"
  );
  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.WARNING_75_PERCENT,
    "State reflects the limited usage warning"
  );

  // Reset state and pref.
  await fireUsageChanged(maxBytes, maxBytes);
  Services.prefs.clearUserPref(BANDWIDTH_ENABLED_PREF);
});

/**
 * Tests that IPPUsageHelper syncs the bandwidth.enabled pref from the
 * entitlement's limitedBandwidth field on IPPAuthProvider:StateChanged.
 */
add_task(async function test_bandwidth_enabled_pref_tracks_entitlement() {
  const sandbox = sinon.createSandbox();
  const authProvider = IPProtectionService.authProvider;

  let limitedBandwidth = false;
  sandbox.stub(authProvider, "entitlement").get(() => ({ limitedBandwidth }));

  Services.prefs.setBoolPref(BANDWIDTH_ENABLED_PREF, true);

  authProvider.dispatchEvent(
    new CustomEvent("IPPAuthProvider:StateChanged", {
      bubbles: true,
      composed: true,
    })
  );
  await TestUtils.waitForTick();

  Assert.equal(
    Services.prefs.getBoolPref(BANDWIDTH_ENABLED_PREF),
    false,
    "Pref is disabled for an unlimited entitlement"
  );
  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.UNLIMITED,
    "State is UNLIMITED for an unlimited entitlement"
  );

  limitedBandwidth = true;
  authProvider.dispatchEvent(
    new CustomEvent("IPPAuthProvider:StateChanged", {
      bubbles: true,
      composed: true,
    })
  );
  await TestUtils.waitForTick();

  Assert.equal(
    Services.prefs.getBoolPref(BANDWIDTH_ENABLED_PREF),
    true,
    "Pref is enabled for a limited entitlement"
  );
  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.NONE,
    "State returns to NONE for a limited entitlement"
  );

  sandbox.restore();
  Services.prefs.clearUserPref(BANDWIDTH_ENABLED_PREF);
});

/**
 * Tests that IPPUsageHelper enters the 90% warning state when 10% or less
 * bandwidth remains.
 */
add_task(async function test_usage_state_warning_90_percent() {
  const maxBytes = BANDWIDTH.MAX_IN_GB * BANDWIDTH.BYTES_IN_GB;
  // 10% remaining triggers WARNING_90_PERCENT
  const remainingWarning = maxBytes * BANDWIDTH.THIRD_THRESHOLD;

  await fireUsageChanged(remainingWarning, maxBytes);

  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.WARNING_90_PERCENT,
    "IPPUsageHelper should be in WARNING_90_PERCENT state"
  );

  // Reset IPPUsageHelper state
  await fireUsageChanged(maxBytes, maxBytes);

  Assert.equal(
    IPPUsageHelper.state,
    UsageStates.NONE,
    "IPPUsageHelper should be reset to NONE state"
  );
});
