/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for grouped context chips in the chat bubble.
 *
 * The chat bubble shows one `smartwindow-chip` per context website until there
 * are 3 or more, at which point `website-chip-container` collapses them into a
 * single `ai-grouped-chip-container` (the ".grouped-chips" trigger button that
 * opens a panel). These tests cover the 1 / 2 / 3 chip boundary and tab group
 * chips. The panel open/close toggle is in
 * browser_aiwindow_grouped_chips_panel.js.
 */

"use strict";

/* global ContentTaskUtils */

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);

// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Grouped context chips in the chat bubble", () => {
  let restoreSignIn;
  let mockEngineManager;
  let browser;

  beforeEach(async () => {
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    await openOnlyAIWindowSmartbar(win);
    browser = win.gBrowser.selectedBrowser;
  });

  afterEach(async () => {
    await mockEngineManager.cleanupMocks();
    restoreSignIn();
  });

  it("renders a single chip for one website", async () => {
    await sendMessageWithChips(browser, mockEngineManager, 1);

    const info = await getBubbleChipInfo(browser);
    Assert.equal(
      info.websiteChipCount,
      1,
      "One context website should render a single smartwindow-chip"
    );
    Assert.ok(!info.hasGroupedChips, "A single chip should not be grouped");
  });

  it("renders two chips for two websites", async () => {
    await sendMessageWithChips(browser, mockEngineManager, 2);

    const info = await getBubbleChipInfo(browser);
    Assert.equal(
      info.websiteChipCount,
      2,
      "Two context websites should render two smartwindow-chip elements"
    );
    Assert.ok(!info.hasGroupedChips, "Two chips should not be grouped");
  });

  it("groups three websites", async () => {
    await sendMessageWithChips(browser, mockEngineManager, 3);

    const info = await getBubbleChipInfo(browser);
    Assert.ok(
      info.hasGroupedChips,
      "Three or more chips should collapse into ai-grouped-chip-container"
    );
    Assert.equal(
      info.websiteChipCount,
      0,
      "Grouped chips should not render individual smartwindow-chip elements"
    );
  });

  it("renders a tab group as a single chip", async () => {
    await sendMessageWithMentions(browser, mockEngineManager, [
      TRIP_PLANNING_GROUP,
    ]);

    const info = await getBubbleChipInfo(browser);
    Assert.equal(
      info.websiteChipCount,
      1,
      "A referenced tab group renders as a single chip in the submitted message"
    );
    Assert.ok(!info.hasGroupedChips, "A single group chip is not grouped");
    const aiChatBrowser = await getAichatBrowser(browser);
    const groupChip = await spawnBounded(
      aiChatBrowser,
      [],
      async () => {
        const contentEl = content.document.querySelector("ai-chat-content");
        const container = [
          ...contentEl.shadowRoot.querySelectorAll(
            ".chat-bubble-user website-chip-container"
          ),
        ].at(-1);
        const chip = container.shadowRoot.querySelector("smartwindow-chip");
        await chip.updateComplete;
        const node = chip.shadowRoot.querySelector("tab-group-icon");

        const probe = content.document.createElement("div");
        probe.style.backgroundColor = "var(--tab-group-blue)";
        content.document.body.appendChild(probe);
        const expectedColor = content.getComputedStyle(probe).backgroundColor;
        probe.remove();

        return {
          initial: node?.shadowRoot.textContent.trim(),
          color: node && content.getComputedStyle(node).backgroundColor,
          expectedColor,
          label: chip.shadowRoot
            .querySelector(".chip-label")
            ?.textContent.trim(),
        };
      },
      "group chip icon"
    );
    Assert.equal(groupChip.label, "Trip planning", "The chip shows the label");
    Assert.equal(groupChip.initial, "T", "With the group's initial");
    Assert.equal(
      groupChip.color,
      groupChip.expectedColor,
      "And the group's color, resolved rather than transparent"
    );
    Assert.notEqual(
      groupChip.color,
      "rgba(0, 0, 0, 0)",
      "The group color resolves"
    );
  });

  it("groups a tab group with tabs", async () => {
    await sendMessageWithMentions(browser, mockEngineManager, [
      TRIP_PLANNING_GROUP,
      { type: "tab", url: CHIPS[0].url, label: CHIPS[0].label },
      { type: "tab", url: CHIPS[1].url, label: CHIPS[1].label },
    ]);

    const info = await getBubbleChipInfo(browser);
    Assert.ok(
      info.hasGroupedChips,
      "A tab group and tabs collapse into the grouped chip summary"
    );
    const aiChatBrowser = await getAichatBrowser(browser);
    const stack = await spawnBounded(
      aiChatBrowser,
      [],
      async () => {
        const contentEl = content.document.querySelector("ai-chat-content");
        const container = [
          ...contentEl.shadowRoot.querySelectorAll(
            ".chat-bubble-user website-chip-container"
          ),
        ].at(-1);
        const grouped = container.shadowRoot.querySelector(
          "ai-grouped-chip-container"
        );
        await grouped.updateComplete;
        const stackedIcon = grouped.shadowRoot.querySelector(
          ".grouped-chips__stacked-icon"
        );
        const probe = content.document.createElement("div");
        probe.style.backgroundColor = "var(--tab-group-blue)";
        content.document.body.appendChild(probe);
        const expectedColor = content.getComputedStyle(probe).backgroundColor;
        probe.remove();

        return {
          stackedIcons: grouped.shadowRoot.querySelectorAll(
            ".grouped-chips__stacked-icon"
          ).length,
          favicons: grouped.shadowRoot.querySelectorAll(
            ".grouped-chips__favicon"
          ).length,
          stackedIconColor:
            content.getComputedStyle(stackedIcon).backgroundColor,
          expectedColor,
        };
      },
      "grouped chip stack"
    );
    Assert.equal(
      stack.stackedIcons,
      1,
      "The group contributes an icon to the stack"
    );
    Assert.equal(stack.favicons, 2, "And the two tabs contribute favicons");
    Assert.equal(
      stack.stackedIconColor,
      stack.expectedColor,
      "The stacked icon paints the group color"
    );
  });

  describe("with a collapsed tab group", () => {
    let tabs;
    let group;

    beforeEach(() => {
      tabs = CHIPS.slice(0, 2).map(chip =>
        BrowserTestUtils.addTab(win.gBrowser, chip.url)
      );
      group = win.gBrowser.addTabGroup(tabs, {
        label: TRIP_PLANNING_GROUP.label,
        color: TRIP_PLANNING_GROUP.color,
      });
      group.collapsed = true;
    });

    afterEach(() => {
      for (const tab of tabs) {
        BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
      }
    });

    it("opens the group when its chip is clicked", async () => {
      await sendMessageWithMentions(browser, mockEngineManager, [
        { ...TRIP_PLANNING_GROUP, groupId: group.id },
      ]);
      await getBubbleChipInfo(browser);
      const aiChatBrowser = await getAichatBrowser(browser);

      await spawnBounded(
        aiChatBrowser,
        [],
        async () => {
          const contentEl = content.document.querySelector("ai-chat-content");
          const container = [
            ...contentEl.shadowRoot.querySelectorAll(
              ".chat-bubble-user website-chip-container"
            ),
          ].at(-1);
          const chip = container.shadowRoot.querySelector("smartwindow-chip");
          await chip.updateComplete;
          chip.shadowRoot.querySelector("button.chip").click();
        },
        "click group chip"
      );

      await TestUtils.waitForCondition(
        () => win.gBrowser.selectedTab == tabs[0],
        "Clicking the chip selects the group's first tab"
      );
      Assert.ok(!group.collapsed, "Clicking the chip expands the group");
    });
  });
});

