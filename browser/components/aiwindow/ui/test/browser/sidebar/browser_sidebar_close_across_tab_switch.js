/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

describe("Sidebar closed by the user", () => {
  const page = useSidebarTestWindow({ engine: true });
  let chatTab;

  beforeEach(async () => {
    ({ win } = page);
    chatTab = win.gBrowser.selectedTab;
    await chatAndBrowseAway(win, page.engine, "https://example.com/");
  });

  it("stays closed after the Ask button closed it", async () => {
    AIWindowUI.toggleSidebar(win);
    Assert.ok(
      !AIWindowUI.isSidebarOpen(win),
      "Sidebar closes from the Ask button toggle"
    );

    await assertStaysClosedAcrossTabSwitch(page, chatTab);
  });

  // Bug 2037378: closing the sidebar via its X close button must persist
  // across tab switches the same way the toolbar Ask button toggle does.
  it("stays closed after its X button closed it", async () => {
    const sidebarAIWindow = await waitForSidebarAIWindow(win);
    const closeButton = await waitForChange(
      sidebarAIWindow.shadowRoot,
      () => sidebarAIWindow.shadowRoot.querySelector(".close-sidebar-button"),
      "Wait for sidebar close button"
    );
    closeButton.click();
    await waitForSidebarClosed(win);
    Assert.ok(
      !AIWindowUI.isSidebarOpen(win),
      "Sidebar closes from its X button"
    );

    await assertStaysClosedAcrossTabSwitch(page, chatTab);
  });
});

/**
 * Switches to another Smart Window tab and back, and checks the sidebar the
 * user closed stays closed.
 *
 * @param {AIWindowTestPage} page - The shared Smart Window fixture.
 * @param {MozTabbrowserTab} chatTab - The tab where the user closed it.
 */
async function assertStaysClosedAcrossTabSwitch(page, chatTab) {
  const otherTab = await page.openTab(AIWINDOW_URL, { background: true });
  for (const tab of [otherTab, chatTab]) {
    const applied = promiseSidebarPolicyApplied(tab, "tab-select");
    await BrowserTestUtils.switchTab(win.gBrowser, tab);
    const { detail } = await applied;
    Assert.ok(!detail.isOpen, "Selecting the tab keeps the sidebar closed");
  }

  Assert.ok(
    !AIWindowUI.isSidebarOpen(win),
    "Sidebar stays closed switching back to the tab where the user closed it"
  );
}
