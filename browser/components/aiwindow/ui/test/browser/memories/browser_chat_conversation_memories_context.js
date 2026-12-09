/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MockMemoriesRetrieval } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const COFFEE_MEMORY = { id: "mem-1", memory_summary: "Likes coffee" };
const DOG_FOOD_MEMORY = { id: "mem-2", memory_summary: "Buys dog food online" };
const GAMES_MEMORY = { id: "mem-3", memory_summary: "Plays games online" };

// Shares a word with COFFEE_MEMORY's summary and none with the others, so
// retrieval returns the coffee memory alone.
const COFFEE_PROMPT = "I like coffee";

let gMemoriesRetrieval;

add_setup(async function install_mock_memories_retrieval() {
  gMemoriesRetrieval = new MockMemoriesRetrieval();

  registerCleanupFunction(async () => {
    await gMemoriesRetrieval.cleanupMocks();
  });
});

describe("ChatConversation.injectMemoriesContext", () => {
  describe("with a stored memory matching the prompt", () => {
    it("writes it to the user message's userContext", async () => {
      await gMemoriesRetrieval.seedMemories([COFFEE_MEMORY, DOG_FOOD_MEMORY]);
      const conversation = new ChatConversation({});
      const userMessage = conversation.addUserMessage("hi");

      await conversation.injectMemoriesContext(userMessage, COFFEE_PROMPT);

      Assert.ok(
        userMessage.content.userContext.memoriesContext.includes(
          COFFEE_MEMORY.memory_summary
        ),
        "injectMemoriesContext writes content onto userMessage.content.userContext.memoriesContext"
      );
      Assert.deepEqual(
        userMessage.content.relevantMemories,
        [COFFEE_MEMORY],
        "injectMemoriesContext records the retrieved memories on the user message"
      );
    });

    it("marks the conversation as holding private data", async () => {
      await gMemoriesRetrieval.seedMemories([COFFEE_MEMORY]);
      const conversation = new ChatConversation({});
      const userMessage = conversation.addUserMessage("hi");

      await conversation.injectMemoriesContext(userMessage, COFFEE_PROMPT);
      conversation.securityProperties.commit();

      Assert.ok(
        conversation.securityProperties.privateData,
        "privateData should be true after commit when memories were found"
      );
    });
  });

  describe("without stored memories", () => {
    let conversation;

    beforeEach(async () => {
      await gMemoriesRetrieval.clearMemories();
      conversation = new ChatConversation({});
    });

    it("leaves userContext.memoriesContext unset", async () => {
      const userMessage = conversation.addUserMessage("hi");

      await conversation.injectMemoriesContext(userMessage, "hello");

      Assert.ok(
        !userMessage.content.userContext?.memoriesContext,
        "Leaves userContext.memoriesContext unset when there is nothing to inject"
      );
    });

    it("does not mark the conversation as holding private data", async () => {
      const userMessage = conversation.addUserMessage("hi");

      await conversation.injectMemoriesContext(userMessage, "hello");
      conversation.securityProperties.commit();

      Assert.ok(
        !conversation.securityProperties.privateData,
        "privateData should remain false when no memories were found"
      );
    });

    // Relevant memories from prior messages are only pulled from those within
    // the sliding window.
    it("injects the previous user messages' memories within the window, newest first", async () => {
      addUserMessageWithRelevantMemories(conversation, "turn 1", [
        COFFEE_MEMORY,
      ]);
      conversation.addAssistantMessage("text", "reply 1");
      addUserMessageWithRelevantMemories(conversation, "turn 2", [
        DOG_FOOD_MEMORY,
      ]);
      conversation.addAssistantMessage("text", "reply 2");
      addUserMessageWithRelevantMemories(conversation, "turn 3", [
        GAMES_MEMORY,
      ]);
      conversation.addAssistantMessage("text", "reply 3");
      const lastMessage = conversation.addUserMessage("turn 4");

      await conversation.injectMemoriesContext(lastMessage, "turn 4");

      const memoriesContext = lastMessage.content.userContext.memoriesContext;
      Assert.ok(
        memoriesContext.includes(GAMES_MEMORY.memory_summary),
        "Injects the memories recorded for the preceding user message"
      );
      Assert.ok(
        memoriesContext.includes(DOG_FOOD_MEMORY.memory_summary),
        "Injects the memories recorded for the other user message in the window"
      );
      Assert.less(
        memoriesContext.indexOf(GAMES_MEMORY.memory_summary),
        memoriesContext.indexOf(DOG_FOOD_MEMORY.memory_summary),
        "Lists the previous user messages' memories newest message first"
      );
      Assert.ok(
        !memoriesContext.includes(COFFEE_MEMORY.memory_summary),
        "Drops the memories of user messages outside the window"
      );
    });

    // Conversations from before the relevantMemories key was added must still
    // work.
    describe("after a message without recorded memories", () => {
      beforeEach(() => {
        // Message before this patch will not have the relevantMemories key
        const legacyMessage = conversation.addUserMessage("turn 1");
        legacyMessage.content = null;
        conversation.addUserMessage("turn 2");
      });

      it("injects nothing for it", async () => {
        const lastMessage = conversation.addUserMessage("turn 3");

        await conversation.injectMemoriesContext(lastMessage, "turn 3");

        Assert.ok(
          !lastMessage.content.userContext?.memoriesContext,
          "Treats messages with no recorded memories as contributing none, leaving nothing to inject"
        );
      });

      it("still injects the memories of newer messages", async () => {
        conversation.addUserMessage("turn 3");
        addUserMessageWithRelevantMemories(conversation, "turn 4", [
          COFFEE_MEMORY,
        ]);
        const laterMessage = conversation.addUserMessage("turn 5");

        await conversation.injectMemoriesContext(laterMessage, "turn 5");

        Assert.ok(
          laterMessage.content.userContext.memoriesContext.includes(
            COFFEE_MEMORY.memory_summary
          ),
          "Collects memories from the messages that have them"
        );
      });
    });

    // The sliding window for prior messages respects an override argument.
    describe("with the window size overridden", () => {
      beforeEach(() => {
        addUserMessageWithRelevantMemories(conversation, "turn 1", [
          COFFEE_MEMORY,
        ]);
        addUserMessageWithRelevantMemories(conversation, "turn 2", [
          DOG_FOOD_MEMORY,
        ]);
      });

      it("reads only the preceding user message with a window of 2", async () => {
        const lastMessage = conversation.addUserMessage("turn 3");

        await conversation.injectMemoriesContext(
          lastMessage,
          "turn 3",
          undefined,
          2
        );

        const memoriesContext = lastMessage.content.userContext.memoriesContext;
        Assert.ok(
          memoriesContext.includes(DOG_FOOD_MEMORY.memory_summary),
          "A window of 2 reads the single preceding user message"
        );
        Assert.ok(
          !memoriesContext.includes(COFFEE_MEMORY.memory_summary),
          "A window of 2 reads no further back than that"
        );
      });

      it("reads no previous messages with a window of 1", async () => {
        const lastMessage = conversation.addUserMessage("turn 3");

        await conversation.injectMemoriesContext(
          lastMessage,
          "turn 3",
          undefined,
          1
        );

        Assert.ok(
          !lastMessage.content.userContext?.memoriesContext,
          "A window of 1 reads no previous messages rather than all of them"
        );
      });
    });
  });
});

/**
 * Records `relevantMemories` on a user message the way injectMemoriesContext
 * does, so later turns can carry them forward.
 *
 * @param {ChatConversation} conversation
 * @param {string} body
 * @param {Array<{id: string, memory_summary: string}>} relevantMemories
 * @returns {ChatMessage}
 */
function addUserMessageWithRelevantMemories(
  conversation,
  body,
  relevantMemories
) {
  const message = conversation.addUserMessage(body);
  message.content.relevantMemories = relevantMemories;
  return message;
}