/**
 * Adds `count` context mentions to the smartbar, submits a chat message, and
 * lets the mock engine complete the turn. The full page has no implicit
 * current-tab chip skewing the count.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 * @param {number} count - How many context mentions to add (1-3).
 */
async function sendMessageWithChips(browser, mockEngineManager, count) {
  const chips = CHIPS.slice(0, count);
  const smartbar = browser.contentDocument.querySelector("ai-window").smartbar;

  for (const chip of chips) {
    smartbar.addContextMention({
      type: "tab",
      url: chip.url,
      label: chip.label,
    });
  }
  Assert.equal(
    smartbar.querySelector(".smartbar-context-chips-header").websites.length,
    chips.length,
    "All context mentions should be in the smartbar header"
  );

  await typeInSmartbar(browser, "summarize these");
  await submitSmartbar(browser);
  await mockEngineManager.respondTo({
    purpose: "chat",
    response: "Hello from mock.",
  });
}

/**
 * Adds the given context mentions to the smartbar, submits, and lets the mock
 * engine finish the turn.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 * @param {object[]} mentions - Context mentions to add
 */
async function sendMessageWithMentions(browser, mockEngineManager, mentions) {
  const smartbar = browser.contentDocument.querySelector("ai-window").smartbar;

  for (const mention of mentions) {
    smartbar.addContextMention(mention);
  }

  await typeInSmartbar(browser, "summarize these");
  await submitSmartbar(browser);
  await mockEngineManager.respondTo({
    purpose: "chat",
    response: "Hello from mock.",
  });
}

/**
 * Reads the chip layout of the last user bubble's `website-chip-container`.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<{websiteChipCount: number, hasGroupedChips: boolean}>}
 */
async function getBubbleChipInfo(browser) {
  const aiChatBrowser = await getAichatBrowser(browser);

  return spawnBounded(
    aiChatBrowser,
    [],
    async () => {
      const contentEl = await ContentTaskUtils.waitForCondition(
        () =>
          content.document.querySelector("ai-chat-content")?.shadowRoot?.host,
        "Wait for ai-chat-content to render"
      );
      await ContentTaskUtils.waitForMutationCondition(
        contentEl.shadowRoot,
        { childList: true, subtree: true },
        () =>
          contentEl.shadowRoot.querySelector(
            ".chat-bubble-user website-chip-container"
          )
      );
      const container = [
        ...contentEl.shadowRoot.querySelectorAll(
          ".chat-bubble-user website-chip-container"
        ),
      ].at(-1);

      // The container renders its chips (individual or grouped) asynchronously.
      await ContentTaskUtils.waitForMutationCondition(
        container.shadowRoot,
        { childList: true, subtree: true },
        () =>
          container.shadowRoot.querySelector("smartwindow-chip") ||
          container.shadowRoot.querySelector("ai-grouped-chip-container")
      );

      return {
        websiteChipCount:
          container.shadowRoot.querySelectorAll("smartwindow-chip").length,
        hasGroupedChips: !!container.shadowRoot.querySelector(
          "ai-grouped-chip-container"
        ),
      };
    },
    "user bubble chip container"
  );
}
