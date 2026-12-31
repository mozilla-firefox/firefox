/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartActionsHistory } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsHistory.sys.mjs"
);

const PREF_AI_CONTROL_DEFAULT = "browser.ai.control.default";
const PREF_AI_CONTROL_SMARTWINDOW = "browser.ai.control.smartWindow";
const PREF_SMARTWINDOW_CONSENT_TIME = "browser.smartwindow.tos.consentTime";
const CONSENT_TIME = 1770830464;

describe("Smart Window as an AI Controls feature", () => {
  const sandbox = useSandbox();

  it("has the expected id and capabilities", () => {
    Assert.equal(
      AIWindow.id,
      "smartWindow",
      "Smart Window has the expected id"
    );
    Assert.equal(
      AIWindow.hasDistinctEnabledState,
      true,
      "Smart Window has a distinct enabled state"
    );
    Assert.equal(
      AIWindow.canRunOnDevice,
      true,
      "Smart Window can run on this device"
    );
  });

  describe("when allowed and consented to", () => {
    // makeAvailable() and block() also write the memories prefs.
    usePrefs([
      [PREF_AI_CONTROL_DEFAULT, "available"],
      [PREF_AI_CONTROL_SMARTWINDOW, "default"],
      ["browser.smartwindow.enabled", true],
      [PREF_SMARTWINDOW_CONSENT_TIME, CONSENT_TIME],
      ["browser.smartwindow.memories.generateFromConversation", true],
      ["browser.smartwindow.memories.generateFromHistory", true],
    ]);

    it("is enabled", () => {
      Assert.equal(
        AIWindow.aiControlState,
        "enabled",
        "Smart Window is enabled after consent"
      );
    });

    it("is available once consent is cleared", () => {
      Services.prefs.clearUserPref(PREF_SMARTWINDOW_CONSENT_TIME);

      Assert.equal(
        AIWindow.aiControlState,
        "available",
        "Smart Window is available before consent"
      );
    });

    it("makeAvailable() clears consent and restores the available state", async () => {
      Assert.ok(
        Services.prefs.prefHasUserValue(PREF_SMARTWINDOW_CONSENT_TIME),
        "Consent is recorded before makeAvailable()"
      );

      await AIWindow.makeAvailable();

      Assert.ok(
        !Services.prefs.prefHasUserValue(PREF_SMARTWINDOW_CONSENT_TIME),
        "makeAvailable() clears consent"
      );
      Assert.equal(
        AIWindow.aiControlState,
        "available",
        "makeAvailable() restores the available AI Controls state"
      );
    });

    it("block() sets the blocked state", async () => {
      const clear = sandbox.spy(SmartActionsHistory, "clear");

      await AIWindow.block();

      Assert.equal(
        AIWindow.aiControlState,
        "blocked",
        "block() sets the blocked state"
      );
      Assert.ok(
        clear.calledOnce,
        "It forgets which suggestions the user clicks"
      );
    });

    it("enable() enables a blocked Smart Window when consent is present", async () => {
      Services.prefs.setStringPref(PREF_AI_CONTROL_SMARTWINDOW, "blocked");
      Assert.equal(
        AIWindow.aiControlState,
        "blocked",
        "Smart Window is blocked before enable()"
      );

      await AIWindow.enable();

      Assert.equal(
        AIWindow.aiControlState,
        "enabled",
        "enable() keeps Smart Window enabled when consent is present"
      );
    });
  });
});
