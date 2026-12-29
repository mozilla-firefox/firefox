/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AI Window session restore", () => {
  let win, browser, mockConversation, findStub;

  const sb = useSandbox();

  beforeEach(() => {
    findStub = sb.stub(ChatStore, "findConversationById");
  });

  afterEach(() => {
    win = null;
    browser = null;
    mockConversation = null;
    findStub = null;
  });

  const page = useAIWindowPerTest({ engine: true });

  beforeEach(() => {
    ({ win, browser } = page);
  });

  describe("fullpage AI window", () => {
    beforeEach(() => {
      mockConversation = createMockConversation();
      findStub.resolves(mockConversation);
    });

    it("should restore conversation from window.history.state.conversationId", async () => {
      await AIWindowUI.waitForAiWindowReady(browser);
      // Simulate session restore, which provides the ID in history.state.
      browser.removeAttribute("data-conversation-id");
      browser.contentWindow.history.replaceState(
        { conversationId: mockConversation.id },
        ""
      );
      const lookup = Promise.withResolvers();
      onTestFinished(() => lookup.resolve(mockConversation));
      findStub.withArgs(mockConversation.id).returns(lookup.promise);
      const readyEvent = BrowserTestUtils.waitForEvent(
        win,
        AIWINDOW_EVENT.READY,
        false,
        ({ detail }) =>
          detail.mode === "fullpage" && detail.tab === win.gBrowser.selectedTab
      );
      const loaded = BrowserTestUtils.browserLoaded(
        browser,
        false,
        AIWINDOW_URL
      );

      browser.reload();
      await loaded;
      const ready = AIWindowUI.waitForAiWindowReady(browser);
      lookup.resolve(mockConversation);

      const [{ detail }, aiWindow] = await Promise.all([readyEvent, ready]);
      Assert.equal(
        detail.conversationId,
        mockConversation.id,
        "The ready event should report the restored conversation"
      );
      Assert.ok(
        aiWindow.smartbar.inputField,
        "The Smartbar should be initialized"
      );
      Assert.equal(
        browser.contentDocument.title,
        mockConversation.title,
        "Document title should be set to the restored conversation title"
      );
    });

    it("should not clear an existing conversation when OpenConversation fires with no detail", async () => {
      const contentWin = browser.contentWindow;
      const opened = BrowserTestUtils.waitForEvent(
        win,
        AIWINDOW_EVENT.OPENED_CONVERSATION
      );

      // Open a conversation with messages by dispatching OpenConversation with detail.
      contentWin.document.dispatchEvent(
        new contentWin.CustomEvent("OpenConversation", {
          detail: mockConversation,
        })
      );

      await opened;

      // Dispatch OpenConversation with no detail — should not clear the conversation.
      contentWin.document.dispatchEvent(
        new contentWin.CustomEvent("OpenConversation", { detail: null })
      );

      const conversationId =
        contentWin.document.querySelector("ai-window")?.conversationId;
      Assert.equal(
        conversationId,
        mockConversation.id,
        "conversationId should not change after OpenConversation with no detail when messages exist"
      );
    });
  });

  describe("mode switching", () => {
    let sidebarBrowser;

    beforeEach(async () => {
      // Replace the outer stub with a spy so findConversationById still calls
      // through to the real implementation, which lets us assert on the actual
      // restored conversation.
      findStub.restore();
      findStub = sb.spy(ChatStore, "findConversationById");

      BrowserTestUtils.startLoadingURIString(browser, "https://example.com/");
      await BrowserTestUtils.browserLoaded(browser);

      sidebarBrowser = await waitForMountedSidebarBrowser(win);
    });

    afterEach(() => {
      sb.restore();
      sidebarBrowser = null;
    });

    it("should restore conversation when toggling from Smart to Classic and back to Smart", async () => {
      await typeInSmartbar(sidebarBrowser, "hello");
      const aiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
      const { conversationId } = aiWindow;
      const saved = TestUtils.topicObserved(
        AIWINDOW_TOPIC.CONVERSATION_SAVED,
        (_, id) => id === conversationId
      );
      const finished = promiseChatTurnFinished(aiWindow);
      await submitSmartbar(sidebarBrowser);
      await page.engine.respondTo({
        purpose: "chat",
        response: "Response from assistant",
      });
      const [, { detail }] = await Promise.all([saved, finished]);
      Assert.equal(detail.outcome, "completed", "The original turn completed");

      AIWindow.toggleAIWindow(win, false);

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Sidebar should be closed after toggling to Classic"
      );

      findStub.resetHistory();

      const restored = promiseSidebarConversationRestored(
        win,
        win.gBrowser.selectedTab,
        conversationId
      );
      AIWindow.toggleAIWindow(win, true);
      await restored;

      Assert.ok(
        findStub.calledWith(conversationId),
        "findConversationById should be called to restore the conversation"
      );
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should reopen with the restored conversation after toggling back to Smart"
      );

      const restoredConversation = getChatConversation(
        win.document.getElementById(AIWindowUI.BROWSER_ID)
      );
      Assert.ok(
        restoredConversation?.messages?.some(m => m.content?.body === "hello"),
        "Restored conversation should contain the submitted 'hello' message"
      );
    });
  });

  describe("tab switching", () => {
    beforeEach(async () => {
      mockConversation = createMockConversation("tab-a-conv");
      findStub.resolves(mockConversation);

      BrowserTestUtils.startLoadingURIString(browser, "https://example.com/");
      await BrowserTestUtils.browserLoaded(browser);
    });

    it("should open a fresh chat on a new tab and restore the conversation when switching back", async () => {
      const tabA = win.gBrowser.selectedTab;

      const sidebarBrowser = await waitForMountedSidebarBrowser(win);
      await AIWindowUI.openSidebar(win, mockConversation);
      Assert.equal(
        getChatConversation(sidebarBrowser)?.id,
        mockConversation.id,
        "Tab A has its conversation in the sidebar"
      );

      // Open a new tab with no conversation.
      const tabB = await page.openTab("https://example.org/", {
        background: true,
      });
      const freshChat = BrowserTestUtils.waitForEvent(
        win,
        AIWINDOW_EVENT.CONVERSATION_CHANGED,
        false,
        ({ detail }) =>
          detail.mode === "sidebar" &&
          detail.tab === tabB &&
          detail.conversation.messageCount === 0,
        true
      );
      await BrowserTestUtils.switchTab(win.gBrowser, tabB);
      await freshChat;
      await waitForSidebarOpen(win);
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should remain open when switching to new tab with no state"
      );

      findStub.resetHistory();

      // Simulate clicking the Ask button on the new tab — should open a fresh chat.
      // First close the sidebar if it's open, then open it to simulate user interaction
      if (AIWindowUI.isSidebarOpen(win)) {
        AIWindowUI.closeSidebar(win);
        await waitForSidebarClosed(win);
      }
      await AIWindowUI.openSidebar(win);
      await waitForSidebarOpen(win);

      const freshConversation = getChatConversation(sidebarBrowser);
      Assert.ok(freshConversation, "The new tab has a sidebar conversation");
      Assert.notEqual(
        freshConversation?.id,
        mockConversation.id,
        "The new tab has a different conversation"
      );
      Assert.ok(
        !findStub.calledWith(mockConversation.id),
        "Should not load the previous tab's conversation in the new tab's sidebar"
      );

      // Switch back to tab A — its sidebar conversation should be restored.
      const reopened = BrowserTestUtils.waitForEvent(
        win,
        AIWINDOW_EVENT.OPENED_CONVERSATION,
        false,
        ({ detail }) =>
          detail.mode === "sidebar" &&
          detail.tab === tabA &&
          detail.conversationId === mockConversation.id,
        true
      );
      await BrowserTestUtils.switchTab(win.gBrowser, tabA);
      await reopened;

      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "Sidebar should be open after switching back to tab A"
      );
      Assert.equal(
        getChatConversation(sidebarBrowser)?.id,
        mockConversation.id,
        "Tab A's conversation is restored in the sidebar"
      );
    });
  });
});

