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
    it("should not load prompts to the wrong tab", async () => {
      // Trigger opening the sidebar so initial starter prompts display
      await navigateTo("https://example.com", smartWindow.win);
      const firstTab = smartWindow.win.gBrowser.selectedTab;

      await TestUtils.waitForCondition(
        () => AIWindowUI.isSidebarOpen(smartWindow.win),
        "Sidebar should be open"
      );
      await TestUtils.waitForCondition(
        () => getSidebarPromptButtons(smartWindow.win).includes("prompt 1"),
        "First set of prompts should be rendered"
      );

      Assert.deepEqual(
        getSidebarPromptButtons(smartWindow.win),
        ["prompt 1", "prompt 2"],
        "Should display first set of prompts"
      );

      // Open up second tab
      const secondTab = await smartWindow.openTab("https://example.net");

      // Start a conversation so that starter prompts should not be displayed
      const sidebarBrowser =
        smartWindow.win.document.getElementById("ai-window-browser");
      await typeInSmartbar(sidebarBrowser, "Hello world");
      await submitSmartbar(sidebarBrowser);
      await mock.engine.respondTo({
        purpose: "chat",
        response: "Hi",
      });
      await TestUtils.waitForCondition(
        () => !getSidebarPromptButtons(smartWindow.win).length,
        "Starter prompts should be hidden after starting a conversation on tab 2"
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

      // wait for conversation messages
      await TestUtils.waitForCondition(() => {
        const el = sidebarBrowser?.contentDocument?.querySelector("ai-window");
        return el && el.conversationMessageCount > 0;
      }, "Tab 2's conversation should have messages after submit");

      // Hold the starter prompts mocked response
      const { promise: startersReleased, resolve: releaseStarters } =
        Promise.withResolvers();
      starters.released = startersReleased;
      const requestCountBeforeSwitch = starters.requestCount;

      // Switch back to tab 1 to trigger loading starter prompts, and before
      // they are answered switch back to tab 2 where starter prompts should
      // not display
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, firstTab);
      await TestUtils.waitForCondition(
        () => starters.requestCount > requestCountBeforeSwitch,
        "Switching to tab 1 should request starter prompts"
      );
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, secondTab);

      starters.released = null;
      releaseStarters();

      // Wait for conversation to start and starters to hide
      const sidebarBrowser2 =
        smartWindow.win.document.getElementById("ai-window-browser");
      await TestUtils.waitForCondition(() => {
        const aiWindowEl =
          sidebarBrowser2?.contentDocument?.querySelector("ai-window");
        return (
          aiWindowEl &&
          aiWindowEl.conversationMessageCount > 0 &&
          !aiWindowEl.showStarters
        );
      }, "Sidebar should have settled on tab 2's conversation with starters hidden");

      // Verify that starter prompts aren't being displayed on tab 2
      Assert.deepEqual(
        getSidebarPromptButtons(smartWindow.win),
        [],
        "Starter prompts from tab 1 should not appear on tab 2"
      );
    });

    it("should load prompts when switching back to a tab whose load was cut short", async () => {
      await navigateTo("https://example.com", smartWindow.win);
      const firstTab = smartWindow.win.gBrowser.selectedTab;
      await TestUtils.waitForCondition(
        () => getSidebarPromptButtons(smartWindow.win).includes("prompt 1"),
        "First set of prompts should be rendered"
      );

      responseContent[0] = "prompt 3\nprompt 4";
      const { promise: startersReleased, resolve: releaseStarters } =
        Promise.withResolvers();
      starters.released = startersReleased;
      const requestCountBeforeNavigation = starters.requestCount;
      await navigateTo("https://example.org", smartWindow.win);
      await TestUtils.waitForCondition(
        () => starters.requestCount > requestCountBeforeNavigation,
        "Prompts for the new page should be requested"
      );
      const { conversation } = smartWindow.win.document
        .getElementById("ai-window-browser")
        .contentDocument.querySelector("ai-window");

      await smartWindow.openTab("https://example.net");
      starters.released = null;
      releaseStarters();
      await TestUtils.waitForCondition(
        () => conversation.transientStarterUrl === null,
        "The cut-short load should give up its page"
      );

      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, firstTab);
      await TestUtils.waitForCondition(
        () =>
          conversation.transientStarters?.some(
            ({ text }) => text === "prompt 3"
          ) && getSidebarPromptButtons(smartWindow.win).includes("prompt 3"),
        "Prompts for the page should load after switching back"
      );
    });
  });

  describe("when switching tabs while another tab's reply is pending", () => {
    it("should load starter prompts for the empty tab", async () => {
      await navigateTo("https://example.com", smartWindow.win);
      const firstTab = smartWindow.win.gBrowser.selectedTab;
      await TestUtils.waitForCondition(
        () => getSidebarPromptButtons(smartWindow.win).includes("prompt 1"),
        "First set of prompts should be rendered"
      );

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
      const aiWindow =
        sidebarBrowser.contentDocument.querySelector("ai-window");
      Assert.ok(aiWindow.isGenerating, "Tab 2's reply is pending");

      const requestCountBeforeSwitch = starters.requestCount;
      await BrowserTestUtils.switchTab(smartWindow.win.gBrowser, firstTab);
      await TestUtils.waitForCondition(
        () => starters.requestCount > requestCountBeforeSwitch,
        "Switching to tab 1 should request starter prompts"
      );
      Assert.ok(aiWindow.isGenerating, "Tab 2's reply is still pending");

      respond("Hi");
      await TestUtils.waitForCondition(
        () => !aiWindow.isGenerating,
        "Tab 2's reply should finish"
      );
    });
  });

  describe("with starter loads held open", () => {
    let aiWindow = null;
    let loads = [];
    let releaseGeneration = null;
    let olderLoad, newerLoad;

    afterEach(async () => {
      if (aiWindow) {
        await TestUtils.waitForCondition(
          () => !aiWindow.isGenerating,
          "Chat generation should finish before closing the window"
        );
      }
      aiWindow = null;
    });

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
      await navigateTo("https://example.com", smartWindow.win);
      await TestUtils.waitForCondition(
        () => getSidebarPromptButtons(smartWindow.win).includes("prompt 1"),
        "Initial starter prompts should be rendered"
      );

      const sidebarBrowser =
        smartWindow.win.document.getElementById("ai-window-browser");
      aiWindow = sidebarBrowser.contentDocument.querySelector("ai-window");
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

      releaseGeneration.resolve();
      await mock.engine.respondTo({
        purpose: "chat",
        response: "Hi",
      });
    });
  });
});
