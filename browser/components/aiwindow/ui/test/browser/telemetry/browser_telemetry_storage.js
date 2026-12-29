/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Storage metrics", () => {
  // Unlike events, these metrics hold one value, which an earlier test or
  // test-verify run may already have set.
  useTelemetry();

  describe("with a chat saved", () => {
    let conversation;
    let savedId = null;

    beforeEach(async () => {
      // ChatStore is a persistent singleton whose #lastRecordedSize guard
      // survives testResetFOG(). Prior tests can leave the DB file grown to a
      // size the next write reuses without changing, which would suppress the
      // chat_storage emit and hang this test. Start from a clean DB so the
      // write always changes size.
      await ChatStore.destroyDatabase();
      conversation = new ChatConversation({});
      const largePayload = "x".repeat(12000);
      conversation.addUserMessage(largePayload);
      conversation.addAssistantMessage("text", largePayload);
      await ChatStore.updateConversation(conversation);
      savedId = conversation.id;
    });

    afterEach(async () => {
      if (savedId) {
        await ChatStore.deleteConversationById(savedId);
        savedId = null;
      }
    });

    it("records the database size as chat_storage", async () => {
      const expectedSize = await ChatStore.getDatabaseSize();

      // Writes only queue a coalesced measurement, so flush it rather than
      // waiting out DB_SIZE_RECORD_DELAY_MS.
      await ChatStore.recordDatabaseSizeNow();

      Assert.equal(
        Glean.smartWindow.chatStorage.testGetValue(),
        expectedSize,
        "chat storage metric should be recorded"
      );
    });
  });

  describe("with memories saved", () => {
    beforeEach(async () => {
      await clearMemories();
    });

    afterEach(async () => {
      await clearMemories();
    });

    it("records memories_count for each source", async () => {
      await MemoryStore.addMemory({
        id: "memory-history",
        memory_summary: "User is vegan",
        sources: ["history"],
      });
      await MemoryStore.addMemory({
        id: "memory-conversation",
        memory_summary: "User has a cat",
        sources: ["conversation"],
      });
      await MemoryStore.addMemory({
        id: "memory-session",
        memory_summary: "User researches firefox privacy",
        sources: ["session"],
      });

      Assert.equal(
        Glean.smartWindow.memoriesCount.history.testGetValue(),
        1,
        "memories_count records one history memory"
      );
      Assert.equal(
        Glean.smartWindow.memoriesCount.conversation.testGetValue(),
        1,
        "memories_count records one conversation memory"
      );
      Assert.equal(
        Glean.smartWindow.memoriesCount.session.testGetValue(),
        1,
        "memories_count records one session memory"
      );
    });

    it("records memories_last_updated", async () => {
      await MemoryStore.addMemory({
        ...makeMemory("memory-updated", "User likes tea"),
        source: "history",
      });

      Assert.ok(
        Glean.smartWindow.memoriesLastUpdated.testGetValue() instanceof Date,
        "memories_last_updated records a datetime"
      );
    });
  });
});
