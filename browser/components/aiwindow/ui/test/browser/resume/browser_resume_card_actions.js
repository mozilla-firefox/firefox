/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

useFilePrefs(RESUME_ACTIVITY_PREFS);

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Resume card actions", () => {
  let stubs;

  const sandbox = useSandbox();

  afterEach(async () => {
    await stubs?.cleanup();
    stubs = null;
  });

  describe("on a card that opens several tabs", () => {
    let section;
    let card;
    let journeyId;

    beforeEach(async () => {
      stubs = await stubResumeActivityGeneration(sandbox);
      // stubResumeActivityGeneration only produces one valid journey.
      [{ id: journeyId }] = stubs.memories;
      ({ section, card } = await waitForResumeCard(
        await openOnlyAIWindowTab(win)
      ));
    });

    it("snoozes it for 24 hours from the menu", async () => {
      const beforeSnooze = Date.now();

      selectMenuItem(card, journeyId, "snooze");

      await waitForNoCards(section, "Wait for the snoozed card to be removed");
      const afterSnooze = Date.now();
      assertAllDismissed(section, "Snoozing the last card");
      const metadata = await JourneyStore.get(journeyId);
      Assert.ok(!metadata.dismissed, "Snoozing should not dismiss permanently");
      Assert.greaterOrEqual(
        metadata.dismissed_until,
        beforeSnooze + DAY_MS,
        "The snooze should expire no earlier than 24 hours after the action started"
      );
      Assert.lessOrEqual(
        metadata.dismissed_until,
        afterSnooze + DAY_MS,
        "The snooze should expire no later than 24 hours after the action completed"
      );
    });

    it("dismisses it permanently from the menu", async () => {
      await clickResumeCardMenuItem(card, "aiwindow-resume-card-dismiss-menu");

      await waitForNoCards(
        section,
        "Wait for the dismissed card to be removed"
      );
      assertAllDismissed(section, "Closing the last card");
      Assert.ok(
        (await JourneyStore.get(journeyId)).dismissed,
        "Closing should permanently dismiss the journey"
      );
    });

    it("opens every preview tab as a group in its window", () => {
      const openAndGroupTabs = sandbox
        .stub(ToolTabActions, "openAndGroupTabs")
        .resolves({ success: true, group: { id: "group-1" } });

      selectMenuItem(card, journeyId, "open_tabs");

      Assert.ok(openAndGroupTabs.calledOnce, "The group action runs once");
      const [{ tabs, window: openWindow }] = openAndGroupTabs.firstCall.args;
      Assert.deepEqual(
        tabs,
        card.content.previewTabs,
        "Should open every preview tab, not just the visible favicons"
      );
      Assert.equal(
        openWindow,
        win,
        "Should open the tabs in the ai-window's chrome window"
      );
    });
  });

  describe("on a card with a single tab", () => {
    let card;
    let journeyId;

    beforeEach(async () => {
      stubs = await stubResumeActivityGenerationPool(sandbox, 1);
      [{ id: journeyId }] = stubs.memories;
      ({ card } = await waitForResumeCard(await openOnlyAIWindowTab(win)));
    });

    it("switches to the tab instead of grouping it", () => {
      const openOrSwitchToTab = sandbox
        .stub(ToolTabActions, "openOrSwitchToTab")
        .resolves({ success: true, switched: false });
      const openAndGroupTabs = sandbox.stub(ToolTabActions, "openAndGroupTabs");

      selectMenuItem(card, journeyId, "open_tabs");

      Assert.ok(
        openOrSwitchToTab.calledOnce,
        "The single-tab action runs once"
      );
      const [{ tab, window: openWindow }] = openOrSwitchToTab.firstCall.args;
      Assert.deepEqual(
        tab,
        card.content.previewTabs[0],
        "Should switch to the card's single preview tab"
      );
      Assert.equal(
        openWindow,
        win,
        "Should open the tab in the ai-window's chrome window"
      );
      Assert.ok(!openAndGroupTabs.called, "Should not group a single tab");
    });
  });

  describe("when the card body is clicked", () => {
    let aiWindow;
    let card;
    let since;
    const mock = useMockEngine();

    beforeEach(async () => {
      since = Date.now();
      stubs = await stubResumeActivityGeneration(sandbox, { stubToken: false });
      aiWindow = await openOnlyAIWindowTab(win);
      ({ card } = await waitForResumeCard(aiWindow));
    });

    it("resumes in the same conversation with a confirmation card", async () => {
      const conversationIdAtClick = aiWindow.conversationId;
      Services.fog.testResetFOG();
      const finished = promiseChatTurnFinished(aiWindow);

      card.shadowRoot.querySelector(".resume-card-title").click();

      assertResumeAction(
        "resumeCardAction",
        aiWindow,
        {
          action: "card_click",
          position: "0",
          rank: "0",
          component_summaries: "0",
        },
        "Clicking the card records card_click",
        // The memory has no created_at, and its newest preview tab was
        // visited 2 minutes before the stub ran.
        { lastVisitAge: 2 * 60_000, since }
      );
      const { respond } = await mock.engine.captureRequest({ purpose: "chat" });
      Assert.equal(
        aiWindow.conversationId,
        conversationIdAtClick,
        "Should resume in the conversation the card was clicked in"
      );
      const userMessage = aiWindow.conversation.messages.findLast(
        message => message.role === MESSAGE_ROLE.USER
      );
      const submitEvents = Glean.smartWindow.chatSubmit.testGetValue();
      Assert.equal(
        submitEvents?.length,
        1,
        "Resume card click records a single chat submit event"
      );
      Assert.equal(
        submitEvents[0].extra.submit_type,
        "resume",
        "Resume card click records submit_type resume"
      );
      Assert.equal(
        submitEvents[0].extra.chat_id,
        conversationIdAtClick,
        "Chat submit event carries the clicked conversation id"
      );
      Assert.equal(
        submitEvents[0].extra.length,
        String(userMessage.content.body.length),
        "Chat submit event measures the resume-activity user turn"
      );
      const assistantMessage = aiWindow.conversation.messages.at(-1);
      Assert.deepEqual(
        assistantMessage.toolUIData,
        expectedResumeToolUIData(stubs.memories[0].id),
        "Should attach a tab-selection confirmation card built from the card's preview tabs"
      );
      respond("Continue where you left off.");
      await finished;
      const [prompt] = pageEvents("browserActionPrompt", aiWindow);
      Assert.equal(
        prompt.extra.entrypoint,
        "resume",
        "The confirmation card's prompt records the resume entrypoint"
      );
    });
  });

  describe("when a card is resumed", () => {
    describe("with real-time context stubbed", () => {
      let realTimeStub;
      const mock = useMockEngine();

      beforeEach(() => {
        realTimeStub = sandbox
          .stub(ChatConversation.prototype, "injectRealTimeContext")
          .resolves();
      });

      const resume = useResumeActivityCard(() => win, { stubToken: false });

      it("injects real-time context into the user message", async () => {
        const finished = promiseChatTurnFinished(resume.aiWindow);
        clickResumeCard(resume.resumeCard);

        const { respond } = await mock.engine.captureRequest({
          purpose: "chat",
        });
        Assert.ok(
          realTimeStub.calledOnce,
          "Should inject real-time context onto the resume-activity user message"
        );
        respond("Continue where you left off.");
        await finished;
      });
    });

    describe("with a mocked chat model", () => {
      const mock = useMockEngine();
      const resume = useResumeActivityCard(() => win, { stubToken: false });

      it("marks the memory that drove it as applied", async () => {
        const aichatBrowser = await getAichatBrowser(resume.browser);
        const finished = promiseChatTurnFinished(resume.aiWindow);
        const rendered = promiseAssistantMessageRendered(resume.browser);
        clickResumeCard(resume.resumeCard);
        await mock.engine.respondTo({
          purpose: "chat",
          response: "Sure, here's an update.",
        });

        await finished;
        const { detail } = await rendered;
        Assert.ok(
          detail.memoriesApplied,
          "The rendered reply applied memories"
        );

        await SpecialPowers.spawn(
          aichatBrowser,
          [detail.messageId],
          async messageId => {
            const chatRoot =
              content.document.querySelector("ai-chat-content").shadowRoot;
            const getFooter = () =>
              [...chatRoot.querySelectorAll("assistant-message-footer")].find(
                footer => footer.wrappedJSObject.messageId === messageId
              );
            await ContentTaskUtils.waitForMutationCondition(
              chatRoot,
              { childList: true, subtree: true },
              getFooter
            );
            const footer = getFooter();
            await footer.wrappedJSObject.updateComplete;
            const appliedButton = footer.shadowRoot.querySelector(
              "applied-memories-button"
            ).wrappedJSObject;

            Assert.equal(
              appliedButton.appliedMemories.length,
              1,
              "Resume-activity response should have exactly one applied memory"
            );
            Assert.equal(
              appliedButton.appliedMemories[0].memory_summary,
              "Research project",
              "Applied memory should be the one that drove the resume-activity conversation"
            );
          }
        );
      });
    });

    describe("with memories turned off", () => {
      let engineBuild;
      const mock = useMockEngine();
      // The engine's model drives system prompt assembly, so record which
      // model each load ran against.
      const modelsAtPromptLoad = [];

      beforeEach(() => {
        engineBuild = sandbox.spy(openAIEngine, "build");
        modelsAtPromptLoad.length = 0;
        const loadSystemPrompt = ChatConversation.prototype.loadSystemPrompt;
        sandbox
          .stub(ChatConversation.prototype, "loadSystemPrompt")
          .callsFake(function (...args) {
            modelsAtPromptLoad.push(this.engine?.model ?? null);
            return loadSystemPrompt.apply(this, args);
          });
      });

      const resume = useResumeActivityCard(() => win, { stubToken: false });

      it("still shows the confirmation card with memories toggled off", async () => {
        const { aiWindow, resumeCard } = resume;
        const memoriesButton = aiWindow.smartbar.querySelector(
          "memories-icon-button"
        );
        memoriesButton.dispatchEvent(
          new CustomEvent("aiwindow-memories-toggle:on-change", {
            bubbles: true,
            composed: true,
            detail: { pressed: false },
          })
        );
        await waitForAttribute(
          memoriesButton,
          "pressed",
          () => !memoriesButton.pressed && !aiWindow.memoriesEnabled,
          "The memories toggle turns off"
        );

        const conversationIdAtClick = aiWindow.conversationId;
        engineBuild.resetHistory();
        modelsAtPromptLoad.length = 0;
        const finished = promiseChatTurnFinished(aiWindow);

        clickResumeCard(resumeCard);
        const { respond } = await mock.engine.captureRequest({
          purpose: "chat",
        });

        Assert.equal(
          aiWindow.conversationId,
          conversationIdAtClick,
          "Should resume in the conversation the card was clicked in on the memory-free path"
        );
        const chatBuilds = engineBuild
          .getCalls()
          .filter(({ args }) => args[0].feature === MODEL_FEATURES.CHAT);
        Assert.equal(
          chatBuilds.length,
          1,
          "Should build the chat engine once, in the response path, not in the conversation builder"
        );
        const engine = await chatBuilds[0].returnValue;
        Assert.strictEqual(
          aiWindow.conversation.engine,
          engine,
          "Should run the memory-free conversation on the engine the response path built"
        );
        Assert.equal(
          modelsAtPromptLoad.at(-1),
          engine.model,
          "Should assemble the final system prompt for the built engine's model"
        );
        Assert.deepEqual(
          aiWindow.conversation.messages.at(-1).toolUIData,
          expectedResumeToolUIData(aiWindow.resumeCards[0].memory.id),
          "Should still attach a tab-selection confirmation card when memories are toggled off"
        );
        Assert.ok(
          !aiWindow.conversation.messages.at(-2).content.userContext
            ?.resumeActivityContext,
          "Should not bake memory context into the conversation when memories are toggled off"
        );
        respond("Continue where you left off.");
        await finished;
      });
    });
  });
});

function selectMenuItem(card, journeyId, itemId) {
  card.dispatchEvent(
    new CustomEvent("smartwindow-resume-card:menu-item-selected", {
      detail: { journeyId, itemId },
      bubbles: true,
      composed: true,
    })
  );
}

function waitForNoCards(section, message) {
  return waitForChange(
    section.shadowRoot,
    () => !section.shadowRoot.querySelector("smartwindow-resume-card"),
    message
  );
}

/**
 * @param {Element} section
 * @param {string} action - What removed the last card.
 */
function assertAllDismissed(section, action) {
  Assert.equal(
    section.shadowRoot.querySelector(".resume-section-empty-heading")?.dataset
      .l10nId,
    "aiwindow-resume-section-empty-all-dismissed-heading",
    `${action} should show the all-dismissed empty state`
  );
}
