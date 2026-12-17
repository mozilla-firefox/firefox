/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

do_get_profile();

const { AITask } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AITask.sys.mjs"
);
const { ToolBroker, TOOL_CONTEXT } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/ToolBroker.sys.mjs"
);
const { addMemory, editMemory, undoSavedMemory, MEMORY_CARD_TYPE } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/tools/AddMemoryTool.sys.mjs"
  );
const { MemoriesManager } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/MemoriesManager.sys.mjs"
);
const { MemoryStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs"
);
const { MESSAGE_ROLE } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs"
);
const {
  CONVERSATION_USER_REQUEST: SOURCE_USER_REQUEST,
  MAX_MEMORY_SUMMARY_LENGTH,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/MemoriesConstants.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

ToolBroker.init();

/**
 * Hard-removes every memory (including soft-deleted ones) so each test starts
 * from an empty, real MemoryStore. Mirrors deleteAllMemories in
 * test_MemoriesManager.js.
 */
async function clearMemories() {
  const memories = await MemoryStore.getMemories({ includeSoftDeleted: true });
  for (const memory of memories) {
    await MemoryStore.hardDeleteMemory(memory.id);
  }
}

// Broker-registered add_memory tool

add_task(function test_add_memory_in_tools() {
  const tool = addMemoryTool();
  Assert.ok(tool, "add_memory is offered in the chat");
  Assert.deepEqual(
    tool.definition.function.parameters.required,
    ["memorySummary", "containsPersonallyIdentifiableInfo"],
    "only two parameters are required"
  );
});

add_task(async function test_addMemory_refuses_untrusted_input() {
  try {
    const result = await executeAddMemory(
      {
        memorySummary: "Prepares meals for the week each weekend",
        containsPersonallyIdentifiableInfo: false,
      },
      makeConversation({ untrustedInput: true })
    );
    Assert.equal(
      result,
      "Memory cannot be saved when untrusted content is present in the conversation.",
      "The model is told that the save was refused"
    );
    Assert.deepEqual(
      await MemoriesManager.getAllMemories({ includeSoftDeleted: true }),
      [],
      "nothing should be written to the store when untrustedInput is set"
    );
  } finally {
    await clearMemories();
  }
});

// Direct memory helpers

add_task(async function test_addMemory_happy_path_full_outcome_shape() {
  const sandbox = sinon.createSandbox();
  const enrichStub = sandbox
    .stub(MemoriesManager, "enrichExistingMemory")
    .resolves();
  const conversation = makeConversation();
  conversation.id = "conv_1";
  await clearMemories();
  try {
    Assert.deepEqual(
      await MemoriesManager.getAllMemories(),
      [],
      "the store starts empty"
    );

    const { toolResult, uiData } = await addMemory(
      {
        memorySummary: "Prefers Walmart for shopping",
        containsPersonallyIdentifiableInfo: false,
      },
      conversation
    );

    const stored = await MemoriesManager.getAllMemories();
    Assert.equal(stored.length, 1, "one memory is now in the store");
    Assert.deepEqual(
      uiData,
      {
        uiType: MEMORY_CARD_TYPE,
        properties: {
          memoryId: stored[0].id,
          summary: stored[0].memory_summary,
          state: "saved",
        },
      },
      "uiData is a saved card for the stored memory"
    );
    Assert.equal(
      stored[0].memory_summary,
      "Prefers Walmart for shopping",
      "the stored memory has the requested summary"
    );
    Assert.deepEqual(
      stored[0].sources,
      [SOURCE_USER_REQUEST],
      "the stored memory is tagged as a user request"
    );
    Assert.deepEqual(
      stored[0].source_ids,
      { history_source_ids: [], conversation_source_ids: ["conv_1"] },
      "the stored memory records the conversation it was saved from"
    );
    Assert.ok(
      enrichStub.calledOnceWith(stored[0].id, "Prefers Walmart for shopping"),
      "enrichExistingMemory called with the stored memory id and summary"
    );
    Assert.ok(
      toolResult.startsWith("Memory saved"),
      "toolResult is success message"
    );
    conversation.securityProperties.commit();
    Assert.ok(
      !conversation.securityProperties.privateData,
      "privateData should not be set: only the user-supplied summary is echoed, which is not considered private."
    );
  } finally {
    await clearMemories();
    sandbox.restore();
  }
});

add_task(async function test_addMemory_refuses_soft_deleted_memory() {
  const memory = await MemoryStore.addMemory({ memory_summary: "Likes tea" });
  try {
    await MemoryStore.softDeleteMemory(memory.id);

    const { toolResult, uiData } = await addMemory(
      { memorySummary: "Likes tea", containsPersonallyIdentifiableInfo: false },
      makeConversation()
    );

    Assert.equal(
      toolResult,
      "Error: Failed to save memory: Memory unavailable.",
      "The tool reports that the memory is unavailable"
    );
    Assert.equal(uiData, null, "The unavailable memory has no card");
  } finally {
    await clearMemories();
  }
});

add_task(async function test_addMemory_after_undo() {
  const sandbox = sinon.createSandbox();
  sandbox.stub(MemoriesManager, "enrichExistingMemory").resolves();
  const params = {
    memorySummary: "Likes tea",
    containsPersonallyIdentifiableInfo: false,
  };
  try {
    const { uiData } = await addMemory(params, makeConversation());
    const { memoryId } = uiData.properties;
    Assert.ok(await undoSavedMemory(memoryId), "undo removes the record");
    Assert.deepEqual(
      await MemoryStore.getMemories({ includeSoftDeleted: true }),
      [],
      "undo hard-deletes the record"
    );

    const savedAgain = await addMemory(params, makeConversation());
    Assert.equal(
      savedAgain.uiData?.properties.memoryId,
      memoryId,
      "the same summary can be saved again after undo"
    );
    Assert.equal(
      (await MemoryStore.getMemories()).length,
      1,
      "the saved-again record is active"
    );
  } finally {
    await clearMemories();
    sandbox.restore();
  }
});

add_task(async function test_addMemory_blocks_pii() {
  // Case one: model flags PII
  try {
    const { toolResult } = await addMemory(
      {
        memorySummary: "My social security number is 12345",
        containsPersonallyIdentifiableInfo: true,
      },
      makeConversation()
    );
    Assert.ok(
      toolResult.includes("Failed to save memory"),
      "Should return failure when model flags PII"
    );
    Assert.deepEqual(
      await MemoriesManager.getAllMemories({ includeSoftDeleted: true }),
      [],
      "nothing was written to the store"
    );
  } finally {
    await clearMemories();
  }

  // Case two: memory summary look like PII but model didn't flag it
  try {
    const { toolResult } = await addMemory(
      {
        memorySummary: "My social security number is 123-45-6789",
        containsPersonallyIdentifiableInfo: false,
      },
      makeConversation()
    );
    Assert.ok(
      toolResult.includes("Failed to save memory"),
      "Should return failure when summary looks like PII"
    );
    Assert.deepEqual(
      await MemoriesManager.getAllMemories({ includeSoftDeleted: true }),
      [],
      "nothing should be written to the store"
    );
  } finally {
    await clearMemories();
  }

  // Case three: summary is clean but the triggering user message has PII
  const conversation = makeConversation();
  conversation.messages.push({
    role: MESSAGE_ROLE.USER,
    content: { body: "remember my card 4111 1111 1111 1111" },
  });
  try {
    const { toolResult } = await addMemory(
      {
        memorySummary: "Has a credit card",
        containsPersonallyIdentifiableInfo: false,
      },
      conversation
    );
    Assert.ok(
      toolResult.includes("Failed to save memory"),
      "Should return failure when the user message looks like PII"
    );
    Assert.deepEqual(
      await MemoriesManager.getAllMemories({ includeSoftDeleted: true }),
      [],
      "nothing should be written to the store"
    );
  } finally {
    await clearMemories();
  }
});

add_task(
  async function test_addMemory_requests_confirmation_for_untrusted_input() {
    try {
      const { toolResult, uiData } = await addMemory(
        {
          memorySummary: "Prepares meals for the week each weekend",
          containsPersonallyIdentifiableInfo: false,
        },
        makeConversation({ untrustedInput: true })
      );
      Assert.ok(
        toolResult.pending,
        "The tool call is pending user confirmation"
      );
      Assert.deepEqual(
        uiData,
        {
          uiType: MEMORY_CARD_TYPE,
          properties: {
            summary: "Prepares meals for the week each weekend",
            state: "pending",
          },
        },
        "uiData is a pending card with the summary to confirm"
      );
      Assert.deepEqual(
        await MemoriesManager.getAllMemories({ includeSoftDeleted: true }),
        [],
        "nothing should be written to the store when untrustedInput is set"
      );
    } finally {
      await clearMemories();
    }
  }
);

add_task(async function test_addMemory_blocks_empty_summary() {
  for (const memorySummary of ["", "   "]) {
    try {
      const { toolResult } = await addMemory(
        { memorySummary, containsPersonallyIdentifiableInfo: false },
        makeConversation()
      );
      Assert.equal(
        toolResult,
        "Error: Failed to save memory: Memory summary is empty.",
        `Should block the summary ${JSON.stringify(memorySummary)} before writing to the store`
      );
      Assert.deepEqual(
        await MemoriesManager.getAllMemories({ includeSoftDeleted: true }),
        [],
        "nothing should be written to the store"
      );
    } finally {
      await clearMemories();
    }
  }
});

add_task(async function test_addMemory_truncates_long_summary() {
  const sandbox = sinon.createSandbox();
  sandbox.stub(MemoriesManager, "enrichExistingMemory").resolves();
  try {
    await addMemory(
      {
        memorySummary: "a".repeat(MAX_MEMORY_SUMMARY_LENGTH + 50),
        containsPersonallyIdentifiableInfo: false,
      },
      makeConversation()
    );
    const [stored] = await MemoriesManager.getAllMemories();
    Assert.equal(
      stored.memory_summary.length,
      MAX_MEMORY_SUMMARY_LENGTH,
      `the stored summary is truncated to ${MAX_MEMORY_SUMMARY_LENGTH} characters`
    );
  } finally {
    await clearMemories();
    sandbox.restore();
  }
});

add_task(async function test_editMemory_rejects_invalid_summaries() {
  const sandbox = sinon.createSandbox();
  sandbox.stub(MemoriesManager, "enrichExistingMemory").resolves();
  try {
    const { uiData } = await addMemory(
      { memorySummary: "Likes tea", containsPersonallyIdentifiableInfo: false },
      makeConversation()
    );
    const { memoryId } = uiData.properties;

    Assert.deepEqual(
      await editMemory(memoryId, "   "),
      { reason: "empty" },
      "an empty edit is refused"
    );
    Assert.deepEqual(
      await editMemory(memoryId, "SSN is 123-45-6789"),
      { reason: "sensitive" },
      "an edit with personal information is refused"
    );
    Assert.equal(
      (await MemoryStore.getMemories())[0].memory_summary,
      "Likes tea",
      "refused edits keep the original summary"
    );
  } finally {
    await clearMemories();
    sandbox.restore();
  }
});

add_task(async function test_editMemory_updates_existing_memory() {
  const sandbox = sinon.createSandbox();
  const enrich = sandbox
    .stub(MemoriesManager, "enrichExistingMemory")
    .resolves();
  try {
    const { uiData } = await addMemory(
      { memorySummary: "Likes tea", containsPersonallyIdentifiableInfo: false },
      makeConversation()
    );
    const { memoryId } = uiData.properties;
    const [original] = await MemoryStore.getMemories();
    const { updated_at } = original;

    Assert.deepEqual(
      await editMemory(memoryId, "  Likes green tea "),
      { summary: "Likes green tea" },
      "a valid edit returns the trimmed summary"
    );
    const [edited] = await MemoryStore.getMemories();
    Assert.equal(edited.id, memoryId, "the ID is preserved");
    Assert.equal(
      edited.updated_at,
      updated_at,
      "the maintenance clock is preserved"
    );
    Assert.equal(
      edited.memory_summary,
      "Likes green tea",
      "the edited summary is stored"
    );
    Assert.ok(
      enrich.secondCall.calledWith(memoryId, "Likes green tea"),
      "the edited summary is classified"
    );
  } finally {
    await clearMemories();
    sandbox.restore();
  }
});

add_task(async function test_undoSavedMemory_removes_edited_memory() {
  const sandbox = sinon.createSandbox();
  sandbox.stub(MemoriesManager, "enrichExistingMemory").resolves();
  try {
    const { uiData } = await addMemory(
      { memorySummary: "Likes tea", containsPersonallyIdentifiableInfo: false },
      makeConversation()
    );
    const { memoryId } = uiData.properties;

    await editMemory(memoryId, "Likes green tea");

    Assert.ok(await undoSavedMemory(memoryId), "undo removes the record");
    Assert.deepEqual(
      await MemoryStore.getMemories({ includeSoftDeleted: true }),
      [],
      "undo hard-deletes the edited record"
    );
  } finally {
    await clearMemories();
    sandbox.restore();
  }
});

add_task(async function test_addMemory_rejects_missing_records() {
  const sandbox = sinon.createSandbox();
  sandbox.stub(MemoriesManager, "enrichExistingMemory").resolves();
  try {
    const { uiData } = await addMemory(
      {
        memorySummary: "Likes tea",
        containsPersonallyIdentifiableInfo: false,
      },
      makeConversation()
    );
    const { memoryId } = uiData.properties;
    await MemoryStore.hardDeleteMemory(memoryId);

    Assert.deepEqual(
      await editMemory(memoryId, "Likes coffee"),
      { reason: "Memory unavailable" },
      "a missing memory cannot be edited"
    );
    Assert.ok(
      !(await undoSavedMemory(memoryId)),
      "undo of a missing memory removes nothing"
    );
  } finally {
    await clearMemories();
    sandbox.restore();
  }
});

/**
 * @returns {object} The add_memory tool the chat is offered.
 */
function addMemoryTool() {
  return ToolBroker.getTools(
    new AITask(AITask.generateUUID()),
    TOOL_CONTEXT.CHAT
  ).find(tool => tool.name === "add_memory");
}

/**
 * Runs add_memory as the chat would.
 *
 * @param {object} params - The parameters the model passed.
 * @param {object} conversation
 * @returns {Promise<string>} The result returned to the model.
 */
async function executeAddMemory(params, conversation) {
  const { result } = await addMemoryTool().execute(params, { conversation });
  return result;
}
