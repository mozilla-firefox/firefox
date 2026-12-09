/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { UserRoleOpts, AssistantRoleOpts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatMessage.sys.mjs"
);

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("retrying an assistant reply", () => {
  let sb;
  let fetchWithHistoryStub;
  let injectRealTimeContextStub;
  let aiWindow;

  beforeEach(async () => {
    sb = sinon.createSandbox();
    fetchWithHistoryStub = sb.stub(Chat, "fetchWithHistory");
    sb.stub(openAIEngine, "build").resolves({
      loadPrompt: () => Promise.resolve("Mock system prompt"),
    });
    injectRealTimeContextStub = sb
      .stub(ChatConversation.prototype, "injectRealTimeContext")
      .resolves();
    aiWindow = await openOnlyAIWindowTab(win);
  });

  afterEach(() => {
    sb?.restore();
    sb = null;
  });

  // Regression test for Bug 2023557: clicking retry on an assistant response
  // must re-send the original user prompt with its @mention context intact.
  it("re-sends the user prompt with its @mention context", async () => {
    const contextMentions = [
      {
        type: "tab",
        url: "https://example.com/mentioned",
        label: "Mentioned page",
      },
    ];
    const conversation = new ChatConversation({});
    conversation.addUserMessage(
      "Summarize this",
      null,
      new UserRoleOpts({ contextMentions })
    );
    conversation.addAssistantMessage(
      "text",
      "Initial response",
      new AssistantRoleOpts()
    );
    const assistantMessageId = conversation.messages.at(-1).id;
    aiWindow.openConversation(conversation);

    aiWindow.handleFooterAction({
      action: "retry",
      messageId: assistantMessageId,
    });

    const retryConversation =
      await waitForRetryConversation(fetchWithHistoryStub);
    const userMessage = retryConversation.messages.findLast(
      m => m.role === MESSAGE_ROLE.USER
    );
    Assert.deepEqual(
      userMessage?.content?.contextMentions,
      contextMentions,
      "Retried user message preserves contextMentions"
    );
    Assert.ok(
      injectRealTimeContextStub.calledOnce,
      "injectRealTimeContext should be called once during retry"
    );
    Assert.deepEqual(
      injectRealTimeContextStub.firstCall.args[1]?.contextMentions,
      contextMentions,
      "injectRealTimeContext receives the original contextMentions on retry"
    );
  });

  it("re-sends the user prompt without the tool results when retrying the reply after a tool call", async () => {
    const conversation = new ChatConversation({});
    conversation.addUserMessage("What tabs do I have open?");
    conversation.addAssistantMessage("text", "");
    conversation.addAssistantMessage("function", {
      tool_calls: [
        {
          id: "call_1",
          type: "function",
          function: { name: "get_open_tabs", arguments: "{}" },
        },
      ],
    });
    conversation.addToolCallMessage({
      tool_call_id: "call_1",
      name: "get_open_tabs",
      body: [],
    });
    const reply = conversation.addAssistantMessage(
      "text",
      "You have no open tabs."
    );
    aiWindow.openConversation(conversation);

    aiWindow.handleFooterAction({ action: "retry", messageId: reply.id });

    const retryConversation =
      await waitForRetryConversation(fetchWithHistoryStub);
    Assert.equal(
      retryConversation.messages.findLast(m => m.role === MESSAGE_ROLE.USER)
        ?.content?.body,
      "What tabs do I have open?",
      "Retry re-sends the turn's user prompt"
    );
    Assert.ok(
      !retryConversation.messages.some(m => m.role === MESSAGE_ROLE.TOOL),
      "Retry removes the tool call results of the retried turn"
    );
  });
});

/**
 * Waits for the retry's single chat request.
 *
 * @param {sinon.SinonStub} fetchWithHistoryStub
 * @returns {Promise<ChatConversation>} The conversation it was sent with
 */
async function waitForRetryConversation(fetchWithHistoryStub) {
  await TestUtils.waitForCondition(
    () => fetchWithHistoryStub.calledOnce,
    "fetchWithHistory should be called once for the retry"
  );
  return fetchWithHistoryStub.firstCall.args[0].conversation;
}
