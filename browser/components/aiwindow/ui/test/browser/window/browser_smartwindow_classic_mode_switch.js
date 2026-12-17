/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

useFilePrefs([["browser.smartwindow.sidebar.openByDefault", true]]);

describe("Switching a Smart Window to Classic", () => {
  let win;

  const page = useAIWindowPerTest({ engine: true });

  beforeEach(() => {
    win = page.win;
  });

  // Switching to classic mode tears down tab state management
  describe("after a chat on a web page", () => {
    beforeEach(async () => {
      const browser = win.gBrowser.selectedBrowser;
      await typeInSmartbar(browser, "hello");
      await submitSmartbar(browser);
      await page.engine.respondTo({ purpose: "chat", response: "Mock" });
      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.querySelector("ai-window");
        await ContentTaskUtils.waitForCondition(
          () => el.conversationMessageCount > 0,
          "Wait for chat response before navigating"
        );
      });
      await promiseNavigateAndLoad(browser, "https://example.com/");
    });

    afterEach(async () => {
      // Navigate away from the remote page before closing so the content
      // process shuts down cleanly and doesn't leave an unhandled rejection.
      if (win) {
        await promiseNavigateAndLoad(
          win.gBrowser.selectedBrowser,
          "about:blank"
        );
      }
    });

    it("stops listening for context chips in Classic mode", () => {
      const type = "ai-window:context-chips-changed";
      Assert.ok(
        Services.els.hasListenersFor(win, type),
        "Smart mode tracks chips"
      );

      AIWindow.toggleAIWindow(win, false);

      Assert.ok(
        !Services.els.hasListenersFor(win, type),
        "The old manager released its context chip listener"
      );
    });

    it("closes the sidebar", () => {
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should open in smart mode"
      );

      AIWindow.toggleAIWindow(win, false);

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should be closed after switching to Classic Window"
      );
    });

    it("keeps the sidebar closed after switching tabs", async () => {
      const originalTab = win.gBrowser.selectedTab;
      AIWindow.toggleAIWindow(win, false);
      // Wait for AIWINDOW_URL to finish loading before switching the tab
      // again to prevent an unhandled promise error that happens from
      // AsyncTabSwitch.sys.mjs:380
      //  let isLocalAbout = requestedBrowser.currentURI.schemeIs("about")
      //
      const newTab = await page.openTab(AIWINDOW_URL, { background: true });

      await BrowserTestUtils.switchTab(win.gBrowser, newTab);
      await TestUtils.waitForTick();
      await BrowserTestUtils.switchTab(win.gBrowser, originalTab);
      await TestUtils.waitForTick();

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should remain closed in Classic Window after tab switch"
      );
    });
  });

  describe("with an active chat on the Smart Window page", () => {
    let browser;

    beforeEach(async () => {
      browser = win.gBrowser.selectedBrowser;
      await SpecialPowers.spawn(browser, [], async () => {
        const aiWindowElement = content.document.querySelector("ai-window");
        Assert.ok(
          aiWindowElement && !aiWindowElement.hidden,
          "ai-window element should be visible pre-toggle"
        );

        // Simulate active chat
        aiWindowElement.classList.add("chat-active");
      });
      AIWindow.toggleAIWindow(win, false);
      await waitForAttribute(
        win.document.documentElement,
        "ai-window",
        () => !AIWindowTestUtils.isAIWindow(win),
        "Wait for the window to switch to Classic"
      );
    });

    it("shows the Smartbar toggle button instead of the Smartbar", async () => {
      const aiWindowElement = page.aiWindow;
      Assert.ok(
        aiWindowElement && !aiWindowElement.hidden,
        "ai-window element should be visible in Classic Window after toggle from Smart Window"
      );

      const root = aiWindowElement.shadowRoot;
      const button = await waitForChange(
        root,
        () => root.querySelector("#smartbar-toggle-button"),
        "Wait for the Smartbar toggle button"
      );
      Assert.ok(
        !button.hidden,
        "Toggle button should be visible in Classic Window"
      );
      Assert.ok(
        aiWindowElement.smartbar?.hidden,
        "Smartbar should be hidden in Classic Window"
      );
    });

    it("switches back to a Smart Window from the toggle button", async () => {
      const root = page.aiWindow.shadowRoot;
      const button = await waitForChange(
        root,
        () => root.querySelector("#smartbar-toggle-button"),
        "Wait for the Smartbar toggle button"
      );

      button.click();

      await waitForAttribute(
        win.document.documentElement,
        "ai-window",
        () => AIWindowTestUtils.isAIWindow(win),
        "Wait for the window to switch back to Smart"
      );
      const aiWindowElement = page.aiWindow;
      Assert.ok(
        aiWindowElement && !aiWindowElement.hidden,
        "ai-window element should still be visible after toggling back to Smart Window"
      );

      const smartbar = page.smartbar;
      await waitForAttribute(
        smartbar,
        "hidden",
        () => !smartbar.hidden,
        "Wait for the Smartbar to show"
      );

      const toggleButton = aiWindowElement.shadowRoot.querySelector(
        "#smartbar-toggle-button"
      );
      Assert.ok(
        toggleButton?.hidden,
        "Toggle button should be hidden in Smart Window"
      );
    });
  });
});
