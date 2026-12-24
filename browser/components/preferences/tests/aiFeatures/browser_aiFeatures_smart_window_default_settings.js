/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

Services.scriptloader.loadSubScript(
  new URL("head_smart_window.js", gTestPath).href,
  this
);

describe("settings ai features - Smart Window default settings", () => {
  beforeEach(async function setup() {
    await SpecialPowers.pushPrefEnv({
      set: [
        ["browser.preferences.aiControls", true],
        ["browser.smartwindow.actionsToolbar.enabled", false],
        ["browser.smartwindow.enabled", true],
        ["browser.smartwindow.tos.consentTime", 1770830464],
        ["browser.smartwindow.sidebar.openByDefault", false],
      ],
    });
  });

  afterEach(async () => {
    BrowserTestUtils.removeTab(gBrowser.selectedTab);
    await SpecialPowers.popPrefEnv();
  });

  it("toggles the open sidebar by default pref when checkbox is clicked", async () => {
    const { doc, win } = await openSmartWindowPanel();

    const checkbox = doc.getElementById("openSidebarByDefault");
    Assert.ok(
      BrowserTestUtils.isVisible(checkbox),
      "openSidebarByDefault checkbox is visible"
    );
    Assert.ok(
      !checkbox.checked,
      "Checkbox is unchecked when sidebar.openByDefault pref is false"
    );

    checkbox.scrollIntoView();
    EventUtils.synthesizeMouseAtCenter(checkbox.labelEl, {}, win);
    await checkbox.updateComplete;

    Assert.ok(
      Services.prefs.getBoolPref("browser.smartwindow.sidebar.openByDefault"),
      "sidebar.openByDefault pref is true after checking"
    );
    Assert.ok(checkbox.checked, "Checkbox is now checked");

    checkbox.labelEl.click();
    await checkbox.updateComplete;

    Assert.ok(
      !Services.prefs.getBoolPref("browser.smartwindow.sidebar.openByDefault"),
      "sidebar.openByDefault pref is false after unchecking"
    );
    Assert.ok(!checkbox.checked, "Checkbox is now unchecked");
  });

  describe("with the smart actions toolbar", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.actionsToolbar.enabled", true]],
        clear: [["browser.smartwindow.actionsToolbar.visible"]],
      });
    });

    afterEach(async () => {
      await SpecialPowers.popPrefEnv();
    });

    it("never shows the toolbar when unchecked", async () => {
      const { doc, win } = await openSmartWindowPanel();

      const checkbox = doc.getElementById("showSmartActionsToolbar");
      Assert.ok(BrowserTestUtils.isVisible(checkbox), "Checkbox is visible");
      Assert.ok(checkbox.checked, "Checked while the toolbar shows");

      checkbox.scrollIntoView();
      EventUtils.synthesizeMouseAtCenter(checkbox.labelEl, {}, win);
      await checkbox.updateComplete;

      Assert.ok(
        !Services.prefs.getBoolPref(
          "browser.smartwindow.actionsToolbar.visible"
        ),
        "Set to never show"
      );
    });
  });

  it("has no smart actions toolbar checkbox while it's off", async () => {
    const { doc } = await openSmartWindowPanel();

    Assert.ok(
      BrowserTestUtils.isHidden(doc.getElementById("showSmartActionsToolbar")),
      "Checkbox is hidden"
    );
  });
});
