/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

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

    describe("get_page_content", () => {
      it("records an event for each page, and a successful call when any was read", async () => {
        const { url, cleanup } = MLTestUtils.serveHTML()
          .html`<p>An article about foxes.</p>`;
        onTestFinished(cleanup);

        const { aiWindow, chatId } = await readPages(mock.engine, [
          url,
          "about:config",
        ]);
        await mock.engine.captureRequest({ purpose: "chat" });

        const [pageText] = aiWindow.conversation.messages.find(
          message => message.content?.name === "get_page_content"
        ).content.body;
        Assert.deepEqual(
          pageReads(chatId),
          [
            { outcome: "success", length: String(pageText.length) },
            { outcome: "error", error_type: "not_allowed", length: "0" },
          ],
          "Each page has its own outcome, and the refusal adds no characters"
        );
        Assert.equal(
          getPageContentError(chatId),
          "",
          "A call that read a page succeeded"
        );
      });

      it("records not_allowed when the chat's security properties refuse the page", async () => {
        const { url, cleanup } = MLTestUtils.serveHTML()
          .html`<p>An article about foxes.</p>`;
        onTestFinished(cleanup);

        const { chatId } = await readPages(mock.engine, [url]);
        await mock.engine.respondToWithToolCall({
          toolName: "get_page_content",
          toolParams: { url_list: ["https://example.org/"] },
        });
        await mock.engine.captureRequest({ purpose: "chat" });

        Assert.deepEqual(
          pageReads(chatId).at(-1),
          { outcome: "error", error_type: "not_allowed", length: "0" },
          "A page refused after the chat read untrusted content is a failure"
        );
      });

      it("records invalid_url when the model makes up a URL token", async () => {
        const { chatId } = await readPages(mock.engine, [
          "§url_token: MADE_UP_1§",
        ]);
        await mock.engine.captureRequest({ purpose: "chat" });

        Assert.deepEqual(
          pageReads(chatId),
          [{ outcome: "error", error_type: "invalid_url", length: "0" }],
          "A made-up token is not counted as a page Firefox refused to read"
        );
      });

      it("records no_content when the page has no text", async () => {
        const { url, cleanup } = MLTestUtils.serveHTML().html`<div></div>`;
        onTestFinished(cleanup);

        const { chatId } = await readPages(mock.engine, [url]);
        await mock.engine.captureRequest({ purpose: "chat" });

        Assert.deepEqual(
          pageReads(chatId),
          [{ outcome: "error", error_type: "no_content", length: "0" }],
          "An empty page is told apart from a page that could not be read"
        );
      });

      it("records other when the page can't be found", async () => {
        const { chatId } = await readPages(mock.engine, [
          "about:smartpage?page=missing-telemetry-test",
        ]);
        await mock.engine.captureRequest({ purpose: "chat" });

        Assert.deepEqual(
          pageReads(chatId),
          [{ outcome: "error", error_type: "other", length: "0" }],
          "A failure without a more specific kind is still a failure"
        );
      });

      it("records blocked when the page redirects to a bot-detection challenge", async () => {
        const challengeURL = "https://example.com/";
        const { url, cleanup } = MLTestUtils.serveRedirect({
          to: challengeURL,
        });
        onTestFinished(cleanup);
        const reachedChallenge = TestUtils.topicObserved(
          "page-extractor-headless-location",
          (_subject, data) => data === challengeURL
        );

        const { chatId } = await readPages(mock.engine, [url]);
        await reachedChallenge;
        PageExtractorParent.expireHeadlessLoadsForTesting();
        await mock.engine.captureRequest({ purpose: "chat" });

        Assert.deepEqual(
          pageReads(chatId),
          [{ outcome: "error", error_type: "blocked", length: "0" }],
          "The read is blocked rather than a timeout"
        );
      });

      describe("when a page never loads", () => {
        let url;
        let loadStarted;

        beforeEach(() => {
          const page = MLTestUtils.serveStalledPage();
          onTestFinished(page.cleanup);
          url = page.url;
          loadStarted = TestUtils.topicObserved(
            "http-on-modify-request",
            channel => channel.QueryInterface(Ci.nsIChannel).URI.spec === url
          );
        });

        it("records a timeout and a failed call", async () => {
          const { chatId } = await readPages(mock.engine, [url]);
          await loadStarted;
          PageExtractorParent.expireHeadlessLoadsForTesting();
          await mock.engine.captureRequest({ purpose: "chat" });

          Assert.deepEqual(
            pageReads(chatId),
            [{ outcome: "error", error_type: "timeout", length: "0" }],
            "The read is a timeout, not a short page"
          );
          Assert.equal(
            getPageContentError(chatId),
            "execution_failed",
            "A call that read no page failed"
          );
        });

        it("records the time each page took, not the whole call", async () => {
          const { chatId } = await readPages(mock.engine, [
            "about:config",
            url,
          ]);
          await loadStarted;
          PageExtractorParent.expireHeadlessLoadsForTesting();
          await mock.engine.captureRequest({ purpose: "chat" });

          const [refused, stalled] = chatEvents(
            Glean.smartWindow.getPageContent,
            chatId
          ).map(({ extra }) => Number(extra.time));
          Assert.less(
            refused,
            stalled,
            "The page refused at once does not report the stalled page's time"
          );
        });

        it("records aborted for that page only when the user stops the response", async () => {
          const { aiWindow, browser, chatId } = await readPages(mock.engine, [
            "about:config",
            url,
          ]);
          const turnFinished = promiseChatTurnFinished(aiWindow);
          await loadStarted;
          await submitSmartbar(browser, { useButton: true });
          PageExtractorParent.expireHeadlessLoadsForTesting();
          await turnFinished;

          Assert.deepEqual(
            pageReads(chatId),
            [
              { outcome: "error", error_type: "not_allowed", length: "0" },
              { outcome: "aborted", length: "0" },
            ],
            "Pressing Stop does not hide the earlier refusal"
          );
          Assert.equal(
            getPageContentError(chatId),
            "aborted",
            "Pressing Stop does not count as a failed call"
          );
        });
      });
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

/**
 * Submits a chat turn that the mocked model answers by reading pages.
 *
 * @param {MockEngineManager} mockEngineManager
 * @param {string[]} urls
 * @returns {Promise<{browser: MozBrowser, aiWindow: Element, chatId: string}>}
 */
async function readPages(mockEngineManager, urls) {
  const page = await openTelemetryPage(win);
  await AIWindowTestUtils.dispatchSmartbarCommit(
    page.browser,
    "What do they say?",
    "chat"
  );
  await mockEngineManager.respondToWithToolCall({
    toolName: "get_page_content",
    toolParams: { url_list: urls },
  });
  return page;
}

/**
 * @param {string} chatId
 * @returns {object[]} The outcome extras of the chat's get_page_content events.
 */
function pageReads(chatId) {
  return chatEvents(Glean.smartWindow.getPageContent, chatId).map(
    ({ extra: { outcome, error_type, length } }) =>
      error_type ? { outcome, error_type, length } : { outcome, length }
  );
}

/**
 * @param {string} chatId
 * @returns {string} The error of the chat's only tool_call event.
 */
function getPageContentError(chatId) {
  const events = chatEvents(Glean.smartWindow.toolCall, chatId);
  Assert.equal(events.length, 1, "One tool_call event recorded");
  return events[0].extra.error;
}
