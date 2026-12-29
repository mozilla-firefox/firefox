/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

const { AIWindowUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs"
);

const { AgentUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AgentUI.sys.mjs"
);

/**
 * @param {MozBrowser} browser - The sidebar showing the draft to submit.
 */
async function submitAndWaitForDraftClear(browser) {
  const cleared = promiseSmartbarDraftCleared(browser);
  await submitSmartbar(browser);
  await cleared;
  await assertSmartbarValue(
    browser,
    "",
    "Smartbar should be cleared after commit"
  );
}

/**
 * @param {ChromeWindow} win
 * @returns {Element} The open sidebar's Smartbar.
 */
function getSidebarSmartbar(win) {
  const browser = win.document.getElementById(AIWindowUI.BROWSER_ID);
  return AIWindowUI.findAiWindow(browser).smartbar;
}

/**
 * @param {ChromeWindow} win
 * @param {MozTabbrowserTab} tab - The tab to select.
 */
async function switchSidebarTab(win, tab) {
  const applied = promiseSidebarTabStateApplied(win, tab);
  await BrowserTestUtils.switchTab(win.gBrowser, tab);
  await applied;
}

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

/**
 * Opens a conversation in the fullpage AI Window, then navigates away
 * to trigger the sidebar to open.
 *
 * @param {Window} win
 * @param {XULElement} browser - The tab's browser element
 * @param {ChatConversation} conversation - The conversation to open
 */
async function navigateFromFullpage(win, browser, conversation) {
  AIWindowUI.openInFullWindow(browser, conversation);

  const loaded = BrowserTestUtils.browserLoaded(browser);
  BrowserTestUtils.startLoadingURIString(browser, "https://example.com/");
  await loaded;

  await waitForSidebarOpen(win);
}

/**
 * Gets the context chips in the smartbar input header.
 *
 * @param {Window} win
 */
function getSidebarContextChips(win) {
  return getSidebarSmartbar(win).contextChips.map(chip => chip.url);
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

  describe("when switching between two tabs with sidebars", () => {
    const sandbox = useSandbox();
    let win, tabA, tabB, browserA, conversationA, conversationB, sidebarBrowser;

    beforeEach(() => {
      conversationA = createTabStateConversation();
      conversationB = createTabStateConversation();

      const findStub = sandbox.stub(ChatStore, "findConversationById");
      findStub.withArgs(conversationA.id).resolves(conversationA);
      findStub.withArgs(conversationB.id).resolves(conversationB);
    });

    afterEach(() => {
      conversationA = null;
      conversationB = null;
    });

    const page = useAIWindowPerTest({ engine: true });

    beforeEach(async () => {
      ({ win, browser: browserA } = page);
      tabA = win.gBrowser.selectedTab;

      await navigateFromFullpage(win, browserA, conversationA);

      sidebarBrowser = await waitForSidebarReady(win);

      tabB = await page.openTab("https://example.org/");

      await AIWindowUI.openSidebar(win, conversationB);
    });

    afterEach(async () => {
      await BrowserTestUtils.removeTab(tabA, { skipSessionStore: true });
      win = null;
      tabA = null;
      tabB = null;
      browserA = null;
      sidebarBrowser = null;
    });

    it("should restore each tab's stored input on switch", async () => {
      await typeInSmartbar(sidebarBrowser, "world");

      await switchSidebarTab(win, tabA);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "",
        "Tab A should start with empty input"
      );
      await typeInSmartbar(sidebarBrowser, "hello");

      await switchSidebarTab(win, tabB);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "world",
        "Tab B should restore its stored input"
      );

      await switchSidebarTab(win, tabA);
      Assert.equal(
        getSidebarSmartbar(win).value,
        "hello",
        "Tab A should restore its stored input"
      );
    });

    it("should restore each tab's stored context chips on switch", async () => {
      const smartbar = getSidebarSmartbar(win);
      const tabBChip = {
        type: "tab",
        url: "https://example.com",
        label: "Example label for Tab B",
      };
      smartbar.addContextMention(tabBChip);

      await switchSidebarTab(win, tabA);
      Assert.deepEqual(
        getSidebarContextChips(win),
        [],
        "Tab A should start with no context chips"
      );

      await switchSidebarTab(win, tabB);
      Assert.deepEqual(
        getSidebarContextChips(win),
        [tabBChip.url],
        "Tab B should start with one context chip"
      );

      await switchSidebarTab(win, tabA);

      const tabAChip = {
        type: "tab",
        url: "https://example.net",
        label: "Example label for Tab A",
      };
      smartbar.addContextMention(tabAChip);
      Assert.deepEqual(
        getSidebarContextChips(win),
        [tabAChip.url],
        "Tab A should have one context chip"
      );

      await switchSidebarTab(win, tabB);
      await switchSidebarTab(win, tabA);
      Assert.deepEqual(
        getSidebarContextChips(win),
        [tabAChip.url],
        "Tab A should restore its context chip"
      );
    });

    it("should restore a tab's stored context chips when the sidebar reopens", async () => {
      const smartbar = getSidebarSmartbar(win);
      const tabBChip = {
        type: "tab",
        url: "https://example.com",
        label: "Example label for Tab B",
      };
      smartbar.addContextMention(tabBChip);
      Assert.deepEqual(
        getSidebarContextChips(win),
        [tabBChip.url],
        "Tab B should start with one context chip"
      );

      await switchSidebarTab(win, tabA);
      if (AIWindowUI.isSidebarOpen(win)) {
        AIWindowUI.closeSidebar(win);
      }

      const applied = promiseSidebarTabStateApplied(win, tabA);
      await AIWindowUI.openSidebar(win);
      await applied;
      Assert.deepEqual(
        getSidebarContextChips(win),
        [],
        "Reopening the sidebar on tab A should not show tab B's chips"
      );
    });

    it("should clear the context chips when smartbar is submitted, even after switching tabs", async () => {
      const smartbar = getSidebarSmartbar(win);
      const tabBChip = {
        type: "tab",
        url: "https://example.com",
        label: "Example label for Tab B",
      };
      smartbar.addContextMention(tabBChip);
      Assert.deepEqual(
        getSidebarContextChips(win),
        [tabBChip.url],
        "Tab B should start with one context chip"
      );

      await typeInSmartbar(sidebarBrowser, "hey");
      await submitAndWaitForDraftClear(sidebarBrowser);
      await page.engine.respondTo({ purpose: "chat", response: "Mock" });
      await waitForSmartbarIdle(sidebarBrowser);

      Assert.deepEqual(
        getSidebarContextChips(win),
        [],
        "Tab B should have no context chips after submit"
      );

      await switchSidebarTab(win, tabA);
      await switchSidebarTab(win, tabB);

      Assert.deepEqual(
        getSidebarContextChips(win),
        [],
        "Tab B should still have no context chips even after switching from another tab"
      );
    });
  });
});

/**
 * @returns {ChatConversation} A conversation that can accept another turn.
 */
function createTabStateConversation() {
  const conversation = new ChatConversation({
    title: "Test Conversation",
    pageUrl: new URL("https://example.com/"),
  });
  conversation.addUserMessage("Hello");
  conversation.addAssistantMessage("text", "Hi there");
  return conversation;
}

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
