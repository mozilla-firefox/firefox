/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

describe("Smart Window conversation state on the host browser", () => {
  const page = useSharedAIWindow();
  let tab;
  let browser;

  beforeEach(() => {
    tab = page.win.gBrowser.selectedTab;
    browser = tab.linkedBrowser;
  });

  // When Smart Window loads without a pending conversation, it stamps its
  // conversation ID on the host XUL browser element so that navigating away
  // and back can recover the conversation.
  it("stamps data-conversation-id on initial load", async () => {
    await waitForConversationId(browser);

    Assert.ok(
      browser.hasAttribute("data-conversation-id"),
      "data-conversation-id should be stamped on the host browser after initial load"
    );
    Assert.ok(
      browser.getAttribute("data-conversation-id"),
      "data-conversation-id should be a non-empty string"
    );
  });

  // The data-conversation-id attribute on the XUL host browser persists through
  // content navigation since it lives on the chrome element, not in the content
  // document.
  it("keeps data-conversation-id through navigation", async () => {
    await waitForConversationId(browser);
    Assert.ok(
      browser.hasAttribute("data-conversation-id"),
      "data-conversation-id should be stamped on initial load"
    );
    const convId = browser.getAttribute("data-conversation-id");

    await promiseNavigateAndLoad(browser, "https://example.com/");

    Assert.equal(
      browser.getAttribute("data-conversation-id"),
      convId,
      "data-conversation-id should persist on the host browser after navigating away"
    );
  });

  describe("with the tab's conversation saved", () => {
    const sb = useSandbox();
    let mockConversation;

    beforeEach(async () => {
      await waitForConversationId(browser);
      mockConversation = createMockConversation();
      sb.stub(ChatStore, "findConversationById").resolves(mockConversation);
      browser.setAttribute("data-conversation-id", mockConversation.id);
    });

    // After navigating away from the Smart Window and pressing back, the Smart
    // Window reloads and looks up the conversation using the ID preserved on the
    // host browser element.
    it("looks the conversation up by the preserved id after back navigation", async () => {
      page.win.dispatchEvent(
        new page.win.CustomEvent("ai-window:opened-conversation", {
          detail: {
            mode: "fullpage",
            conversationId: mockConversation.id,
            tab,
          },
        })
      );
      await promiseNavigateAndLoad(browser, "https://example.com/");

      await goBackToSmartWindow(browser);

      await TestUtils.waitForCondition(
        () => ChatStore.findConversationById.calledWith(mockConversation.id),
        "findConversationById should be called with the preserved ID after back navigation"
      );
      Assert.ok(
        ChatStore.findConversationById.calledWith(mockConversation.id),
        "Conversation should be looked up by the preserved ID after back navigation"
      );
    });

    // chat-active should be applied eagerly when data-conversation-id is
    // present on the host browser, indicating a conversation is being restored
    // via back navigation.
    it("applies chat-active when back navigation restores the conversation", async () => {
      await promiseNavigateAndLoad(browser, "https://example.com/");

      await goBackToSmartWindow(browser);

      await waitForChange(
        browser.contentDocument,
        () =>
          AIWindowUI.findAiWindow(browser)?.classList.contains("chat-active"),
        "chat-active should be applied when restoring a conversation via back navigation"
      );
    });
  });

  // chat-active should not be applied on a fresh Smart Window load where there
  // is no conversation to restore.
  it("does not apply chat-active on a fresh load", async () => {
    // Wait for #loadPendingConversation to stamp a fresh ID — this is the
    // signal that the no-existing-conversation path has completed.
    await waitForConversationId(browser);
    Assert.ok(
      browser.hasAttribute("data-conversation-id"),
      "data-conversation-id should be stamped after initial load"
    );

    Assert.ok(
      !(await hasChatActive(browser)),
      "chat-active should not be applied on a fresh load with no conversation to restore"
    );
  });

  // chat-active should not be applied when data-conversation-id is present on
  // the host browser but the conversation no longer exists in the store.
  // This covers refresh and mode-switch scenarios where the attribute is stale.
  it("removes chat-active when data-conversation-id is stale", async () => {
    // Stamp a fake ID to simulate the attribute being present from a previous
    // load (e.g. a refresh on a new tab, or a classic→smart mode switch).
    // The constructor will see it and eagerly apply chat-active, then
    // #loadPendingConversation should remove it when the store lookup fails.
    const staleId = "stale-conversation-id-not-in-store";
    await waitForConversationId(browser);
    browser.setAttribute("data-conversation-id", staleId);

    await promiseNavigateAndLoad(browser, AIWINDOW_URL);

    // The stale ID gets replaced with a fresh one once the store lookup fails —
    // wait for that replacement as the signal that cleanup has completed.
    await waitForAttribute(
      browser,
      "data-conversation-id",
      () => browser.getAttribute("data-conversation-id") !== staleId,
      "Wait for a new conversation ID"
    );
    Assert.notStrictEqual(
      browser.getAttribute("data-conversation-id"),
      staleId,
      "data-conversation-id should be replaced after a failed conversation lookup"
    );
    Assert.ok(
      !(await hasChatActive(browser)),
      "chat-active should be removed when the conversation is not found in the store"
    );
  });

  describe("with the store lookup still pending", () => {
    let releaseLookup;
    const mock = useMockEngine();
    const sb = useSandbox();

    beforeEach(async () => {
      await waitForConversationId(browser);
      browser.removeAttribute("data-conversation-id");
      releaseLookup = Promise.withResolvers();
      sb.stub(ChatStore, "findConversationById").callsFake(async () => {
        await releaseLookup.promise;
        return null;
      });
      await promiseNavigateAndLoad(browser, AIWINDOW_URL);
    });

    afterEach(async () => {
      releaseLookup?.resolve();
      releaseLookup = null;
    });

    // The store doesn't have a fresh conversation until its first message is
    // saved, so a lookup that returns after the chat starts finds nothing.
    it("keeps chat-active when a fresh conversation's chat starts first", async () => {
      await sendChatTurn(browser, mock.engine, "Hello", "Hi there");
      Assert.ok(
        await hasChatActive(browser),
        "chat-active should be applied once the chat starts"
      );

      releaseLookup.resolve();
      await Promise.all(ChatStore.findConversationById.returnValues);
      await TestUtils.waitForTick();

      Assert.ok(
        await hasChatActive(browser),
        "chat-active should stay after the lookup returns"
      );
    });
  });
});

/**
 * @param {MozBrowser} browser - The tab's browser
 */
function waitForConversationId(browser) {
  return waitForAttribute(
    browser,
    "data-conversation-id",
    () => browser.hasAttribute("data-conversation-id"),
    "Wait for the conversation ID on the browser"
  );
}

/**
 * Goes back in the tab's history and waits for the Smart Window page to load.
 *
 * @param {MozBrowser} browser - The tab's browser
 */
async function goBackToSmartWindow(browser) {
  const loaded = BrowserTestUtils.browserLoaded(browser, {
    wantLoad: AIWINDOW_URL,
  });
  browser.documentGlobal.gBrowser.goBack();
  await loaded;
}

/**
 * @param {MozBrowser} browser - The tab's browser
 * @returns {Promise<boolean>} Whether its ai-window has the chat-active class
 */
function hasChatActive(browser) {
  return SpecialPowers.spawn(browser, [], () =>
    content.document
      .querySelector("ai-window")
      ?.classList.contains("chat-active")
  );
}
