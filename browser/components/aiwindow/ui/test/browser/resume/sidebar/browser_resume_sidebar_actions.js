/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("resuming a journey from the sidebar", () => {
  const page = useSidebarJourneys();

  it("resumes the journey from the page", async () => {
    const { win, stubs } = page;
    await openAIWindowSidebar(win, JOURNEY_URL);
    await waitForResumeChip(win);

    await resumeFromSidebar(page);

    const { messages, securityProperties, seenUrls } =
      getSidebarAIWindow(win).conversation;
    const card = messages.find(message => message.toolUIData);
    Assert.ok(card, "The journey resumes with its tabs card");
    const { toolUIData } = card;
    Assert.ok(
      messages.some(message => message.content.contextPageUrl === JOURNEY_URL),
      "The resume request records the page it came from"
    );
    Assert.ok(
      securityProperties.privateData,
      "Memories and history in the prompt mark the conversation private"
    );
    Assert.ok(
      securityProperties.untrustedInput,
      "Page titles in the prompt mark the conversation untrusted"
    );
    Assert.deepEqual(
      [...seenUrls],
      [],
      "Resuming from a page grants no access to it"
    );

    Assert.ok(
      ResumeActivity.getJourneysResumedIn(win.gBrowser.selectedTab).has(
        stubs.memories[0].id
      ),
      "The tab the journey was resumed from won’t offer it again"
    );
    Assert.deepEqual(
      toolUIData.properties.tabs.map(({ url, checked }) => ({ url, checked })),
      [
        { url: JOURNEY_URL, checked: false },
        ...["2", "3", "4"].map(id => ({
          url: `https://example.com/${id}`,
          checked: false,
        })),
      ],
      "The page leads the card, unticked like the other journey tabs"
    );
  });

  it("doesn’t resume the journey of a deleted memory", async () => {
    const { win, stubs } = page;
    await openAIWindowSidebar(win, JOURNEY_URL);
    await waitForResumeChip(win);
    const aiWindow = getSidebarAIWindow(win);

    MemoriesManager.getAllMemories.resolves([]);
    const [chip] = querySidebarPrompts(win, ".sw-prompt-button");
    const removed = waitForChange(
      chip.getRootNode(),
      () => !getPromptLabels(win).includes(RESUME_HEADLINE),
      "The chip of a deleted memory is removed"
    );
    chip.click();
    await removed;
    Assert.equal(
      aiWindow.conversationMessageCount,
      0,
      "The journey isn’t resumed"
    );
    Assert.deepEqual(
      pageEvents("quickPromptClicked", aiWindow),
      [],
      "No click is recorded"
    );

    MemoriesManager.getAllMemories.resolves(stubs.memories);
    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, OTHER_URL);
    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, JOURNEY_URL);
    await waitForResumeChip(win);
  });

  it("doesn’t offer the journey in a tab it was resumed into", async () => {
    const { win } = page;
    const { sidebarBrowser } = await openAIWindowSidebar(win, JOURNEY_URL);
    await waitForResumeChip(win);
    const journeyTab = win.gBrowser.selectedTab;
    const resumedTab = await page.openTab(OTHER_JOURNEY_PAGE_URL);
    await waitForResumeChip(win);
    // Settled starters are restored rather than reloaded on switch-back.
    const journeyTabShown = promiseSidebarShowsTab(win, journeyTab);
    await BrowserTestUtils.switchTab(win.gBrowser, journeyTab);
    await journeyTabShown;
    // Updates to the reply reset the card’s rows, so tick one after the last.
    await resumeFromSidebar(page);

    const aichatBrowser = await getAichatBrowser(sidebarBrowser);
    await SpecialPowers.spawn(
      aichatBrowser,
      [OTHER_JOURNEY_PAGE_URL],
      async url => {
        const { shadowRoot } =
          content.document.querySelector("ai-chat-content");
        await ContentTaskUtils.waitForMutationCondition(
          shadowRoot,
          { childList: true, subtree: true },
          () => shadowRoot.querySelector("ai-website-confirmation")
        );
        const card = shadowRoot.querySelector("ai-website-confirmation");
        await card.updateComplete;
        const row = Array.from(
          card.shadowRoot.querySelectorAll("ai-website-select")
        ).find(select => select.wrappedJSObject.url === url);
        row.shadowRoot
          .querySelector("moz-checkbox")
          .shadowRoot.querySelector("input")
          .click();
        await card.updateComplete;
        Assert.ok(row.wrappedJSObject.checked, "The journey tab is ticked");
      }
    );

    const resumedTabShown = promiseSidebarShowsTab(win, resumedTab);
    // Not awaited, as confirming switches tabs and tears this content down.
    SpecialPowers.spawn(aichatBrowser, [], () => {
      content.document
        .querySelector("ai-chat-content")
        .shadowRoot.querySelector("ai-website-confirmation")
        .shadowRoot.querySelector("moz-button[type='primary']")
        .click();
    }).catch(() => {});

    await resumedTabShown;
    Assert.equal(
      win.gBrowser.selectedTab,
      resumedTab,
      "Confirming switches to the ticked tab"
    );
    Assert.ok(
      !getPromptLabels(win).includes(RESUME_HEADLINE),
      "A tab the journey was resumed into doesn’t offer it again"
    );

    await page.openTab(JOURNEY_URL);
    await waitForResumeChip(win);
  });

  it("marks every tab of a resumed group", async () => {
    const { win, stubs } = page;
    const journeyId = stubs.memories[0].id;

    const { resolvedTabs } = await ToolTabActions.openOrGroupTabs({
      tabs: [JOURNEY_URL, OTHER_JOURNEY_PAGE_URL].map(url => ({
        url,
        title: url,
      })),
      window: win,
      label: "Your research",
      journeyId,
    });

    Assert.equal(resolvedTabs.length, 2, "Both journey pages open");
    for (const tab of resolvedTabs) {
      Assert.ok(
        ResumeActivity.getJourneysResumedIn(tab).has(journeyId),
        `${tab.linkedBrowser.currentURI.spec} won’t offer the journey again`
      );
    }
  });
});
