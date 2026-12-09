/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);
// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes. This is expected and doesn't affect test behavior.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

describe("AIWindowUI", () => {
  let mockEngine;

  beforeEach(() => {
    mockEngine = new MockEngineManager();
  });

  afterEach(async () => {
    await mockEngine?.cleanupMocks();
    mockEngine = null;
  });

  it("names the sidebar elements", () => {
    is(AIWindowUI.BOX_ID, "ai-window-box", "BOX_ID constant is correct");
    is(
      AIWindowUI.SPLITTER_ID,
      "ai-window-splitter",
      "SPLITTER_ID constant is correct"
    );
    is(
      AIWindowUI.BROWSER_ID,
      "ai-window-browser",
      "BROWSER_ID constant is correct"
    );
    is(
      AIWindowUI.STACK_CLASS,
      "ai-window-browser-stack",
      "STACK_CLASS constant is correct"
    );
  });

  describe("sidebar in a Classic Window", () => {
    let box, splitter;

    beforeEach(() => {
      box = document.getElementById(AIWindowUI.BOX_ID);
      splitter = document.getElementById(AIWindowUI.SPLITTER_ID);
    });

    afterEach(async () => {
      if (AIWindowUI.isSidebarOpen(window)) {
        AIWindowUI.closeSidebar(window);
        await waitForSidebarClosed(window);
      }
      document.getElementById(AIWindowUI.BROWSER_ID)?.remove();
    });

    describe("when closed", () => {
      it("opens with openSidebar", async () => {
        await AIWindowUI.openSidebar(window);

        is(box.collapsed, false, "Box should be visible after opening");
        is(
          splitter.collapsed,
          false,
          "Splitter should be visible after opening"
        );
        is(
          AIWindowUI.isSidebarOpen(window),
          true,
          "isSidebarOpen should return true after opening"
        );
      });

      it("opens with toggleSidebar, which returns true", async () => {
        const toggleResult = AIWindowUI.toggleSidebar(window);
        await waitForSidebarOpen(window);

        is(toggleResult, true, "Toggle should return true when opening");
        is(box.collapsed, false, "Box should be visible after toggling open");
        is(
          splitter.collapsed,
          false,
          "Splitter should be visible after toggling open"
        );
        is(
          AIWindowUI.isSidebarOpen(window),
          true,
          "isSidebarOpen should return true after toggling open"
        );
      });
    });

    describe("when open", () => {
      beforeEach(async () => {
        await AIWindowUI.openSidebar(window);
      });

      it("closes with closeSidebar", async () => {
        AIWindowUI.closeSidebar(window);
        await waitForSidebarClosed(window);

        is(box.collapsed, true, "Box should be hidden after closing");
        is(splitter.collapsed, true, "Splitter should be hidden after closing");
        is(
          AIWindowUI.isSidebarOpen(window),
          false,
          "isSidebarOpen should return false after closing"
        );
      });

      it("closes with toggleSidebar, which returns false", async () => {
        const toggleResult = AIWindowUI.toggleSidebar(window);
        await waitForSidebarClosed(window);

        is(toggleResult, false, "Toggle should return false when closing");
        is(box.collapsed, true, "Box should be hidden after toggling closed");
        is(
          splitter.collapsed,
          true,
          "Splitter should be hidden after toggling closed"
        );
        is(
          AIWindowUI.isSidebarOpen(window),
          false,
          "isSidebarOpen should return false after toggling closed"
        );
      });
    });
  });

  describe("sidebar in a Smart Window for a returning user", () => {
    let win;

    beforeEach(async () => {
      win = await openAIWindow();
    });

    afterEach(async () => {
      if (win) {
        win.document.getElementById(AIWindowUI.BROWSER_ID)?.remove();
        await BrowserTestUtils.closeWindow(win);
        win = null;
      }
    });

    it("opens on a web page", async () => {
      await promiseNavigateAndLoad(
        win.gBrowser.selectedBrowser,
        "https://example.com/"
      );

      await TestUtils.waitForCondition(
        () => AIWindowUI.isSidebarOpen(win),
        "Sidebar should auto-open for returning user"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(win), "Sidebar should be open");
    });
  });

  describe("ensureBrowserIsAppended", () => {
    let box;

    beforeEach(() => {
      box = document.getElementById(AIWindowUI.BOX_ID);
      document.getElementById(AIWindowUI.BROWSER_ID)?.remove();
    });

    afterEach(() => {
      document.getElementById(AIWindowUI.BROWSER_ID)?.remove();
    });

    it("creates a connected browser with the sidebar browser ID", () => {
      const browser = AIWindowUI.ensureBrowserIsAppended(document, box);

      ok(browser, "Should create and return a browser element");
      is(browser.id, AIWindowUI.BROWSER_ID, "Browser should have correct ID");
      ok(browser.isConnected, "Browser should be connected to DOM");
    });

    it("returns the same browser when called again", () => {
      const browser1 = AIWindowUI.ensureBrowserIsAppended(document, box);

      const browser2 = AIWindowUI.ensureBrowserIsAppended(document, box);

      is(
        browser1,
        browser2,
        "Should return the same browser instance when called again"
      );
    });
  });
});
