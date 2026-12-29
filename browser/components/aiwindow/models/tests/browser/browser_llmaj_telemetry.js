/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { TelemetryScheduler } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/TelemetryManager.sys.mjs"
);
const {
  TelemetryEngine,
  TelemetryPromptEngine,
  Trigger,
  enqueueEventTelemetry,
  runLLMaJTelemetry,
  submitTelemetryResult,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/TelemetryUtils.sys.mjs"
);
const { TelemetryQueue } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/TelemetryQueue.sys.mjs"
);
const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);

// Mirrors the (non-exported) constant in TelemetryManager.sys.mjs.
const LAST_RUN_PREF = "browser.smartwindow.lastLLMTelemetryRunTime";
const REQUEST_GAP_PREF = "browser.smartwindow.llmTelemetry.requestGapMs";
const CONVERSATION_GAP_PREF =
  "browser.smartwindow.llmTelemetry.conversationGapMs";
const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * Builds a pending-telemetry record as returned by
 * ChatStore.getConversationsForTelemetry.
 *
 * @param {string} convId - Conversation id
 * @returns {object}
 */
function pendingRecord(convId) {
  return {
    convId,
    modelId: "model",
    telemetryJobs: { wasSuccessful: 0 },
    telemetryProbs: {},
    promptsCompleted: {},
    triggers: [],
  };
}

/**
 * Replaces any scheduler started by the window with one that runs right away.
 *
 * @param {Function} completed - Checks that this test's scheduler work ran.
 * @returns {{finished: Promise<number>, restore: Function}} The immediate run's
 *   completion and a function to restore the scheduler's cooldown.
 */
function startSchedulerNow(completed) {
  TelemetryScheduler.maybeInit().destroy();
  const originalLastRun = Services.prefs.getIntPref(LAST_RUN_PREF, 0);
  Services.prefs.setIntPref(LAST_RUN_PREF, 0);
  const scheduler = TelemetryScheduler.maybeInit();
  // A destroyed scheduler can still write the shared preference as it finishes.
  const finished = TestUtils.waitForCondition(
    () => completed() && Services.prefs.getIntPref(LAST_RUN_PREF, 0),
    "This scheduler run completed its work and recorded its last-run time",
    100,
    300
  );
  const restore = () => {
    scheduler.destroy();
    Services.prefs.setIntPref(
      LAST_RUN_PREF,
      originalLastRun || Math.floor(Date.now() / 1000)
    );
    TelemetryScheduler.maybeInit();
  };
  return { finished, restore };
}

/**
 * Stubs the scheduler's dependencies. By default every conversation loads,
 * builds one job and sends it; tests reconfigure the returned stubs as needed
 * before calling start(completed), which returns startSchedulerNow's
 * `finished` promise.
 *
 * @param {object} options
 * @param {string[]} options.convIds - Ids of the pending conversations
 * @param {number} [options.gapMs] - Value for the conversation gap pref
 * @returns {Promise<{stubs: object, start: Function, cleanup: Function}>}
 *   The stubs, a function that starts the scheduler, and a function that
 *   restores the scheduler, stubs and prefs.
 */
async function setupScheduler({ convIds, gapMs }) {
  const sb = sinon.createSandbox();
  const stubs = {
    getPending: sb
      .stub(ChatStore, "getConversationsForTelemetry")
      .resolves(convIds.map(pendingRecord)),
    findConversation: sb
      .stub(ChatStore, "findConversationById")
      .callsFake(async id => ({ id, currentTurnIndex: () => 0 })),
    markProcessed: sb.stub(ChatStore, "markLLMTelemetryProcessed").resolves(),
    addPromptsCompleted: sb
      .stub(ChatStore, "addLLMTelemetryPromptsCompleted")
      .resolves(),
    buildJobs: sb
      .stub(TelemetryEngine.prototype, "buildTelemetryJobs")
      .resolves([{}]),
    enqueue: sb.stub(TelemetryQueue.prototype, "enqueue").callsFake(jobs => ({
      unqueued: [],
      sent: Promise.resolve(jobs.length ? ["wasSuccessful"] : []),
    })),
  };
  if (gapMs !== undefined) {
    await SpecialPowers.pushPrefEnv({ set: [[CONVERSATION_GAP_PREF, gapMs]] });
  }

  let restoreScheduler = null;
  return {
    stubs,
    start(completed) {
      const { finished, restore } = startSchedulerNow(completed);
      restoreScheduler = restore;
      return finished;
    },
    async cleanup() {
      restoreScheduler?.();
      sb.restore();
      if (gapMs !== undefined) {
        await SpecialPowers.popPrefEnv();
      }
    },
  };
}

