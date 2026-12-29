/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

const { AIWindowUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs"
);

const { AgentUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AgentUI.sys.mjs"
);

/**
 * Switches away from the current tab to a blank tab and back, forcing
 * the sidebar to close and reopen. Useful for verifying that the tab
 * state manager correctly restores sidebar state on tab select.
 *
 * @param {Window} win
 * @param {MozTabbrowserTab} tab - The tab to switch back to
 */
async function switchAwayAndBack(win, tab) {
  const blankTab = await BrowserTestUtils.openNewForegroundTab(
    win.gBrowser,
    "about:blank"
  );
  await switchSidebarTab(win, tab);
  await waitForSidebarOpen(win);
  await BrowserTestUtils.removeTab(blankTab, { skipSessionStore: true });
}

describe("Smartbar tab state input tracking", () => {
  describe("when one tab has a sidebar", () => {
    const sandbox = useSandbox();
    let win, browser, tab, sidebarBrowser, mockConversation;

    beforeEach(() => {
      mockConversation = createTabStateConversation();
      sandbox
        .stub(ChatStore, "findConversationById")
        .resolves(mockConversation);
    });

    afterEach(() => {
      mockConversation = null;
    });

    const page = useAIWindowPerTest({ engine: true });

    beforeEach(async () => {
      ({ win, browser } = page);
      tab = win.gBrowser.selectedTab;

      await navigateFromFullpage(win, browser, mockConversation);

      sidebarBrowser = await waitForSidebarReady(win);
    });

    afterEach(async () => {
      await BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
      win = null;
      browser = null;
      tab = null;
      sidebarBrowser = null;
    });

    it("should start with empty input after navigating from fullpage", async () => {
      await switchAwayAndBack(win, tab);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "",
        "Input should be empty after navigating from fullpage"
      );
    });

    it("should track input from smartbar-input events", async () => {
      await typeInSmartbar(sidebarBrowser, "hello world");

      await switchAwayAndBack(win, tab);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "hello world",
        "Input should reflect the last smartbar-input event value"
      );
    });

    it("should clear input when a sidebar navigation is triggered", async () => {
      const restored = promiseSidebarConversationRestored(
        win,
        tab,
        mockConversation.id
      );
      await AIWindowUI.openSidebar(win, mockConversation);
      await restored;

      const destination = "https://example.org/";
      await typeInSmartbar(sidebarBrowser, destination);
      await selectExplicitSmartbarAction(sidebarBrowser, "navigate");
      const inputCta = getSidebarSmartbar(win).querySelector("input-cta");
      if (inputCta.hasAttribute("submit-disabled")) {
        throw new Error("The Smartbar did not enable Go for the destination");
      }

      const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser, {
        wantLoad: destination,
      });
      await submitSmartbar(sidebarBrowser, { useButton: true, action: null });
      await loaded;

      await switchAwayAndBack(win, tab);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "",
        "Input should be cleared after sidebar navigation"
      );
    });

    it("should clear input after a chat submission", async () => {
      await typeInSmartbar(sidebarBrowser, "hello");
      await submitAndWaitForDraftClear(sidebarBrowser);
      await page.engine.respondTo({ purpose: "chat", response: "Mock" });
      await waitForSmartbarIdle(sidebarBrowser);

      await switchAwayAndBack(win, tab);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "",
        "Input should be empty after chat submission"
      );
    });

    it("should clear input after an agent command submission", async () => {
      // Simulate an agent command (e.g. /watch) being handled: the commit
      // returns early before submitChatMessage runs, so the stored draft must
      // still be cleared by the commit handler itself.
      sandbox.stub(AgentUI, "tryHandleCommand").returns(true);

      await typeInSmartbar(sidebarBrowser, "watch this");
      await submitAndWaitForDraftClear(sidebarBrowser);

      await switchAwayAndBack(win, tab);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "",
        "Input should be empty after an agent command submission"
      );
    });

    it("should not submit when re-selecting the current action from the dropdown", async () => {
      await typeInSmartbar(sidebarBrowser, "hello");

      const smartbar = getSidebarSmartbar(win);
      const panelItem = BrowserTestUtils.querySelectorDeep(
        sidebarBrowser.contentDocument,
        `panel-item[icon="chat"]`
      );
      panelItem.click();

      // Picking an action only changes/locks the button; it does not submit,
      // so the typed value is preserved.
      await TestUtils.waitForTick();
      Assert.equal(
        smartbar.value,
        "hello",
        "Re-selecting the same action should not submit or clear the input"
      );
    });

    it("should preserve input from URL bar navigation", async () => {
      await typeInSmartbar(sidebarBrowser, "hello");

      const loaded = BrowserTestUtils.browserLoaded(browser);
      BrowserTestUtils.startLoadingURIString(browser, "https://example.net/");
      await loaded;

      Assert.equal(
        getSidebarSmartbar(win).value,
        "hello",
        "Input should be preserved after URL bar navigation"
      );
    });
  });

  describe("when navigating away from the fullpage AI window", () => {
    const sandbox = useSandbox();
    let win, browser, tab;

    beforeEach(() => {
      const mockConversation = createTabStateConversation();
      sandbox
        .stub(ChatStore, "findConversationById")
        .resolves(mockConversation);
    });

    const page = useAIWindowPerTest({ engine: true });

    beforeEach(() => {
      ({ win, browser } = page);
      tab = win.gBrowser.selectedTab;
    });

    afterEach(async () => {
      await BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
      win = null;
      browser = null;
      tab = null;
    });

    it("should not leak fullpage smartbar input into the sidebar", async () => {
      const mockConversation = createTabStateConversation();
      AIWindowUI.openInFullWindow(browser, mockConversation);

      win.dispatchEvent(
        new win.CustomEvent(AIWINDOW_EVENT.SMARTBAR_INPUT, {
          bubbles: true,
          detail: {
            tab,
            mode: "fullpage",
            input: { text: "youtube.com", mentions: [] },
            conversationId: mockConversation.id,
          },
        })
      );

      const loaded = BrowserTestUtils.browserLoaded(browser);
      BrowserTestUtils.startLoadingURIString(browser, "https://example.com/");
      await loaded;

      await waitForSidebarOpen(win);
      await waitForSidebarReady(win);

      Assert.equal(
        getSidebarSmartbar(win).value,
        "",
        "Sidebar should not show text typed in the fullpage smartbar"
      );
    });
  });
});

describe("Restoring the draft the Smartbar already shows", () => {
  const page = useAIWindowPerTest();

  it("keeps the result Enter picks", async () => {
    const { win } = page;
    const { sidebarBrowser } = await page.openSidebar("https://example.com/");
    const tab = win.gBrowser.selectedTab;
    await typeInSmartbar(sidebarBrowser, "What is Kit?");
    const smartbar = getSidebarSmartbar(win);
    const result = smartbar._resultForCurrentValue;
    Assert.ok(result, "The typed message has a result");

    // Without it, Enter both sends the message and searches for it.
    const restored = promiseSidebarTabStateApplied(win, tab);
    win.dispatchEvent(
      new win.CustomEvent(AIWINDOW_EVENT.READY, {
        detail: { mode: "sidebar", tab },
      })
    );
    await restored;

    Assert.equal(smartbar.value, "What is Kit?", "The message stays");
    Assert.equal(
      smartbar._resultForCurrentValue,
      result,
      "Its result stays too"
    );
  });
});
