/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Resume card loading", () => {
  let stubs;

  const sandbox = useSandbox();

  afterEach(async () => {
    await stubs?.cleanup();
    stubs = null;
  });

  describe("when resume activity is enabled", () => {
    usePrefs(RESUME_ACTIVITY_PREFS);

    it("omits entries with an empty headline and keeps the tab payload", async () => {
      stubs = await stubResumeActivityGeneration(sandbox);
      await openOnlyAIWindowTab(win);

      const aiWindow = await waitForResumeCards(win.gBrowser.selectedBrowser);

      Assert.deepEqual(
        aiWindow.resumeCards.map(({ memory }) => memory.id),
        [stubs.memories[0].id],
        "Entries with empty generated headlines should be omitted"
      );
      Assert.equal(
        aiWindow.resumeCards[0].content.previewTabs.length,
        4,
        "The resume card should retain its tab payload"
      );
      Assert.equal(
        getResumeCardElements(aiWindow).length,
        1,
        "The resume card should render"
      );
    });

    it("does not reload after a new chat", async () => {
      stubs = await stubResumeActivityGeneration(sandbox);
      await openOnlyAIWindowTab(win);
      const aiWindow = await waitForResumeCards(win.gBrowser.selectedBrowser);

      stubs.suggestSpy.resetHistory();
      const load = sandbox.spy(aiWindow, "loadResumeCards");
      aiWindow.onCreateNewChatClick();

      Assert.ok(load.calledOnce, "New Chat evaluates resume-card eligibility");
      await load.firstCall?.returnValue;
      Assert.ok(
        stubs.suggestSpy.notCalled,
        "New Chat should not re-trigger resume-activity generation"
      );
    });

    it("settles an empty lookup without displaying cards", async () => {
      sandbox
        .stub(MemoriesManager, "getAllMemories")
        .resolves([{ id: "memory-1", memory_summary: "Test" }]);
      sandbox.stub(JourneyManager, "suggestJourneysToResume").resolves([]);

      const aiWindow = await openOnlyAIWindowTab(win);

      Assert.equal(await aiWindow.resumeCardsSettled, "empty");
      Assert.deepEqual(
        aiWindow.resumeCards,
        [],
        "The empty lookup has no cards"
      );
    });

    it("gives each new tab its own fresh opportunity", async () => {
      stubs = await stubResumeActivityGeneration(sandbox);
      await openOnlyAIWindowTab(win);
      await waitForResumeCards(win.gBrowser.selectedBrowser);

      const extraTab = await useTabs().open(AIWINDOW_URL, { win });
      const aiWindow2 = await waitForResumeCards(extraTab.linkedBrowser);

      Assert.ok(
        aiWindow2.resumeCards.length,
        "A newly opened tab should get its own fresh resume cards opportunity"
      );
    });

    it("displays the top 4 of the pool and reveals the next on dismiss", async () => {
      stubs = await stubResumeActivityGenerationPool(sandbox, 5);
      await openOnlyAIWindowTab(win);
      const aiWindow = await waitForResumeCards(win.gBrowser.selectedBrowser);

      const resumeIds = window => window.resumeCards.map(c => c.memory.id);
      const poolIds = stubs.memories.map(({ id }) => id);
      Assert.deepEqual(
        resumeIds(aiWindow),
        poolIds.slice(0, 4),
        "Only the top 4 of the 5-candidate pool should display"
      );

      const [firstCard] = getResumeCardElements(aiWindow);
      const root = firstCard.getRootNode();
      await clickResumeCardMenuItem(
        firstCard,
        "aiwindow-resume-card-dismiss-menu"
      );

      await waitForChange(
        root,
        () =>
          getResumeCardElements(aiWindow).every(
            card => card.journeyId !== poolIds[0]
          ),
        "The dismissed card is removed from the current tab"
      );
      Assert.ok(
        !resumeIds(aiWindow).includes(poolIds[0]),
        "The dismissed candidate is removed from the tab's resume cards"
      );

      const extraTab = await useTabs().open(AIWINDOW_URL, { win });
      const aiWindow2 = await waitForResumeCards(extraTab.linkedBrowser);

      Assert.deepEqual(
        resumeIds(aiWindow2),
        poolIds.slice(1, 5),
        "A new tab should surface the pool's 5th candidate in the dismissed slot"
      );
    });

    it("shows skeleton cards while the lookup is slow", async () => {
      sandbox
        .stub(MemoriesManager, "getAllMemories")
        .resolves([{ id: "memory-1", memory_summary: "Test" }]);
      const lookup = Promise.withResolvers();
      sandbox
        .stub(JourneyManager, "suggestJourneysToResume")
        .returns(lookup.promise);
      onTestFinished(() => lookup.resolve([]));

      const aiWindow = await openOnlyAIWindowTab(win);

      const section = await waitForChange(
        aiWindow.shadowRoot,
        () => aiWindow.shadowRoot.querySelector("smartwindow-resume-section"),
        "Wait for smartwindow-resume-section element"
      );
      await waitForChange(
        section.shadowRoot,
        () => section.shadowRoot.querySelector(".resume-card-skeleton"),
        "Wait for the skeleton cards"
      );

      lookup.resolve([
        {
          memory: { id: "memory-1" },
          content: {
            headline: "Pick up your research",
            status: "Continue reading",
            previewTabs: [{ url: "https://example.com/1", title: "Example 1" }],
          },
        },
      ]);
      Assert.equal(await aiWindow.resumeCardsSettled, "published");
      await aiWindow.updateComplete;
      await section.updateComplete;

      Assert.equal(
        section.shadowRoot.querySelector(".resume-card-skeleton"),
        null,
        "Skeleton cards should be gone once the lookup resolves"
      );
      Assert.equal(
        section.shadowRoot.querySelectorAll("smartwindow-resume-card").length,
        1,
        "The resolved card should render"
      );
    });
  });

  describe("when a chat starts during the lookup", () => {
    usePrefs(RESUME_ACTIVITY_PREFS);
    const mock = useMockEngine();

    it("settles the pending resume-card load as canceled", async () => {
      const lookupStarted = Promise.withResolvers();
      const lookup = Promise.withResolvers();
      onTestFinished(() => lookup.resolve([]));
      sandbox
        .stub(MemoriesManager, "getAllMemories")
        .resolves([{ id: "memory-1", memory_summary: "Test" }]);
      const suggest = sandbox
        .stub(JourneyManager, "suggestJourneysToResume")
        .callsFake(() => {
          lookupStarted.resolve();
          return lookup.promise;
        });
      const aiWindow = await openOnlyAIWindowTab(win);
      await lookupStarted.promise;
      const browser = win.gBrowser.selectedBrowser;
      await typeInSmartbar(browser, "Hello");

      await submitSmartbar(browser);
      Assert.equal(await aiWindow.resumeCardsSettled, "canceled");
      lookup.resolve([
        {
          memory: { id: "memory-1" },
          content: {
            headline: "Pick up your research",
            status: "Continue reading",
            previewTabs: [{ url: "https://example.com/1", title: "Example 1" }],
          },
        },
      ]);
      await suggest.firstCall.returnValue;
      await mock.engine.respondTo({ purpose: "chat", response: "Hi" });
      await waitForSmartbarIdle(browser);

      Assert.ok(!aiWindow.resumeCardsLoading, "The loading state clears");
      Assert.deepEqual(aiWindow.resumeCards, [], "Late cards stay hidden");
    });
  });

  describe("when generation is gated off", () => {
    describe("with both memories prefs off", () => {
      usePrefs([
        ["browser.smartwindow.memories.generateFromConversation", false],
        ["browser.smartwindow.memories.generateFromHistory", false],
      ]);

      it("does not load with both memories prefs off", async () => {
        // Existing memories should not override disabled generation prefs.
        sandbox
          .stub(MemoriesManager, "getAllMemories")
          .resolves([{ id: "memory-1", memory_summary: "Test" }]);
        const suggestSpy = sandbox.spy(
          JourneyManager,
          "suggestJourneysToResume"
        );

        const aiWindow = await openOnlyAIWindowTab(win);

        Assert.equal(await aiWindow.resumeCardsSettled, "skipped");
        Assert.deepEqual(
          aiWindow.resumeCards,
          [],
          "Resume cards should not load with both memories prefs off"
        );
        Assert.ok(
          suggestSpy.notCalled,
          "Resume card generation should not run with both memories prefs off"
        );
      });
    });

    describe("with the feature pref off", () => {
      usePrefs([
        ...RESUME_ACTIVITY_PREFS,
        ["browser.smartwindow.resumeActivity.enabled", false],
      ]);

      it("does not load when the feature pref is off", async () => {
        stubs = await stubResumeActivityGeneration(sandbox);

        const aiWindow = await openOnlyAIWindowTab(win);
        Assert.equal(await aiWindow.resumeCardsSettled, "skipped");
        await aiWindow.updateComplete;
        const section = aiWindow.shadowRoot.querySelector(
          "smartwindow-resume-section"
        );
        await section.updateComplete;

        Assert.ok(
          stubs.suggestSpy.notCalled,
          "Resume generation should not run when the feature is disabled"
        );
        Assert.deepEqual(
          aiWindow.resumeCards,
          [],
          "No resume cards should load"
        );
        Assert.equal(
          section.shadowRoot.querySelector(".resume-section-grid"),
          null,
          "The resume section should render nothing"
        );
      });
    });

    describe("with the memories prefs on", () => {
      // Enabled prefs cannot generate resume cards without memories.
      usePrefs(RESUME_ACTIVITY_PREFS);

      it("does not load without existing memories", async () => {
        sandbox.stub(MemoriesManager, "getAllMemories").resolves([]);
        const suggestSpy = sandbox.spy(
          JourneyManager,
          "suggestJourneysToResume"
        );

        const aiWindow = await openOnlyAIWindowTab(win);

        Assert.equal(await aiWindow.resumeCardsSettled, "skipped");
        Assert.deepEqual(
          aiWindow.resumeCards,
          [],
          "Resume cards should not load with no existing memories, even with prefs on"
        );
        Assert.ok(
          suggestSpy.notCalled,
          "Resume card generation should not run with no existing memories"
        );
      });
    });
  });
});
