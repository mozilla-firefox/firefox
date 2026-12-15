/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Window reply text gap telemetry", () => {
  const metric = Glean.smartWindow.largestReplyTextUpdateGap;
  const sandbox = useSandbox();
  const page = useSharedAIWindow({ engine: true });
  let chatBrowser;
  let pendingChunks;

  beforeEach(async () => {
    chatBrowser = null;
    pendingChunks = [];
    chatBrowser = await getAichatBrowser(page.browser);
    Services.fog.testResetFOG();

    await typeInSmartbar(page.browser, "Check open tabs");
    await submitSmartbar(page.browser);
  });

  afterEach(async () => {
    for (const chunk of pendingChunks ?? []) {
      chunk.resolve({ text: "" });
    }

    try {
      if (chatBrowser) {
        await setChatUpdateTime(chatBrowser, null);
      }
    } finally {
      chatBrowser = null;
      pendingChunks = [];
      Services.fog.testResetFOG();
    }
  });

  it("records the largest text gap when the turn completes", async () => {
    const [first, second, third, token] = await startReply(
      page.engine,
      pendingChunks,
      4
    );
    await deliverTimedReplyChunk(chatBrowser, first, "A", 100);
    await deliverTimedReplyChunk(chatBrowser, second, " reply", 180);
    await deliverTimedReplyChunk(chatBrowser, third, " in progress.", 200);
    const { replyTextGapQueriesSettled } =
      AIWindowTestUtils.observeReplyTextGapQueries(chatBrowser, sandbox);

    Assert.equal(
      metric.testGetValue(),
      undefined,
      "An open stream has no turn sample"
    );

    info("Finish the stream with a token that does not change reply text");
    await setChatUpdateTime(chatBrowser, 2000);
    token.resolve({
      text: "§followup: Which tabs are open?§",
      usage: { completion_tokens: 7 },
    });
    await replyTextGapQueriesSettled;

    const events = metric.testGetValue();
    Assert.deepEqual(
      events?.map(({ extra }) => extra.duration),
      ["80"],
      "The sample excludes internal tokens and the wait for completion"
    );
    Assert.equal(
      events?.[0]?.extra.output_tokens,
      "7",
      "The gap sample includes the turn's reported output token total"
    );
  });

  it("excludes a completed reply with one text update", async () => {
    const [chunk] = await startReply(page.engine, pendingChunks, 1);
    const { replyTextGapQueriesSettled } =
      AIWindowTestUtils.observeReplyTextGapQueries(chatBrowser, sandbox);

    await deliverTimedReplyChunk(chatBrowser, chunk, "A complete reply.", 100);
    await replyTextGapQueriesSettled;

    Assert.equal(
      Glean.smartWindow.timeToTurnComplete.testGetValue()?.length,
      1,
      "The turn completed"
    );
    Assert.equal(
      metric.testGetValue(),
      undefined,
      "A single visible text update yields no gap sample"
    );
  });

  it("excludes a reply stopped after two text updates", async () => {
    const [first, second, finalChunk] = await startReply(
      page.engine,
      pendingChunks,
      3
    );
    await deliverTimedReplyChunk(chatBrowser, first, "A", 100);
    await deliverTimedReplyChunk(chatBrowser, second, " reply", 180);
    const { replyTextGapQueriesSettled } =
      AIWindowTestUtils.observeReplyTextGapQueries(chatBrowser, sandbox);

    info("Stop generation after the second reply text update");
    await submitSmartbar(page.browser, { useButton: true });
    finalChunk.resolve({ text: "" });
    await replyTextGapQueriesSettled;

    Assert.equal(
      metric.testGetValue(),
      undefined,
      "A stopped turn is excluded"
    );
  });

  describe("when a tool call separates two reply streams", () => {
    let finalChunk;
    let gapQuerySpy;
    let replyTextGapQueriesSettled;

    beforeEach(async () => {
      const [first, second, tool] = await startReply(
        page.engine,
        pendingChunks,
        3
      );
      await deliverTimedReplyChunk(chatBrowser, first, "Checking ", 100);
      await deliverTimedReplyChunk(chatBrowser, second, "open tabs.", 150);
      ({ gapQuerySpy, replyTextGapQueriesSettled } =
        AIWindowTestUtils.observeReplyTextGapQueries(chatBrowser, sandbox));

      info("Complete the first stream with a tool call");
      tool.resolve({
        text: "",
        toolCalls: [
          {
            id: "stall-test-tool",
            type: "function",
            function: { name: "get_open_tabs", arguments: "{}" },
          },
        ],
      });

      const [firstChunkAfterTool, secondChunk] = await startReply(
        page.engine,
        pendingChunks,
        2
      );
      finalChunk = secondChunk;
      await deliverTimedReplyChunk(
        chatBrowser,
        firstChunkAfterTool,
        "Tabs ",
        2000
      );
    });

    it("preserves a larger gap from before the tool call", async () => {
      Assert.ok(
        gapQuerySpy.notCalled,
        "The first stream did not request a sample"
      );
      Assert.equal(
        metric.testGetValue(),
        undefined,
        "The first stream did not record a sample"
      );

      await deliverTimedReplyChunk(chatBrowser, finalChunk, "checked.", 2040);
      await replyTextGapQueriesSettled;

      const completedTurns =
        Glean.smartWindow.timeToTurnComplete.testGetValue();
      if (completedTurns?.length !== 1) {
        throw new Error(
          "Expected one turn completion event after the tool call"
        );
      }

      const { extra: turn } = completedTurns[0];
      Assert.deepEqual(
        metric.testGetValue()?.map(({ extra }) => extra),
        [
          {
            chat_id: turn.chat_id,
            request_id: turn.request_id,
            location: turn.location,
            model: turn.model,
            message_seq: turn.message_seq,
            turn_index: turn.turn_index,
            context_message_count: turn.context_message_count,
            context_length: turn.context_length,
            model_request_count: "2",
            tool_call_count: "1",
            duration: "50",
          },
        ],
        "The gap uses completed-turn extras and omits unreported token usage"
      );
    });

    it("records a larger gap from after the tool call", async () => {
      await deliverTimedReplyChunk(chatBrowser, finalChunk, "checked.", 2080);
      await replyTextGapQueriesSettled;

      Assert.deepEqual(
        metric.testGetValue()?.map(({ extra }) => extra.duration),
        ["80"],
        "The second stream's gap wins over the first stream's 50 ms gap"
      );
    });
  });
});

