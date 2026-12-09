/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("ai-chat-content messages", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openChatContentTab();
    browser = tab.linkedBrowser;
  });

  afterEach(() => {
    BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
    tab = null;
  });

  describe("aiChatContentActor:message event", () => {
    it("reaches a listener with a user message's role, conversation and body", async () => {
      const detail = await dispatchAndReceiveMessageEvent(browser, {
        role: "user",
        convId: "conv123",
        ordinal: 0,
        content: { body: "Hello, AI!" },
      });

      Assert.ok(detail, "Message event should be received");
      Assert.equal(detail?.role, "user", "Should receive correct role");
      Assert.equal(detail?.convId, "conv123", "Should receive correct convId");
      Assert.equal(
        detail?.content.body,
        "Hello, AI!",
        "Should receive correct message body"
      );
    });

    it("reaches a listener with an assistant message's role, conversation, body and id", async () => {
      const detail = await dispatchAndReceiveMessageEvent(browser, {
        role: "assistant",
        convId: "conv123",
        ordinal: 1,
        id: "msg456",
        content: { body: "Hello! How can I help you?" },
        memoriesApplied: ["memory1", "memory2"],
        tokens: { search: ["token1", "token2"] },
      });

      Assert.ok(detail, "Assistant message event should be received");
      Assert.equal(detail?.role, "assistant", "Should receive correct role");
      Assert.equal(detail?.convId, "conv123", "Should receive correct convId");
      Assert.equal(
        detail?.content.body,
        "Hello! How can I help you?",
        "Should receive correct message body"
      );
      Assert.equal(detail?.id, "msg456", "Should receive correct message ID");
    });

    it("reaches a listener with a loading message's search state", async () => {
      const detail = await dispatchAndReceiveMessageEvent(browser, {
        role: "loading",
        isSearching: true,
        searchQuery: "test query",
      });

      Assert.ok(detail, "Loading message event should be received");
      Assert.equal(detail?.role, "loading", "Should receive correct role");
      Assert.equal(
        detail?.isSearching,
        true,
        "Should receive correct isSearching flag"
      );
      Assert.equal(
        detail?.searchQuery,
        "test query",
        "Should receive correct search query"
      );
    });

    it("reaches a listener with a clear-conversation message's role and conversation", async () => {
      const detail = await dispatchAndReceiveMessageEvent(browser, {
        role: "clear-conversation",
        convId: "conv456",
      });

      Assert.ok(detail, "Clear conversation event should be received");
      Assert.equal(
        detail?.role,
        "clear-conversation",
        "Should receive correct role"
      );
      Assert.equal(detail?.convId, "conv456", "Should receive correct convId");
    });
  });

  describe("sent through the AIChatContent actor", () => {
    let actor;

    beforeEach(() => {
      actor =
        browser.browsingContext.currentWindowGlobal.getActor("AIChatContent");
    });

    it("clear the loading indicator when the conversation changes", async () => {
      await actor.dispatchMessageToChatContent({
        role: "user",
        convId: "conv-a",
        ordinal: 0,
        content: { body: "Hello" },
      });
      actor.setGeneratingOnChatContent(true);
      await SpecialPowers.spawn(browser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        await ContentTaskUtils.waitForMutationCondition(
          chatContent.shadowRoot,
          { childList: true, subtree: true },
          () => chatContent.shadowRoot.querySelector("chat-assistant-loader")
        );
        Assert.ok(
          chatContent.shadowRoot.querySelector("chat-assistant-loader"),
          "loading indicator should be visible while waiting for a response"
        );
      });

      await actor.dispatchMessageToChatContent({
        role: "clear-conversation",
        content: { body: "" },
      });
      actor.setGeneratingOnChatContent(false);

      await SpecialPowers.spawn(browser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        await ContentTaskUtils.waitForCondition(
          () => !chatContent.shadowRoot?.querySelector("chat-assistant-loader"),
          "loading indicator should be cleared when conversation changes"
        );
      });
    });

    it("render website chips for a user message's context mentions", async () => {
      await actor.dispatchMessageToChatContent({
        role: "user",
        convId: "conv1",
        ordinal: 0,
        content: {
          body: "Summarize this page",
          contextMentions: [
            {
              url: "https://example.com",
              label: "Example",
              iconSrc: "chrome://global/skin/icons/defaultFavicon.svg",
            },
          ],
        },
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        let chipContainer;
        await ContentTaskUtils.waitForMutationCondition(
          chatContent.shadowRoot,
          { childList: true, subtree: true },
          () => {
            chipContainer = chatContent.shadowRoot.querySelector(
              "website-chip-container"
            );
            return chipContainer;
          }
        );
        Assert.ok(chipContainer, "website-chip-container should be rendered");
        let chip;
        await ContentTaskUtils.waitForMutationCondition(
          chipContainer.shadowRoot,
          { childList: true, subtree: true },
          () => {
            chip = chipContainer.shadowRoot?.querySelector("smartwindow-chip");
            return chip;
          }
        );

        Assert.ok(chip, "smartwindow-chip should be rendered");
        Assert.equal(
          chip.wrappedJSObject.label,
          "Example",
          "Chip should have correct label"
        );
        Assert.equal(
          chip.wrappedJSObject.href,
          "https://example.com",
          "Chip should have correct href"
        );
      });
    });

    it("render no website chips for a user message without context mentions", async () => {
      await actor.dispatchMessageToChatContent({
        role: "user",
        convId: "conv1",
        ordinal: 0,
        content: { body: "Hello" },
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        await ContentTaskUtils.waitForMutationCondition(
          chatContent.shadowRoot,
          { childList: true, subtree: true },
          () => chatContent.shadowRoot.querySelector("ai-chat-message")
        );

        Assert.ok(
          !chatContent.shadowRoot.querySelector("website-chip-container"),
          "website-chip-container should not be rendered without contextMentions"
        );
      });
    });

    describe("with a memories callout on an assistant message", () => {
      beforeEach(async () => {
        await actor.dispatchMessageToChatContent({
          role: "user",
          convId: "conv1",
          ordinal: 0,
          content: { body: "Hi" },
        });
        await actor.dispatchMessageToChatContent(
          assistantMessage("msg1", { showMemoriesCallout: true })
        );
      });

      it("keep the callout flag for a later dispatch of the same message", async () => {
        await actor.dispatchMessageToChatContent(assistantMessage("msg1"));

        await SpecialPowers.spawn(browser, [], async () => {
          const chatContent =
            content.document.querySelector("ai-chat-content").wrappedJSObject;
          Assert.ok(
            chatContent.conversationState[1].showCallout,
            "Callout flag survives a later dispatch of the same message"
          );
        });
      });

      it("don't carry the callout flag over to a different message", async () => {
        await actor.dispatchMessageToChatContent(assistantMessage("msg1"));
        await actor.dispatchMessageToChatContent(assistantMessage("msg2"));

        await SpecialPowers.spawn(browser, [], async () => {
          const chatContent =
            content.document.querySelector("ai-chat-content").wrappedJSObject;
          Assert.ok(
            !chatContent.conversationState[1].showCallout,
            "Callout flag does not carry over to a different message"
          );
        });
      });
    });
  });
});

