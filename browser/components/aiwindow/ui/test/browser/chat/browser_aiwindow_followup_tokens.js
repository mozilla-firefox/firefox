/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ChatMessage } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatMessage.sys.mjs"
);
const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);

describe("followup tokens", () => {
  describe("ChatMessage.addTokens with followup and other tokens", () => {
    let message;

    beforeEach(() => {
      message = newAssistantMessage();

      message.addTokens([
        { key: "followup", value: "What are the best cat breeds?" },
        { key: "search", value: "cat behavior" },
        { key: "followup", value: "How do I train my cat?" },
        { key: "existing_memory", value: "user has a pet cat" },
        { key: "followup", value: "What foods are safe for cats?" },
      ]);
    });

    it("adds the normalized followups to followUpSuggestions", () => {
      Assert.equal(
        message.followUpSuggestions.length,
        3,
        "Should have 3 followup questions in followUpSuggestions"
      );
      Assert.equal(
        message.followUpSuggestions[0],
        "What are the best cat breeds",
        "First followup question should match (trailing '?' stripped by normalization)"
      );
      Assert.equal(
        message.followUpSuggestions[1],
        "How do I train my cat",
        "Second followup question should match (trailing '?' stripped by normalization)"
      );
      Assert.equal(
        message.followUpSuggestions[2],
        "What foods are safe for cats",
        "Third followup question should match (trailing '?' stripped by normalization)"
      );
    });

    it("keeps every token in tokens by key", () => {
      Assert.equal(
        message.tokens.followup.length,
        3,
        "Should have 3 followup tokens in tokens object"
      );
      Assert.equal(
        message.tokens.search.length,
        1,
        "Should have 1 search token"
      );
      Assert.equal(
        message.tokens.existing_memory.length,
        1,
        "Should have 1 existing_memory token"
      );
      Assert.equal(
        message.tokens.search[0],
        "cat behavior",
        "Search token should match"
      );
      Assert.equal(
        message.tokens.existing_memory[0],
        "user has a pet cat",
        "Memory token should match"
      );
      Assert.equal(
        message.tokens.followup[0],
        "What are the best cat breeds",
        "First followup token should match in tokens array (normalized)"
      );
      Assert.equal(
        message.tokens.followup[1],
        "How do I train my cat",
        "Second followup token should match in tokens array (normalized)"
      );
      Assert.equal(
        message.tokens.followup[2],
        "What foods are safe for cats",
        "Third followup token should match in tokens array (normalized)"
      );
    });

    it("leaves the other tokens out of followUpSuggestions", () => {
      Assert.ok(
        !message.followUpSuggestions.includes("cat behavior"),
        "Search tokens should not be in followUpSuggestions"
      );
      Assert.ok(
        !message.followUpSuggestions.includes("user has a pet cat"),
        "Memory tokens should not be in followUpSuggestions"
      );
    });
  });

  describe("ChatMessage.addTokens normalizing followup values", () => {
    it("drops whitespace before a trailing period", () => {
      assertFollowUps(["What is this ."], ["What is this"]);
    });

    it("trims surrounding whitespace and a trailing question mark", () => {
      assertFollowUps(["  How are you?  "], ["How are you"]);
    });

    it("collapses doubled whitespace and strips repeated terminals", () => {
      assertFollowUps(["Tell me  more!!!"], ["Tell me more"]);
    });

    it("strips a trailing ellipsis character", () => {
      assertFollowUps(["Wait…"], ["Wait"]);
    });

    it("keeps an internal comma", () => {
      assertFollowUps(["Hello, world."], ["Hello, world"]);
    });

    it("drops an empty value", () => {
      assertFollowUps([""], []);
    });

    it("drops a whitespace-only value", () => {
      assertFollowUps(["   "], []);
    });

    it("drops a punctuation-only value", () => {
      assertFollowUps(["..."], []);
    });
  });

  describe("ChatMessage without followUpSuggestions", () => {
    let message;

    beforeEach(() => {
      message = new ChatMessage({
        ordinal: 0,
        role: MESSAGE_ROLE.ASSISTANT,
        content: { body: "Test message" },
        memoriesApplied: [],
        webSearchQueries: [],
      });
    });

    it("defaults followUpSuggestions to an empty array", () => {
      Assert.deepEqual(
        message.followUpSuggestions,
        [],
        "Should handle default empty array for followUpSuggestions in constructor"
      );
    });

    it("adds a followup token to the default array", () => {
      message.addTokens([{ key: "followup", value: "What should I do next?" }]);

      Assert.equal(
        message.followUpSuggestions.length,
        1,
        "Should have 1 followup question"
      );
      Assert.equal(
        message.followUpSuggestions[0],
        "What should I do next",
        "Followup question should match (trailing '?' stripped by normalization)"
      );
    });
  });

  describe("a saved conversation without followups", () => {
    let restoreSignIn;
    let win;
    let conversationId;

    beforeEach(async () => {
      restoreSignIn = skipSignIn();
      win = await openAIWindow();
    });

    afterEach(async () => {
      if (conversationId) {
        await ChatStore.deleteConversationById(conversationId);
        conversationId = null;
      }
      if (win) {
        await BrowserTestUtils.closeWindow(win);
        win = null;
      }
      restoreSignIn?.();
      restoreSignIn = null;
    });

    it("renders with no followup suggestions once reloaded", async () => {
      const browser = win.gBrowser.selectedBrowser;
      await BrowserTestUtils.waitForMutationCondition(
        browser,
        { attributes: true, attributeFilter: ["data-conversation-id"] },
        () => browser.hasAttribute("data-conversation-id")
      );
      conversationId = browser.getAttribute("data-conversation-id");
      Assert.ok(conversationId, "Should have a conversation ID");
      await saveConversationWithoutFollowUps(conversationId);

      await promiseNavigateAndLoad(browser, AIWINDOW_URL);

      const aichatBrowser = await getAichatBrowser(browser);
      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        await ContentTaskUtils.waitForCondition(
          () =>
            content.document
              .querySelector("ai-chat-content")
              ?.shadowRoot?.querySelectorAll("ai-chat-message").length >= 2,
          "Saved conversation messages should be rendered in ai-chat-content"
        );
        const chatContent = content.document.querySelector("ai-chat-content");
        const renderedMessages = [
          ...chatContent.shadowRoot.querySelectorAll("ai-chat-message"),
        ];
        Assert.greaterOrEqual(
          renderedMessages.length,
          2,
          "Should render at least 2 chat messages"
        );
        const renderedText = renderedMessages
          .map(msg => (msg.shadowRoot || msg).textContent || "")
          .join(" ");
        info(`Rendered message text: ${renderedText}`);

        Assert.ok(
          renderedText.includes("Hello, how are you?"),
          "User message text should be rendered from saved DB conversation"
        );
        Assert.ok(
          renderedText.includes("I'm doing well, thank you for asking!"),
          "Assistant message text should be rendered from saved DB conversation"
        );
        const chatContentJS = chatContent.wrappedJSObject || chatContent;
        Assert.ok(
          Array.isArray(chatContentJS.followUpSuggestions),
          "followUpSuggestions should be an array after loading saved conversation"
        );
        Assert.equal(
          chatContentJS.followUpSuggestions.length,
          0,
          "followUpSuggestions should be empty for saved conversation with none"
        );
      });
      Assert.equal(
        browser.getAttribute("data-conversation-id"),
        conversationId,
        "Reloaded AI Window should still be associated with the expected conversation ID"
      );
    });
  });
});

