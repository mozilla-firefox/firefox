/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async function () {
  await setupMockSearchProvider();
});

// The search hands the chat off to the window's sidebar, which another test
// can't get back to a known state, so each test opens a window of its own.
describe("run_search from a Smart Window chat", () => {
  /**
   * Test that run_search tool calls work end-to-end from the AI window.
   *
   * This catches the browsingContext vs win context mismatch (Bug 2012830):
   * ai-window.mjs must pass { browsingContext } to Chat.fetchWithHistory so
   * that RunSearch.runSearch and the post-tool sidebar handoff can find the
   * window.
   */
  describe("when the search hands off to the sidebar", () => {
    let sandbox;
    let handoffSpy;
    let searchManager;
    let engineManager;
    let win;

    beforeEach(() => {
      sandbox = sinon.createSandbox();
      handoffSpy = sandbox.spy(AIWindow, "openSidebarAndContinue");
      searchManager = new MockSearchManager();
      engineManager = new MockEngineManager();
    });

    afterEach(async () => {
      await AIWindowTestUtils.cleanupSearchHandoff({
        win,
        engineManager,
        searchManager,
        sandbox,
      });
      win = null;
    });

    // A full-page search preserves the conversation and renders its response
    // in the sidebar with a generated title.
    it("continues a full-page search in the sidebar", async () => {
      const runSearchStub = sandbox
        .stub(RunSearch, "runSearch")
        .callsFake((_params, browsingContext) =>
          AIWindowTestUtils.runSearchWithSidebarHandoff(browsingContext)
        );
      win = await openAIWindow();
      const tab = await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        AIWINDOW_URL
      );
      await AIWindowTestUtils.preloadAndCloseSidebar(win, tab);

      await AIWindowTestUtils.dispatchSmartbarCommit(
        tab.linkedBrowser,
        "search the web for something",
        "chat"
      );
      const continuation = await AIWindowTestUtils.captureSearchHandoff(
        engineManager,
        searchManager,
        "test search query"
      );

      Assert.ok(runSearchStub.calledOnce, "The search tool runs once");
      Assert.ok(handoffSpy.calledOnce, "The handoff continues in the sidebar");
      Assert.ok(AIWindowUI.isSidebarOpen(win), "Search opens the sidebar");

      const sidebarBrowser = win.document.getElementById("ai-window-browser");
      await AIWindowTestUtils.completeSearchHandoff(
        engineManager,
        sidebarBrowser,
        continuation,
        "Here are your search results."
      );

      await AIWindowTestUtils.assertSidebarSmartbarFocused(
        win,
        "Full-page search handoff"
      );
    });

    // A sidebar search navigates the adjacent tab and renders the completed
    // response in the sidebar.
    it("searches in the adjacent tab when asked from the sidebar", async () => {
      let expectedBrowsingContext;
      const runSearchStub = sandbox
        .stub(RunSearch, "runSearch")
        .callsFake(async (_params, browsingContext) => {
          Assert.strictEqual(
            browsingContext,
            expectedBrowsingContext,
            "The tool receives the adjacent tab's browsing context"
          );
          const ctxBrowser = browsingContext.embedderElement;
          const loaded = BrowserTestUtils.browserLoaded(ctxBrowser);
          BrowserTestUtils.startLoadingURIString(
            ctxBrowser,
            "https://example.com/search_results"
          );
          await loaded;

          return "Mock search results";
        });
      ({ win } = await openAIWindowWithSidebar());
      expectedBrowsingContext = win.gBrowser.selectedBrowser.browsingContext;
      const sidebarBrowser = win.document.getElementById("ai-window-browser");

      await AIWindowTestUtils.dispatchSmartbarCommit(
        sidebarBrowser,
        "search the web from sidebar",
        "chat"
      );
      const continuation = await AIWindowTestUtils.captureSearchHandoff(
        engineManager,
        searchManager,
        "sidebar search query"
      );

      Assert.ok(runSearchStub.calledOnce, "The search tool runs once");
      Assert.ok(handoffSpy.calledOnce, "The handoff continues in the sidebar");

      await AIWindowTestUtils.completeSearchHandoff(
        engineManager,
        sidebarBrowser,
        continuation,
        "Sidebar search results."
      );

      Assert.ok(AIWindowUI.isSidebarOpen(win), "The sidebar remains open");
    });
  });

  describe("when the search runs beside the sidebar", () => {
    let sandbox;
    let win;

    beforeEach(() => {
      sandbox = sinon.createSandbox();
    });

    afterEach(async () => {
      sandbox.restore();
      if (win) {
        await BrowserTestUtils.closeWindow(win);
      }
      win = null;
    });

    it("shows the sidebar's searching indicator until it finishes", async () => {
      let sidebarBrowser;
      ({ win, sidebarBrowser } = await openAIWindowWithSidebar());
      const aiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
      const indicatorSpy = sandbox.spy(aiWindow, "showSearchingIndicator");
      await driveRunSearch(win.gBrowser.selectedBrowser, " test query ");

      Assert.deepEqual(
        indicatorSpy.args,
        [
          [true, "test query"],
          [false, null],
        ],
        "The indicator shows the trimmed query, then hides"
      );
    });
  });

  // Bug 2037648: when the assistant kicks off a search, the load must not
  // steal keyboard focus into the loaded search results.
  describe("when the assistant loads the search results", () => {
    let sandbox;
    let win;

    beforeEach(async () => {
      sandbox = sinon.createSandbox();
      win = await openAIWindow();
    });

    afterEach(async () => {
      sandbox.restore();
      if (win) {
        await BrowserTestUtils.closeWindow(win);
      }
      win = null;
    });

    it("skips focusing the loaded search results", async () => {
      const loadSearchStub = sandbox
        .stub(SearchUIUtils, "loadSearch")
        .resolves();

      await AIWindow.performSearch("flights SFO to Boston", win);

      Assert.ok(
        loadSearchStub.calledOnce,
        "SearchUIUtils.loadSearch should be invoked once"
      );
      const args = loadSearchStub.firstCall.args[0];
      Assert.strictEqual(
        args.avoidBrowserFocus,
        true,
        "Search hand-off must skip focusing the loaded search results browser"
      );
      Assert.equal(args.where, "current", "Should load in the current tab");
    });
  });
});
