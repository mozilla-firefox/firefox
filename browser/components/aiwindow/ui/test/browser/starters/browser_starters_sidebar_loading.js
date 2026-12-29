/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useFilePrefs(MEMORIES_OFF_PREFS);

describe("sidebar conversation starter prompts", () => {
  const mock = useMockEngine();
  let responseContent, starters;

  beforeEach(() => {
    responseContent = ["prompt 1\nprompt 2"];
    starters = answerStarterRequests(mock.engine, responseContent);
  });

  const smartWindow = useAIWindowPerTest();

  describe("when switching tabs while starter prompts load", () => {
    it("cancels another tab's load and retries it on return", async () => {
      // Trigger opening the sidebar so initial starter prompts display
      const prompts = await navigateToSidebarStarters(
        "https://example.com",
        smartWindow.win
      );
      const firstTab = smartWindow.win.gBrowser.selectedTab;

      Assert.deepEqual(
        prompts,
        ["prompt 1", "prompt 2"],
        "Should display first set of prompts"
      );

      // Open up second tab
      const secondStarters = promiseSidebarStarters(
        smartWindow.win,
        ({ tab, pageUrl, outcome }) =>
          tab !== firstTab &&
          pageUrl === "https://example.net/" &&
          outcome === "published"
      );
      const secondTab = await smartWindow.openTab("https://example.net");
      await secondStarters;

      // Start a conversation so that starter prompts should not be displayed
      const sidebarBrowser =
        smartWindow.win.document.getElementById("ai-window-browser");
      const aiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
      const secondConversationId = aiWindow.conversationId;
      const finished = promiseChatTurnFinished(aiWindow, secondConversationId);
      const hidden = BrowserTestUtils.waitForEvent(
        smartWindow.win,
        AIWINDOW_EVENT.STARTERS_VISIBILITY_CHANGED,
        false,
        ({ detail }) =>
          detail.mode === "sidebar" &&
          detail.tab === secondTab &&
          !detail.visible
      );
      await typeInSmartbar(sidebarBrowser, "Hello world");
      await submitSmartbar(sidebarBrowser);
      await mock.engine.respondTo({
        purpose: "chat",
        response: "Hi",
      });
      await hidden;
      await finished;
      Assert.greater(
        aiWindow.conversationMessageCount,
        0,
        "Tab 2 has chat messages"
      );

      // Navigate tab 1 in the background so switching back to it triggers
      // an uncached starter request instead of reusing the starters cached
      // for the initial example.com load.
      const firstTabLoaded = BrowserTestUtils.browserLoaded(
        firstTab.linkedBrowser
      );
      BrowserTestUtils.startLoadingURIString(
        firstTab.linkedBrowser,
        "https://example.org"
      );
      await firstTabLoaded;

      // Hold the starter prompts mocked response
      const { promise: startersReleased, resolve: releaseStarters } =
        Promise.withResolvers();
      starters.released = startersReleased;
      const requested = starters.nextRequest;

      // Switch back to tab 1 to trigger loading starter prompts, and before
      // they are answered switch back to tab 2 where starter prompts should
      // not display
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, firstTab);
      await requested;
      const canceled = promiseSidebarStarters(
        smartWindow.win,
        ({ tab, outcome }) => tab === firstTab && outcome === "canceled"
      );
      const restored = BrowserTestUtils.waitForEvent(
        smartWindow.win,
        AIWINDOW_EVENT.OPENED_CONVERSATION,
        false,
        ({ detail }) =>
          detail.tab === secondTab &&
          detail.conversationId === secondConversationId
      );
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, secondTab);
      const interrupted = await canceled;

      starters.released = null;
      releaseStarters();
      Assert.equal(
        interrupted.starters,
        null,
        "An interrupted load publishes no set"
      );

      await restored;
      await aiWindow.updateComplete;
      Assert.greater(
        aiWindow.conversationMessageCount,
        0,
        "Tab 2's messages were restored"
      );
      Assert.ok(
        !aiWindow.showStarters,
        "The restored conversation hides starters"
      );

      // Verify that starter prompts aren't being displayed on tab 2
      Assert.deepEqual(
        getSidebarPromptButtons(smartWindow.win),
        [],
        "Starter prompts from tab 1 should not appear on tab 2"
      );

      responseContent[0] = "Retried prompt 1\nRetried prompt 2";
      const retry = promiseSidebarStarters(
        smartWindow.win,
        ({ tab, conversationId, loadId, outcome }) =>
          tab === firstTab &&
          conversationId === interrupted.conversationId &&
          loadId > interrupted.loadId &&
          outcome === "published"
      );
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, firstTab);
      const { starters: newStarters } = await retry;

      Assert.deepEqual(
        newStarters.map(({ text }) => text),
        ["Retried prompt 1", "Retried prompt 2"],
        "Returning to the tab publishes its new starter set"
      );
    });

    it("should load prompts when switching back to a tab whose load was cut short", async () => {
      const prompts = await navigateToSidebarStarters(
        "https://example.com",
        smartWindow.win
      );
      const firstTab = smartWindow.win.gBrowser.selectedTab;
      Assert.deepEqual(
        prompts,
        ["prompt 1", "prompt 2"],
        "First set of prompts should be rendered"
      );

      responseContent[0] = "prompt 3\nprompt 4";
      const { promise: startersReleased, resolve: releaseStarters } =
        Promise.withResolvers();
      starters.released = startersReleased;
      const requested = starters.nextRequest;
      await navigateTo("https://example.org", smartWindow.win);
      await requested;

      const canceled = promiseSidebarStarters(
        smartWindow.win,
        ({ tab, outcome }) => tab === firstTab && outcome === "canceled"
      );
      await smartWindow.openTab("https://example.net");
      const interrupted = await canceled;
      starters.released = null;
      releaseStarters();

      const retry = promiseSidebarStarters(
        smartWindow.win,
        ({ tab, loadId, outcome }) =>
          tab === firstTab &&
          loadId > interrupted.loadId &&
          outcome === "published"
      );
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, firstTab);
      const { starters: newStarters } = await retry;

      Assert.deepEqual(
        newStarters.map(({ text }) => text),
        ["prompt 3", "prompt 4"],
        "Prompts for the page should load after switching back"
      );
    });
  });

  describe("when the suggestions toolbar is turned on while starter prompts load", () => {
    // Without the bar, only the prompts being loaded reach the sidebar.
    usePrefs([["browser.smartwindow.actionsToolbar.visible", false]]);

    it("should show the prompts", async () => {
      await navigateToSidebarStarters("https://example.com", smartWindow.win);

      responseContent[0] = "prompt 3\nprompt 4";
      const { promise: startersReleased, resolve: releaseStarters } =
        Promise.withResolvers();
      starters.released = startersReleased;
      const requested = starters.nextRequest;
      await navigateTo("https://example.org", smartWindow.win);
      await requested;

      const settled = promiseSidebarStarters(
        smartWindow.win,
        ({ pageUrl }) => pageUrl === "https://example.org/"
      );
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.actionsToolbar.enabled", true]],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());
      starters.released = null;
      releaseStarters();

      const { outcome, starters: shown } = await settled;
      Assert.equal(outcome, "published", "The load isn't canceled");
      Assert.deepEqual(
        shown.map(({ text }) => text),
        ["prompt 3", "prompt 4"],
        "The sidebar shows the prompts it was loading"
      );
    });
  });

  describe("when switching tabs while another tab's reply is pending", () => {
    it("should load starter prompts for the empty tab", async () => {
      await navigateToSidebarStarters("https://example.com", smartWindow.win);
      const firstTab = smartWindow.win.gBrowser.selectedTab;

      // Navigate tab 1 in the background before switching back to it, so it
      // needs an uncached starter request.
      await smartWindow.openTab("https://example.net");
      const firstTabLoaded = BrowserTestUtils.browserLoaded(
        firstTab.linkedBrowser
      );
      BrowserTestUtils.startLoadingURIString(
        firstTab.linkedBrowser,
        "https://example.org"
      );
      await firstTabLoaded;

      const sidebarBrowser =
        smartWindow.win.document.getElementById("ai-window-browser");
      await typeInSmartbar(sidebarBrowser, "Hello world");
      await submitSmartbar(sidebarBrowser);
      const { respond } = await mock.engine.captureRequest({
        purpose: "chat",
      });
      const aiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
      Assert.ok(aiWindow.isGenerating, "Tab 2's reply is pending");

      const finished = promiseChatTurnFinished(aiWindow);
      const requested = starters.nextRequest;
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, firstTab);
      await requested;
      Assert.ok(aiWindow.isGenerating, "Tab 2's reply is still pending");

      respond("Hi");
      await finished;
      Assert.ok(!aiWindow.isGenerating, "Tab 2's reply finished");
    });
  });

  describe("with starter loads held open", () => {
    let loads = [];
    let releaseGeneration = null;
    let olderLoad, newerLoad;

    const sandbox = useSandbox();

    afterEach(async () => {
      for (const load of loads) {
        load.release.resolve();
      }
      releaseGeneration?.resolve();
      await Promise.allSettled([olderLoad, newerLoad]);
      releaseGeneration = olderLoad = newerLoad = null;
      loads = [];
    });

    it("should cancel the latest starter load after an older load finishes", async () => {
      await navigateToSidebarStarters("https://example.com", smartWindow.win);

      const sidebarBrowser =
        smartWindow.win.document.getElementById("ai-window-browser");
      const aiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
      const tab = smartWindow.win.gBrowser.selectedTab;
      loads = Array.from({ length: 3 }, () => ({
        entered: Promise.withResolvers(),
        release: Promise.withResolvers(),
      }));
      const generationStarted = Promise.withResolvers();
      releaseGeneration = Promise.withResolvers();
      const formatValues = aiWindow.ownerDocument.l10n.formatValues.bind(
        aiWindow.ownerDocument.l10n
      );
      const loadSystemPrompt = aiWindow.conversation.loadSystemPrompt.bind(
        aiWindow.conversation
      );
      let loadIndex = 0;

      sandbox
        .stub(aiWindow.ownerDocument.l10n, "formatValues")
        .callsFake(async (...args) => {
          const load = loads[loadIndex++];
          const values = await formatValues(...args);
          load.entered.resolve();
          await load.release.promise;
          return values;
        });
      sandbox
        .stub(aiWindow.conversation, "loadSystemPrompt")
        .callsFake(async (...args) => {
          generationStarted.resolve();
          await releaseGeneration.promise;
          return loadSystemPrompt(...args);
        });

      aiWindow.conversation.transientStarterUrl = null;
      olderLoad = aiWindow.loadStarterPrompts(true, tab);
      await loads[0].entered.promise;

      aiWindow.conversation.transientStarterUrl = null;
      newerLoad = aiWindow.loadStarterPrompts(true, tab);
      await loads[1].entered.promise;

      loads[0].release.resolve();
      await olderLoad;

      await typeInSmartbar(sidebarBrowser, "Hello world");
      await submitSmartbar(sidebarBrowser);
      await generationStarted.promise;
      Assert.equal(
        aiWindow.conversationMessageCount,
        0,
        "Chat initialization should still be waiting for its system prompt"
      );

      Assert.ok(aiWindow.isGenerating, "Chat generation is in progress");
      loads[2].release.resolve();
      aiWindow.conversation.transientStarterUrl = null;
      await aiWindow.loadStarterPrompts(true, tab);
      Assert.equal(
        loadIndex,
        2,
        "No new starter load begins while chat initialization is in progress"
      );

      loads[1].release.resolve();
      await newerLoad;
      await aiWindow.updateComplete;
      Assert.ok(
        !aiWindow.showStarters,
        "The latest starter load should remain canceled after chat submission"
      );
      Assert.deepEqual(
        getSidebarPromptButtons(smartWindow.win),
        [],
        "Canceled starter prompts should not reappear before messages arrive"
      );

      const finished = promiseChatTurnFinished(aiWindow);
      releaseGeneration.resolve();
      await mock.engine.respondTo({
        purpose: "chat",
        response: "Hi",
      });
      await finished;
    });
  });
});