/**
 * @returns {ChatMessage} An assistant message with no tokens yet.
 */
function newAssistantMessage() {
  return new ChatMessage({
    ordinal: 0,
    role: MESSAGE_ROLE.ASSISTANT,
    content: { body: "Test message" },
    memoriesApplied: [],
    webSearchQueries: [],
    followUpSuggestions: [],
  });
}

/**
 * Adds followup tokens to a new assistant message and checks the values it
 * keeps, both as suggestions and as tokens.
 *
 * @param {string[]} values - The followup token values.
 * @param {string[]} expected - The normalized values that should be kept.
 */
function assertFollowUps(values, expected) {
  const message = newAssistantMessage();

  message.addTokens(values.map(value => ({ key: "followup", value })));

  Assert.deepEqual(
    message.followUpSuggestions,
    expected,
    "followUpSuggestions holds the normalized followups"
  );
  Assert.deepEqual(
    message.tokens.followup,
    expected,
    "tokens.followup holds the same normalized values as followUpSuggestions"
  );
}

/**
 * Saves a user message and an assistant reply without followUpSuggestions
 * under the given conversation id.
 *
 * @param {string} conversationId
 */
async function saveConversationWithoutFollowUps(conversationId) {
  const conversation = new ChatConversation({
    id: conversationId,
    title: "Test Conversation",
    pageUrl: new URL("https://example.com/"),
  });
  conversation.messages.push(
    new ChatMessage({
      ordinal: 0,
      role: MESSAGE_ROLE.USER,
      content: { body: "Hello, how are you?" },
      memoriesApplied: [],
      webSearchQueries: [],
      followUpSuggestions: [],
    }),
    new ChatMessage({
      ordinal: 1,
      role: MESSAGE_ROLE.ASSISTANT,
      content: { body: "I'm doing well, thank you for asking!" },
      memoriesApplied: [],
      webSearchQueries: [],
    })
  );

  await ChatStore.updateConversation(conversation);

  const savedConversation =
    await ChatStore.findConversationById(conversationId);
  Assert.ok(savedConversation, "Conversation should be saved to database");
  Assert.equal(
    savedConversation.messages.length,
    2,
    "Saved conversation should have 2 messages"
  );
}