describe("assistant response announcer", () => {
  let win;
  let restoreSignIn;
  let mockEngineManager;
  let browser;

  beforeEach(async () => {
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    // Opened after the about:aichatcontent tabs above, so it keeps the focus
    // typing in the Smartbar needs.
    win ??= await openSharedAIWindow();
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  afterEach(async () => {
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    restoreSignIn?.();
    restoreSignIn = null;
  });

  it("announces a completed reply", async () => {
    await typeInSmartbar(browser, "Hello");
    await submitSmartbar(browser);
    const aichatBrowser = await getAichatBrowser(browser);
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const announcer = await ContentTaskUtils.waitForCondition(
        () =>
          chatContent.shadowRoot?.querySelector(
            ".assistant-response-announcer"
          ),
        "assistant response announcer should exist"
      );
      Assert.equal(
        announcer.getAttribute("role"),
        "status",
        "announcer should expose status"
      );
      Assert.equal(
        announcer.getAttribute("aria-live"),
        "polite",
        "announcer should use polite live updates"
      );
      Assert.equal(
        announcer.getAttribute("aria-atomic"),
        "true",
        "announcer should announce its full contents"
      );
      // Record each announcement before the reply arrives: a live region is
      // read out when it changes, and a later update can clear it again.
      content.wrappedJSObject.announcements = Cu.cloneInto([], content);
      new content.MutationObserver(() =>
        content.wrappedJSObject.announcements.push(announcer.textContent.trim())
      ).observe(announcer, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });

    await mockEngineManager.respondTo({
      purpose: "chat",
      response: "**Final** answer\n\nSecond paragraph",
    });

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      await ContentTaskUtils.waitForCondition(
        () =>
          content.wrappedJSObject.announcements.includes(
            "Final answer Second paragraph"
          ),
        "completed assistant response should be announced"
      );
    });
  });
});

/**
 * Dispatches an aiChatContentActor:message event to the page's
 * ai-chat-content and returns the detail a listener on it received.
 *
 * @param {MozBrowser} browser - Browser showing about:aichatcontent
 * @param {object} message - The event's detail
 * @returns {Promise<?object>} The received detail, or null if none arrived
 */
async function dispatchAndReceiveMessageEvent(browser, message) {
  return SpecialPowers.spawn(browser, [message], detail => {
    const chatContent = content.document.querySelector("ai-chat-content");
    let receivedDetail = null;
    chatContent.addEventListener("aiChatContentActor:message", event => {
      receivedDetail = event.detail;
    });

    chatContent.dispatchEvent(
      new content.CustomEvent("aiChatContentActor:message", {
        detail: Cu.cloneInto(detail, content),
        bubbles: true,
      })
    );

    return receivedDetail && JSON.parse(JSON.stringify(receivedDetail));
  });
}

/**
 * Builds an assistant message of the "conv1" conversation that applied a
 * memory.
 *
 * @param {string} id
 * @param {object} [extra] - Properties to add to the message
 * @returns {object}
 */
function assistantMessage(id, extra = {}) {
  return {
    role: "assistant",
    convId: "conv1",
    ordinal: 1,
    id,
    content: { body: "Hello" },
    memoriesApplied: [{ id: "memory1", memory_summary: "A memory" }],
    ...extra,
  };
}
