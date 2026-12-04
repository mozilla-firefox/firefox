/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  ExperimentAPI: "resource://nimbus/ExperimentAPI.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  NimbusTestUtils: "resource://testing-common/NimbusTestUtils.sys.mjs",
});

add_setup(async function () {
  await ExperimentAPI.ready();
});

add_task(async function test_enrollment_overrides_pref() {
  const feature = NimbusFeatures.pdfDefaultDownloadsPanel;
  Assert.strictEqual(
    feature.getVariable("enabled"),
    false,
    "enabled falls back to its pref default"
  );

  const doCleanup = await NimbusTestUtils.enrollWithFeatureConfig({
    featureId: feature.featureId,
    value: { enabled: true },
  });
  Assert.strictEqual(
    feature.getVariable("enabled"),
    true,
    "The enrollment enables the buttons"
  );

  await doCleanup();
  Assert.strictEqual(
    feature.getVariable("enabled"),
    false,
    "enabled falls back to its pref after unenrollment"
  );
});
