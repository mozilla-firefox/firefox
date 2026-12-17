/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { addMemory, editMemory, undoSavedMemory, MEMORY_CARD_TYPE } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/tools/AddMemoryTool.sys.mjs"
  );
const { AITask } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AITask.sys.mjs"
);
const { ToolBroker, TOOL_CONTEXT } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/ToolBroker.sys.mjs"
);
const { CONVERSATION_USER_REQUEST, MAX_MEMORY_SUMMARY_LENGTH } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs"
  );

/**
 * Stubs the memory classification model call for each test, and empties the
 * memory store after each test.
 *
 * @returns {{stub: ?sinon.SinonStub}} The running test's
 *   `memoryClassifyMessage` stub, which resolves with no categories or intents.
 */
function useEmptyMemoryStoreAndClassifier() {
  const sandbox = useSandbox();
  const classify = { stub: null };
  beforeEach(() => {
    classify.stub = sandbox
      .stub(MemoriesManager, "memoryClassifyMessage")
      .resolves({ categories: [], intents: [] });
  });
  afterEach(async () => {
    const memories = await MemoryStore.getMemories({
      includeSoftDeleted: true,
    });
    for (const memory of memories) {
      await MemoryStore.hardDeleteMemory(memory.id);
    }
  });
  return classify;
}

/**
 * @param {object} [options]
 * @param {boolean} [options.untrusted=false] - Marks the conversation as
 *   holding untrusted input.
 * @returns {ChatConversation} A conversation whose user asks to save a memory.
 */
function newConversation({ untrusted = false } = {}) {
  const conversation = new ChatConversation({});
  conversation.addUserMessage("Remember this");
  if (untrusted) {
    conversation.securityProperties.setUntrustedInput();
    conversation.securityProperties.commit();
  }
  return conversation;
}

/**
 * Calls `addMemory` as the model would.
 *
 * @param {string} [memorySummary="Likes tea"]
 * @param {object} [options]
 * @param {boolean} [options.containsPersonallyIdentifiableInfo=false]
 * @param {ChatConversation} [options.conversation]
 * @returns {Promise<object>} The tool's result.
 */
function save(
  memorySummary = "Likes tea",
  {
    containsPersonallyIdentifiableInfo = false,
    conversation = newConversation(),
  } = {}
) {
  return addMemory(
    { memorySummary, containsPersonallyIdentifiableInfo },
    conversation
  );
}

/**
 * @param {string} message
 */
async function assertNothingStored(message) {
  Assert.deepEqual(
    await MemoryStore.getMemories({ includeSoftDeleted: true }),
    [],
    message
  );
}

/**
 * Sends `prompt` from the chat, answers it with an add_memory call for
 * `memorySummary`, and ends the turn once the tool result is sent back.
 *
 * @param {AIWindowTestPage} page
 * @param {string} prompt
 * @param {string} memorySummary
 * @returns {Promise<{conversation: ChatConversation, request: object, toolResult: string}>}
 *   The chat's conversation, the request that offered add_memory, and the
 *   result sent back to the model
 */
async function requestAddMemory(page, prompt, memorySummary) {
  await typeInSmartbar(page.browser, prompt);
  await submitSmartbar(page.browser);
  const conversation = getChatConversation(page.browser);
  const { request, respond } = await page.engine.captureRequest({
    purpose: "chat",
  });

  respond({
    text: "",
    tokens: null,
    isPrompt: false,
    toolCalls: [
      {
        id: "call_add_memory",
        function: {
          name: "add_memory",
          arguments: JSON.stringify({
            memorySummary,
            containsPersonallyIdentifiableInfo: false,
          }),
        },
      },
    ],
  });
  const followUp = await page.engine.captureRequest({ purpose: "chat" });
  followUp.respond("Done.");
  await waitForAssistantReply(page.browser);

  const toolMessage = conversation.messages.find(
    m => m.role === MESSAGE_ROLE.TOOL && m.content.name === "add_memory"
  );
  return { conversation, request, toolResult: toolMessage?.content.body };
}

const classify = useEmptyMemoryStoreAndClassifier();

