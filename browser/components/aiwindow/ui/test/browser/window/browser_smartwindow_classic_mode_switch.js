/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

add_setup(async function setup() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.smartwindow.sidebar.openByDefault", true]],
  });
});

describe("Switching a Smart Window to Classic", () => {
  let mockEngineManager;
  let win;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    win = await openAIWindow();
  });

  afterEach(async () => {
    if (win) {
      await BrowserTestUtils.closeWindow(win);
      win = null;
    }
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
  });

  // Switching to classic mode tears down tab state management
  describe("after a chat on a web page", () => {
    let newTab;

    beforeEach(async () => {
      const browser = win.gBrowser.selectedBrowser;
      await typeInSmartbar(browser, "hello");
      await submitSmartbar(browser);
      await mockEngineManager.respondTo({ purpose: "chat", response: "Mock" });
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
      if (newTab) {
        BrowserTestUtils.removeTab(newTab);
        newTab = null;
      }
      // Navigate away from the remote page before closing so the content
      // process shuts down cleanly and doesn't leave an unhandled rejection.
      if (win) {
        await promiseNavigateAndLoad(
          win.gBrowser.selectedBrowser,
          "about:blank"
        );
      }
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
      newTab = BrowserTestUtils.addTab(win.gBrowser, AIWINDOW_URL);
      await BrowserTestUtils.browserLoaded(newTab.linkedBrowser);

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
      await BrowserTestUtils.waitForMutationCondition(
        win.document.documentElement,
        { attributes: true, attributeFilter: ["ai-window"] },
        () => !AIWindowTestUtils.isAIWindow(win)
      );
    });

    it("shows the Smartbar toggle button instead of the Smartbar", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const aiWindowElement = content.document.querySelector("ai-window");
        Assert.ok(
          aiWindowElement && !aiWindowElement.hidden,
          "ai-window element should be visible in Classic Window after toggle from Smart Window"
        );

        const button = await ContentTaskUtils.waitForCondition(
          () =>
            aiWindowElement.shadowRoot?.querySelector(
              "#smartbar-toggle-button"
            ),
          "Toggle button should be in DOM in Classic Window"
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
    });

    it("switches back to a Smart Window from the toggle button", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const aiWindowElement = content.document.querySelector("ai-window");
        const button = await ContentTaskUtils.waitForCondition(
          () =>
            aiWindowElement.shadowRoot?.querySelector(
              "#smartbar-toggle-button"
            ),
          "Toggle button should be in DOM in Classic Window"
        );

        button.click();
      });

      await BrowserTestUtils.waitForMutationCondition(
        win.document.documentElement,
        { attributes: true, attributeFilter: ["ai-window"] },
        () => AIWindowTestUtils.isAIWindow(win)
      );
      await SpecialPowers.spawn(browser, [], async () => {
        const aiWindowElement = content.document.querySelector("ai-window");
        Assert.ok(
          aiWindowElement && !aiWindowElement.hidden,
          "ai-window element should still be visible after toggling back to Smart Window"
        );

        const smartbar = aiWindowElement.smartbar;
        await ContentTaskUtils.waitForCondition(
          () => smartbar && !smartbar.hidden,
          "Smartbar should be visible after toggling back to Smart Window"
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
});