add_task(async function test_updateLLMTelemetryRecord_merges_triggers() {
  const convId = Services.uuid.generateUUID().toString();

  await ChatStore.updateLLMTelemetryRecord(convId, {}, {}, 0, 0, [
    "uniform_sample",
  ]);
  await ChatStore.updateLLMTelemetryRecord(convId, {}, {}, 0, 0, [
    "uniform_sample",
    "min_turns",
  ]);

  const row = await ChatStore.findLLMTelemetryByConversationId(convId);
  Assert.deepEqual(
    row.triggers.sort(),
    ["min_turns", "uniform_sample"],
    "Triggers are merged without duplicates"
  );
});

add_task(async function test_new_turn_clears_prompts_completed() {
  const convId = Services.uuid.generateUUID().toString();
  await ChatStore.updateLLMTelemetryRecord(convId, { first: 0, second: 0 });
  await ChatStore.addLLMTelemetryPromptsCompleted(convId, { first: 0 });
  await ChatStore.addLLMTelemetryPromptsCompleted(convId, { second: 0 });

  let row = await ChatStore.findLLMTelemetryByConversationId(convId);
  Assert.deepEqual(
    row.promptsCompleted,
    { first: 0, second: 0 },
    "Completed prompts are merged"
  );

  await ChatStore.markLLMTelemetryUnprocessed(convId);

  row = await ChatStore.findLLMTelemetryByConversationId(convId);
  Assert.equal(row.processed, 0, "The conversation is unprocessed");
  Assert.deepEqual(
    row.promptsCompleted,
    {},
    "Restarting the conversation clears the completed prompts"
  );
});

add_task(async function test_stale_writes_do_not_hide_a_new_turn() {
  const convId = Services.uuid.generateUUID().toString();
  await ChatStore.updateLLMTelemetryRecord(convId, { first: 0 });

  // A new turn arrives while the run for turn 0 is still in flight.
  await ChatStore.markLLMTelemetryUnprocessed(convId);
  await ChatStore.updateLLMTelemetryRecord(convId, { first: 1 });

  await ChatStore.addLLMTelemetryPromptsCompleted(convId, { first: 0 });
  await ChatStore.markLLMTelemetryProcessed(convId, { first: 0 }, 0);

  const row = await ChatStore.findLLMTelemetryByConversationId(convId);
  Assert.equal(
    row.processed,
    0,
    "A run that read an older turn can't mark the conversation processed"
  );
  Assert.deepEqual(row.telemetryPrompts, { first: 1 }, "The new turn is kept");
  Assert.less(
    row.promptsCompleted.first,
    row.telemetryPrompts.first,
    "The stale completion leaves the prompt pending for the new turn"
  );

  await ChatStore.markLLMTelemetryProcessed(convId, { first: 1 }, 1);
  Assert.equal(
    (await ChatStore.findLLMTelemetryByConversationId(convId)).processed,
    1,
    "A run that read the latest turn marks the conversation processed"
  );
});