describe("addMemory", () => {
  it("refuses a summary the model flags as personal information", async () => {
    const { toolResult, uiData } = await save(
      "My social security number is 12345",
      { containsPersonallyIdentifiableInfo: true }
    );

    Assert.equal(
      toolResult,
      "Error: Failed to save memory: Memory contains personally identifiable information.",
      "The tool reports that the summary has personal information"
    );
    Assert.equal(uiData, null, "No card is shown");
    await assertNothingStored("Nothing is stored");
  });

  it("refuses a summary that looks like personal information", async () => {
    const { toolResult } = await save(
      "My social security number is 123-45-6789"
    );

    Assert.equal(
      toolResult,
      "Error: Failed to save memory: Memory contains personally identifiable information.",
      "The tool reports that the summary has personal information"
    );
    await assertNothingStored("Nothing is stored");
  });

  for (const memorySummary of ["", "   "]) {
    it(`refuses the empty summary ${JSON.stringify(memorySummary)}`, async () => {
      const { toolResult } = await save(memorySummary);

      Assert.equal(
        toolResult,
        "Error: Failed to save memory: Memory summary is empty.",
        "The tool reports that the summary is empty"
      );
      await assertNothingStored("Nothing is stored");
    });
  }

  it("truncates a long summary", async () => {
    await save("a".repeat(MAX_MEMORY_SUMMARY_LENGTH + 50));

    const [memory] = await MemoryStore.getMemories();
    Assert.equal(
      memory?.memory_summary.length,
      MAX_MEMORY_SUMMARY_LENGTH,
      `The stored summary is truncated to ${MAX_MEMORY_SUMMARY_LENGTH} characters`
    );
  });

  it("asks for confirmation instead of saving when the conversation has untrusted input", async () => {
    const { toolResult, uiData } = await save(
      "Prepares meals for the week each weekend",
      { conversation: newConversation({ untrusted: true }) }
    );

    Assert.ok(toolResult.pending, "The save waits for the user to confirm");
    Assert.deepEqual(
      uiData,
      {
        uiType: MEMORY_CARD_TYPE,
        properties: {
          summary: "Prepares meals for the week each weekend",
          state: "pending",
        },
      },
      "A pending card shows the summary to confirm"
    );
    await assertNothingStored("Nothing is stored before the user confirms");
  });

  it("is refused by the broker-registered tool when the conversation has untrusted input", async () => {
    const tool = ToolBroker.getTools(
      new AITask(AITask.generateUUID()),
      TOOL_CONTEXT.CHAT
    ).find(t => t.name === "add_memory");

    const { result } = await tool.execute(
      {
        memorySummary: "Prepares meals for the week each weekend",
        containsPersonallyIdentifiableInfo: false,
      },
      { conversation: newConversation({ untrusted: true }) }
    );

    Assert.equal(
      result,
      "Memory cannot be saved when untrusted content is present in the conversation.",
      "The model is told that the save was refused"
    );
    await assertNothingStored("Nothing is stored");
  });

  it("shows a saved card for the stored memory", async () => {
    const { uiData } = await save();

    const [memory] = await MemoryStore.getMemories();
    Assert.deepEqual(
      uiData,
      {
        uiType: MEMORY_CARD_TYPE,
        properties: {
          memoryId: memory?.id,
          summary: "Likes tea",
          state: "saved",
        },
      },
      "The card shows the stored memory"
    );
  });

  it("refuses to save a soft-deleted memory", async () => {
    const memory = await MemoryStore.addMemory({ memory_summary: "Likes tea" });
    await MemoryStore.softDeleteMemory(memory.id);

    const { toolResult, uiData } = await save();

    Assert.equal(
      toolResult,
      "Error: Failed to save memory: Memory unavailable.",
      "The tool reports that the memory is unavailable"
    );
    Assert.equal(uiData, null, "The unavailable memory has no card");
  });

  it("saves the same summary again after undo", async () => {
    const memoryId = await save().then(r => r.uiData.properties.memoryId);
    Assert.ok(await undoSavedMemory(memoryId), "Undo removes the memory");
    await assertNothingStored("Undo leaves no record behind");

    const savedAgain = await save();

    Assert.equal(
      savedAgain.uiData?.properties.memoryId,
      memoryId,
      "The same summary is saved again"
    );
    Assert.equal(
      (await MemoryStore.getMemories()).length,
      1,
      "The saved memory is active"
    );
  });
});

