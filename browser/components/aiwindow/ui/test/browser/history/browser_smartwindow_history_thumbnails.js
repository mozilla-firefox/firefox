/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { toolFns } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
);

describe("smartwindow history thumbnails", () => {
  let mockEngineMan = null;
  let win = null;
  let sandbox = null;
  let fakeHistoryResults;

  beforeEach(async () => {
    await Services.fog.testFlushAllChildren();

    sandbox = sinon.createSandbox();
    mockEngineMan = new MockEngineManager();
    win = await openAIWindow();

    fakeHistoryResults = getFakeHistoryResults();

    sandbox
      .stub(toolFns, "searchBrowsingHistory")
      .callsFake(getSearchBrowsingHistoryFake(fakeHistoryResults));
  });

  afterEach(async () => {
    if (mockEngineMan) {
      // Reject any background engine requests (e.g. title-generation) that were
      // never explicitly responded to via respondTo() so their suspended async
      // chains resolve and release the window for GC
      await mockEngineMan.cleanupMocks();
      mockEngineMan = null;
    }

    sandbox?.restore();
    sandbox = null;

    if (win) {
      await BrowserTestUtils.closeWindow(win);
      win = null;
    }

    Services.fog.testResetFOG();
  });

  describe("when user searches for history results", () => {
    it("displays the history thumbnail grid", async () => {
      const browser = win.gBrowser.selectedBrowser;

      await typeInSmartbar(browser, "show me sites in browsing history");
      await submitSmartbar(browser);

      await mockResponseWithSearchBrowsingHistory(
        mockEngineMan,
        fakeHistoryResults
      );

      const hasAIChatGrid = await checkForElementInChatMessage(
        browser,
        "ai-chat-grid",
        -1
      );

      Assert.ok(
        hasAIChatGrid,
        "Should have a ai-chat-grid in the last message"
      );
    });

    it("renders one grid item per history result", async () => {
      const browser = win.gBrowser.selectedBrowser;

      await typeInSmartbar(browser, "show me sites in browsing history");
      await submitSmartbar(browser);

      await mockResponseWithSearchBrowsingHistory(
        mockEngineMan,
        fakeHistoryResults
      );

      info("checking number of items");
      const hasCorrectNumItems = await checkForNumberOfElementsInChatMessage(
        browser,
        ".scroll-area",
        fakeHistoryResults.length
      );

      Assert.ok(
        hasCorrectNumItems,
        "Should have the right number of items in grid"
      );
    });

    describe("when the results are less than maximum amount", () => {
      beforeEach(async () => {
        fakeHistoryResults = getFakeHistoryResults(5);

        sandbox.restore();
        sandbox
          .stub(toolFns, "searchBrowsingHistory")
          .callsFake(getSearchBrowsingHistoryFake(fakeHistoryResults));
      });

      it("renders all 5 results", async () => {
        const browser = win.gBrowser.selectedBrowser;

        await typeInSmartbar(browser, "show me sites in browsing history");
        await submitSmartbar(browser);

        await mockResponseWithSearchBrowsingHistory(
          mockEngineMan,
          fakeHistoryResults
        );

        info("checking number of items");
        const hasCorrectNumItems = await checkForNumberOfElementsInChatMessage(
          browser,
          ".scroll-area",
          5
        );

        Assert.ok(hasCorrectNumItems, "Should have 5 items in grid");
      });
    });

    describe("when the results are more than maximum amount", () => {
      beforeEach(async () => {
        fakeHistoryResults = getFakeHistoryResults(15);

        sandbox.restore();
        sandbox
          .stub(toolFns, "searchBrowsingHistory")
          .callsFake(getSearchBrowsingHistoryFake(fakeHistoryResults));
      });

      it("caps the grid at 12 items", async () => {
        const browser = win.gBrowser.selectedBrowser;

        await typeInSmartbar(browser, "show me sites in browsing history");
        await submitSmartbar(browser);

        await mockResponseWithSearchBrowsingHistory(
          mockEngineMan,
          fakeHistoryResults
        );

        info("checking number of items");
        const hasCorrectNumItems = await checkForNumberOfElementsInChatMessage(
          browser,
          ".scroll-area",
          12
        );

        Assert.ok(hasCorrectNumItems, "Should have 12 items in grid");
      });
    });

    describe("when the user clicks on an item", () => {
      let newTab = null;

      afterEach(async () => {
        if (newTab) {
          BrowserTestUtils.removeTab(newTab);
          newTab = null;
        }
      });

      it("opens in a new tab", async () => {
        const browser = win.gBrowser.selectedBrowser;

        await typeInSmartbar(browser, "show me sites in browsing history");
        await submitSmartbar(browser);

        await mockResponseWithSearchBrowsingHistory(
          mockEngineMan,
          fakeHistoryResults
        );

        const tabCount = win.gBrowser.tabs.length;
        const newTabPromise = BrowserTestUtils.waitForNewTab(win.gBrowser);

        const clicked = await clickNthGridItem(browser);
        Assert.ok(clicked, "Should have clicked a grid item");
        newTab = await newTabPromise;

        const newTabCount = win.gBrowser.tabs.length;
        Assert.greater(
          newTabCount,
          tabCount,
          `Should have a bigger new tab count (${newTabCount}) than initial tab count (${tabCount})`
        );
      });
    });

    describe("when the tab is reloaded and conversation is restored from db", () => {
      it("re-renders the ai-chat-grid", async () => {
        const browser = win.gBrowser.selectedBrowser;

        await typeInSmartbar(browser, "show me sites in browsing history");
        await submitSmartbar(browser);

        await mockResponseWithSearchBrowsingHistory(
          mockEngineMan,
          fakeHistoryResults
        );

        Assert.ok(
          await checkForElementInChatMessage(browser, "ai-chat-grid", -1),
          "Grid should render before the chat reloads"
        );

        // Wait for ai-chat-content to get reloaded so that
        // checkForElementInChatMessage's mutation observer can check
        // the correct DOM element.
        const chatContentReloaded = BrowserTestUtils.browserLoaded(
          browser,
          true,
          "about:aichatcontent"
        );
        browser.reload();
        await chatContentReloaded;

        Assert.ok(
          await checkForElementInChatMessage(browser, "ai-chat-grid", -1),
          "Grid should re-render after the chat reloads from the persisted conversation"
        );
      });
    });

    describe("when the user clicks on the grid view toggle", () => {
      it("switches from one view to the next", async () => {
        const browser = win.gBrowser.selectedBrowser;

        await typeInSmartbar(browser, "show me sites in browsing history");
        await submitSmartbar(browser);

        await mockResponseWithSearchBrowsingHistory(
          mockEngineMan,
          fakeHistoryResults
        );

        const { showGrid, showList } = await getGridViewMode(browser);

        const toggled = await toggleGridViewMode(browser, showGrid, showList);
        Assert.ok(toggled, "Should toggle the view mode");

        const { showGrid: newShowGrid, showList: newShowList } =
          await getGridViewMode(browser);

        const actual = { showGrid: newShowGrid, showList: newShowList };
        const expected = { showGrid: !showGrid, showList: !showList };
        Assert.deepEqual(actual, expected, "Should flip the view mode flags");
      });
    });
  });
});

