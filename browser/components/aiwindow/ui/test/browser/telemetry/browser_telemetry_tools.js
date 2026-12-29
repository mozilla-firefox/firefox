/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { GetPageContent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/PageContent.sys.mjs"
);
const { RunSearch } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/RunSearch.sys.mjs"
);
const { SEARCH_QUERY_ENDPOINT_PREF } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs"
);
const { buildEngineForFeature } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs"
);

const { SearchService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/search/SearchService.sys.mjs"
);

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Tool and page telemetry", () => {
  describe("when the model calls a tool", () => {
    const sandbox = useSandbox();
    const mock = useMockEngine();

    it("records a get_page_content event with the length read", async () => {
      const getPageContent = sandbox
        .stub(GetPageContent, "getPageContent")
        .resolves([
          { url: "https://example.com/", ok: true, content: "abc" },
          { url: "https://example.com/", ok: true, content: "defg" },
        ]);
      const { browser, chatId } = await openTelemetryPage(win);

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "Read the page",
        "chat"
      );
      await mock.engine.respondToWithToolCall({
        toolName: "get_page_content",
        toolParams: { url_list: ["https://example.com/"] },
      });

      await mock.engine.captureRequest({ purpose: "chat" });
      Assert.ok(
        getPageContent.calledOnce,
        "get_page_content tool was called once"
      );
      const events = chatEvents(Glean.smartWindow.getPageContent, chatId);
      Assert.equal(events.length, 1, "One get_page_content event recorded");
      Assert.equal(
        events[0].extra.length,
        "7",
        "get_page_content length equals total characters read"
      );
    });

    it("records a tool_call event without an error when the call succeeds", async () => {
      const { browser, chatId } = await openTelemetryPage(win);

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "What tabs are open?",
        "chat"
      );
      await mock.engine.respondToWithToolCall({
        toolName: "get_open_tabs",
        toolParams: {},
      });

      await mock.engine.captureRequest({ purpose: "chat" });
      const events = chatEvents(Glean.smartWindow.toolCall, chatId);
      Assert.equal(events.length, 1, "One tool_call event recorded");
      Assert.equal(events[0].extra.tool_name, "get_open_tabs");
      Assert.ok(!events[0].extra.error, "The call has no error");
    });

    it("records a tool_call event with invalid_arguments when the arguments don't match", async () => {
      const { browser, chatId } = await openTelemetryPage(win);

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "Close my tabs",
        "chat"
      );
      await mock.engine.respondToWithToolCall({
        toolName: "manage_tabs",
        toolParams: { action: "close_tabs" },
      });

      await mock.engine.captureRequest({ purpose: "chat" });
      const events = chatEvents(Glean.smartWindow.toolCall, chatId);
      Assert.equal(events.length, 1, "One tool_call event recorded");
      Assert.equal(events[0].extra.tool_name, "manage_tabs");
      Assert.equal(events[0].extra.error, "invalid_arguments");
    });

    it("records a tool_call event with execution_failed for a tool that isn't offered", async () => {
      const { browser, chatId } = await openTelemetryPage(win);

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "Do something",
        "chat"
      );
      await mock.engine.respondToWithToolCall({
        toolName: "not_a_tool",
        toolParams: {},
      });

      await mock.engine.captureRequest({ purpose: "chat" });
      const events = chatEvents(Glean.smartWindow.toolCall, chatId);
      Assert.equal(events.length, 1, "One tool_call event recorded");
      Assert.equal(events[0].extra.tool_name, "not_a_tool");
      Assert.equal(events[0].extra.error, "execution_failed");
    });

    describe("search handoff", () => {
      beforeEach(async () => {
        await SearchService.init();
        // With no search endpoint, search_the_web hands off.
        Services.prefs.setStringPref(SEARCH_QUERY_ENDPOINT_PREF, "");
        sandbox.stub(AIWindow, "openSidebarAndContinue");
      });

      afterEach(() => {
        Services.prefs.clearUserPref(SEARCH_QUERY_ENDPOINT_PREF);
      });

      it("records a search_handoff event with the provider", async () => {
        const runSearch = sandbox
          .stub(RunSearch, "runSearch")
          .resolves("Mock search results");
        const { aiWindow, browser, chatId } = await openTelemetryPage(win);

        await submitHandedOffSearch(aiWindow, browser, mock.engine);

        Assert.ok(runSearch.calledOnce, "The search was handed off");
        const events = chatEvents(Glean.smartWindow.searchHandoff, chatId);
        Assert.equal(events.length, 1, "One search handoff event recorded");
        Assert.ok(
          events[0].extra.provider,
          "search handoff includes the provider"
        );
      });

      it("records a tool_call event with the turn's extras", async () => {
        sandbox.stub(RunSearch, "runSearch").resolves("Mock search results");
        const { browser, aiWindow, chatId } = await openTelemetryPage(win);

        await submitHandedOffSearch(aiWindow, browser, mock.engine);

        const events = chatEvents(Glean.smartWindow.toolCall, chatId);
        Assert.equal(events.length, 1, "One tool_call event recorded");
        const { engine } = await buildEngineForFeature(MODEL_FEATURES.CHAT);
        Assert.deepEqual(
          events[0].extra,
          {
            tool_name: "search_the_web",
            chat_id: chatId,
            error: "execution_failed",
            location: "fullpage",
            model: engine.model,
            prompt_version: aiWindow.conversation.systemPromptVersion,
            // user message + assistant tool-call + tool-result = 3 at the
            // time the event was recorded. The conversation may add more
            // messages afterwards, so this can't be derived live.
            message_seq: "3",
          },
          "tool_call event has the expected extras"
        );
      });

      it("records a tool_call event with an error when the handoff fails", async () => {
        sandbox
          .stub(RunSearch, "runSearch")
          .rejects(new Error("simulated tool failure"));
        const { browser, chatId } = await openTelemetryPage(win);

        await submitSearchToolCall(browser, mock.engine);
        await mock.engine.captureRequest({ purpose: "chat" });

        const events = chatEvents(Glean.smartWindow.toolCall, chatId);
        Assert.equal(
          events.length,
          1,
          "One tool_call event recorded on failure"
        );
        Assert.equal(
          events[0].extra.tool_name,
          "search_the_web",
          "tool_call event names the invoked tool"
        );
        Assert.equal(
          events[0].extra.error,
          "execution_failed",
          "tool_call event marks failed execution with error code"
        );
      });
    });
  });

  describe("when a saved chat opens", () => {
    let conversation;
    let savedId = null;

    beforeEach(async () => {
      conversation = new ChatConversation({
        updatedDate: Date.now() - 5 * 60 * 1000,
      });
      conversation.addUserMessage("Hello");
      conversation.addAssistantMessage("text", "Hi");
      await ChatStore.updateConversation(conversation);
      savedId = conversation.id;
    });

    afterEach(async () => {
      if (savedId) {
        await ChatStore.deleteConversationById(savedId);
        savedId = null;
      }
    });

    it("records a chat_retrieved event with the message count", async () => {
      const { browser } = await openTelemetryPage(win);
      browser.setAttribute("data-conversation-id", conversation.id);

      await promiseNavigateAndLoad(browser, AIWINDOW_URL);
      await AIWindowUI.waitForAiWindowReady(browser);

      const [event] = chatEvents(
        Glean.smartWindow.chatRetrieved,
        conversation.id
      );
      Assert.equal(
        event.extra.message_seq,
        String(conversation.messageCount),
        "chat retrieved includes the message count"
      );
    });
  });

  it("records a link_click event when a link opens", async () => {
    const { aiWindow, chatId } = await openTelemetryPage(win);

    aiWindow.onOpenLink();

    const events = chatEvents(Glean.smartWindow.linkClick, chatId);
    Assert.equal(events.length, 1, "One link click event recorded");
  });
});

/**
 * Submits a chat turn that the mocked model answers with a search_the_web
 * call.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 */
async function submitSearchToolCall(browser, mockEngineManager) {
  await AIWindowTestUtils.dispatchSmartbarCommit(
    browser,
    "search the web for something",
    "chat"
  );
  await mockEngineManager.respondToWithToolCall({
    toolName: "search_the_web",
    toolParams: { query: "test search query" },
  });
}

/**
 * Submits a search_the_web turn and waits for it to hand the search off.
 *
 * @param {Element} aiWindow
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 */
async function submitHandedOffSearch(aiWindow, browser, mockEngineManager) {
  const turnFinished = promiseChatTurnFinished(aiWindow);
  await submitSearchToolCall(browser, mockEngineManager);
  const { detail } = await turnFinished;
  Assert.equal(detail.outcome, "handed-off", "The turn hands the search off");
}
