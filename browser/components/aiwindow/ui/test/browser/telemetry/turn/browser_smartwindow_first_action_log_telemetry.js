/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MockSearchManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const { SEARCH_QUERY_ENDPOINT_PREF, SEARCH_QUERY_APIKEY_PREF } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs"
  );
const { SEARCH_THE_WEB_FAST_PREF } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs"
);

describe("First action log telemetry", () => {
  let searchManager = null;
  let chatWindow = null;

  usePrefs([
    [SEARCH_QUERY_ENDPOINT_PREF, "https://search.example.test/v1/search"],
    [SEARCH_QUERY_APIKEY_PREF, "mock-search-api-key"],
    [SEARCH_THE_WEB_FAST_PREF, true],
  ]);
  const sandbox = useSandbox();
  const mock = useMockEngine();

  beforeEach(() => {
    searchManager = new MockSearchManager();
  });

  afterEach(async () => {
    if (chatWindow) {
      await BrowserTestUtils.closeWindow(chatWindow);
      chatWindow = null;
    }
    searchManager?.rejectAllRequests();
    searchManager?.cleanupMocks();
    searchManager = null;
    Services.fog.testResetFOG();
  });

  it("records pending and completed tool entries once per turn in the full page", async () => {
    chatWindow = await openAIWindow();

    await assertFirstActionLogTelemetry({
      location: "home",
      browser: chatWindow.gBrowser.selectedBrowser,
      engineManager: mock.engine,
      searchManager,
      sandbox,
    });
  });

  it("records pending and completed tool entries once per turn in the sidebar", async () => {
    const { win, sidebarBrowser } = await openAIWindowWithSidebar();
    chatWindow = win;

    await assertFirstActionLogTelemetry({
      location: "sidebar",
      browser: sidebarBrowser,
      engineManager: mock.engine,
      searchManager,
      sandbox,
    });
  });
});

/**
 * Submits a text-only turn and then a turn per tool, checking that only the
 * pending or completed tool entry of each turn records action-log latency,
 * independently of response text, and that old turns never record again.
 *
 * @param {object} options
 * @param {string} options.location The chat request location.
 * @param {MozBrowser} options.browser The browser holding the ai-window.
 * @param {MockEngineManager} options.engineManager
 * @param {MockSearchManager} options.searchManager
 * @param {object} options.sandbox Sinon sandbox restored after the test.
 * @returns {Promise<void>}
 */
