/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

const { ChatMessage, ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smart Window conversation state on the host browser", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    tab = win.gBrowser.selectedTab;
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
    let sb;
    let mockConversation;

    beforeEach(async () => {
      await waitForConversationId(browser);
      sb = sinon.createSandbox();
      mockConversation = createMockConversation();
      sb.stub(ChatStore, "findConversationById").resolves(mockConversation);
      browser.setAttribute("data-conversation-id", mockConversation.id);
    });

    afterEach(() => {
      sb?.restore();
      sb = null;
    });

    // After navigating away from the Smart Window and pressing back, the Smart
    // Window reloads and looks up the conversation using the ID preserved on the
    // host browser element.
    it("looks the conversation up by the preserved id after back navigation", async () => {
      win.dispatchEvent(
        new win.CustomEvent("ai-window:opened-conversation", {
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

      await TestUtils.waitForCondition(
        () => hasChatActive(browser),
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
    await BrowserTestUtils.waitForMutationCondition(
      browser,
      { attributes: true, attributeFilter: ["data-conversation-id"] },
      () => browser.getAttribute("data-conversation-id") !== staleId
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
    let sb;
    let releaseLookup;
    let restoreSignIn;
    let mockEngineManager;

    beforeEach(async () => {
      await waitForConversationId(browser);
      browser.removeAttribute("data-conversation-id");
      releaseLookup = Promise.withResolvers();
      sb = sinon.createSandbox();
      sb.stub(ChatStore, "findConversationById").callsFake(async () => {
        await releaseLookup.promise;
        return null;
      });
      restoreSignIn = skipSignIn();
      mockEngineManager = new MockEngineManager();
      await promiseNavigateAndLoad(browser, AIWINDOW_URL);
    });

    afterEach(async () => {
      releaseLookup?.resolve();
      sb?.restore();
      restoreSignIn?.();
      await mockEngineManager?.cleanupMocks();
      sb = releaseLookup = restoreSignIn = mockEngineManager = null;
    });

    // The store doesn't have a fresh conversation until its first message is
    // saved, so a lookup that returns after the chat starts finds nothing.
    it("keeps chat-active when a fresh conversation's chat starts first", async () => {
      await sendChatTurn(browser, mockEngineManager, "Hello", "Hi there");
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
 * @param {string} [id]
 * @returns {ChatConversation} A conversation with one user message and its
 *   reply.
 */
function createMockConversation(id = "test-conv-id") {
  const conversation = new ChatConversation({
    id,
    title: "Test Conversation",
    pageUrl: new URL("https://example.com/"),
  });

  conversation.messages = [
    new ChatMessage({
      ordinal: 0,
      role: MESSAGE_ROLE.USER,
      content: { text: "Hello" },
    }),
    new ChatMessage({
      ordinal: 1,
      role: MESSAGE_ROLE.ASSISTANT,
      content: { text: "Hi there" },
    }),
  ];

  return conversation;
}

/**
 * @param {MozBrowser} browser - The tab's browser
 */
function waitForConversationId(browser) {
  return BrowserTestUtils.waitForMutationCondition(
    browser,
    { attributes: true, attributeFilter: ["data-conversation-id"] },
    () => browser.hasAttribute("data-conversation-id")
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
