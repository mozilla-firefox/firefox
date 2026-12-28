/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SERVICE_TYPES, PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);

const TEST_MODEL = "test-model";

describe("Chat over HTTP", () => {
  it("streams the reply and measures the wait for its first output", async () => {
    const requests = [];
    await MockOpenAIServer.withServer(
      {
        streamChunks: ["Hello ", "from mock server."],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        onRequest(body) {
          requests.push(body);
        },
      },
      async () => {
        const conversation = new ChatConversation({
          title: "chat title",
          description: "chat desc",
          pageUrl: new URL("https://example.com"),
          pageMeta: {},
        });
        conversation.addUserMessage(
          "Please say hello",
          "https://example.com",
          0
        );
        conversation.addAssistantMessage("text", "");

        const engine = await openAIEngine.build({
          model: TEST_MODEL,
          serviceType: SERVICE_TYPES.AI,
          purpose: PURPOSES.CHAT,
          flowId: null,
          feature: MODEL_FEATURES.CHAT,
        });
        conversation.engine = engine;

        const turn = await Chat.fetchWithHistory({ conversation });

        if (!turn) {
          throw new Error("Expected the HTTP chat turn to complete");
        }

        Assert.equal(
          getLastAssistantResponse(conversation).content.body,
          "Hello from mock server.",
          "Assistant text streams end to end"
        );

        Assert.equal(requests.length, 1, "Single OpenAI request sent");
        Assert.equal(
          turn.modelRequestCount,
          1,
          "The single request is counted"
        );
        Assert.ok(
          Number.isFinite(turn.accumulatedTimeToFirstChunk) &&
            turn.accumulatedTimeToFirstChunk >= 0,
          "The chat turn measures the wait for the first output from the HTTP stream"
        );
        Assert.ok(requests[0].stream, "Request uses streaming");
        Assert.equal(requests[0].messages?.length, 1, "User message forwarded");
        Assert.equal(
          requests[0].messages?.[0]?.content,
          "Please say hello",
          "User content forwarded"
        );
        Assert.equal(
          requests[0].messages?.[0]?.role,
          "user",
          "User role preserved"
        );

        const toolMessages = conversation.messages.filter(
          message => message.role === MESSAGE_ROLE.TOOL
        );
        Assert.equal(
          toolMessages.length,
          0,
          "No tool calls for plain response"
        );

        Assert.ok(
          conversation.turnUsage,
          "Usage should be captured from stream"
        );
        Assert.equal(
          conversation.turnUsage.prompt_tokens,
          10,
          "prompt_tokens should be 10"
        );
        Assert.equal(
          conversation.turnUsage.completion_tokens,
          5,
          "completion_tokens should be 5"
        );
        Assert.equal(
          conversation.turnUsage.total_tokens,
          15,
          "total_tokens should be 15"
        );
      }
    );
  });

  // Inference parameters reach the model request: params configured on the
  // conversation (e.g. from the RS model config), response_format and
  // tool_choice, checked against the body the server received.
  it("forwards inference parameters to the model request", async () => {
    const requests = [];
    await MockOpenAIServer.withServer(
      {
        streamChunks: ["ok"],
        onRequest: body => requests.push(body),
      },
      async () => {
        const engine = await openAIEngine.build({
          model: TEST_MODEL,
          serviceType: SERVICE_TYPES.AI,
          purpose: PURPOSES.CHAT,
          flowId: null,
          feature: MODEL_FEATURES.CHAT,
        });

        const conversation = new Conversation({
          engine,
          parameters: { temperature: 0.42, top_p: 0.9 },
        });
        conversation.setSystemMessage("system");
        conversation.addUserMessage("hello");

        const responseFormat = {
          type: "json_schema",
          json_schema: {
            name: "Test",
            strict: false,
            schema: { type: "object" },
          },
        };

        const generator = conversation.runWithGenerator({
          streamOptions: { enabled: true },
          inferenceParams: {
            tool_choice: "auto",
            response_format: responseFormat,
          },
        });
        // eslint-disable-next-line no-unused-vars
        for await (const _chunk of generator) {
          // Drain the stream so the request completes.
        }

        Assert.equal(requests.length, 1, "One request reached the model");
        const body = requests[0];

        // (1) conversation.parameters reach the request.
        Assert.equal(
          body.temperature,
          0.42,
          "temperature from conversation.parameters reaches the request"
        );
        Assert.equal(
          body.top_p,
          0.9,
          "top_p from conversation.parameters reaches the request"
        );

        // (2) response_format reaches the request.
        Assert.deepEqual(
          body.response_format,
          responseFormat,
          "response_format reaches the request"
        );

        // (3) tool_choice reaches the request.
        Assert.equal(
          body.tool_choice,
          "auto",
          "tool_choice reaches the request"
        );
      }
    );
  });
});

function getLastAssistantResponse(conversation) {
  return conversation.messages
    .filter(m => m.role == MESSAGE_ROLE.ASSISTANT)
    .filter(m => m.content.type === "text")
    .at(-1);
}
