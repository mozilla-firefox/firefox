/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const OPEN_BY_DEFAULT_PREF = "browser.smartwindow.sidebar.openByDefault";

let win;

describe("Sidebar openByDefault pref", () => {
  const page = useSidebarTestWindow({ engine: true });
  let chatTab;

  beforeEach(async () => {
    ({ win } = page);
    chatTab = win.gBrowser.selectedTab;
  });

  describe("when false", () => {
    usePrefs([[OPEN_BY_DEFAULT_PREF, false]]);

    it("keeps the sidebar closed browsing away from a conversation", async () => {
      const { detail } = await chatAndBrowseAway(
        win,
        page.engine,
        "https://example.com/"
      );

      Assert.ok(
        !detail.isOpen && !AIWindowUI.isSidebarOpen(win),
        "Sidebar should not open when sidebar.openByDefault pref is false"
      );
    });
  });

  describe("turned off after the sidebar opened", () => {
    let prefPushed;

    beforeEach(async () => {
      prefPushed = false;
      await chatAndBrowseAway(win, page.engine, "https://example.com/");
      await waitForSidebarOpen(win);
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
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

      await waitForSidebarClosed(win);
      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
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
      await waitForSidebarClosed(win);
      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should close on AIWINDOW_URL tab"
      );

      await BrowserTestUtils.switchTab(win.gBrowser, chatTab);

      await waitForSidebarOpen(win);
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Explicitly opened sidebar persists even when sidebar.openByDefault pref changes to false"
      );
    });
  });
});
