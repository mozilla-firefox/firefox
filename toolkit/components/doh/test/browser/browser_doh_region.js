/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

"use strict";

add_task(async function testFirstRunOffReason() {
  await setup();
  await DoHController._uninit();
  Services.prefs.clearUserPref(prefs.FIRST_RUN_PREF);
  await waitForOffReason(() => DoHController.init(), "rollback");

  await waitForOffReason(
    () => Services.prefs.setIntPref(prefs.NETWORK_TRR_MODE_PREF, 3),
    "manuallyDisabled"
  );

  await waitForOffReason(selectDefaultProtection, "rollback");
});

add_task(async function testPrefFirstRollout() {
  await setup();
  await setupRegion();
  checkOffReason("rollback");
  let defaults = Services.prefs.getDefaultBranch("");

  is(
    DoHConfigController.currentConfig.enabled,
    false,
    "Rollout should not be enabled"
  );
  setPassingHeuristics();

  let configFlushedPromise = DoHTestUtils.waitForConfigFlush();
  defaults.setBoolPref(`${kRegionalPrefNamespace}.enabled`, true);
  await configFlushedPromise;

  is(
    DoHConfigController.currentConfig.enabled,
    true,
    "Rollout should be enabled"
  );
  await ensureTRRMode(2);
  checkOffReason(null);

  is(
    Services.prefs.getStringPref("doh-rollout.home-region"),
    "DE",
    "Initial region should be DE"
  );
  RegionTestUtils.setNetworkRegion("UK");
  await Region._fetchRegion();
  Region._setHomeRegion("UK");
  await ensureTRRMode(2); // Mode shouldn't change.

  // The idle-daily event will cause the new region to take effect.
  Services.obs.notifyObservers(null, "idle-daily");

  is(Services.prefs.getStringPref("doh-rollout.home-region"), "UK");

  RegionTestUtils.setNetworkRegion("FR");

  let promise = new Promise(resolve => {
    Services.obs.addObserver(function obs(subject, topic) {
      Services.obs.removeObserver(obs, topic);
      resolve();
    }, "doh-config-updated");
  });

  // For a timezone change, a region check should be performed,
  // and the region should change immediately.
  Services.obs.notifyObservers(null, "default-timezone-changed");

  await promise;
  is(Services.prefs.getStringPref("doh-rollout.home-region"), "FR");

  is(
    DoHConfigController.currentConfig.enabled,
    false,
    "Rollout should not be enabled for new region"
  );
  await ensureTRRMode(undefined); // restart of the controller should change the region.

  // Reset state to initial values.
  await setupRegion();
  defaults.deleteBranch(`doh-rollout.de`);
  Services.prefs.clearUserPref("doh-rollout.home-region-changed");
  Services.prefs.clearUserPref("doh-rollout.home-region");
});

add_task(async function testRegionChangeTelemetry() {
  await setup();
  await setupRegion();
  Services.fog.testResetFOG();

  let defaults = Services.prefs.getDefaultBranch("");

  is(
    DoHConfigController.currentConfig.enabled,
    false,
    "Rollout should not be enabled"
  );
  setPassingHeuristics();

  let configFlushedPromise = DoHTestUtils.waitForConfigFlush();
  defaults.setBoolPref(`${kRegionalPrefNamespace}.enabled`, true);
  await configFlushedPromise;

  is(
    DoHConfigController.currentConfig.enabled,
    true,
    "Rollout should be enabled"
  );
  await ensureTRRMode(2);

  is(
    Services.prefs.getStringPref("doh-rollout.home-region"),
    "DE",
    "Initial region should be DE"
  );

  RegionTestUtils.setNetworkRegion("UK");
  await Region._fetchRegion();
  Region._setHomeRegion("UK");

  Services.obs.notifyObservers(null, "idle-daily");

  is(Services.prefs.getStringPref("doh-rollout.home-region"), "UK");

  let events = await Glean.doh.regionChanged.testGetValue();
  is(events.length, 1, "Should have one region change event");
  is(events[0].extra.old_region, "DE", "Old region should be DE");
  is(events[0].extra.new_region, "UK", "New region should be UK");
  is(events[0].extra.trigger, "idle-daily", "Trigger should be idle-daily");

  Services.fog.testResetFOG();

  RegionTestUtils.setNetworkRegion("FR");

  let promise = new Promise(resolve => {
    Services.obs.addObserver(function obs(subject, topic) {
      Services.obs.removeObserver(obs, topic);
      resolve();
    }, "doh-config-updated");
  });

  Services.obs.notifyObservers(null, "default-timezone-changed");

  await promise;
  is(Services.prefs.getStringPref("doh-rollout.home-region"), "FR");

  events = await Glean.doh.regionChanged.testGetValue();
  is(events.length, 1, "Should have one region change event");
  is(events[0].extra.old_region, "UK", "Old region should be UK");
  is(events[0].extra.new_region, "FR", "New region should be FR");
  is(
    events[0].extra.trigger,
    "timezone-changed",
    "Trigger should be timezone-changed"
  );

  await setupRegion();
  defaults.deleteBranch(`doh-rollout.de`);
  Services.prefs.clearUserPref("doh-rollout.home-region-changed");
  Services.prefs.clearUserPref("doh-rollout.home-region");
});
