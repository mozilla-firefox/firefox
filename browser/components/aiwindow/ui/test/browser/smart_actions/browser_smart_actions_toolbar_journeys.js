/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const RESUME_HEADLINE = "Pick up your research";
const RESUME_ID = "smart-actions-resume-journey";
// The journey stubResumeActivityGeneration stores has four pages.
const RESUME_ARGS = { count: 4, headline: RESUME_HEADLINE };
// Pages of the journey stubResumeActivityGeneration stores. OTHER_URL, from
// head.js, is outside it.
const JOURNEY_URL = "https://example.com/1";
const OTHER_JOURNEY_PAGE_URL = "https://example.com/2";

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
);

const { SmartActionsPageParent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/actors/SmartActionsPageParent.sys.mjs"
);

describe("Suggestions toolbar journeys", () => {
  const page = useToolbarWindow();
  usePrefs([
    ["browser.smartwindow.memories.generateFromConversation", true],
    ["browser.smartwindow.memories.generateFromHistory", true],
  ]);
  const sandbox = useSandbox();
  let stubs = null;
  let memoryId = null;

  beforeEach(async () => {
    // The test server doesn't have the journey's pages.
    sandbox.stub(SmartActionsPageParent.prototype, "status").resolves(200);
    // The mock engine stubs getToken too.
    AuthProvider.getToken.restore();
    stubs = await stubResumeActivityGeneration(sandbox, {
      token: "mock-fxa-token",
    });
    memoryId = stubs.memories[0].id;
    // Pages match the preview tabs New Tab last showed.
    await JourneyManager.suggestJourneysToResume();
  });

  afterEach(async () => {
    await stubs?.cleanup();
    stubs = null;
  });

  it("removes a matching journey when resume suggestions are turned off", async () => {
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);

    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.actionsToolbar.disabledActions", "resume"]],
    });
    try {
      await waitForToolbar(
        page.win,
        () => !hasLocalAction(page.win, RESUME_ID),
        "The journey disappears"
      );
    } finally {
      await SpecialPowers.popPrefEnv();
    }
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);
  });

  describe("with a prompt reading local labels", () => {
    usePrefs([customPrompt("Already offered: {local_actions}")]);

    it("sends the headline without the journey's preview URLs", async () => {
      await loadInTab(page.tab, JOURNEY_URL);
      await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);

      const { content, respond } = await askForSuggestions(page);
      respond(chatActions());
      Assert.stringContains(
        content,
        RESUME_HEADLINE,
        "Includes the journey label"
      );
      Assert.ok(
        !content.includes(OTHER_JOURNEY_PAGE_URL),
        "Omits preview URLs"
      );
    });
  });

  it("offers the journey on each of its pages", async () => {
    await loadInTab(page.tab, JOURNEY_URL);

    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);
    await loadInTab(page.tab, OTHER_JOURNEY_PAGE_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);
  });

  it("shows the journey's favicons and overflow badge", async () => {
    const { win } = page;

    await loadInTab(page.tab, JOURNEY_URL);
    const preview = await waitForToolbar(
      win,
      () =>
        win.document.querySelector(
          `#${TOOLBAR_ID} [data-l10n-id="${RESUME_ID}"] .sw-prompt-favicons`
        ),
      "Waiting for the journey preview"
    );
    await TestUtils.waitForCondition(
      () => preview.checkVisibility(),
      "The favicon cluster is visible in the button"
    );

    const icons = [...preview.querySelectorAll("img")];
    Assert.equal(icons.length, 2, "Two of the four favicons are shown");
    Assert.ok(
      icons.every(icon =>
        icon.src.startsWith("page-icon:https://example.com/")
      ),
      "The images use the stored journey pages' favicons"
    );
    Assert.equal(
      preview.querySelector(".sw-prompt-favicon-overflow")?.textContent,
      "+2",
      "The badge counts the other two pages"
    );
  });

  it("clears the preview when the tab leaves the journey", async () => {
    const { win } = page;
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(win, [[RESUME_ID, RESUME_ARGS]]);

    await loadInTab(page.tab, OTHER_URL);
    await waitForToolbar(
      win,
      () => !hasLocalAction(win, RESUME_ID),
      "Waiting for the journey to leave the toolbar"
    );
    const button = await waitForSuggestButton(win);

    Assert.ok(
      !button.querySelector(".smart-actions-journey-preview"),
      "The Ask button has no journey preview"
    );
  });

  it("updates the journey match after same-document navigation", async () => {
    const { win } = page;
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(win, [[RESUME_ID, RESUME_ARGS]]);

    await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
      content.history.pushState(null, "", "/outside-journey");
    });

    await waitForToolbar(
      win,
      () => !hasLocalAction(win, RESUME_ID),
      "The new URL doesn't belong to the journey"
    );
  });

  it("finds the journey by its headline with toolbar type-ahead", async () => {
    const { win } = page;
    const headline = "Trail research";
    await JourneyStore.addOrUpdateJourney({
      memoryId,
      headline,
      status: "Continue reading",
    });
    await loadInTab(page.tab, JOURNEY_URL);
    const button = await waitForToolbar(
      win,
      () =>
        win.document.querySelector(
          `#${TOOLBAR_ID} [data-l10n-id="${RESUME_ID}"][tooltiptext^="${headline} ("]`
        ),
      "Waiting for the journey headline to be localized"
    );
    const ask = await waitForSuggestButton(win);
    await SimpleTest.promiseFocus(win);
    ask.focus();

    EventUtils.synthesizeKey("t", {}, win);

    Assert.equal(win.document.activeElement, button, "The journey takes focus");
  });

  it("keeps keyboard focus on Ask when a journey appears before it", async () => {
    const { win } = page;
    const lookup = Promise.withResolvers();
    onTestFinished(() => lookup.resolve());
    const matchJourney = JourneyManager.matchJourneyForUrls;
    sandbox
      .stub(JourneyManager, "matchJourneyForUrls")
      .callsFake(async (...args) => {
        await lookup.promise;
        return matchJourney.apply(JourneyManager, args);
      });
    await loadInTab(page.tab, JOURNEY_URL);
    const ask = await waitForSuggestButton(win);
    await SimpleTest.promiseFocus(win);
    await ask.updateComplete;
    ask.focus();

    lookup.resolve();

    await waitForLocalActions(win, [[RESUME_ID, RESUME_ARGS]]);
    const replacement = await waitForSuggestButton(win);
    await TestUtils.waitForCondition(
      () => win.document.activeElement === replacement,
      "Focus follows Ask to its new position"
    );

    EventUtils.synthesizeKey("KEY_Enter", {}, win);

    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    respond(chatActions(SUGGESTION));
    await waitForToolbar(
      win,
      () => suggestionLabels(win).includes(SUGGESTION),
      "Enter activates the focused Ask button"
    );
  });

  it("doesn't offer a journey on a page outside every journey", async () => {
    const match = sandbox.spy(JourneyManager, "matchJourneyForUrls");

    await loadInTab(page.tab, OTHER_URL);

    await TestUtils.waitForCondition(
      () => match.called,
      "The page is matched against the journeys"
    );
    await match.lastCall.returnValue;
    await waitForSuggestButton(page.win);
    Assert.ok(
      !hasLocalAction(page.win, RESUME_ID),
      "No journey for a page outside every journey"
    );
  });

  it("records the journey without its title", async () => {
    Services.fog.testResetFOG();

    await loadInTab(page.tab, JOURNEY_URL);

    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);
    const shown = await TestUtils.waitForCondition(
      () =>
        recorded("actionsToolbarShown").find(({ types }) =>
          types.includes("resume")
        ),
      "Waiting for the journey to be recorded"
    );
    Assert.ok(shown, "The journey is recorded as shown");
    Assert.equal(
      shown.sources.split(",")[shown.types.split(",").indexOf("resume")],
      "local",
      "As a local action"
    );
    Assert.ok(
      !JSON.stringify(shown).includes(RESUME_HEADLINE),
      "The journey's title isn't recorded"
    );
  });

  it("resumes the journey in the sidebar", async () => {
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);
    Services.fog.testResetFOG();

    clickAction(page.win, RESUME_ID);

    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    const sidebarBrowser = page.win.document.getElementById(
      AIWindowUI.BROWSER_ID
    );
    const { toolUIData } = getChatConversation(sidebarBrowser).messages.at(-1);
    Assert.ok(toolUIData.isResumeActivity, "It resumes the journey");
    Assert.equal(
      toolUIData.journeyId,
      memoryId,
      "Tabs it opens won't offer the journey again"
    );
    Assert.ok(
      ResumeActivity.getJourneysResumedIn(page.tab).has(memoryId),
      "The page it was resumed from won't offer it again"
    );
    Assert.equal(
      Glean.smartWindow.quickPromptClicked.testGetValue(),
      null,
      "Not counted as a sidebar starter click"
    );
    const click = await waitForClick("resume");
    Assert.equal(
      click.chat_id,
      getChatConversation(sidebarBrowser).id,
      "The click has the id of the chat it started"
    );
    respond("Sure.");
  });

  it("records a journey that can't be opened", async () => {
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);
    Services.fog.testResetFOG();
    const error = new TypeError("Can't build the chat");
    sandbox
      .stub(JourneyManager, "constructConversationToResumeJourney")
      .rejects(error);
    // What it falls back to without the journey's own prompt.
    sandbox.stub(ChatConversation.prototype, "loadSystemPrompt").rejects(error);

    clickAction(page.win, RESUME_ID);

    const [failure] = await TestUtils.waitForCondition(() => {
      const failures = recorded("actionsToolbarClickFailed");
      return failures.length && failures;
    }, "Waiting for the failure to be recorded");
    Assert.equal(failure.type, "resume", "The journey's button");
    Assert.equal(failure.error, "TypeError", "The error's name");
    Assert.equal(failure.lineno, String(error.lineNumber), "Its line");
  });

  it("keeps the journey's action running while its chat is built", async () => {
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);
    const build = JourneyManager.constructConversationToResumeJourney;
    const building = Promise.withResolvers();
    const construct = sandbox
      .stub(JourneyManager, "constructConversationToResumeJourney")
      .callsFake(async (...args) => {
        await building.promise;
        return build.apply(JourneyManager, args);
      });
    const resume = sandbox.spy(AIWindowUI, "resumeJourneyInSidebar");

    clickAction(page.win, RESUME_ID);
    let ready = false;
    const resumed = resume.firstCall.returnValue.then(() => (ready = true));
    await TestUtils.waitForCondition(
      () => construct.called,
      "Waiting for the chat to be built"
    );

    Assert.ok(
      !ready,
      "Still running, so clicking again meanwhile does nothing"
    );
    building.resolve();
    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    respond("Sure.");
    await resumed;
  });

  it("hides a journey once it's dismissed", async () => {
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);

    await JourneyManager.dismiss({ memory: { id: memoryId } });
    SmartActionsToolbar.updateAll();

    await waitForToolbar(
      page.win,
      () => !hasLocalAction(page.win, RESUME_ID),
      "Waiting for the dismissed journey to go"
    );
  });

  it("updates sidebar actions when dismissing the journey frees a toolbar slot", async () => {
    const { win } = page;
    const labels = [
      "Find sources",
      "Compare prices",
      "Find reviews",
      "Find related pages",
    ];
    await loadInTab(page.tab, OTHER_JOURNEY_PAGE_URL);
    await waitForLocalActions(win, [[RESUME_ID, RESUME_ARGS]]);
    await AIWindowUI.openSidebar(win);
    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    respond(
      JSON.stringify({
        actions: labels.map(label => ({ type: "search", label })),
      })
    );
    // The third search starts in the sidebar.
    await waitForSidebarStarters(win, starters =>
      starters.some(({ text }) => text === labels[2])
    );
    const engines = page.engine.createEngine.callCount;

    await JourneyManager.dismiss({ memory: { id: memoryId } });
    SmartActionsToolbar.updateAll();

    await waitForToolbar(
      win,
      () => suggestionLabels(win).includes(labels[2]),
      "The third search moves into the bar"
    );
    const kept = await waitForSidebarStarters(
      win,
      starters => !starters.some(({ text }) => text === labels[2])
    );
    Assert.deepEqual(
      kept.map(({ text }) => text),
      [labels[3]],
      "The sidebar keeps the fourth search"
    );
    Assert.equal(
      page.engine.createEngine.callCount,
      engines,
      "Reallocating the searches uses the cached reply"
    );
  });

  it("hides a journey once it's snoozed", async () => {
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);

    await JourneyManager.dismissUntil(
      { memory: { id: memoryId } },
      Date.now() + 24 * 60 * 60 * 1000
    );
    SmartActionsToolbar.updateAll();

    await waitForToolbar(
      page.win,
      () => !hasLocalAction(page.win, RESUME_ID),
      "Waiting for the snoozed journey to go"
    );
  });

  it("hides a journey in a tab it was resumed into", async () => {
    await loadInTab(page.tab, JOURNEY_URL);
    await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);

    ResumeActivity.markTabsResumedFrom(memoryId, [page.tab]);
    SmartActionsToolbar.updateAll();

    await waitForToolbar(
      page.win,
      () => !hasLocalAction(page.win, RESUME_ID),
      "Waiting for the resumed journey to go"
    );
  });

  describe("with sidebar journeys", () => {
    usePrefs([["browser.smartwindow.resumeActivity.sidebar.enabled", true]]);

    it("leaves the journey out of the sidebar while the bar offers it", async () => {
      answerStarterRequests(page.engine, [
        "Summarize this page\nWhat should I read next?",
      ]);
      await loadInTab(page.tab, JOURNEY_URL);
      await waitForLocalActions(page.win, [[RESUME_ID, RESUME_ARGS]]);

      await AIWindowUI.openSidebar(page.win);
      onTestFinished(() => AIWindowUI.closeSidebar(page.win));

      const starters = await waitForSidebarStarters(page.win);
      Assert.ok(
        !starters.some(({ type }) => type == "resume"),
        "The sidebar leaves the journey to the bar"
      );
    });

    describe("while page suggestions show in the sidebar", () => {
      usePrefs([
        ["browser.smartwindow.actionsToolbar.visible", false],
        // Drops an answer an earlier test left for the page.
        customPrompt("Suggest beside a journey for {url}"),
      ]);
      useTelemetry();

      it("counts the sidebar's own journey starter in the toolbar's telemetry", async () => {
        await loadInTab(page.tab, JOURNEY_URL);
        page.engine
          .captureRequest({ purpose: "chat" })
          .then(({ respond }) => respond(chatActions("One", "Two", "Three")))
          .catch(() => {});
        const aiWindow = await openSidebar(page.win);
        // The sidebar offers its own journey starter.
        await waitForSidebarStarters(page.win, starters =>
          starters.some(({ type }) => type == "resume")
        );

        const shown = await TestUtils.waitForCondition(
          () =>
            recorded("actionsToolbarShown").find(
              ({ types }) => types == "resume,chat,chat"
            ),
          "Waiting for the journey starter to be recorded with the chats"
        );
        Assert.deepEqual(
          shown,
          {
            cached: "false",
            count: "3",
            flow_id: recorded("actionsToolbarRequest")[0].flow_id,
            lengths: ",3,3",
            model: recorded("actionsToolbarRequest")[0].model,
            same_page: "false",
            sources: "local,model,model",
            surface: "sidebar",
            types: "resume,chat,chat",
          },
          "The journey starter is recorded first, before the chats it leaves room for"
        );

        sidebarPrompt(aiWindow, RESUME_HEADLINE).click();

        const { shown_ms, ...click } = await waitForClick("resume");
        Assert.greaterOrEqual(Number(shown_ms), 0, "How long it showed");
        Assert.deepEqual(
          click,
          {
            chat_id: aiWindow.conversationId,
            count: "3",
            position: "1",
            source: "local",
            surface: "sidebar",
            type: "resume",
          },
          "The journey starter's click is recorded as made in the sidebar"
        );
      });

      it("records the chats left once an outdated journey is dropped", async () => {
        await loadInTab(page.tab, JOURNEY_URL);
        page.engine
          .captureRequest({ purpose: "chat" })
          .then(({ respond }) => respond(chatActions("One", "Two")))
          .catch(() => {});
        const aiWindow = await openSidebar(page.win);
        await waitForSidebarStarters(page.win, starters =>
          ["One", RESUME_HEADLINE].every(label =>
            starters.some(({ text }) => text == label)
          )
        );
        sandbox.stub(JourneyManager, "matchJourneyForUrls").resolves(null);

        sidebarPrompt(aiWindow, RESUME_HEADLINE).click();
        await TestUtils.waitForCondition(
          () => recorded("actionsToolbarShown").at(-1).types == "chat,chat",
          "Waiting for the chats to be recorded without the journey"
        );
        sidebarPrompt(aiWindow, "One").click();

        const click = await waitForClick("chat");
        Assert.equal(click.position, "1", "The chat moved up to first");
        Assert.equal(click.count, "2", "The journey isn't counted");
      });
    });
  });
});