async function assertFirstActionLogTelemetry({
  location,
  browser,
  engineManager,
  searchManager,
  sandbox,
}) {
  const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  await getAichatBrowser(browser);
  const waitForFirstCharacter = observeTelemetryHandler(
    sandbox,
    aiWindow,
    "onFirstCharacterDisplayed"
  );
  const waitForActionLog = observeTelemetryHandler(
    sandbox,
    aiWindow,
    "onFirstActionLogDisplayed"
  );
  Services.fog.testResetFOG();

  info(`${location}: Submit a turn without any action log`);
  await typeInSmartbar(browser, "hello");
  await submitSmartbar(browser);
  const hello = await engineManager.captureRequest({ purpose: "chat" });
  const helloReply = aiWindow.conversation.messages.at(-1);
  const helloRendered = waitForFirstCharacter(
    ({ conversationId, messageId }) =>
      conversationId === aiWindow.conversationId && messageId === helloReply.id
  );
  const helloFinished = promiseTelemetryTurnFinished(browser);
  hello.respond("Hello.");
  await Promise.all([helloFinished, helloRendered]);
  Assert.equal(
    Glean.smartWindow.modelResponse.testGetValue()?.length,
    1,
    "The text-only response completes"
  );
  Assert.equal(
    Glean.smartWindow.timeToFirstCharacter.testGetValue()?.length,
    1,
    "The text-only response records its first rendered character before the next turn"
  );
  Assert.equal(
    Glean.smartWindow.timeToFirstActionLog.testGetValue(),
    undefined,
    "A text-only response does not record action-log latency"
  );

  for (const [index, tool] of ["search_the_web", "get_open_tabs"].entries()) {
    info(`${location}: Submit a turn using ${tool}`);
    await typeInSmartbar(browser, `please use ${tool}`);
    await submitSmartbar(browser);
    const pendingRequest = await engineManager.captureRequest({
      purpose: "chat",
    });
    const requestEvent =
      Glean.smartWindow.modelRequest.testGetValue()[index + 1];
    const initialAssistant = aiWindow.conversation.messages.at(-1);
    const context = aiWindow.conversation.compactChatCompletions();

    await SpecialPowers.spawn(
      browser,
      [requestEvent.extra.chat_id],
      async conversationId => {
        const contentAIWindow = content.document.querySelector("ai-window");
        const currentMessage = contentAIWindow.conversation.messages.at(-1);
        const previousAssistant = contentAIWindow.conversation.messages.find(
          message =>
            message.role === currentMessage.role &&
            message.turnIndex < currentMessage.turnIndex
        );
        contentAIWindow.onFirstCharacterDisplayed({
          conversationId: "old-conversation",
          messageId: currentMessage.id,
        });
        for (const messageId of [
          "unknown-message",
          previousAssistant.id,
          contentAIWindow.conversation.messages.at(-2).id,
        ]) {
          contentAIWindow.onFirstCharacterDisplayed({
            conversationId,
            messageId,
          });
        }
        contentAIWindow.onFirstActionLogDisplayed({
          conversationId: "old-conversation",
          turnIndex: contentAIWindow.conversation.currentTurnIndex(),
        });
        contentAIWindow.onFirstActionLogDisplayed({
          conversationId,
          turnIndex: -1,
        });
      }
    );
    Assert.equal(
      Glean.smartWindow.timeToFirstActionLog.testGetValue()?.length ?? 0,
      index,
      "Unrelated conversations and turns cannot record against a pending request"
    );
    Assert.equal(
      Glean.smartWindow.timeToFirstCharacter.testGetValue().length,
      index + 1,
      "Unrelated conversations, old turns, unknown messages, and user messages cannot record first-character latency"
    );
    const actionLogShown = waitForActionLog(
      ({ conversationId, turnIndex }) =>
        conversationId === requestEvent.extra.chat_id &&
        turnIndex === initialAssistant.turnIndex
    );
    const preambleShown =
      index === 1
        ? waitForFirstCharacter(
            ({ conversationId, messageId }) =>
              conversationId === requestEvent.extra.chat_id &&
              messageId === initialAssistant.id
          )
        : null;
    pendingRequest.respond({
      text: index === 1 ? "Let me check." : "",
      toolCalls: [
        {
          id: `tool-${index}`,
          type: "function",
          function: {
            name: tool,
            arguments: JSON.stringify(
              tool === "search_the_web" ? { query: "test" } : {}
            ),
          },
        },
      ],
    });

    await actionLogShown;
    Assert.equal(
      Glean.smartWindow.timeToFirstActionLog.testGetValue()?.length,
      index + 1,
      "The first visible action log records an event"
    );
    if (tool === "search_the_web") {
      Assert.equal(
        Glean.smartWindow.toolCall.testGetValue(),
        undefined,
        "The pending action log is reported before the search tool completes"
      );
      await searchManager.respondTo({ response: { results: [] } });
    }

    const event = Glean.smartWindow.timeToFirstActionLog.testGetValue()[index];
    const request = Glean.smartWindow.modelRequest.testGetValue()[index + 1];
    Assert.equal(
      event.extra.location,
      location,
      "The event retains the request location"
    );
    Assert.equal(
      event.extra.chat_id,
      request.extra.chat_id,
      "The event belongs to the submitted conversation"
    );
    Assert.equal(
      event.extra.request_id,
      request.extra.request_id,
      "The event belongs to the submitted request"
    );
    Assert.equal(
      Number(event.extra.message_seq),
      Number(request.extra.message_seq) + 1,
      "The event identifies the initial assistant response sequence"
    );
    Assert.equal(
      Number(event.extra.turn_index),
      index + 1,
      "Action logs identify later user turns independently of tool messages"
    );
    Assert.equal(
      Number(event.extra.context_message_count),
      context.length,
      "Context message count uses the initial compacted model input"
    );
    Assert.equal(
      Number(event.extra.context_length),
      JSON.stringify(context).length,
      "Context size is captured before tool results grow the history"
    );
    Assert.ok(event.extra.model, "The event identifies the response model");
    Assert.ok(
      /^\d+$/.test(event.extra.latency),
      "Latency is an integer number of milliseconds"
    );

    if (preambleShown) {
      await preambleShown;
      Assert.equal(
        Glean.smartWindow.timeToFirstCharacter.testGetValue()?.length,
        index + 2,
        "The preamble records first-character telemetry before the tool follow-up"
      );
    }

    const followUp = await engineManager.captureRequest({ purpose: "chat" });
    const turnFinished = promiseTelemetryTurnFinished(browser);
    const followUpShown = waitForFirstCharacter(
      ({ conversationId, messageId }) =>
        conversationId === request.extra.chat_id &&
        messageId ===
          aiWindow.conversation.messages.findLast(
            message => message.role === initialAssistant.role
          ).id
    );
    followUp.respond("Done.");
    await Promise.all([turnFinished, followUpShown]);
    Assert.equal(
      Glean.smartWindow.modelResponse.testGetValue()?.length,
      index + 2,
      "The tool response completes"
    );
    Assert.equal(
      Glean.smartWindow.timeToFirstCharacter.testGetValue().length,
      index + 2,
      "Tool follow-ups do not duplicate first-character telemetry for a turn"
    );
    const characterEvent =
      Glean.smartWindow.timeToFirstCharacter.testGetValue()[index + 1];

    for (const key of [
      "location",
      "chat_id",
      "request_id",
      "message_seq",
      "model",
      "turn_index",
      "context_message_count",
      "context_length",
    ]) {
      Assert.equal(
        characterEvent.extra[key],
        event.extra[key],
        "First character and action log share the original turn context"
      );
    }

    Assert.equal(
      Glean.smartWindow.timeToFirstActionLog.testGetValue().length,
      index + 1,
      "Tool completion, response text, and old turns do not duplicate the event"
    );
  }
}

/**
 * Watches a display notification from chat content while its handler records
 * telemetry normally.
 *
 * @param {object} sandbox - The test's Sinon sandbox.
 * @param {Element} aiWindow - The page that receives the notification.
 * @param {string} method - The production notification handler.
 * @returns {Function} Registers a predicate for the next matching call.
 */
function observeTelemetryHandler(sandbox, aiWindow, method) {
  const pending = new Set();
  const original = aiWindow[method];
  sandbox.stub(aiWindow, method).callsFake(function (detail) {
    original.call(this, detail);
    for (const listener of pending) {
      listener(detail);
    }
  });
  return matches =>
    new Promise(resolve => {
      const listener = detail => {
        if (matches(detail)) {
          pending.delete(listener);
          resolve(detail);
        }
      };
      pending.add(listener);
    });
}
