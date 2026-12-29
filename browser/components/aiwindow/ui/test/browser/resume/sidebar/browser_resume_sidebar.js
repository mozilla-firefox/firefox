/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("sidebar journey starter", () => {
  const page = useSidebarJourneys();

  it("shows only on journey pages", async () => {
    const { win, stubs } = page;
    stubs.suggestSpy.resetHistory();
    await openAIWindowSidebar(win, OTHER_URL);
    await waitForModelStarters(win);
    Assert.deepEqual(
      getPromptLabels(win),
      MODEL_STARTERS,
      "No journey starter for a page outside every journey"
    );

    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, JOURNEY_URL);
    await waitForResumeChip(win);
    Assert.deepEqual(
      getPromptLabels(win),
      [RESUME_HEADLINE, ...MODEL_STARTERS],
      "The journey starter leads the model starters"
    );
    const aiWindow = getSidebarAIWindow(win);
    Assert.ok(
      pageEvents("quickPromptDisplayed", aiWindow).some(
        ({ extra }) => extra.resume_prompts === "1"
      ),
      "The impression counts the journey starter"
    );

    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      OTHER_JOURNEY_PAGE_URL
    );
    await waitForResumeChip(win);
    Assert.ok(
      stubs.suggestSpy.notCalled,
      "The journeys the new tab loaded match the pages"
    );
  });

  it("hides a snoozed journey in tabs that already show it", async () => {
    const { win, stubs } = page;
    await openAIWindowSidebar(win, JOURNEY_URL);
    await waitForResumeChip(win);
    const { conversation } = getSidebarAIWindow(win);
    const journeyTab = win.gBrowser.selectedTab;
    await page.openTab(OTHER_JOURNEY_PAGE_URL);
    await waitForResumeChip(win);

    await JourneyManager.dismissUntil(
      { memory: stubs.memories[0] },
      Date.now() + DAY_MS
    );
    const shown = promiseSidebarShowsTab(win, journeyTab);
    await BrowserTestUtils.switchTab(win.gBrowser, journeyTab);
    await shown;
    Assert.equal(
      getSidebarAIWindow(win).conversation,
      conversation,
      "The journey tab restores its chat"
    );
    Assert.deepEqual(
      getPromptLabels(win),
      MODEL_STARTERS,
      "The restored starters leave out the snoozed journey"
    );
  });

  describe("with the sidebar pref off", () => {
    usePrefs([[SIDEBAR_JOURNEYS_PREF, false]]);

    it("doesn’t look for a journey on journey pages", async () => {
      const { win, sandbox } = page;
      const matchSpy = sandbox.spy(JourneyManager, "matchJourneyForUrls");

      await openAIWindowSidebar(win, JOURNEY_URL);

      await waitForModelStarters(win);
      Assert.deepEqual(
        getPromptLabels(win),
        MODEL_STARTERS,
        "Only the model starters show"
      );
      Assert.ok(matchSpy.notCalled, "No journey is matched to the page");
    });
  });
});