/**
 * Waits until the grid in a chat message has the expected number of children
 * under the given selector.
 *
 * @param {MozBrowser} browser - The browser containing the chat
 * @param {string} selector - Selector, inside the grid, of the counted parent
 * @param {number} amount - Expected number of children
 * @param {number} [nthElement] - Index of the chat message, the last by default
 * @returns {Promise<boolean>} True once the count matches
 */
async function checkForNumberOfElementsInChatMessage(
  browser,
  selector,
  amount,
  nthElement = -1
) {
  const aiChatBrowser = await getAichatBrowser(browser);

  return spawnBounded(
    aiChatBrowser,
    [selector, nthElement, amount],
    async (sel, nthEl, amt) => {
      await ContentTaskUtils.waitForMutationCondition(
        content.document.documentElement,
        { childList: true, subtree: true },
        () => content.document.querySelector("ai-chat-content")
      );
      const contentEl = content.document.querySelector("ai-chat-content");

      await ContentTaskUtils.waitForMutationCondition(
        contentEl.shadowRoot,
        { childList: true, subtree: true },
        () => {
          const messages = Array.from(
            contentEl.shadowRoot.querySelectorAll("ai-chat-message")
          );
          const message = messages.at(nthEl);
          return (
            message &&
            ContentTaskUtils.querySelectorDeep(message, "ai-chat-grid")
          );
        }
      );

      const messages = Array.from(
        contentEl.shadowRoot.querySelectorAll("ai-chat-message")
      );
      const aiChatGrid = ContentTaskUtils.querySelectorDeep(
        messages.at(nthEl),
        "ai-chat-grid"
      );

      // The counted children render asynchronously inside the grid's own shadow
      // root, so observe there.
      await ContentTaskUtils.waitForMutationCondition(
        aiChatGrid.shadowRoot,
        { childList: true, subtree: true },
        () =>
          ContentTaskUtils.querySelectorDeep(aiChatGrid, sel)?.children
            .length === amt
      );

      return true;
    },
    `${amount} ${selector} in chat message ${nthElement}`
  );
}