describe("AI Window session restore of a reopened closed tab", () => {
  const tabs = useTabs();
  const page = useAIWindowPerTest({ engine: true });

  usePrefs([["browser.smartwindow.sidebar.openByDefault", true]]);

  it("restores the tab's conversation after reopening a closed tab", async () => {
    const { win, engine } = page;
    const convId = await closeRecordedSidebarTab(win, engine);
    Assert.equal(
      SessionStore.getClosedTabCountForWindow(win),
      1,
      "Closed tab should be recorded by SessionStore"
    );

    let reopenedTab;
    const restored = BrowserTestUtils.waitForEvent(
      win,
      AIWINDOW_EVENT.CONVERSATION_RESTORED,
      false,
      ({ detail }) =>
        detail.mode === "sidebar" &&
        detail.tab === reopenedTab &&
        detail.conversationId === convId
    );

    reopenedTab = tabs.track(SessionStore.undoCloseTab(win, 0, win));
    await restored;

    const sidebarBrowser = await waitForMountedSidebarBrowser(win);
    const aichatBrowser = await getAichatBrowser(sidebarBrowser);
    const messages = await SpecialPowers.spawn(aichatBrowser, [], () => {
      const chatRoot =
        content.document.querySelector("ai-chat-content").shadowRoot;
      return Array.from(chatRoot.querySelectorAll("ai-chat-message"), el => {
        const elJS = el.wrappedJSObject ?? el;
        return { role: elJS.role, message: elJS.message };
      });
    });

    Assert.equal(
      AIWindowUI.findAiWindow(sidebarBrowser).conversationId,
      convId,
      "Reopened tab should restore its conversation id"
    );
    Assert.deepEqual(
      messages,
      [
        { role: "user", message: "hello" },
        { role: "assistant", message: "Response from assistant" },
      ],
      "Restored transcript contains the user and assistant turns in order"
    );
  });
});

