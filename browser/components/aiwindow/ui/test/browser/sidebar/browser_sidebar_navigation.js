/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

describe("Sidebar for a tab with a conversation", () => {
  const page = useSidebarTestWindow({ engine: true });
  let chatTab;

  beforeEach(async () => {
    ({ win } = page);
    chatTab = win.gBrowser.selectedTab;
    await chatAndBrowseAway(win, page.engine, "https://example.com/");
  });

  it("closes on the Smart Window page and reopens when browsing away again", async () => {
    const browser = chatTab.linkedBrowser;

    await promiseNavigateAndLoad(browser, AIWINDOW_URL);
    Assert.ok(
      !AIWindowUI.isSidebarOpen(win),
      "Sidebar closes when returning to the Smart Window page"
    );

    // Wait for the full page ai-window to connect so the tab's mode is
    // restored to "fullpage" before we navigate away again.
    await TestUtils.waitForCondition(
      () => browser.contentDocument?.querySelector("ai-window:defined"),
      "Fullpage ai-window should be ready"
    );
    await promiseNavigateAndLoad(browser, "https://example.org/");

    Assert.ok(
      AIWindowUI.isSidebarOpen(win),
      "Sidebar opens again when browsing away"
    );
  });
});
