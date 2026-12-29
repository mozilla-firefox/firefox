/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("When the window switcher button exists", () => {
  useWindowSwitcherTest();

  describe("and changes its toolbar placement", () => {
    it("moves to nav-bar with vertical tabs and back to TabsToolbar without", async () => {
      const win = closeAfterTest(await openAIWindow());
      const button = win.document.getElementById("ai-window-toggle");
      const tabsToolbar = win.document.getElementById("TabsToolbar");
      const navBar = win.document.getElementById("nav-bar");

      Assert.equal(
        button.closest("#TabsToolbar"),
        tabsToolbar,
        "Window switcher should initially be in TabsToolbar for horizontal tabs"
      );

      Services.prefs.setBoolPref("sidebar.verticalTabs", true);

      await waitForChange(
        navBar,
        () => button.closest("#nav-bar") === navBar,
        "Wait for the switcher to move to the nav-bar"
      );

      Assert.equal(
        button.closest("#nav-bar"),
        navBar,
        "Window switcher should be in nav-bar after enabling vertical tabs"
      );

      Services.prefs.setBoolPref("sidebar.verticalTabs", false);

      await waitForChange(
        tabsToolbar,
        () => button.closest("#TabsToolbar") === tabsToolbar,
        "Wait for the switcher to move back to the TabsToolbar"
      );

      Assert.equal(
        button.closest("#TabsToolbar"),
        tabsToolbar,
        "Window switcher should be back in TabsToolbar after going back to horizontal tabs"
      );
    });
  });

  describe("and is affected by AI controls", () => {
    it("is removed when Smart Window is blocked", async () => {
      const win = closeAfterTest(await openAIWindow());
      const button = win.document.getElementById("ai-window-toggle");

      Assert.ok(
        button && !button.hidden,
        "Switcher button should exist and be visible when Smart Window is not blocked"
      );

      Services.prefs.setStringPref("browser.ai.control.smartWindow", "blocked");

      await waitForChange(
        win.document.documentElement,
        () => !win.document.getElementById("ai-window-toggle"),
        "Switcher button should not exist when Smart Window AI control is blocked"
      );
    });

    it("is removed when the global AI default is blocked", async () => {
      const win = closeAfterTest(await openAIWindow());
      const button = win.document.getElementById("ai-window-toggle");

      Assert.ok(
        button && !button.hidden,
        "Switcher button should exist and be visible"
      );

      Services.prefs.setStringPref("browser.ai.control.default", "blocked");

      await waitForChange(
        win.document.documentElement,
        () => !win.document.getElementById("ai-window-toggle"),
        "Switcher button should not exist when global AI control is blocked"
      );
    });

    it("is restored after unblocking the global AI default", async () => {
      Services.prefs.setStringPref("browser.ai.control.default", "blocked");
      const win = closeAfterTest(await BrowserTestUtils.openNewBrowserWindow());

      await waitForChange(
        win.document.documentElement,
        () => !win.document.getElementById("ai-window-toggle"),
        "Switcher button should not exist while global AI control is blocked"
      );

      Services.prefs.setStringPref("browser.ai.control.default", "available");

      await waitForChange(
        win.document.documentElement,
        () => win.document.getElementById("ai-window-toggle"),
        "Switcher button should be recreated after unblocking the global AI control"
      );
      Assert.ok(
        win.CustomizableUI.getPlacementOfWidget("ai-window-toggle"),
        "Switcher button should be placed back in a toolbar area after unblocking the global AI control"
      );
    });
  });
});
