/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Ask result in the urlbar.
 *
 * The ask result in the urlbar should appear for certain prompts in the smart
 * window. When picked, it routes the chat to whichever mode the window is in:
 * the fullpage assistant when its content page is selected, otherwise the
 * assistant sidebar.
 */

"use strict";

const { UrlbarSearchUtils } = ChromeUtils.importESModule(
  "moz-src:///browser/components/urlbar/UrlbarSearchUtils.sys.mjs"
);
const { UrlbarTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/UrlbarTestUtils.sys.mjs"
);

UrlbarTestUtils.init(this);

const PAGE_URL = "https://example.com/";
// We want a normal visit, not a 404, to have it appear in the urlbar results.
const VISITED_URL = PAGE_URL + "hello";

let win;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.enable", true]],
  });

  const fakeIntentEngine = {
    run({ args: [[query]] }) {
      const searchKeywords = ["search", "hello"];
      const formattedPrompt = query.toLowerCase();
      const isSearch = searchKeywords.some(keyword =>
        formattedPrompt.includes(keyword)
      );

      if (isSearch) {
        return [
          { label: "search", score: 0.95 },
          { label: "chat", score: 0.05 },
        ];
      }
      return [
        { label: "chat", score: 0.95 },
        { label: "search", score: 0.05 },
      ];
    },
  };
  gIntentEngineStub.resolves(fakeIntentEngine);

  await UrlbarSearchUtils.init();

  await Services.fog.testFlushAllChildren();
  Services.fog.testResetFOG();

  win = await withMockedEngines(openSharedAIWindow);
});

describe("Ask result in the urlbar of a Smart Window", () => {
  let restoreSignIn;
  let mockEngineManager;
  let aiWindow;

  beforeEach(async () => {
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    aiWindow = await openOnlyAIWindowTab(win);
    Services.fog.testResetFOG();
  });

  afterEach(async () => {
    if (win.gURLBar.view.isOpen) {
      await UrlbarTestUtils.promisePopupClose(win);
    }
    if (AIWindowUI.isSidebarOpen(win)) {
      AIWindowUI.closeSidebar(win);
      await waitForSidebarClosed(win);
    }
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    restoreSignIn?.();
    restoreSignIn = null;
  });

  describe("on a web page", () => {
    beforeEach(async () => {
      await BrowserTestUtils.openNewForegroundTab(win.gBrowser, PAGE_URL);
      await PlacesTestUtils.addVisits(Services.io.newURI(VISITED_URL));
      // Close the sidebar so it doesn't interfere with urlbar focus.
      AIWindowUI.closeSidebar(win);
      await waitForSidebarClosed(win);
    });

    afterEach(async () => {
      await PlacesUtils.history.remove(VISITED_URL);
    });

    it("is offered between search and URL results and records its engagement", async () => {
      await UrlbarTestUtils.promiseAutocompleteResultPopup({
        window: win,
        value: "Hello",
      });
      Assert.equal(
        UrlbarTestUtils.getResultCount(win),
        3,
        "There should be three results in the view."
      );
      const firstResult = await UrlbarTestUtils.getDetailsOfResultAt(win, 0);
      Assert.equal(
        firstResult.type,
        UrlbarShared.RESULT_TYPE.SEARCH,
        "The first result should be a search."
      );
      const secondResult = await UrlbarTestUtils.getDetailsOfResultAt(win, 1);
      Assert.equal(
        secondResult.type,
        UrlbarShared.RESULT_TYPE.AI_CHAT,
        "The second result should be AI chat."
      );
      const thirdResult = await UrlbarTestUtils.getDetailsOfResultAt(win, 2);
      Assert.equal(
        thirdResult.type,
        UrlbarShared.RESULT_TYPE.URL,
        "The third result should be a URL result."
      );
      Assert.equal(
        (Glean.urlbar.engagement.testGetValue() ?? []).length,
        0,
        "Found the expected number of telemetry events for urlbar engagement"
      );

      EventUtils.synthesizeKey("KEY_ArrowDown", {}, win);
      EventUtils.synthesizeKey("VK_RETURN", {}, win);

      const telemetries = Glean.urlbar.engagement.testGetValue();
      Assert.equal(
        telemetries.length,
        1,
        "Found the expected number of telemetry events for urlbar engagement"
      );
      Assert.equal(
        telemetries[0].extra.selected_result,
        "ai_chat",
        "The selected result should be AI chat."
      );
      Assert.equal(
        telemetries[0].extra.selected_position,
        2,
        "The selected result should be in the correct position."
      );
      await mockEngineManager.captureRequest({ purpose: "chat" });
      Assert.ok(
        AIWindowUI.isSidebarOpen(win),
        "The chat should start in the sidebar on a web page."
      );
    });
  });

  it("routes the chat to the full page on the Smart Window page", async () => {
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window: win,
      value: "Tell me a joke",
    });
    const aiChatIndex = await findResultIndex(UrlbarShared.RESULT_TYPE.AI_CHAT);
    Assert.greater(aiChatIndex, -1, "There should be an AI chat result.");

    for (let i = 0; i < aiChatIndex; i++) {
      EventUtils.synthesizeKey("KEY_ArrowDown", {}, win);
    }
    EventUtils.synthesizeKey("VK_RETURN", {}, win);

    await mockEngineManager.captureRequest({ purpose: "chat" });
    Assert.ok(
      aiWindow.classList.contains("chat-active"),
      "The chat should start in the fullpage assistant."
    );
    Assert.ok(
      !AIWindowUI.isSidebarOpen(win),
      "The sidebar should not be opened when in fullpage mode."
    );
  });
});

/**
 * Returns the index of the first urlbar result of a type in the shared window.
 *
 * @param {string} type - One of UrlbarShared.RESULT_TYPE
 * @returns {Promise<number>} The index, or -1 if there is none
 */
async function findResultIndex(type) {
  for (let i = 0; i < UrlbarTestUtils.getResultCount(win); i++) {
    const result = await UrlbarTestUtils.getDetailsOfResultAt(win, i);
    if (result.type == type) {
      return i;
    }
  }
  return -1;
}
