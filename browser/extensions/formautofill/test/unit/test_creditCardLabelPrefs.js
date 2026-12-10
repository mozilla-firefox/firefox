/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Test that credit card labels are only supported when the pref is set,
 * either directly or by enrolling in the creditcards-label Nimbus feature.
 */

"use strict";

const { FormAutofill } = ChromeUtils.importESModule(
  "resource://autofill/FormAutofill.sys.mjs"
);
const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);

NimbusTestUtils.init(this);

const LABEL_PREF = "extensions.formautofill.creditCards.label.enabled";

add_setup(async function () {
  const { cleanup } = await NimbusTestUtils.setupTest();
  registerCleanupFunction(cleanup);
});

add_task(function test_defaultValue() {
  Assert.ok(
    !Services.prefs.prefHasUserValue(LABEL_PREF),
    "The pref has no user value"
  );
  Assert.ok(
    !Services.prefs.getBoolPref(LABEL_PREF),
    "The pref defaults to false"
  );
  Assert.ok(
    !FormAutofill.isCreditCardLabelSupported,
    "Labels are not available by default"
  );
});

add_task(function test_prefValues() {
  for (let value of [true, false]) {
    Services.prefs.setBoolPref(LABEL_PREF, value);
    Assert.equal(
      FormAutofill.isCreditCardLabelSupported,
      value,
      `The getter follows the pref when it is ${value}`
    );
  }
  Services.prefs.clearUserPref(LABEL_PREF);
  Assert.ok(
    !FormAutofill.isCreditCardLabelSupported,
    "The getter is false again once the pref is cleared"
  );
});

add_task(function test_availabilityNeedsTheRustStore() {
  const RUST_ACTIVE_PREF =
    "extensions.formautofill.creditCards.storage.rust.active";
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(RUST_ACTIVE_PREF);
    Services.prefs.clearUserPref(LABEL_PREF);
  });

  for (let enabled of [true, false]) {
    for (let rustActive of [true, false]) {
      Services.prefs.setBoolPref(LABEL_PREF, enabled);
      Services.prefs.setBoolPref(RUST_ACTIVE_PREF, rustActive);
      Assert.equal(
        FormAutofill.isCreditCardLabelAvailable,
        enabled && rustActive,
        `Availability with the pref ${enabled} and the Rust store ${rustActive}`
      );
    }
  }
  Services.prefs.clearUserPref(RUST_ACTIVE_PREF);
  Services.prefs.clearUserPref(LABEL_PREF);
});

add_task(async function test_nimbusEnrollment() {
  for (let isRollout of [true, false]) {
    const cleanup = await NimbusTestUtils.enrollWithFeatureConfig(
      { featureId: "creditcards-label", value: { enabled: true } },
      { isRollout }
    );
    Assert.ok(
      Services.prefs.getBoolPref(LABEL_PREF),
      `Enrolling in ${isRollout ? "a rollout" : "an experiment"} sets the pref`
    );
    Assert.ok(
      FormAutofill.isCreditCardLabelSupported,
      "Labels are available while enrolled"
    );

    await cleanup();
    Assert.ok(
      !Services.prefs.getBoolPref(LABEL_PREF),
      "Unenrolling restores the default"
    );
    Assert.ok(
      !FormAutofill.isCreditCardLabelSupported,
      "Labels are not available after unenrolling"
    );
  }
});
