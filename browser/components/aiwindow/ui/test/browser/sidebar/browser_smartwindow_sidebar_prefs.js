/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const OPEN_BY_DEFAULT_PREF = "browser.smartwindow.sidebar.openByDefault";

let win;
let mockEngine;

add_setup(async function () {
  win = await openSidebarTestWindow();
});

describe("Sidebar openByDefault pref", () => {
  let chatTab;

  beforeEach(async () => {
    mockEngine = new MockEngineManager();
    await openOnlyAIWindowTab(win);
    chatTab = win.gBrowser.selectedTab;
  });

  afterEach(async () => {
    await mockEngine.cleanupMocks();
  });

  describe("when false", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [[OPEN_BY_DEFAULT_PREF, false]],
      });
    });

    afterEach(async () => {
      await SpecialPowers.popPrefEnv();
    });

    it("keeps the sidebar closed browsing away from a conversation", async () => {
      await chatAndBrowseAway(win, mockEngine, "https://example.com/");
      await TestUtils.waitForTick();

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should not open when sidebar.openByDefault pref is false"
      );
    });
  });

  describe("turned off after the sidebar opened", () => {
    let prefPushed;

    beforeEach(async () => {
      prefPushed = false;
      await chatAndBrowseAway(win, mockEngine, "https://example.com/");
      await TestUtils.waitForCondition(
        () => AIWindowUI.isSidebarOpen(win),
        "Sidebar should open when sidebar.openByDefault pref is true"
      );
    });

    afterEach(async () => {
      if (prefPushed) {
        await SpecialPowers.popPrefEnv();
      }
    });

    it("applies to tabs without an explicit toggle", async () => {
      await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "https://example.org/"
      );
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be open for tab B"
      );
      await SpecialPowers.pushPrefEnv({
        set: [[OPEN_BY_DEFAULT_PREF, false]],
      });
      prefPushed = true;

      await BrowserTestUtils.switchTab(win.gBrowser, chatTab);

      await TestUtils.waitForCondition(
        () => !AIWindowUI.isSidebarOpen(win),
        "Sidebar should close for tab A after sidebar.openByDefault pref changes to false"
      );
    });

    it("keeps an explicitly toggled sidebar open", async () => {
      AIWindowUI.toggleSidebar(win);
      Assert.ok(!AIWindowUI.isSidebarOpen(win), "Sidebar closed after toggle");
      AIWindowUI.toggleSidebar(win);
      Assert.ok(AIWindowUI.isSidebarOpen(win), "Sidebar opened after toggle");
      await SpecialPowers.pushPrefEnv({
        set: [[OPEN_BY_DEFAULT_PREF, false]],
      });
      prefPushed = true;
      await openAIWindowPageTab(win);
      await TestUtils.waitForCondition(
        () => !AIWindowUI.isSidebarOpen(win),
        "Sidebar should close on AIWINDOW_URL tab"
      );

      await BrowserTestUtils.switchTab(win.gBrowser, chatTab);

      await TestUtils.waitForCondition(
        () => AIWindowUI.isSidebarOpen(win),
        "Explicitly opened sidebar persists even when sidebar.openByDefault pref changes to false"
      );
    });
  });
});
