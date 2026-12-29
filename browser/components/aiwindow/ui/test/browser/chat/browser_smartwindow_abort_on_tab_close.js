/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("closing the tab a sidebar chat was sent from", () => {
  const page = useSharedAIWindow({ engine: true });
  let sidebarBrowser;
  let tab;

  beforeEach(async () => {
    tab = page.win.gBrowser.selectedTab;
    ({ sidebarBrowser } = await page.openSidebar());
    // Keep the window alive after removing the captured tab; otherwise window
    // teardown would abort the request and mask whether the per-tab listener
    // actually fires.
    await BrowserTestUtils.openNewForegroundTab(
      page.win.gBrowser,
      "about:blank"
    );
    page.win.gBrowser.selectedTab = tab;
  });

  // Closing the website tab that owns the captured browsingContext aborts the
  // in-flight sidebar generation.
  it("aborts the sidebar generation", async () => {
    await typeInSmartbar(sidebarBrowser, "from sidebar");
    await submitSmartbar(sidebarBrowser);
    await page.engine.captureRequest({ purpose: "chat" });
    const conversation = getChatConversation(sidebarBrowser);
    const turn = Chat.fetchWithHistory
      .getCalls()
      .find(call => call.args[0].conversation === conversation);
    const { signal } = turn.args[0];
    Assert.ok(
      !signal.aborted,
      "Signal should not be aborted while the tab is alive"
    );

    const aborted = BrowserTestUtils.waitForEvent(signal, "abort");
    await BrowserTestUtils.removeTab(tab, { skipSessionStore: true });

    await aborted;
    Assert.ok(signal.aborted, "Closing the captured tab aborts the signal");
    Assert.ok(
      !page.win.closed,
      "Window should remain open; abort came from the single tab close"
    );
  });
});
