/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AsyncShutdown } = ChromeUtils.importESModule(
  "resource://gre/modules/AsyncShutdown.sys.mjs"
);
const { BrowserUsageTelemetry } = ChromeUtils.importESModule(
  "resource:///modules/BrowserUsageTelemetry.sys.mjs"
);
const { ProfileMetrics } = ChromeUtils.importESModule(
  "moz-src:///toolkit/profile/ProfileMetrics.sys.mjs"
);

add_setup(function () {
  do_get_profile();
  Services.fog.initializeFOG();
  Services.prefs.setBoolPref("toolkit.asyncshutdown.testing", true);
  Services.prefs.setBoolPref("toolkit.profiles.newProfileSubmitted", false);
});

add_task(async function test_new_profile_ping_has_failure_reason() {
  // ProfileMetrics.init() needs the profile service, so only register the
  // shutdown blocker that submits the ping.
  AsyncShutdown.profileBeforeChange.addBlocker(
    "test: submit new-profile ping",
    () => ProfileMetrics._onShutdown()
  );
  BrowserUsageTelemetry.initNewProfileInstallationTelemetry();

  await GleanPings.newProfile.testSubmission(
    () => {
      Assert.equal(
        Glean.installationFirstSeen.failureReason.testGetValue("new-profile"),
        "NotFoundError",
        "The new-profile ping should include failure_reason"
      );
    },
    () => {
      AsyncShutdown.appShutdownConfirmed._trigger();
      AsyncShutdown.profileBeforeChange._trigger();
    }
  );
});
