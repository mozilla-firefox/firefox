/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * @import { ChatConversation } from "../../../modules/ChatConversation.sys.mjs"
 */

useSidebarStarters();

describe("get_page_content read failures", () => {
  const testWindow = useAIWindowPerTest({ engine: true });
  let sidebarBrowser;

  beforeEach(async () => {
    ({ sidebarBrowser } = await openAIWindowSidebar(testWindow.win));

    await testWindow.engine.respondTo({
      purpose: "convo-starters-sidebar",
      response: "A suggested conversation starter.",
    });
  });

  /**
   * A get_page_content read of a page that never loads must not hang the turn.
   * The load timeout is shortened so the read gives up within the test.
   */
  describe("when the page never loads", () => {
    let url;
    let stopServer;

    usePrefs([["browser.ml.pageExtractor.headlessTimeoutMs", 500]]);

    beforeEach(() => {
      ({ url, cleanup: stopServer } = MLTestUtils.serveStalledPage());
    });

    afterEach(async () => {
      if (stopServer) {
        await stopServer();
        stopServer = null;
      }
    });

    it("tells the model the read timed out and still completes the turn", async () => {
      await askAboutPage(sidebarBrowser, testWindow.engine, url);

      const { respond } = await testWindow.engine.captureRequest({
        purpose: "chat",
      });

      Assert.stringContains(
        getPageContentResult(sidebarBrowser).content.body.join("\n"),
        "did not finish loading in time",
        "The model is told the read timed out rather than being left waiting."
      );

      // Nothing renders below unless the turn ran to completion.
      const answer = "That page did not respond, so I could not read it.";
      respond(answer);
      await testWindow.engine.respondTo({
        purpose: "title-generation",
        response: "Page read",
      });

      const rendered = await waitForAssistantReply(sidebarBrowser);
      Assert.equal(
        rendered.message,
        answer,
        "The turn completes and the assistant answers from the failed read."
      );
    });
  });

  /**
   * A get_page_content read of a page that redirects off-site, the way bot
   * detection sends a request to a challenge page, tells the model the page
   * blocks automated access rather than reporting a generic timeout.
   */
  describe("when the page redirects to a bot-detection challenge", () => {
    const challengeURL = "https://example.com/";
    let url;
    let stopServer;

    beforeEach(() => {
      ({ url, cleanup: stopServer } = MLTestUtils.serveRedirect({
        to: challengeURL,
      }));
    });

    afterEach(async () => {
      if (stopServer) {
        await stopServer();
        stopServer = null;
      }
    });

    it("tells the model the page blocks automated access and still completes the turn", async () => {
      const reachedChallenge = TestUtils.topicObserved(
        "page-extractor-headless-location",
        (_subject, data) => data === challengeURL
      );
      await askAboutPage(sidebarBrowser, testWindow.engine, url);
      await reachedChallenge;

      PageExtractorParent.expireHeadlessLoadsForTesting();

      const { respond } = await testWindow.engine.captureRequest({
        purpose: "chat",
      });
      Assert.equal(
        getPageContentResult(sidebarBrowser).content.body.join("\n"),
        `The page at ${url} appears to block automated access (e.g. a bot-detection challenge), so its content is unavailable. Do not retry it.`,
        "The model is told the page blocks automated access, not that it timed out."
      );

      // Nothing renders below unless the turn ran to completion.
      const answer =
        "That page blocks automated access, so I could not read it.";
      respond(answer);
      await testWindow.engine.respondTo({
        purpose: "title-generation",
        response: "Page read",
      });

      const rendered = await waitForAssistantReply(sidebarBrowser);
      Assert.equal(
        rendered.message,
        answer,
        "The turn completes and the assistant answers from the blocked read."
      );
    });
  });
});

/**
 * Asks about a page through the sidebar Smartbar, and has the model read it
 * with get_page_content.
 *
 * @param {MozBrowser} sidebarBrowser
 * @param {MockEngineManager} mockEngineManager
 * @param {string} url - The page the model reads.
 */
async function askAboutPage(sidebarBrowser, mockEngineManager, url) {
  await typeInSmartbar(sidebarBrowser, "What does that page say?");
  await submitSmartbar(sidebarBrowser);
  await mockEngineManager.respondToWithToolCall({
    toolName: GetPageContentTool.name,
    toolParams: { url_list: [url] },
  });
}

/**
 * The read can take longer than waitForCondition's 5s on a cold content
 * process, so call this once the request that follows the tool result arrives.
 *
 * @param {MozBrowser} sidebarBrowser
 * @returns {object} The get_page_content result in the sidebar chat's
 *   conversation.
 */
function getPageContentResult(sidebarBrowser) {
  // The window's tab page and its sidebar both set the tab's active
  // conversation, so read the one the sidebar chat ran in.
  /** @type {ChatConversation} */
  const conversation =
    sidebarBrowser.contentDocument.querySelector("ai-window").conversation;
  const toolMessage = conversation.messages.find(
    message =>
      message.role === MESSAGE_ROLE.TOOL &&
      message.content?.name === GetPageContentTool.name &&
      !message.content.body?.pending
  );
  if (!toolMessage) {
    throw new Error(
      "A tool result for get_page_content should be added to the conversation."
    );
  }
  return toolMessage;
}
