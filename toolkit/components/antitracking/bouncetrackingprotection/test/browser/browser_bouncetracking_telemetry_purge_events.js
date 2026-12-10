/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let bounceTrackingProtection;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "privacy.bounceTrackingProtection.mode",
        Ci.nsIBounceTrackingProtection.MODE_ENABLED,
      ],
      ["privacy.bounceTrackingProtection.bounceTrackingGracePeriodSec", 0],
    ],
  });
  bounceTrackingProtection = Cc[
    "@mozilla.org/bounce-tracking-protection;1"
  ].getService(Ci.nsIBounceTrackingProtection);

  // Clear telemetry before test.
  Services.fog.testResetFOG();
});

async function runTest(useDryRunMode) {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "privacy.bounceTrackingProtection.mode",
        useDryRunMode
          ? Ci.nsIBounceTrackingProtection.MODE_ENABLED_DRY_RUN
          : Ci.nsIBounceTrackingProtection.MODE_ENABLED,
      ],
    ],
  });

  is(
    Glean.bounceTrackingProtection.purgeAction.testGetValue(),
    null,
    "There should be no purge events initially."
  );

  info("Run server bounce with cookie.");
  await runTestBounce({
    bounceType: "server",
    setState: "cookie-server",
    postBounceCallback: () => {
      is(
        Glean.bounceTrackingProtection.purgeAction.testGetValue(),
        null,
        "There should still be no purge events after bounce, because we haven't purged yet."
      );
    },
  });

  let events = Glean.bounceTrackingProtection.purgeAction.testGetValue();
  is(events.length, 1, "There should be one purge event after bounce.");

  let [event] = events;
  is(
    event.extra.site_host,
    "itisatracker.org",
    "The site host should be correct."
  );
  ok(event.extra.success, "Purging should have succeeded");
  // Confusingly all extra fields are converted to strings.
  is(
    event.extra.is_dry_run,
    useDryRunMode ? "true" : "false",
    "The purge should not be a dry run."
  );
  let bounceTimeInt = Number.parseInt(event.extra.bounce_time, 10);
  Assert.greater(bounceTimeInt, 0, "The bounce time should be greater than 0.");
  Assert.less(
    bounceTimeInt,
    Date.now() / 1000,
    "The bounce time should be before the current time."
  );

  // Cleanup
  // runTestBounceHelper already cleans up bounce tracking protection state.
  Services.fog.testResetFOG();

  await SpecialPowers.popPrefEnv();
}

/**
 * Tests that purge events are recorded correctly.
 */
add_task(async function test_purge_event() {
  await runTest(false);
});

/**
 * Tests that purge events are recorded correctly in dry-run mode.
 */
add_task(async function test_purge_event_dry_run() {
  await runTest(true);
});

async function runTestPrivateBrowsing(useDryRunMode) {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "privacy.bounceTrackingProtection.mode",
        useDryRunMode
          ? Ci.nsIBounceTrackingProtection.MODE_ENABLED_DRY_RUN
          : Ci.nsIBounceTrackingProtection.MODE_ENABLED,
      ],
    ],
  });

  await runTestBounce({
    bounceType: "server",
    setState: "cookie-server",
    originAttributes: { privateBrowsingId: 1 },
  });

  is(
    Glean.bounceTrackingProtection.purgeCount[
      useDryRunMode ? "dry" : "success"
    ].testGetValue(),
    1,
    "The private browsing bounce tracker should have been purged."
  );
  is(
    Glean.bounceTrackingProtection.purgeAction.testGetValue(),
    null,
    "There should be no purge events for private browsing purges."
  );

  Services.fog.testResetFOG();

  await SpecialPowers.popPrefEnv();
}

/**
 * Tests that purge events are not recorded for private browsing.
 */
add_task(async function test_purge_event_private_browsing() {
  await runTestPrivateBrowsing(false);
});

/**
 * Tests that purge events are not recorded for private browsing in dry-run
 * mode.
 */
add_task(async function test_purge_event_private_browsing_dry_run() {
  await runTestPrivateBrowsing(true);
});