/**
 * Answers the next chat request with chunks released by the test.
 *
 * @param {MockEngineManager} engineManager - The model mock.
 * @param {PromiseWithResolvers<{text: string}>[]} pendingChunks - Gates to release on cleanup.
 * @param {number} count - The number of chunks in the response.
 * @returns {Promise<PromiseWithResolvers<{text: string}>[]>} The chunk gates.
 */
async function startReply(engineManager, pendingChunks, count) {
  const request = await engineManager.captureRequest({ purpose: "chat" });
  const chunks = Array.from({ length: count }, () => Promise.withResolvers());

  pendingChunks.push(...chunks);
  request.respond(chunks.map(chunk => chunk.promise));

  return chunks;
}

/**
 * Sets or restores the clock used for reply updates.
 *
 * @param {MozBrowser} browser - The chat content browser.
 * @param {number | null} time - A timestamp in milliseconds, or null to restore.
 * @returns {Promise<void>}
 */
async function setChatUpdateTime(browser, time) {
  await SpecialPowers.spawn(browser, [time], timestamp => {
    const { sinon: contentSinon } = ChromeUtils.importESModule(
      "resource://testing-common/Sinon.sys.mjs"
    );
    const clock = content.wrappedJSObject.performance;
    clock.now.restore?.();
    if (timestamp !== null) {
      contentSinon.stub(clock, "now").returns(timestamp);
    }
  });
}

/**
 * Delivers a model chunk at a controlled front-end timestamp.
 *
 * @param {MozBrowser} browser - The chat content browser.
 * @param {PromiseWithResolvers<{text: string}>} chunk - The chunk gate.
 * @param {string} text - The text the model sends.
 * @param {number} time - The update timestamp in milliseconds.
 * @returns {Promise<void>} Resolves when chat content receives the update.
 */
async function deliverTimedReplyChunk(browser, chunk, text, time) {
  const received = BrowserTestUtils.waitForContentEvent(
    browser,
    "aiChatContentActor:message",
    false,
    event =>
      ["first-in-stream", "subsequent-in-stream"].includes(
        event.detail?.replyTextUpdateKind
      ),
    true
  );

  await setChatUpdateTime(browser, time);
  chunk.resolve({ text });

  await received;
}
