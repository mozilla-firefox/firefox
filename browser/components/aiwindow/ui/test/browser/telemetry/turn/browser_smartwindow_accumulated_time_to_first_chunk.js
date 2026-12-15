/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Window accumulated time to first chunk", () => {
  const page = useSharedAIWindow({ engine: true });
  const metric = Glean.smartWindow.accumulatedTimeToFirstChunk;
  useTelemetry();
  const sandbox = useSandbox();

  beforeEach(async () => {
    await typeInSmartbar(page.browser, "Check open tabs");
  });

  it("sums the first-output waits across multiple tool rounds", async () => {
    const chatBrowser = await getAichatBrowser(page.browser);
    const modelChromeUtils =
      Cu.getGlobalForObject(ChatConversation).ChromeUtils;
    const firstRequestStartedAt = 100;
    const firstToolCallsArrivedAt = 120;
    const secondRequestStartedAt = 180;
    const secondToolCallArrivedAt = 200;
    const finalRequestStartedAt = 250;
    const firstTextArrivedAt = 280;
    let now = firstRequestStartedAt;
    sandbox.stub(modelChromeUtils, "now").callsFake(() => now);

    await submitSmartbar(page.browser);
    const firstRequest = await page.engine.captureRequest({ purpose: "chat" });
    const conversation = page.aiWindow.conversation;
    const toolResultTimes = new Map([
      ["first-round-second-tool", secondRequestStartedAt],
      ["second-round-second-tool", finalRequestStartedAt],
    ]);
    const onToolResult = (_event, { content }) => {
      const resultTime = toolResultTimes.get(content.tool_call_id);
      if (resultTime !== undefined && !content.body?.pending) {
        now = resultTime;
      }
    };
    conversation.on("chat-conversation:message-update", onToolResult);
    onTestFinished(() =>
      conversation.off("chat-conversation:message-update", onToolResult)
    );

    info("The model requests two tools in the first response");
    now = firstToolCallsArrivedAt;
    firstRequest.respond({
      text: "",
      usage: { completion_tokens: 3 },
      toolCalls: ["first-round-first-tool", "first-round-second-tool"].map(
        id => ({
          id,
          type: "function",
          function: { name: "get_open_tabs", arguments: "{}" },
        })
      ),
    });
    const secondRequest = await page.engine.captureRequest({ purpose: "chat" });

    info("The next response requests two more tools");
    now = secondToolCallArrivedAt;
    secondRequest.respond({
      text: "",
      usage: { completion_tokens: 5 },
      toolCalls: ["second-round-first-tool", "second-round-second-tool"].map(
        id => ({
          id,
          type: "function",
          function: { name: "get_open_tabs", arguments: "{}" },
        })
      ),
    });
    const finalRequest = await page.engine.captureRequest({ purpose: "chat" });

    Assert.equal(
      metric.testGetValue(),
      undefined,
      "An unfinished turn has no accumulated timing"
    );

    info("The final reply streams text before the request finishes");
    const idle = waitForSmartbarIdle(page.browser);
    const firstText = BrowserTestUtils.waitForContentEvent(
      chatBrowser,
      "aiChatContentActor:message",
      false,
      event => event.detail.content?.body === "I checked your open tabs.",
      true
    );
    const finish = Promise.withResolvers();
    const secondText = Promise.withResolvers();
    onTestFinished(() => secondText.resolve({ text: "" }));
    onTestFinished(() => finish.resolve({ text: "", finishReason: "stop" }));

    now = firstTextArrivedAt;
    finalRequest.respond([
      "I checked your open tabs.",
      secondText.promise,
      finish.promise,
    ]);
    await firstText;

    const fullText = BrowserTestUtils.waitForContentEvent(
      chatBrowser,
      "aiChatContentActor:message",
      false,
      event =>
        event.detail.content?.body === "I checked your open tabs. All done.",
      true
    );
    now = 340;
    secondText.resolve({ text: " All done." });
    await fullText;

    now = 900;
    finish.resolve({
      text: "",
      finishReason: "stop",
      usage: { completion_tokens: 7 },
    });
    await idle;

    const expectedDuration =
      firstToolCallsArrivedAt -
      firstRequestStartedAt +
      (secondToolCallArrivedAt - secondRequestStartedAt) +
      (firstTextArrivedAt - finalRequestStartedAt);
    const completedTurns = Glean.smartWindow.timeToTurnComplete.testGetValue();
    const samples = metric.testGetValue();
    if (completedTurns?.length !== 1 || samples?.length !== 1) {
      throw new Error("Expected one completion and one accumulated timing");
    }
    const { extra: completionExtras } = completedTurns[0];
    Assert.equal(
      completionExtras.model_request_count,
      "3",
      "Turn completion counts all three model requests"
    );
    Assert.equal(
      completionExtras.tool_call_count,
      "4",
      "Turn completion counts all four tool calls"
    );
    Assert.equal(
      completionExtras.output_tokens,
      "15",
      "Turn completion includes output tokens from all three requests"
    );
    Assert.deepEqual(
      samples[0].extra,
      {
        ...completionExtras,
        duration: String(expectedDuration),
      },
      "The sample records the first-output waits and shares the turn completion extras"
    );
  });

  it("records a single text response without timing metadata", async () => {
    await submitSmartbar(page.browser);
    const request = await page.engine.captureRequest({ purpose: "chat" });

    info("The model responds with text only");
    const idle = waitForSmartbarIdle(page.browser);
    request.respond([
      "I checked your open tabs.",
      { text: "", finishReason: "stop", usage: { completion_tokens: 0 } },
    ]);
    await idle;

    const samples = metric.testGetValue();
    Assert.deepEqual(
      samples?.map(({ extra }) => extra.model_request_count),
      ["1"],
      "The frontend records one model request"
    );
    Assert.equal(
      samples?.[0]?.extra.output_tokens,
      "0",
      "Accumulated timing preserves a reported zero token total"
    );
  });

  it("records separate timings and work counts for two messages in the same chat", async () => {
    const modelChromeUtils =
      Cu.getGlobalForObject(ChatConversation).ChromeUtils;
    const firstTurnStartedAt = 100;
    const firstTurnReplyAt = 120;
    const secondTurnStartedAt = 200;
    const secondTurnReplyAt = 250;
    let now = firstTurnStartedAt;
    sandbox.stub(modelChromeUtils, "now").callsFake(() => now);

    await submitSmartbar(page.browser);
    await page.engine.respondToWithToolCall({
      toolName: "get_open_tabs",
      toolParams: {},
    });
    const followUp = await page.engine.captureRequest({ purpose: "chat" });
    const firstIdle = waitForSmartbarIdle(page.browser);
    now = firstTurnReplyAt;
    followUp.respond("I checked your open tabs.");
    await firstIdle;

    info("Send a second message in the same chat");
    now = secondTurnStartedAt;
    await typeInSmartbar(page.browser, "Thanks, that's all");
    await submitSmartbar(page.browser);
    const secondRequest = await page.engine.captureRequest({ purpose: "chat" });
    const secondIdle = waitForSmartbarIdle(page.browser);
    now = secondTurnReplyAt;
    secondRequest.respond({
      text: "You're welcome.",
      usage: { completion_tokens: 2 },
    });
    await secondIdle;

    const samples = metric.testGetValue();
    if (samples?.length !== 2) {
      throw new Error("Expected one accumulated timing per user message");
    }
    const [{ extra: first }, { extra: second }] = samples;
    Assert.equal(second.chat_id, first.chat_id, "Both turns share a chat");
    Assert.notEqual(
      second.request_id,
      first.request_id,
      "Each turn has its own request"
    );
    Assert.deepEqual(
      samples.map(({ extra }) => ({
        turn: extra.turn_index,
        duration: extra.duration,
        requests: extra.model_request_count,
        tools: extra.tool_call_count,
        tokens: extra.output_tokens,
      })),
      [
        {
          turn: "0",
          duration: String(firstTurnReplyAt - firstTurnStartedAt),
          requests: "2",
          tools: "1",
          tokens: undefined,
        },
        {
          turn: "1",
          duration: String(secondTurnReplyAt - secondTurnStartedAt),
          requests: "1",
          tools: "0",
          tokens: "2",
        },
      ],
      "Each turn reports its own duration, work counts, and token usage"
    );
  });

  it("omits a turn when one model request produces no output", async () => {
    await submitSmartbar(page.browser);

    info("The model requests the open-tabs tool");
    await page.engine.respondToWithToolCall({
      toolName: "get_open_tabs",
      toolParams: {},
    });
    const followUp = await page.engine.captureRequest({ purpose: "chat" });

    info("The follow-up response ends without output");
    const idle = waitForSmartbarIdle(page.browser);
    followUp.respond([{ text: "", finishReason: "stop" }]);
    await idle;

    const completedTurns = Glean.smartWindow.timeToTurnComplete.testGetValue();
    Assert.equal(
      completedTurns?.length,
      1,
      "The turn completed even though the follow-up had no output"
    );
    Assert.equal(
      completedTurns?.[0]?.extra.model_request_count,
      "2",
      "Turn completion counts both requests, including the empty follow-up"
    );
    Assert.equal(
      metric.testGetValue(),
      undefined,
      "The tool request's timing cannot stand in for the whole turn"
    );
  });
});