add_task(async function test_runLLMaJTelemetry_queues_without_running() {
  Services.fog.testResetFOG();
  const sb = sinon.createSandbox();
  const conversation = {
    id: Services.uuid.generateUUID().toString(),
    currentTurnIndex: () => 2,
    _telemetryUniformProbability: 0.1,
  };

  sb.stub(TelemetryEngine.prototype, "getTriggers").resolves([
    new Trigger("uniform_sample", () => true, 0.1),
    new Trigger("min_turns", () => true, 0.5),
  ]);
  sb.stub(TelemetryEngine.prototype, "_fetchRecords").resolves([
    {
      version: "1.0",
      telemetry_name: "wasSuccessful",
      triggers: ["min_turns"],
      output_schema: {},
      prompt: "...",
    },
  ]);
  const buildSpy = sb.spy(TelemetryPromptEngine, "build");

  try {
    await runLLMaJTelemetry(conversation);

    const row = await ChatStore.findLLMTelemetryByConversationId(
      conversation.id
    );
    Assert.deepEqual(row.telemetryPrompts, { wasSuccessful: 2 });
    Assert.deepEqual(row.telemetryProbabilities, { wasSuccessful: 0.5 });
    Assert.equal(row.uniformSamplingProbability, 0.1);
    Assert.deepEqual(row.triggers.sort(), ["min_turns", "uniform_sample"]);
    Assert.equal(row.processed, 0, "Queued for the end-of-conversation run");
    Assert.ok(buildSpy.notCalled, "No mid-chat LLM engine is built");
    Assert.ok(
      !Glean.smartWindow.llmajBasedTelemetry.testGetValue()?.length,
      "No mid-chat records are submitted"
    );
  } finally {
    sb.restore();
  }
});

