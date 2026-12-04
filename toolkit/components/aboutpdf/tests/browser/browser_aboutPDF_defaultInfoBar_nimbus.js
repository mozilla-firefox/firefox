/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  ExperimentAPI: "resource://nimbus/ExperimentAPI.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  NimbusTestUtils: "resource://testing-common/NimbusTestUtils.sys.mjs",
});

const IMPRESSION_COUNT_PREF = "browser.aboutpdf.defaultInfoBar.impressionCount";

add_setup(async function () {
  await ExperimentAPI.ready();
});

add_task(async function test_unenrolled_defaults() {
  const feature = NimbusFeatures.pdfDefaultInfoBar;
  Assert.strictEqual(
    feature.getVariable("enabled"),
    false,
    "enabled falls back to its pref default"
  );
  Assert.strictEqual(
    feature.getVariable("impressionLimit"),
    3,
    "impressionLimit falls back to its pref default"
  );
  Assert.strictEqual(
    Services.prefs.getIntPref(IMPRESSION_COUNT_PREF),
    0,
    "The impression count defaults to 0"
  );
});

add_task(async function test_enrollment_overrides_prefs() {
  const feature = NimbusFeatures.pdfDefaultInfoBar;
  const doCleanup = await NimbusTestUtils.enrollWithFeatureConfig({
    featureId: feature.featureId,
    value: { enabled: true, impressionLimit: 5 },
  });

  Assert.strictEqual(
    feature.getVariable("enabled"),
    true,
    "The enrollment enables the info bar"
  );
  Assert.strictEqual(
    feature.getVariable("impressionLimit"),
    5,
    "The enrollment sets the impression limit"
  );

  await doCleanup();

  Assert.strictEqual(
    feature.getVariable("enabled"),
    false,
    "enabled falls back to its pref after unenrollment"
  );
  Assert.strictEqual(
    feature.getVariable("impressionLimit"),
    3,
    "impressionLimit falls back to its pref after unenrollment"
  );
});
