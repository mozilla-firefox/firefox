/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

useFilePrefs(RESUME_ACTIVITY_PREFS);

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Resume card telemetry", () => {
  let stubs;
  let aiWindow;
  let section;
  let since;

  useTelemetry();
  const sandbox = useSandbox();

  afterEach(async () => {
    await stubs?.cleanup();
    stubs = null;
  });

  beforeEach(() => {
    since = Date.now();
  });

  describe("actions", () => {
    beforeEach(async () => {
      stubs = await stubResumeActivityGenerationPool(sandbox, 3);
      aiWindow = await openOnlyAIWindowTab(win);
      ({ section } = await waitForResumeCard(aiWindow));
      const displayed = await waitForResumeSectionDisplayed(aiWindow);
      Assert.equal(
        displayed.length,
        1,
        "The initial resume section is recorded"
      );
    });

    it("records open_tabs with the card's position", async () => {
      sandbox.stub(ToolTabActions, "openOrGroupTabs").resolves();

      await clickResumeCardMenuItem(
        cardAt(section, 1),
        "aiwindow-resume-card-open-tabs"
      );

      assertResumeAction(
        "resumeCardAction",
        aiWindow,
        { action: "open_tabs", position: "1", ...poolCardFeatures(1) },
        "Open tabs records the card's position",
        poolCardAges(1, 3, since)
      );
    });

    it("records snooze with the card's position", async () => {
      const card = cardAt(section, 1);
      const { journeyId } = card;
      await clickResumeCardMenuItem(card, "aiwindow-resume-card-snooze");
      await waitForCardRemoved(section, journeyId);
      assertResumeAction(
        "resumeCardAction",
        aiWindow,
        { action: "snooze", position: "1", ...poolCardFeatures(1) },
        "Snooze records the card's position",
        poolCardAges(1, 3, since)
      );
    });

    it("records dismiss from the menu", async () => {
      const card = cardAt(section, 0);
      const { journeyId } = card;
      await clickResumeCardMenuItem(card, "aiwindow-resume-card-dismiss-menu");
      await waitForCardRemoved(section, journeyId);
      assertResumeAction(
        "resumeCardAction",
        aiWindow,
        { action: "dismiss", position: "0", ...poolCardFeatures(0) },
        "The menu item records dismiss",
        poolCardAges(0, 3, since)
      );
    });
  });

  describe("Card title", () => {
    const mock = useMockEngine();

    beforeEach(async () => {
      stubs = await stubResumeActivityGenerationPool(sandbox, 3, {
        stubToken: false,
      });
      aiWindow = await openOnlyAIWindowTab(win);
      ({ section } = await waitForResumeCard(aiWindow));
    });

    useTelemetry();

    it("records a single resume", async () => {
      const finished = promiseChatTurnFinished(aiWindow);
      synthesizeClick(
        cardAt(section, 1).shadowRoot.querySelector(".resume-card-title")
      );

      assertResumeAction(
        "resumeCardAction",
        aiWindow,
        { action: "card_click", position: "1", ...poolCardFeatures(1) },
        "The card title records card_click",
        poolCardAges(1, 3, since)
      );
      Assert.equal(
        pageEvents("resumeCardAction", aiWindow).length,
        1,
        "The card title records a single action"
      );
      await mock.engine.respondTo({
        purpose: "chat",
        response: "Continue your research.",
      });
      const { detail } = await finished;
      Assert.equal(detail.outcome, "completed", "The resume turn completes");
    });
  });

  describe("impressions with four cards", () => {
    let context;

    beforeEach(async () => {
      stubs = await stubResumeActivityGenerationPool(sandbox, 4);
      aiWindow = await openOnlyAIWindowTab(win);
      ({ section } = await waitForResumeCard(aiWindow));
      await waitForResumeSectionDisplayed(aiWindow);
      Assert.equal(
        pageEvents("resumeCardImpression", aiWindow).length,
        2,
        "The two initially visible cards record an impression"
      );
      context = {
        chat_id: String(aiWindow.conversationId),
        location: "fullpage",
        message_seq: "0",
      };
    });

    it("are recorded for the two collapsed cards at load", async () => {
      const events = pageEvents("resumeCardImpression", aiWindow);

      Assert.deepEqual(
        events.map(({ extra }, rank) =>
          checkAges(extra, poolCardAges(rank, 4, since))
        ),
        [
          { ...context, position: "0", ...poolCardFeatures(0) },
          { ...context, position: "1", ...poolCardFeatures(1) },
        ],
        "The two collapsed cards are recorded at load"
      );
    });

    it("are recorded for a card that moves into view after a dismiss", async () => {
      const card = cardAt(section, 0);
      const { journeyId } = card;
      await clickResumeCardMenuItem(card, "aiwindow-resume-card-dismiss-menu");
      await waitForCardRemoved(section, journeyId);
      const events = pageEvents("resumeCardImpression", aiWindow);
      Assert.equal(events.length, 3, "Only the newly visible card records");
      Assert.deepEqual(
        checkAges(events[2].extra, poolCardAges(2, 4, since)),
        { ...context, position: "1", ...poolCardFeatures(2) },
        "A card that moves into view after a dismiss is recorded"
      );
    });

    it("are recorded for the cards Show more reveals", async () => {
      synthesizeClick(
        section.shadowRoot.querySelector(".resume-section-toggle")
      );

      await section.updateComplete;
      const events = pageEvents("resumeCardImpression", aiWindow);
      Assert.equal(events.length, 4, "The two newly visible cards record");
      Assert.deepEqual(
        events
          .slice(2)
          .map(({ extra }, i) =>
            checkAges(extra, poolCardAges(i + 2, 4, since))
          ),
        [
          { ...context, position: "2", ...poolCardFeatures(2) },
          { ...context, position: "3", ...poolCardFeatures(3) },
        ],
        "Show more records the newly visible cards"
      );
    });

    // Every card is already recorded once the section has been expanded.
    it("are not recorded again when the section collapses and expands", async () => {
      synthesizeClick(
        section.shadowRoot.querySelector(".resume-section-toggle")
      );
      await section.updateComplete;
      Assert.equal(
        pageEvents("resumeCardImpression", aiWindow).length,
        4,
        "All four cards record when the section first expands"
      );

      synthesizeClick(
        section.shadowRoot.querySelector(".resume-section-toggle")
      );
      await section.updateComplete;
      synthesizeClick(
        section.shadowRoot.querySelector(".resume-section-toggle")
      );
      await section.updateComplete;

      Assert.equal(
        pageEvents("resumeCardImpression", aiWindow).length,
        4,
        "Collapsing and re-expanding does not record duplicate impressions"
      );
    });

    it("keep a card's rank after another card is removed", async () => {
      const card = cardAt(section, 0);
      const { journeyId } = card;
      await clickResumeCardMenuItem(card, "aiwindow-resume-card-dismiss-menu");
      await waitForCardRemoved(section, journeyId);
      Assert.equal(
        pageEvents("resumeCardImpression", aiWindow).length,
        3,
        "The card that moves into view records an impression"
      );

      await clickResumeCardMenuItem(
        cardAt(section, 1),
        "aiwindow-resume-card-snooze"
      );

      assertResumeAction(
        "resumeCardAction",
        aiWindow,
        { action: "snooze", position: "1", ...poolCardFeatures(2) },
        "rank stays fixed after another card is removed",
        poolCardAges(2, 4, since)
      );
    });
  });
});

