/* Any copyright is dedicated to the Public Domain.
http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Test that credit card nicknames are only supported when the pref is set,
 * either directly or by enrolling in the creditcards-nickname Nimbus feature.
 */

"use strict";

const { FormAutofill } = ChromeUtils.importESModule(
  "resource://autofill/FormAutofill.sys.mjs"
);
const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);

NimbusTestUtils.init(this);

const NICKNAME_PREF = "extensions.formautofill.creditCards.nickname.enabled";

add_setup(async function () {
  const { cleanup } = await NimbusTestUtils.setupTest();
  registerCleanupFunction(cleanup);
});

add_task(function test_defaultValue() {
  Assert.ok(
    !Services.prefs.prefHasUserValue(NICKNAME_PREF),
    "The pref has no user value"
  );
  Assert.ok(
    !Services.prefs.getBoolPref(NICKNAME_PREF),
    "The pref defaults to false"
  );
  Assert.ok(
    !FormAutofill.isCreditCardNicknameSupported,
    "Nicknames are not available by default"
  );
});

add_task(function test_prefValues() {
  for (let value of [true, false]) {
    Services.prefs.setBoolPref(NICKNAME_PREF, value);
    Assert.equal(
      FormAutofill.isCreditCardNicknameSupported,
      value,
      `The getter follows the pref when it is ${value}`
    );
  }
  Services.prefs.clearUserPref(NICKNAME_PREF);
  Assert.ok(
    !FormAutofill.isCreditCardNicknameSupported,
    "The getter is false again once the pref is cleared"
  );
});

add_task(async function test_nimbusEnrollment() {
  for (let isRollout of [true, false]) {
    const cleanup = await NimbusTestUtils.enrollWithFeatureConfig(
      { featureId: "creditcards-nickname", value: { enabled: true } },
      { isRollout }
    );
    Assert.ok(
      Services.prefs.getBoolPref(NICKNAME_PREF),
      `Enrolling in ${isRollout ? "a rollout" : "an experiment"} sets the pref`
    );
    Assert.ok(
      FormAutofill.isCreditCardNicknameSupported,
      "Nicknames are available while enrolled"
    );

    await cleanup();
    Assert.ok(
      !Services.prefs.getBoolPref(NICKNAME_PREF),
      "Unenrolling restores the default"
    );
    Assert.ok(
      !FormAutofill.isCreditCardNicknameSupported,
      "Nicknames are not available after unenrolling"
    );
  }
});
