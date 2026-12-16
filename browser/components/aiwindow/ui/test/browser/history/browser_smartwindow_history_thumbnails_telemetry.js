/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

const { SearchBrowsingHistoryTool } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/SearchBrowsingHistoryTool.sys.mjs"
);

describe("smartwindow history thumbnails", () => {
  const page = useSharedAIWindow({ engine: true });
  const sandbox = useSandbox();
  let fakeHistoryResults;

  beforeEach(async () => {
    await Services.fog.testFlushAllChildren();

    fakeHistoryResults = getFakeHistoryResults();

    sandbox
      .stub(SearchBrowsingHistoryTool, "execute")
      .callsFake(getSearchBrowsingHistoryFake(fakeHistoryResults));
  });

  useTelemetry();

  describe("when user searches for history results", () => {
    it("records a history_displayed event", async () => {
      const browser = page.browser;

      await typeInSmartbar(browser, "show me sites in browsing history");
      await submitSmartbar(browser);

      await mockResponseWithSearchBrowsingHistory(
        page.engine,
        fakeHistoryResults
      );

      const hasAIChatGrid = await checkForElementInChatMessage(
        browser,
        "ai-chat-grid",
        -1
      );
      Assert.ok(hasAIChatGrid, "Should have rendered the grid");

      const events = await waitForHistoryTelemetry("historyDisplayed");
      Assert.equal(
        events.length,
        1,
        "Should record one history_displayed event"
      );

      const { extra } = events[0];
      Assert.equal(extra.location, "fullpage", "Should record the location");
      Assert.ok(extra.chat_id, "Should record a chat_id");
      Assert.notStrictEqual(
        extra.message_seq,
        undefined,
        "Should record a message_seq"
      );
      Assert.equal(
        extra.total,
        String(fakeHistoryResults.length),
        "Should record the number of displayed entries"
      );
      Assert.equal(extra.reason, "ask", "Should record the display reason");
    });

    describe("when the user clicks on an item", () => {
      it("records a history_click event", async () => {
        const browser = page.browser;

        await typeInSmartbar(browser, "show me sites in browsing history");
        await submitSmartbar(browser);

        await mockResponseWithSearchBrowsingHistory(
          page.engine,
          fakeHistoryResults
        );

        const newTabPromise = BrowserTestUtils.waitForNewTab(page.win.gBrowser);

        const clicked = await clickNthGridItem(browser, 1);
        Assert.ok(clicked, "Should have clicked a grid item");
        useTabs().track(await newTabPromise);

        const events = await waitForHistoryTelemetry("historyClick");
        Assert.equal(events.length, 1, "Should record one history_click event");

        const { extra } = events[0];
        Assert.equal(extra.location, "fullpage", "Should record the location");
        Assert.ok(extra.chat_id, "Should record a chat_id");
        Assert.notStrictEqual(
          extra.message_seq,
          undefined,
          "Should record a message_seq"
        );
        Assert.equal(
          extra.total,
          String(fakeHistoryResults.length),
          "Should record the total number of entries"
        );
        Assert.equal(
          extra.position,
          "1",
          "Should record the position of the clicked entry"
        );
      });
    });
  });
});
