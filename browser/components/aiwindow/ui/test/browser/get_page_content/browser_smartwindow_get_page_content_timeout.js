/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * @type {import("../../../../../../../toolkit/components/ml/tests/MLTestUtils.sys.mjs")}
 */
const { MLTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/MLTestUtils.sys.mjs"
);

/**
 * @type {import("../../AIWindowTestUtils.sys.mjs")}
 */
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const { GET_PAGE_CONTENT } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
);

const { PageExtractorParent } = ChromeUtils.importESModule(
  "resource://gre/actors/PageExtractorParent.sys.mjs"
);

/**
 * @import { ChatConversation } from "../../../modules/ChatConversation.sys.mjs"
 */

describe("get_page_content read failures", () => {
  let mockEngineManager;
  let win;
  let sidebarBrowser;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    ({ win, sidebarBrowser } = await openAIWindowWithSidebar());

    await mockEngineManager.respondTo({
      purpose: "convo-starters-sidebar",
      response: "A suggested conversation starter.",
    });
  });

  afterEach(async () => {
    await mockEngineManager.cleanupMocks();
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    mockEngineManager = null;
    win = null;
    sidebarBrowser = null;
  });

  /**
   * A get_page_content read of a page that never loads must not hang the turn.
   * The load timeout is shortened so the read gives up within the test.
   */
  describe("when the page never loads", () => {
    let url;
    let stopServer;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.ml.pageExtractor.headlessTimeoutMs", 500]],
      });
      ({ url, cleanup: stopServer } = MLTestUtils.serveStalledPage());
    });

    afterEach(async () => {
      if (stopServer) {
        await stopServer();
      }
      stopServer = null;
      await SpecialPowers.popPrefEnv();
    });

    it("tells the model the read timed out and still completes the turn", async () => {
      await askAboutPage(sidebarBrowser, mockEngineManager, url);

      const { respond } = await mockEngineManager.captureRequest({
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
      await mockEngineManager.respondTo({
        purpose: "title-generation",
        response: "Page read",
      });

      const rendered = await waitForRenderedReply(sidebarBrowser);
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
      }
      stopServer = null;
    });

    it("tells the model the page blocks automated access and still completes the turn", async () => {
      const reachedChallenge = TestUtils.topicObserved(
        "page-extractor-headless-location",
        (_subject, data) => data === challengeURL
      );
      await askAboutPage(sidebarBrowser, mockEngineManager, url);
      await reachedChallenge;

      PageExtractorParent.expireHeadlessLoadsForTesting();

      const { respond } = await mockEngineManager.captureRequest({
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
      await mockEngineManager.respondTo({
        purpose: "title-generation",
        response: "Page read",
      });

      const rendered = await waitForRenderedReply(sidebarBrowser);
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
    toolName: GET_PAGE_CONTENT,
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
      message.content?.name === GET_PAGE_CONTENT
  );
  if (!toolMessage) {
    throw new Error(
      "A tool result for get_page_content should be added to the conversation."
    );
  }
  return toolMessage;
}

/**
 * @param {MozBrowser} sidebarBrowser
 * @returns {Promise<{role: string, message: string}>} The assistant reply,
 *   once the sidebar chat renders it.
 */
function waitForRenderedReply(sidebarBrowser) {
  return TestUtils.waitForCondition(async () => {
    const messages = await getSidebarChatMessages(sidebarBrowser);
    return messages.find(
      message => message.role === "assistant" && message.hasRendered
    );
  }, "The assistant should render a reply once the turn completes.");
}