function cardAt(section, index) {
  return section.shadowRoot.querySelectorAll("smartwindow-resume-card")[index];
}

/**
 * Waits for the chosen card to disappear from a collapsed or expanded section.
 *
 * @param {Element} section - The section with the selected card.
 * @param {string} journeyId - The dismissed or snoozed journey.
 */
async function waitForCardRemoved(section, journeyId) {
  await waitForChange(
    section.shadowRoot,
    () =>
      section.cards.every(card => card.memory.id !== journeyId) &&
      [...section.shadowRoot.querySelectorAll("smartwindow-resume-card")].every(
        card => card.journeyId !== journeyId
      ),
    "The selected card is removed"
  );
  await section.updateComplete;
}

/**
 * Returns the suggestion extras, other than the ages, recorded for a
 * stubResumeActivityGenerationPool card.
 *
 * @param {number} rank - The card's load-time index
 * @returns {object}
 */
function poolCardFeatures(rank) {
  return {
    rank: String(rank),
    memory_strength: String(rank * 4.25),
    component_summaries: String(rank),
  };
}

/**
 * Returns the checkAges ages for a stubResumeActivityGenerationPool card.
 * Memory `rank` is `rank` days old, and its only preview tab was visited
 * `memoryCount - rank` minutes before the stub ran.
 *
 * @param {number} rank - The card's load-time index
 * @param {number} memoryCount - The memoryCount passed to the stub
 * @param {number} since - A Date.now() value taken before the stub ran
 * @returns {object}
 */
function poolCardAges(rank, memoryCount, since) {
  return {
    memoryAge: rank * DAY_MS,
    lastVisitAge: (memoryCount - rank) * 60_000,
    since,
  };
}