describe("editMemory and undoSavedMemory", () => {
  let memoryId;

  beforeEach(async () => {
    memoryId = await save().then(r => r.uiData.properties.memoryId);
  });

  it("refuses an empty summary", async () => {
    const result = await editMemory(memoryId, "   ");

    Assert.deepEqual(result, { reason: "empty" }, "The edit is refused");
    Assert.equal(
      (await MemoryStore.getMemories())[0]?.memory_summary,
      "Likes tea",
      "The stored summary is unchanged"
    );
  });

  it("refuses a summary that looks like personal information", async () => {
    const result = await editMemory(memoryId, "SSN is 123-45-6789");

    Assert.deepEqual(result, { reason: "sensitive" }, "The edit is refused");
    Assert.equal(
      (await MemoryStore.getMemories())[0]?.memory_summary,
      "Likes tea",
      "The stored summary is unchanged"
    );
  });

  it("replaces the summary of the same memory", async () => {
    const [original] = await MemoryStore.getMemories();

    const result = await editMemory(memoryId, "  Likes green tea ");

    Assert.deepEqual(
      result,
      { summary: "Likes green tea" },
      "The edit returns the trimmed summary"
    );
    const [edited] = await MemoryStore.getMemories();
    Assert.equal(edited?.id, memoryId, "The memory keeps its ID");
    Assert.equal(
      edited?.memory_summary,
      "Likes green tea",
      "The stored summary is replaced"
    );
    Assert.equal(
      edited?.updated_at,
      original.updated_at,
      "The edit does not reset the maintenance clock"
    );
    Assert.ok(
      classify.stub.calledWith("Likes green tea"),
      "The edited summary is classified"
    );
  });

  it("removes an edited memory on undo", async () => {
    await editMemory(memoryId, "Likes green tea");

    const removed = await undoSavedMemory(memoryId);

    Assert.ok(removed, "Undo reports that the memory was removed");
    await assertNothingStored("Undo leaves no record behind");
  });

  it("refuses to edit or undo a memory that no longer exists", async () => {
    await MemoryStore.hardDeleteMemory(memoryId);

    const edited = await editMemory(memoryId, "Likes coffee");
    const undone = await undoSavedMemory(memoryId);

    Assert.deepEqual(
      edited,
      { reason: "Memory unavailable" },
      "The edit reports that the memory is unavailable"
    );
    Assert.ok(!undone, "Undo reports that nothing was removed");
    await assertNothingStored("The edit does not recreate the memory");
  });
});

describe("add_memory in a full-page chat", () => {
  const page = useSharedAIWindow({ engine: true });

  it("saves the requested memory and returns a saved result", async () => {
    const { conversation, request, toolResult } = await requestAddMemory(
      page,
      "Remember that I shop at Walmart",
      "Shops at Walmart"
    );

    Assert.deepEqual(
      request.tools.find(tool => tool.function.name === "add_memory")?.function
        .parameters.required,
      ["memorySummary", "containsPersonallyIdentifiableInfo"],
      "Chat request lists add_memory with its required parameters"
    );
    Assert.equal(
      toolResult,
      'Memory saved: "Shops at Walmart"',
      "Tool returned a saved result"
    );
    const memories = await MemoryStore.getMemories();
    Assert.equal(memories.length, 1, "One memory is stored");
    Assert.equal(
      memories[0].memory_summary,
      "Shops at Walmart",
      "The stored memory has the requested summary"
    );
    Assert.deepEqual(
      memories[0].sources,
      [CONVERSATION_USER_REQUEST],
      "The stored memory is marked as a user request"
    );
    Assert.deepEqual(
      memories[0].source_ids,
      { history_source_ids: [], conversation_source_ids: [conversation.id] },
      "The stored memory records the conversation it was saved from"
    );
    Assert.ok(
      classify.stub.calledOnceWith("Shops at Walmart"),
      "The saved summary is classified"
    );
    Assert.ok(
      !conversation.securityProperties.privateData,
      "Echoing the user's own summary does not mark the conversation private"
    );
  });

  it("refuses to save when the user's message looks like personal information", async () => {
    const { toolResult } = await requestAddMemory(
      page,
      "Remember my card 4111 1111 1111 1111",
      "Has a credit card"
    );

    Assert.equal(
      toolResult,
      "Error: Failed to save memory: Memory contains personally identifiable information.",
      "Tool returned a personal information error"
    );
    await assertNothingStored("Nothing is stored");
  });
});
