/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { GetPageContent, RunSearch } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
);
const { buildEngineForFeature } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs"
);
const { MODEL_FEATURES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { SearchService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/search/SearchService.sys.mjs"
);
const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);

let win;

add_setup(async function () {
  win = await openTelemetryWindow();
});

describe("Tool and page telemetry", () => {
  describe("when the model calls a tool", () => {
    let sandbox;
    let mockEngineManager;

    beforeEach(() => {
      sandbox = sinon.createSandbox();
      mockEngineManager = new MockEngineManager();
    });

    afterEach(async () => {
      await mockEngineManager.cleanupMocks();
      sandbox.restore();
    });

    it("records a get_page_content event with the length read", async () => {
      const getPageContent = sandbox
        .stub(GetPageContent, "getPageContent")
        .resolves([
          { url: "https://example.com/", ok: true, content: "abc" },
          { url: "https://example.com/", ok: true, content: "defg" },
        ]);
      const { browser, chatId } = await openTelemetryPage(win);

      await dispatchSmartbarCommit(browser, "Read the page", "chat");
      await mockEngineManager.respondToWithToolCall({
        toolName: "get_page_content",
        toolParams: { url: "https://example.com/" },
      });

      await TestUtils.waitForCondition(
        () => getPageContent.calledOnce,
        "get_page_content tool should be called"
      );
      const events = await waitForChatEvents(
        Glean.smartWindow.getPageContent,
        chatId
      );
      Assert.equal(events.length, 1, "One get_page_content event recorded");
      Assert.equal(
        events[0].extra.length,
        "7",
        "get_page_content length equals total characters read"
      );
    });

    describe("run_search", () => {
      beforeEach(async () => {
        await SearchService.init();
      });

      it("records a search_handoff event with the provider", async () => {
        const runSearch = sandbox
          .stub(RunSearch, "runSearch")
          .resolves("Mock search results");
        const { browser, chatId } = await openTelemetryPage(win);

        await submitSearchToolCall(browser, mockEngineManager);

        await TestUtils.waitForCondition(
          () => runSearch.calledOnce,
          "run_search tool should be called"
        );
        const events = await waitForChatEvents(
          Glean.smartWindow.searchHandoff,
          chatId
        );
        Assert.equal(events.length, 1, "One search handoff event recorded");
        Assert.ok(
          events[0].extra.provider,
          "search handoff includes the provider"
        );
      });

      it("records a tool_call event with the turn's extras", async () => {
        sandbox.stub(RunSearch, "runSearch").resolves("Mock search results");
        const { browser, aiWindow, chatId } = await openTelemetryPage(win);

        await submitSearchToolCall(browser, mockEngineManager);

        const events = await waitForChatEvents(
          Glean.smartWindow.toolCall,
          chatId
        );
        Assert.equal(events.length, 1, "One tool_call event recorded");
        const { engine } = await buildEngineForFeature(MODEL_FEATURES.CHAT);
        Assert.deepEqual(
          events[0].extra,
          {
            tool_name: "run_search",
            chat_id: chatId,
            error: "",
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

      it("records a tool_call event with an error when the tool fails", async () => {
        sandbox
          .stub(RunSearch, "runSearch")
          .rejects(new Error("simulated tool failure"));
        const { browser, chatId } = await openTelemetryPage(win);

        await submitSearchToolCall(browser, mockEngineManager);

        const events = await waitForChatEvents(
          Glean.smartWindow.toolCall,
          chatId
        );
        Assert.equal(
          events.length,
          1,
          "One tool_call event recorded on failure"
        );
        Assert.equal(
          events[0].extra.tool_name,
          "run_search",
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

    beforeEach(async () => {
      conversation = new ChatConversation({
        updatedDate: Date.now() - 5 * 60 * 1000,
      });
      conversation.addUserMessage("Hello");
      conversation.addAssistantMessage("text", "Hi");
      await ChatStore.updateConversation(conversation);
    });

    afterEach(async () => {
      await ChatStore.deleteConversationById(conversation.id);
    });

    it("records a chat_retrieved event with the message count", async () => {
      const { browser } = await openTelemetryPage(win);
      browser.setAttribute("data-conversation-id", conversation.id);

      await promiseNavigateAndLoad(browser, AIWINDOW_URL);

      const [event] = await waitForChatEvents(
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

    const events = await waitForChatEvents(Glean.smartWindow.linkClick, chatId);
    Assert.equal(events.length, 1, "One link click event recorded");
  });
});

/**
 * Submits a chat turn that the mocked model answers with a run_search call.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 */
async function submitSearchToolCall(browser, mockEngineManager) {
  await dispatchSmartbarCommit(browser, "search the web for something", "chat");
  await mockEngineManager.respondToWithToolCall({
    toolName: "run_search",
    toolParams: { query: "test search query" },
  });
}
