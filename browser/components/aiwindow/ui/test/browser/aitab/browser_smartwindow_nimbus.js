/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);
const PREF_IS_DEFAULT_WINDOW = "browser.smartwindow.isDefaultWindow";
const PREF_RESUME_ACTIVITY_ENABLED =
  "browser.smartwindow.resumeActivity.enabled";
const PREF_SMARTWINDOW_ENABLED = "browser.smartwindow.enabled";
const PREF_AUTH_IMPL = "browser.smartwindow.auth.impl";
const PREF_AGENT_ENABLED = "browser.smartwindow.agent.enabled";
const PREF_AITAB_MENUS = "browser.smartwindow.aitab.menus";

add_setup(function () {
  Services.fog.testResetFOG();
});

describe("Smart Window Nimbus features", () => {
  let unenroll;

  afterEach(async () => {
    await unenroll?.();
  });

  describe("smartWindow aiTabMenus", () => {
    describe("when the menus are disabled", () => {
      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({ set: [[PREF_AITAB_MENUS, false]] });
      });

      afterEach(async () => {
        await unenroll?.();
        await SpecialPowers.popPrefEnv();
      });

      it("enables them while enrolled", async () => {
        unenroll = await enroll("smartWindow", { aiTabMenus: true });

        Assert.ok(
          Services.prefs.getBoolPref(PREF_AITAB_MENUS),
          "Enrollment enables the menus"
        );

        await unenroll();

        Assert.ok(
          !Services.prefs.getBoolPref(PREF_AITAB_MENUS),
          "Unenrollment restores disabled menus"
        );
      });
    });

    describe("when the menus are enabled", () => {
      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({ set: [[PREF_AITAB_MENUS, true]] });
      });

      afterEach(async () => {
        await unenroll?.();
        await SpecialPowers.popPrefEnv();
      });

      it("disables them while enrolled", async () => {
        unenroll = await enroll("smartWindow", { aiTabMenus: false });

        Assert.ok(
          !Services.prefs.getBoolPref(PREF_AITAB_MENUS),
          "Enrollment disables the menus"
        );

        await unenroll();

        Assert.ok(
          Services.prefs.getBoolPref(PREF_AITAB_MENUS),
          "Unenrollment restores enabled menus"
        );
      });
    });
  });

  describe("smartWindow isDefault", () => {
    afterEach(async () => {
      await unenroll?.();
      Services.prefs.clearUserPref(PREF_IS_DEFAULT_WINDOW);
    });

    it("sets the isDefaultWindow pref on the user branch", async () => {
      Assert.ok(
        !Services.prefs.prefHasUserValue(PREF_IS_DEFAULT_WINDOW),
        "No user value for isDefaultWindow before enrollment"
      );

      unenroll = await enroll("smartWindow", { isDefault: true });

      Assert.ok(
        Services.prefs.getBoolPref(PREF_IS_DEFAULT_WINDOW),
        "isDefaultWindow pref is true after enrollment"
      );
      Assert.ok(
        Services.prefs.prefHasUserValue(PREF_IS_DEFAULT_WINDOW),
        "isDefaultWindow pref is set on the user branch"
      );
    });

    // Unenrolling provides rollback without a code change.
    it("restores the pref to its pre-enrollment value on unenrollment", async () => {
      unenroll = await enroll("smartWindow", { isDefault: true });

      Assert.ok(
        Services.prefs.getBoolPref(PREF_IS_DEFAULT_WINDOW),
        "isDefaultWindow pref is true while enrolled"
      );

      await unenroll();

      Assert.ok(
        !Services.prefs.getBoolPref(PREF_IS_DEFAULT_WINDOW, false),
        "isDefaultWindow pref is false after unenrollment"
      );
    });

    describe("when Smart Window is disabled", () => {
      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [[PREF_SMARTWINDOW_ENABLED, false]],
        });
      });

      afterEach(async () => {
        await unenroll?.();
        await SpecialPowers.popPrefEnv();
      });

      // isDefaultWindow requires browser.smartwindow.enabled, and enrollment
      // alone does not bypass this check.
      it("does not make Smart Window the default", async () => {
        unenroll = await enroll("smartWindow", { isDefault: true });

        Assert.ok(
          !AIWindow.isDefaultWindow,
          "isDefaultWindow is false even when enrolled because browser.smartwindow.enabled is false"
        );
      });
    });
  });

  describe("smartWindow enabled", () => {
    describe("when Smart Window is disabled", () => {
      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [[PREF_SMARTWINDOW_ENABLED, false]],
        });
      });

      afterEach(async () => {
        await unenroll?.();
        Services.prefs.clearUserPref(PREF_SMARTWINDOW_ENABLED);
        await SpecialPowers.popPrefEnv();
      });

      it("turns on browser.smartwindow.enabled through AIWindow.onNimbusUpdate", async () => {
        unenroll = await enroll("smartWindow", { enabled: true });

        Assert.ok(
          Services.prefs.getBoolPref(PREF_SMARTWINDOW_ENABLED),
          "browser.smartwindow.enabled is true after enrolling with enabled=true"
        );
      });
    });

    describe("when Smart Window is enabled", () => {
      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [[PREF_SMARTWINDOW_ENABLED, true]],
        });
      });

      afterEach(async () => {
        await unenroll?.();
        await SpecialPowers.popPrefEnv();
      });

      // The pref is only ever flipped on, never off.
      it("does not turn browser.smartwindow.enabled off when false", async () => {
        unenroll = await enroll("smartWindow", { enabled: false });

        Assert.ok(
          Services.prefs.getBoolPref(PREF_SMARTWINDOW_ENABLED),
          "browser.smartwindow.enabled remains true; disabling the variable does not disable the feature"
        );
      });
    });
  });

  // The feature writes its setPref variables to the default branch, so the
  // agent watch capability can be controlled remotely.
  it("smartWindowAgentWatch sets agent.enabled and restores its default on unenrollment", async () => {
    Assert.equal(
      Services.prefs.getBoolPref(PREF_AGENT_ENABLED),
      true,
      "agent.enabled defaults to true before enrollment"
    );

    unenroll = await enroll("smartWindowAgentWatch", { enabled: false });

    Assert.equal(
      Services.prefs.getBoolPref(PREF_AGENT_ENABLED),
      false,
      "agent.enabled reflects the enrolled value"
    );

    await unenroll();

    Assert.equal(
      Services.prefs.getBoolPref(PREF_AGENT_ENABLED),
      true,
      "agent.enabled is restored to its default after unenrollment"
    );
  });

  // resumeActivity can be turned off remotely. A smartWindow recipe that
  // leaves the variable unset still lets the pref decide, but because the
  // variable lives on the smartWindow feature it cannot carry a recipe of its
  // own alongside a live Smart Window rollout.
  it("smartWindow resumeActivity overrides its fallbackPref in memory without writing it", async () => {
    Assert.equal(
      NimbusFeatures.smartWindow.getVariable("resumeActivity"),
      true,
      "resumeActivity falls back to the pref default before enrollment"
    );

    unenroll = await enroll("smartWindow", { resumeActivity: false });

    Assert.equal(
      NimbusFeatures.smartWindow.getVariable("resumeActivity"),
      false,
      "resumeActivity reflects the enrolled value"
    );
    Assert.ok(
      !Services.prefs.prefHasUserValue(PREF_RESUME_ACTIVITY_ENABLED),
      "A fallbackPref variable does not write the pref"
    );

    await unenroll();

    Assert.equal(
      NimbusFeatures.smartWindow.getVariable("resumeActivity"),
      true,
      "resumeActivity falls back to the pref again after unenrollment"
    );
  });

  describe("smartWindow authImpl", () => {
    afterEach(async () => {
      await unenroll?.();
      Services.prefs.clearUserPref(PREF_AUTH_IMPL);
    });

    it("writes the auth impl pref through AIWindow.onNimbusUpdate and leaves it on unenrollment", async () => {
      Assert.ok(
        !Services.prefs.prefHasUserValue(PREF_AUTH_IMPL),
        "No user value for the auth impl before enrollment"
      );
      Assert.equal(
        await AuthProvider.getProviderName(),
        "fxa",
        "FxA is used before enrollment"
      );

      unenroll = await enroll("smartWindow", { authImpl: "" });

      Assert.equal(
        Services.prefs.getStringPref(PREF_AUTH_IMPL),
        "",
        "The auth impl pref is set from the enrollment"
      );
      const events = Glean.smartWindow.authImplSwitched.testGetValue();
      Assert.equal(events?.length, 1, "One auth_impl_switched was recorded");
      Assert.deepEqual(
        events[0].extra,
        { from: "fxa", to: "guest", reason: "nimbus" },
        "The enrollment switch is attributed to Nimbus"
      );

      await unenroll();

      Assert.equal(
        Services.prefs.getStringPref(PREF_AUTH_IMPL),
        "",
        "Unenrolling leaves the auth impl pref"
      );
    });
  });
});

/**
 * Enrolls in a Nimbus feature.
 *
 * @param {string} featureId
 * @param {object} value - The feature's variables.
 * @returns {Promise<() => Promise<void>>} Unenrolls the first time it is called.
 */
async function enroll(featureId, value) {
  let cleanup = await NimbusTestUtils.enrollWithFeatureConfig({
    featureId,
    value,
  });
  return async () => {
    const pending = cleanup;
    cleanup = null;
    await pending?.();
  };
}