/**
 * @param {ChromeWindow} win
 * @returns {Promise<MozBrowser>} The initialized sidebar browser.
 */
async function waitForMountedSidebarBrowser(win) {
  const sidebarBrowser = await waitForChange(
    win.document.getElementById("ai-window-box"),
    () => win.document.getElementById("ai-window-browser"),
    "Sidebar browser should be in the DOM"
  );
  await AIWindowUI.waitForAiWindowReady(sidebarBrowser);
  return sidebarBrowser;
}

/**
 * Drives a chat in the sidebar and closes its tab so SessionStore records it.
 *
 * @param {ChromeWindow} win
 * @param {MockEngineManager} engine
 * @returns {Promise<string>} The closed tab's conversation ID.
 */
async function closeRecordedSidebarTab(win, engine) {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    win.gBrowser,
    "https://example.com/"
  );
  const sidebarBrowser = await waitForMountedSidebarBrowser(win);

  await typeInSmartbar(sidebarBrowser, "hello");
  const aiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
  const finished = promiseChatTurnFinished(aiWindow);
  await submitSmartbar(sidebarBrowser);
  await engine.respondTo({
    purpose: "chat",
    response: "Response from assistant",
  });
  const { detail } = await finished;
  Assert.equal(detail.outcome, "completed", "The sidebar turn completed");

  const convId = aiWindow.conversationId;
  await TabStateFlusher.flush(tab.linkedBrowser);
  const sessionUpdate = BrowserTestUtils.waitForSessionStoreUpdate(tab);
  BrowserTestUtils.removeTab(tab);
  await sessionUpdate;
  return convId;
}