add_task(async function test_end_of_conversation_record_includes_triggers() {
  Services.fog.testResetFOG();
  const sb = sinon.createSandbox();
  const conv = {
    id: "c1",
    currentTurnIndex: () => 3,
    systemPromptVersion: "v1",
    _telemetryUniformProbability: 0.1,
    getMessagesInChatCompletionsFormat: () => [],
  };

  sb.stub(ChatStore, "getConversationsForTelemetry").resolves([
    {
      type: "chat",
      event: "endOfConversation",
      convId: "c1",
      modelId: "model",
      telemetryJobs: { wasSuccessful: 0 },
      telemetryProbs: { wasSuccessful: 0.5 },
      promptsCompleted: {},
      uniformSamplingProbability: 0.1,
      triggers: ["uniform_sample", "min_turns"],
    },
  ]);
  sb.stub(ChatStore, "findConversationById").resolves(conv);
  const markStub = sb.stub(ChatStore, "markLLMTelemetryProcessed").resolves();
  sb.stub(TelemetryEngine.prototype, "_fetchRecords").resolves([
    {
      telemetry_name: "wasSuccessful",
      version: "1.0",
      model: "judge",
      output_schema: { wasSuccessful: ["yes", "no"] },
      prompt: "...",
    },
  ]);
  sb.stub(TelemetryPromptEngine, "build").resolves({
    run: async () => ({ wasSuccessful: "yes" }),
  });
  await SpecialPowers.pushPrefEnv({ set: [[REQUEST_GAP_PREF, 0]] });

  const { finished, restore } = startSchedulerNow(() =>
    markStub.calledWith("c1")
  );
  try {
    // The run sets LAST_RUN_PREF in its finally, after marking the conversation
    // processed, so wait for that too or the run outlives this task's cleanup.
    await finished;

    const events = Glean.smartWindow.llmajBasedTelemetry.testGetValue();
    Assert.equal(events?.length, 1, "One end-of-conversation event recorded");
    const { extra } = events[0];
    Assert.equal(extra.record_type, "endOfConversation");
    Assert.equal(
      extra.triggers,
      JSON.stringify(["uniform_sample", "min_turns"]),
      "Stored trigger names are recorded"
    );
    Assert.equal(extra.uniform_sampled, "true");
    Assert.equal(extra.trigger_sampled, "true");
    Assert.equal(extra.chat_version, "v1");
    Assert.equal(extra.chat_id, "c1");
    Assert.equal(extra.turn_number, "3");
    Assert.equal(extra.model, "model");
    Assert.equal(extra.judge_model, "judge");
    Assert.equal(extra.uniform_sampling_probability, "100");
    Assert.equal(extra.trigger_sampling_probability, "500");
  } finally {
    restore();
    sb.restore();
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_judge_model_is_recorded() {
  Services.fog.testResetFOG();
  submitTelemetryResult([
    {
      result: { wasSuccessful: "yes" },
      gleanMetadata: {
        chat_id: "c1",
        turn_number: 0,
        model: "inference",
        judge_model: "judge",
        telemetry_name: "wasSuccessful",
        telemetry_version: "1.0",
      },
    },
  ]);

  const { extra } = Glean.smartWindow.llmajBasedTelemetry.testGetValue()[0];
  Assert.equal(extra.judge_model, "judge", "Judge model is recorded");
  Assert.equal(extra.model, "inference", "Inference model is recorded");
});

add_task(async function test_scheduler_keeps_conversation_when_jobs_not_sent() {
  const { stubs, start, cleanup } = await setupScheduler({
    convIds: ["c1", "c2"],
  });
  stubs.enqueue.callsFake(() => ({ unqueued: [], sent: Promise.resolve([]) }));

  const finished = start(() => stubs.enqueue.called);
  try {
    await finished;
    Assert.equal(
      stubs.enqueue.callCount,
      1,
      "The run stops at the first conversation whose jobs weren't sent"
    );
    Assert.ok(
      stubs.markProcessed.notCalled,
      "Unsent conversations stay queued for the next run"
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_scheduler_saves_prompts_sent_before_a_drop() {
  const { stubs, start, cleanup } = await setupScheduler({ convIds: [] });
  stubs.getPending.resolves([
    {
      ...pendingRecord("c1"),
      telemetryJobs: { first: 0, second: 0, third: 0 },
      promptsCompleted: { third: 0 },
    },
  ]);
  stubs.buildJobs.resolves([{}, {}]);
  stubs.enqueue.callsFake(() => ({
    unqueued: [],
    sent: Promise.resolve(["first"]),
  }));

  const finished = start(() => stubs.addPromptsCompleted.called);
  try {
    await finished;
    Assert.deepEqual(
      stubs.buildJobs.firstCall.args[1].telemetryNames,
      ["first", "second"],
      "Prompts that were already sent aren't built again"
    );
    Assert.ok(
      stubs.addPromptsCompleted.calledWith("c1", { first: 0 }),
      "The prompt that was sent is saved"
    );
    Assert.ok(
      stubs.markProcessed.notCalled,
      "The conversation stays unprocessed while a prompt is unsent"
    );
  } finally {
    await cleanup();
  }
});

add_task(
  async function test_scheduler_marks_unloadable_conversation_processed() {
    const { stubs, start, cleanup } = await setupScheduler({ convIds: [] });
    stubs.getPending.resolves(
      ["missing", "c2"].map(convId => ({
        ...pendingRecord(convId),
        turnIndex: 3,
      }))
    );
    stubs.findConversation.callsFake(async id =>
      id === "missing" ? null : { id, currentTurnIndex: () => 0 }
    );
    stubs.buildJobs.resolves([]);

    const finished = start(() => stubs.markProcessed.calledWith("c2"));
    try {
      await finished;
      Assert.ok(
        stubs.markProcessed.calledWith("missing", { wasSuccessful: 0 }, 3),
        "A conversation that fails to load is marked processed so it can't block the queue"
      );
      Assert.equal(
        stubs.buildJobs.callCount,
        1,
        "Only the loadable conversation is evaluated"
      );
      Assert.ok(
        stubs.markProcessed.calledWith("c2"),
        "The rest of the queue is still processed"
      );
    } finally {
      await cleanup();
    }
  }
);

add_task(async function test_scheduler_waits_between_conversations_it_sent() {
  const { stubs, start, cleanup } = await setupScheduler({
    convIds: ["c1", "c2"],
    gapMs: ONE_HOUR_MS,
  });

  const finished = start(() => stubs.markProcessed.calledWith("c1"));
  try {
    await TestUtils.waitForCondition(
      () => stubs.markProcessed.calledWith("c1"),
      "the first conversation was sent"
    );

    // Destroying the scheduler ends the wait, so the run finishes without
    // reaching the second conversation.
    TelemetryScheduler.maybeInit().destroy();
    await finished;

    Assert.equal(
      stubs.enqueue.callCount,
      1,
      "The second conversation isn't queued until the gap has passed"
    );
    Assert.ok(stubs.markProcessed.neverCalledWith("c2"), "c2 stays pending");
  } finally {
    await cleanup();
  }
});

add_task(async function test_scheduler_resumes_after_conversation_gap() {
  const GAP_MS = 300;
  const { stubs, start, cleanup } = await setupScheduler({
    convIds: ["c1", "c2"],
    gapMs: GAP_MS,
  });
  const enqueueTimes = [];
  stubs.enqueue.callsFake(() => {
    enqueueTimes.push(ChromeUtils.now());
    return { unqueued: [], sent: Promise.resolve(["wasSuccessful"]) };
  });

  const finished = start(() => stubs.markProcessed.calledWith("c2"));
  try {
    await finished;

    Assert.equal(enqueueTimes.length, 2, "Both conversations were queued");
    // Allow a little slack since timers can fire slightly early.
    Assert.greaterOrEqual(
      enqueueTimes[1] - enqueueTimes[0],
      GAP_MS - 20,
      "The second conversation waited for the gap"
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_scheduler_skips_gap_when_nothing_was_sent() {
  const { stubs, start, cleanup } = await setupScheduler({
    convIds: ["missing", "empty", "c3"],
    gapMs: ONE_HOUR_MS,
  });
  stubs.findConversation.callsFake(async id =>
    id === "missing" ? null : { id, currentTurnIndex: () => 0 }
  );
  stubs.buildJobs.callsFake(async conversation =>
    conversation.id === "empty" ? [] : [{}]
  );

  // The gap is an hour, so reaching c3 at all means the scheduler didn't wait.
  const finished = start(() => stubs.markProcessed.calledWith("c3"));
  try {
    await finished;

    Assert.ok(
      stubs.markProcessed.calledWith("missing"),
      "A conversation that can't be loaded is marked processed"
    );
    Assert.ok(
      stubs.markProcessed.calledWith("empty"),
      "A conversation with no jobs is marked processed"
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_enqueueEventTelemetry_queues_matching_prompts() {
  const sb = sinon.createSandbox();
  sb.stub(TelemetryEngine.prototype, "_fetchRecords").resolves([
    {
      telemetry_name: "wasSuccessful",
      version: "1.0",
      model: "judge",
      triggers: ["featureUsed"],
      output_schema: { wasSuccessful: ["yes", "no"] },
      prompt: "{chatConversation} {fields}",
    },
    {
      telemetry_name: "conversationCategory",
      version: "1.0",
      model: "judge",
      triggers: ["uniform_sample"],
      output_schema: { category: ["Travel"] },
      prompt: "{chatConversation} {fields}",
    },
  ]);
  const enqueueStub = sb
    .stub(TelemetryQueue.prototype, "enqueue")
    .returns({ unqueued: [], sent: Promise.resolve([]) });
  // Chat is the only adaptor so far, so the input is a conversation.
  const data = {
    id: "c1",
    currentTurnIndex: () => 3,
    systemPromptVersion: "v1",
    getMessagesInChatCompletionsFormat: () => [],
  };
  const options = {
    type: "chat",
    event: "featureUsed",
    model: "model",
    samplingProbabilities: { wasSuccessful: 0.5 },
    triggers: ["featureUsed"],
  };

  try {
    await enqueueEventTelemetry(data, options);

    const [jobs] = enqueueStub.firstCall.args;
    Assert.equal(jobs.length, 1, "Only the prompt listing the event is queued");
    const { gleanMetadata } = jobs[0];
    Assert.equal(gleanMetadata.telemetry_name, "wasSuccessful");
    Assert.equal(gleanMetadata.record_type, "featureUsed");
    Assert.equal(gleanMetadata.model, "model");
    Assert.equal(gleanMetadata.trigger_sampling_probability, 0.5);
    Assert.deepEqual(gleanMetadata.triggers, ["featureUsed"]);

    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.customEndpoint", "https://example.com/v1"]],
    });
    await enqueueEventTelemetry(data, options);
    Assert.equal(enqueueStub.callCount, 1, "A custom endpoint queues nothing");
    await SpecialPowers.popPrefEnv();
  } finally {
    sb.restore();
  }
});
