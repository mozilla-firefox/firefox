/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("closing the tab a sidebar chat was sent from", () => {
  let mockEngineManager;
  let restoreSignIn;
  let sidebarBrowser;
  let tab;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    restoreSignIn = skipSignIn();
    await openOnlyAIWindowTab(win);
    tab = win.gBrowser.selectedTab;
    ({ sidebarBrowser } = await openAIWindowSidebar(win));
    // Keep the window alive after removing the captured tab; otherwise window
    // teardown would abort the request and mask whether the per-tab listener
    // actually fires.
    await BrowserTestUtils.openNewForegroundTab(win.gBrowser, "about:blank");
    win.gBrowser.selectedTab = tab;
  });

  afterEach(async () => {
    AIWindowUI.closeSidebar(win);
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    restoreSignIn?.();
    restoreSignIn = null;
  });

  // Closing the website tab that owns the captured browsingContext aborts the
  // in-flight sidebar generation.
  it("aborts the sidebar generation", async () => {
    await typeInSmartbar(sidebarBrowser, "from sidebar");
    await submitSmartbar(sidebarBrowser);
    await TestUtils.waitForCondition(
      () => Chat.fetchWithHistory.called,
      "Wait for the sidebar chat turn"
    );
    const { signal } = Chat.fetchWithHistory.firstCall.args[0];
    Assert.ok(
      !signal.aborted,
      "Signal should not be aborted while the tab is alive"
    );

    await BrowserTestUtils.removeTab(tab, { skipSessionStore: true });

    await TestUtils.waitForCondition(
      () => signal.aborted,
      "Signal should be aborted after the captured tab is closed"
    );
    Assert.ok(
      !win.closed,
      "Window should remain open; abort came from the single tab close"
    );
  });
});
