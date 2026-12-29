/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Applied memories telemetry", () => {
  describe("when an applied memory is removed", () => {
    const VEGAN = { id: "memory-1", memory_summary: "User is vegan" };
    const CAT = { id: "memory-2", memory_summary: "User has a cat" };

    beforeEach(async () => {
      await clearMemories();
    });

    afterEach(async () => {
      await clearMemories();
    });

    it("records the memories left in use on the message", async () => {
      await addMemories([VEGAN, CAT]);
      const { aiWindow } = await openTelemetryPage(win);
      const messageId = openChat(aiWindow, appliedMemoriesOpts([VEGAN, CAT]));
      const before = removedPanelEvents().length;

      await aiWindow.handleFooterAction({
        action: "remove-applied-memory",
        messageId,
        memory: VEGAN,
      });

      const events = removedPanelEvents().slice(before);
      Assert.equal(events.length, 1, "One memory removed panel event recorded");
      Assert.equal(
        events[0].extra.memories,
        "1",
        "memory removed panel event includes memories count"
      );
      Assert.equal(
        events[0].extra.in_use,
        "1",
        "in_use reflects remaining applied memories count for the message"
      );
    });

    it("records none in use once the last applied memory is removed", async () => {
      await addMemories([VEGAN]);
      const { aiWindow } = await openTelemetryPage(win);
      const messageId = openChat(aiWindow, appliedMemoriesOpts([VEGAN]));
      const before = removedPanelEvents().length;

      await aiWindow.handleFooterAction({
        action: "remove-applied-memory",
        messageId,
        memory: VEGAN,
      });

      const events = removedPanelEvents().slice(before);
      Assert.equal(events.length, 1, "One memory removed panel event recorded");
      Assert.equal(
        events[0].extra.in_use,
        "0",
        "in_use is 0 when the last applied memory for the message is removed"
      );
    });
  });

  describe("when a reply uses a memory", () => {
    const mock = useMockEngine();
    usePrefs([["browser.smartwindow.memories.hasSeenMemories", true]]);

    it("records the memory only when the reply renders", async () => {
      const { aiWindow, browser, chatId } = await openTelemetryPage(win);
      await getAichatBrowser(browser);
      const { id } = await MemoryStore.addMemory(
        makeMemory(memoryIdSuffix(), "User has a cat")
      );
      onTestFinished(() => MemoryStore.hardDeleteMemory(id, "other"));
      const applied = () => chatEvents(Glean.smartWindow.memoryApplied, chatId);
      const rendered = BrowserTestUtils.waitForEvent(
        aiWindow,
        AIWINDOW_EVENT.ASSISTANT_MESSAGE_RENDERED,
        true,
        ({ detail }) => {
          if (detail.conversationId !== chatId) {
            return false;
          }
          Assert.equal(
            applied().length,
            0,
            "No event before the render acknowledgment"
          );
          return true;
        }
      );
      const finished = promiseChatTurnFinished(aiWindow);

      await typeInSmartbar(browser, "What pet do I have?");
      await submitSmartbar(browser);
      await mock.engine.respondTo({
        purpose: "chat",
        response: ["A cat.", `§existing_memory: ${id}§`],
      });
      await Promise.all([rendered, finished]);

      Assert.equal(applied().length, 1, "One memory applied event recorded");
      Assert.equal(
        applied()[0].extra.message_seq,
        "2",
        "It identifies the reply"
      );
    });

    it("does not record a memory again when restoring a reply", async () => {
      const { aiWindow, browser } = await openTelemetryPage(win);
      await getAichatBrowser(browser);
      const conversation = new ChatConversation({});
      conversation.addUserMessage("What pet do I have?");
      conversation.addAssistantMessage(
        "text",
        "A cat.",
        appliedMemoriesOpts([makeMemory("cat", "User has a cat")])
      );
      const tab = win.gBrowser.selectedTab;
      const restored = BrowserTestUtils.waitForEvent(
        win,
        AIWINDOW_EVENT.CONVERSATION_RESTORED,
        false,
        ({ detail }) =>
          detail.mode === "fullpage" &&
          detail.tab === tab &&
          detail.conversationId === conversation.id
      );

      aiWindow.openConversation(conversation);
      await restored;

      Assert.equal(
        chatEvents(Glean.smartWindow.memoryApplied, conversation.id).length,
        0,
        "Restored memories do not count as newly applied"
      );
    });
  });

  it("records a memory_applied_click event when the panel opens", async () => {
    const { aiWindow } = await openTelemetryPage(win);
    openChat(aiWindow, new AssistantRoleOpts());

    aiWindow.handleFooterAction({
      action: "toggle-applied-memories",
      open: true,
    });

    const events = chatEvents(
      Glean.smartWindow.memoryAppliedClick,
      aiWindow.conversationId.toString()
    );
    Assert.equal(events.length, 1, "One memory applied click event recorded");
  });

  it("records a retry_no_memories event for a retry without memories", async () => {
    const { aiWindow } = await openTelemetryPage(win);
    openChat(aiWindow, new AssistantRoleOpts());

    aiWindow.handleFooterAction({
      action: "retry-without-memories",
      messageId: null,
    });

    const events = chatEvents(
      Glean.smartWindow.retryNoMemories,
      aiWindow.conversationId.toString()
    );
    Assert.equal(events.length, 1, "One retry without memories event recorded");
  });
});

/**
 * @param {object[]} memories - Each memory's id and summary.
 */
async function addMemories(memories) {
  for (const { id, memory_summary } of memories) {
    await MemoryStore.addMemory(makeMemory(id, memory_summary));
  }
}

/**
 * @param {object[]} memories
 * @returns {AssistantRoleOpts} Options for a reply that applied `memories`.
 */
function appliedMemoriesOpts(memories) {
  return new AssistantRoleOpts(null, null, null, true, null, memories, []);
}

/**
 * Opens a one-turn chat on the page.
 *
 * @param {Element} aiWindow
 * @param {AssistantRoleOpts} assistantOpts - Options for the assistant reply.
 * @returns {string} The assistant message's id.
 */
function openChat(aiWindow, assistantOpts) {
  const conversation = new ChatConversation({});
  conversation.addUserMessage("Hello");
  conversation.addAssistantMessage("text", "Hi", assistantOpts);
  aiWindow.openConversation(conversation);
  return conversation.messages.at(-1).id;
}

/**
 * memory_removed_panel has no chat_id, so tests compare against the events
 * recorded before their action. clearMemories records some too.
 *
 * @returns {object[]}
 */
function removedPanelEvents() {
  return Glean.smartWindow.memoryRemovedPanel.testGetValue() ?? [];
}
