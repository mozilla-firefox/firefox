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
          ownerSidebarBrowser.contentDocument.querySelector("ai-window"),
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
    const { conversationId } =
      tab.linkedBrowser.contentDocument.querySelector("ai-window");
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
    await TestUtils.waitForCondition(
      () => Glean.smartWindow.timeToFirstActionLog.testGetValue()?.length === 1,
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
    const chatBrowser = await getAichatBrowser(sidebarBrowser);
    const { replyTextGapQueriesSettled } =
      AIWindowTestUtils.observeReplyTextGapQueries(chatBrowser, sandbox);

    const completingAt = ChromeUtils.now();
    continuation.respond(["Here are your ", "search results."]);
    await TestUtils.waitForCondition(
      () => firstCharacterDisplayed.called,
      "The sidebar receives the first-character event through the content actor"
    );

    await replyTextGapQueriesSettled;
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
    const sidebarWindow =
      sidebarBrowser.contentDocument.querySelector("ai-window");
    await TestUtils.waitForCondition(
      () => !sidebarWindow.isGenerating,
      "The sidebar finishes the first turn"
    );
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
