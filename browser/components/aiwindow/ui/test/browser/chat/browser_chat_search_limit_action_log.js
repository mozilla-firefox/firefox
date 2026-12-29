/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MockEngineManager, MockSearchManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { SEARCH_QUERY_ENDPOINT_PREF, SEARCH_QUERY_APIKEY_PREF } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs"
  );
const { SEARCH_THE_WEB_FAST_PREF } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs"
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
    await AIWindowUI.waitForAiWindowReady(browser);
    const rendered = promiseAssistantMessageRendered(browser);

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
    await rendered;
    const actionLogs = await getActionLogs(browser);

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
 * Reads the step count and step Fluent IDs of each action log.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<Array<{labelCount: number, stepIds: string[]}>>}
 */
async function getActionLogs(browser) {
  return SpecialPowers.spawn(await getAichatBrowser(browser), [], async () => {
    const { shadowRoot } = content.document.querySelector("ai-chat-content");
    const result = [];
    for (const log of shadowRoot.querySelectorAll("ai-action-result")) {
      await ContentTaskUtils.waitForMutationCondition(
        log,
        { attributes: true, attributeFilter: ["shimmering"] },
        () => !log.hasAttribute("shimmering")
      );
      log.shadowRoot.querySelector(".action-result-header").click();
      await ContentTaskUtils.waitForMutationCondition(
        log.shadowRoot,
        { childList: true, subtree: true },
        () => log.shadowRoot.querySelector(".action-result-expanded")
      );
      const label = log.shadowRoot.querySelector(".action-result-label");
      result.push({
        labelCount: JSON.parse(label.getAttribute("data-l10n-args")).count,
        stepIds: Array.from(
          log.shadowRoot.querySelectorAll(".action-result-expanded-row-label"),
          el => el.getAttribute("data-l10n-id")
        ),
      });
    }
    return result;
  });
}
