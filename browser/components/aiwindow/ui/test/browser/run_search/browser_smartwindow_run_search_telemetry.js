/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useMockSearchProvider();

// The search hands the chat off to the window's sidebar, so the test opens a
// window of its own.
describe("run_search telemetry", () => {
  const mock = useMockEngine();
  const sandbox = useSandbox();
  let mockSearchManager;
  let win;

  beforeEach(() => {
    mockSearchManager = new MockSearchManager();
  });

  afterEach(async () => {
    await AIWindowTestUtils.cleanupSearchHandoff({
      win,
      engineManager: mock.engine,
      searchManager: mockSearchManager,
      sandbox,
    });
    win = null;
  });

  /**
   * A search turn records its pending action log before handoff and renders
   * its first text afterward, with missing first-character, turn completion,
   * and reply text gap telemetry documented as expected failures.
   */
  it("records first-character telemetry after a search handoff", async () => {
    let firstCharacterDisplayed;
    // Keep search navigation local while exercising the real sidebar handoff.
    const runSearchStub = sandbox
      .stub(RunSearch, "runSearch")
      .callsFake(async (_params, browsingContext) => {
        const results =
          await AIWindowTestUtils.runSearchWithSidebarHandoff(browsingContext);
        const ownerWindow = browsingContext.topChromeWindow;
        const ownerSidebarBrowser =
          ownerWindow.document.getElementById("ai-window-browser");
        firstCharacterDisplayed = sandbox.spy(
          AIWindowUI.findAiWindow(ownerSidebarBrowser),
          "onFirstCharacterDisplayed"
        );

        return results;
      });
    win = await openAIWindow();
    const tab = await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      AIWINDOW_URL
    );
    await AIWindowTestUtils.preloadAndCloseSidebar(win, tab);

    await AIWindowTestUtils.dispatchSmartbarCommit(
      tab.linkedBrowser,
      "search the web for something",
      "chat"
    );
    const pending = await mock.engine.captureRequest({
      purpose: "chat",
    });
    const requestCapturedAt = ChromeUtils.now();
    const aiWindow = AIWindowUI.findAiWindow(tab.linkedBrowser);
    const { conversationId, onFirstActionLogDisplayed } = aiWindow;
    const displayed = Promise.withResolvers();
    sandbox.stub(aiWindow, "onFirstActionLogDisplayed").callsFake(data => {
      onFirstActionLogDisplayed.call(aiWindow, data);
      if (data.conversationId === conversationId) {
        displayed.resolve();
      }
    });
    pending.respond({
      text: "",
      toolCalls: [
        {
          id: "handoff-search",
          type: "function",
          function: {
            name: "search_the_web",
            arguments: JSON.stringify({ query: "test search query" }),
          },
        },
      ],
    });
    await displayed.promise;
    Assert.equal(
      Glean.smartWindow.timeToFirstActionLog.testGetValue()?.length,
      1,
      "The first pending action log is reported before the search handoff"
    );
    await mockSearchManager.respondTo({
      response: "upstream exploded",
      status: 503,
    });
    const continuation = await mock.engine.captureRequest({
      purpose: "chat",
    });

    Assert.ok(runSearchStub.calledOnce, "The failed search triggers a handoff");
    Assert.ok(
      AIWindowUI.isSidebarOpen(win),
      "The sidebar is open after handoff"
    );
    Assert.equal(
      Glean.smartWindow.timeToTurnComplete.testGetValue(),
      undefined,
      "Search handoff does not prematurely report turn completion"
    );

    const sidebarBrowser = win.document.getElementById("ai-window-browser");
    const sidebarWindow = AIWindowUI.findAiWindow(sidebarBrowser);
    const reply = sidebarWindow.conversation.getCurrentReplyMessage();
    if (!reply) {
      throw new Error("The continued turn should already have a reply message");
    }
    const rendered = BrowserTestUtils.waitForEvent(
      sidebarWindow,
      AIWINDOW_EVENT.ASSISTANT_MESSAGE_RENDERED,
      false,
      ({ detail }) =>
        detail.conversationId === conversationId &&
        detail.messageId === reply.id
    );
    const finished = promiseChatTurnFinished(sidebarWindow, conversationId);
    const chatBrowser = await getAichatBrowser(sidebarBrowser);
    const { replyTextGapQueriesSettled } =
      AIWindowTestUtils.observeReplyTextGapQueries(chatBrowser, sandbox);
    const completingAt = ChromeUtils.now();

    continuation.respond(["Here are your ", "search results."]);
    const [{ detail }] = await Promise.all([finished, rendered]);
    await replyTextGapQueriesSettled;

    Assert.equal(detail.outcome, "completed", "The sidebar finishes the turn");
    Assert.ok(
      firstCharacterDisplayed.called,
      "The sidebar receives the first-character event through the content actor"
    );

    const messages = await getSidebarChatMessages(sidebarBrowser);
    Assert.ok(
      messages.some(
        message =>
          message.role === "assistant" &&
          message.message === "Here are your search results." &&
          message.hasRendered
      ),
      "The response text is rendered after the search handoff"
    );
    const request = Glean.smartWindow.modelRequest
      .testGetValue()
      .find(({ extra }) => extra.chat_id === conversationId);
    Assert.equal(
      Glean.smartWindow.accumulatedTimeToFirstChunk.testGetValue(),
      undefined,
      "A turn handed off to the sidebar does not record accumulated timing"
    );
    const replyTextGapEvents =
      Glean.smartWindow.largestReplyTextUpdateGap.testGetValue() ?? [];
    Assert.lessOrEqual(
      replyTextGapEvents.length,
      1,
      "Search handoff does not duplicate reply text gap telemetry"
    );
    todo_is(
      replyTextGapEvents.length,
      1,
      "Bug 2075708: One reply text gap event is recorded after search handoff"
    );

    const completedTurns =
      Glean.smartWindow.timeToTurnComplete.testGetValue() ?? [];
    Assert.lessOrEqual(
      completedTurns.length,
      1,
      "Search handoff does not duplicate turn completion telemetry"
    );
    todo_is(
      completedTurns.length,
      1,
      "Bug 2075708: One turn completion event is recorded after search handoff"
    );
    if (completedTurns.length) {
      Assert.greaterOrEqual(
        Number(completedTurns[0].extra.duration),
        Math.floor(completingAt - requestCapturedAt),
        "Turn duration includes the original request and search handoff"
      );
      Assert.equal(
        completedTurns[0].extra.chat_id,
        request.extra.chat_id,
        "Turn completion retains the original conversation"
      );
      Assert.equal(
        completedTurns[0].extra.request_id,
        request.extra.request_id,
        "Turn completion retains the original request"
      );
      Assert.equal(
        completedTurns[0].extra.location,
        "home",
        "Turn completion retains the original location"
      );
    }
    const actionLogs = Glean.smartWindow.timeToFirstActionLog.testGetValue();
    Assert.equal(
      actionLogs.length,
      1,
      "Search handoff does not duplicate action-log telemetry"
    );
    Assert.equal(
      actionLogs[0].extra.chat_id,
      request.extra.chat_id,
      "The action log retains the original conversation after handoff"
    );
    Assert.equal(
      actionLogs[0].extra.request_id,
      request.extra.request_id,
      "The action log retains the original request after handoff"
    );
    Assert.equal(
      actionLogs[0].extra.location,
      "home",
      "The action log retains the original request location"
    );
    const firstCharacters =
      Glean.smartWindow.timeToFirstCharacter.testGetValue() ?? [];
    // The handoff loses the originating AIWindow's pending telemetry context.
    todo_is(
      firstCharacters.length,
      1,
      "Bug 2075708: One first-character event is recorded after the search handoff"
    );
    if (firstCharacters.length) {
      Assert.deepEqual(
        firstCharacters.map(({ extra }) => ({
          chat_id: extra.chat_id,
          request_id: extra.request_id,
        })),
        [
          {
            chat_id: request.extra.chat_id,
            request_id: request.extra.request_id,
          },
        ],
        "Exactly one first-character event remains associated with the original request after handoff"
      );
    }
  });
});
