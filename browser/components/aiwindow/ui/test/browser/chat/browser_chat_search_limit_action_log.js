/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  new URL("../head.js", getRootDirectory(gTestPath)).href,
  this
);

const { MockEngineManager, MockSearchManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const {
  SEARCH_QUERY_ENDPOINT_PREF,
  SEARCH_QUERY_APIKEY_PREF,
  SEARCH_THE_WEB_FAST_PREF,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
);

const SEARCH_LIMIT = 1;
const REPLY = "Here is what one search found.";

describe("action log when the search limit is reached", () => {
  let engineManager;
  let searchManager;
  let win;

  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv({
      set: [
        [SEARCH_QUERY_ENDPOINT_PREF, "https://search.example.test/v1/search"],
        [SEARCH_QUERY_APIKEY_PREF, "mock-search-api-key"],
        [SEARCH_THE_WEB_FAST_PREF, true],
        ["browser.smartwindow.searchTheWebMaxCalls", SEARCH_LIMIT],
      ],
    });
    engineManager = new MockEngineManager();
    searchManager = new MockSearchManager();
    win = await openAIWindow();
  });

  afterEach(async () => {
    if (win) {
      await BrowserTestUtils.closeWindow(win);
      win = null;
    }
    searchManager?.rejectAllRequests();
    await engineManager?.cleanupMocks();
    searchManager?.cleanupMocks();
    engineManager = null;
    searchManager = null;
    await SpecialPowers.popPrefEnv();
  });

  it("logs only the searches that ran, not the refused one", async () => {
    const browser = win.gBrowser.selectedBrowser;

    await typeInSmartbar(browser, "What is new in Firefox?");
    await submitSmartbar(browser);
    await engineManager.respondToWithToolCall({
      toolName: "search_the_web",
      toolParams: { query: "firefox news" },
    });
    await searchManager.respondTo({ response: { results: [] } });
    await engineManager.respondToWithToolCall({
      toolName: "search_the_web",
      toolParams: { query: "firefox news again" },
    });
    await engineManager.respondTo({ purpose: "chat", response: REPLY });
    const actionLogs = await getActionLogs(browser, REPLY);

    Assert.equal(
      searchManager.mock.callCount,
      SEARCH_LIMIT,
      "Only the search within the limit reaches the search provider"
    );
    Assert.deepEqual(
      actionLogs,
      [
        {
          labelCount: 1,
          stepIds: ["action-log-searched-web-with-exa"],
        },
      ],
      "The refused search adds no step to the action log"
    );
  });
});

/**
 * Waits for the reply and returns the step count and step Fluent IDs of each
 * action log.
 *
 * @param {MozBrowser} browser
 * @param {string} reply - Text of the assistant reply
 * @returns {Promise<Array<{labelCount: number, stepIds: string[]}>>}
 */
async function getActionLogs(browser, reply) {
  return SpecialPowers.spawn(
    await getAichatBrowser(browser),
    [reply],
    async expectedReply => {
      const shadowRoot = await ContentTaskUtils.waitForCondition(
        () => content.document.querySelector("ai-chat-content")?.shadowRoot,
        "The chat content is defined"
      );
      await ContentTaskUtils.waitForCondition(
        () =>
          Array.from(shadowRoot.querySelectorAll("ai-chat-message")).some(
            el => el.wrappedJSObject.message === expectedReply
          ),
        "The reply is rendered"
      );
      const logs = Array.from(shadowRoot.querySelectorAll("ai-action-result"));
      await ContentTaskUtils.waitForCondition(
        () => logs.every(log => !log.hasAttribute("shimmering")),
        "The action logs are complete"
      );

      const result = [];
      for (const log of logs) {
        log.shadowRoot.querySelector(".action-result-header").click();
        await ContentTaskUtils.waitForCondition(() =>
          log.shadowRoot?.querySelector(".action-result-expanded")
        );
        const label = log.shadowRoot.querySelector(".action-result-label");
        result.push({
          labelCount: JSON.parse(label.getAttribute("data-l10n-args")).count,
          stepIds: Array.from(
            log.shadowRoot.querySelectorAll(
              ".action-result-expanded-row-label"
            ),
            el => el.getAttribute("data-l10n-id")
          ),
        });
      }
      return result;
    }
  );
}
