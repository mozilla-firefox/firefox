/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Switches the window mode between classic and smart by clicking an
 * option in the window switcher panel
 *
 * @param {Window} win - The window to switch
 * @param {boolean} aiWindow - true to switch to smart mode, false for classic
 */
async function switchWindowFromPanel(win, aiWindow) {
  const view = PanelMultiView.getViewNode(
    win.document,
    "ai-window-toggle-view"
  );
  const viewShown = BrowserTestUtils.waitForEvent(view, "ViewShown");
  win.document.getElementById("ai-window-toggle").click();
  await viewShown;

  // The view is shown in a panel CustomizableUI builds for the toolbar widget,
  // which it tears down once hidden
  const panel = view.closest("panel");

  const hidden = BrowserTestUtils.waitForEvent(panel, "popuphidden");
  view
    .querySelector(
      aiWindow ? "#ai-window-switch-ai" : "#ai-window-switch-classic"
    )
    .click();

  await hidden;

  Assert.equal(
    AIWindowTestUtils.isAIWindow(win),
    aiWindow,
    `Window should be in ${aiWindow ? "Smart" : "Classic"} Window mode`
  );
  Assert.equal(panel.state, "closed", "Panel should close after switching");
}

describe("When the window switcher button exists", () => {
  useWindowSwitcherTest();

  describe("and is switching modes", () => {
    it("is visible only when Smart Window is enabled", async () => {
      Services.prefs.setBoolPref("browser.smartwindow.enabled", false);
      const win = closeAfterTest(await BrowserTestUtils.openNewBrowserWindow());
      const button = win.document.getElementById("ai-window-toggle");

      Assert.ok(
        button?.hidden,
        "Window switcher button should be hidden when Smart Window is disabled"
      );

      Services.prefs.setBoolPref("browser.smartwindow.enabled", true);

      await BrowserTestUtils.waitForMutationCondition(
        win.document.documentElement,
        {
          attributes: true,
          attributeFilter: ["hidden"],
          childList: true,
          subtree: true,
        },
        () => !win.document.getElementById("ai-window-toggle")?.hidden
      );
    });

    it("switches a window from classic to smart mode", async () => {
      const win = closeAfterTest(await BrowserTestUtils.openNewBrowserWindow());

      await switchWindowFromPanel(win, true);

      const button = win.document.getElementById("ai-window-toggle");

      Assert.ok(
        win
          .getComputedStyle(button)
          ["list-style-image"].includes("smart-window-simplified.svg"),
        "Button icon should change to smart icon when switching to smart mode"
      );
    });

    it("switches a window from smart to classic mode", async () => {
      const win = closeAfterTest(await openAIWindow());

      await switchWindowFromPanel(win, false);

      const button = win.document.getElementById("ai-window-toggle");
      Assert.ok(
        win
          .getComputedStyle(button)
          ["list-style-image"].includes("about-logo.svg"),
        "Button icon should change to classic icon when switching to classic mode"
      );
    });

    it("switches to classic mode on account logout", async () => {
      const win = closeAfterTest(await openAIWindow());

      AIWindow._onAccountLogout();

      Assert.ok(
        !AIWindow.isAIWindowActive(win),
        "Window should switch to classic mode after logout"
      );
    });

    it("replaces custom homepage tabs with Smart Window urls when switching to smart mode", async () => {
      Services.prefs.setStringPref(
        "browser.startup.homepage",
        "https://example.com|www.example.com|https://example.org"
      );
      const win = closeAfterTest(
        await BrowserTestUtils.openNewBrowserWindow({ aiWindow: false })
      );

      const tab1 = await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "https://example.com/"
      );
      const tab2 = await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "https://example.org/"
      );

      // Toggle to AI Window - custom homepage tabs should be reconciled.
      // The schemeless "www.example.com" entry is gracefully skipped.
      const firstLoaded = BrowserTestUtils.browserLoaded(tab1.linkedBrowser, {
        wantLoad: AIWINDOW_URL,
      });
      const secondLoaded = BrowserTestUtils.browserLoaded(tab2.linkedBrowser, {
        wantLoad: AIWINDOW_URL,
      });
      AIWindow.toggleAIWindow(win, true);
      await Promise.all([firstLoaded, secondLoaded]);
      await Promise.all(
        [tab1, tab2].map(tab => tab.linkedBrowser.contentDocument.l10n.ready)
      );

      Assert.equal(
        tab1.linkedBrowser.currentURI.spec,
        AIWINDOW_URL,
        "Tab with first custom homepage url should be reconciled to Smart Window url"
      );
      Assert.equal(
        tab2.linkedBrowser.currentURI.spec,
        AIWINDOW_URL,
        "Tab with second custom homepage url should be reconciled to Smart Window url"
      );
    });

    it("hides the sidebar when switching to classic mode", async () => {
      const win = closeAfterTest(await openAIWindow());

      await BrowserTestUtils.loadURIString({
        browser: win.gBrowser.selectedBrowser,
        uriString: "https://example.com/",
      });

      // Show sidebar elements directly to avoid triggering AI network request
      win.document.getElementById("ai-window-box").hidden = false;
      win.document.getElementById("ai-window-splitter").hidden = false;

      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be initially open in smart mode"
      );

      await switchWindowFromPanel(win, false);

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should be closed after switching to classic mode"
      );
    });
  });
});
