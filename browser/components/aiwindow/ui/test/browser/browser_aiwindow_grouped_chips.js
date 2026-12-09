/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for grouped context chips in the chat bubble.
 *
 * The chat bubble shows one `smartwindow-chip` per context website until there
 * are 3 or more, at which point `website-chip-container` collapses them into a
 * single `ai-grouped-chip-container` (the ".grouped-chips" trigger button that
 * opens a panel). These tests cover the 1 / 2 / 3 chip boundary and the panel
 * open/close toggle.
 */

"use strict";

/* global ContentTaskUtils */

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

const CHIPS = [
  { url: "https://example.com/1", label: "Page 1" },
  { url: "https://example.com/2", label: "Page 2" },
  { url: "https://example.com/3", label: "Page 3" },
];

const GROUPED_CHIPS_PAGE =
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/test_grouped_chips_page.html";

/**
 * Adds `count` context mentions to the smartbar, submits a chat message, and
 * lets the mock engine complete the turn. We use fullpage mode (openAIWindow)
 * so there is no implicit current-tab chip skewing the count.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 * @param {number} count - How many context mentions to add (1-3).
 */
async function sendMessageWithChips(browser, mockEngineManager, count) {
  const chips = CHIPS.slice(0, count);
  const smartbar = BrowserTestUtils.querySelectorDeep(
    browser.contentDocument,
    "#ai-window-smartbar"
  );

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
      const contentEl = content.document.querySelector("ai-chat-content");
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

add_task(async function test_grouped_chips_single_chip() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
    await sendMessageWithChips(browser, mockEngineManager, 1);

    const info = await getBubbleChipInfo(browser);
    Assert.equal(
      info.websiteChipCount,
      1,
      "One context website should render a single smartwindow-chip"
    );
    Assert.ok(!info.hasGroupedChips, "A single chip should not be grouped");
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

add_task(async function test_grouped_chips_two_chips() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
    await sendMessageWithChips(browser, mockEngineManager, 2);

    const info = await getBubbleChipInfo(browser);
    Assert.equal(
      info.websiteChipCount,
      2,
      "Two context websites should render two smartwindow-chip elements"
    );
    Assert.ok(!info.hasGroupedChips, "Two chips should not be grouped");
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

add_task(async function test_grouped_chips_three_chips_group() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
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
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

/**
 * Adds the given context mentions to the smartbar, submits, and lets the mock
 * engine finish the turn.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 * @param {object[]} mentions - Context mentions to add
 */
async function sendMessageWithMentions(browser, mockEngineManager, mentions) {
  const smartbar = BrowserTestUtils.querySelectorDeep(
    browser.contentDocument,
    "#ai-window-smartbar"
  );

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

const TRIP_PLANNING_GROUP = {
  type: "tabGroup",
  groupId: "group-1",
  label: "Trip planning",
  color: "blue",
};

add_task(async function test_tab_group_chip_renders_as_single_chip() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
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
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

add_task(async function test_tab_group_and_tab_chips_group_together() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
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
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

add_task(async function test_tab_group_chip_click_opens_group() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;
  const tabs = CHIPS.slice(0, 2).map(chip =>
    BrowserTestUtils.addTab(win.gBrowser, chip.url)
  );
  const group = win.gBrowser.addTabGroup(tabs, {
    label: TRIP_PLANNING_GROUP.label,
    color: TRIP_PLANNING_GROUP.color,
  });
  group.collapsed = true;

  try {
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
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

// The toggle is tested with a component page rather than the chat bubble
// because ai-chat-content autoscrolls when messages render, and panel-list
// dismisses on any scroll outside it, which would race our assertions.
// A static page keeps the panel reliably open.
add_task(async function test_grouped_chips_panel_toggle() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    GROUPED_CHIPS_PAGE
  );
  const browser = tab.linkedBrowser;
  const contentWin = browser.contentWindow;
  const contentDoc = browser.contentDocument;

  try {
    await contentWin.customElements.whenDefined("ai-grouped-chip-container");
    const grouped = contentDoc.createElement("ai-grouped-chip-container");
    // Set chips before connecting so the first render shows the grouped chips,
    // not the panel's empty state.
    grouped.chips = CHIPS;
    contentDoc.body.appendChild(grouped);
    await grouped.updateComplete;

    const trigger = grouped.shadowRoot.querySelector("#grouped-chips-trigger");
    const panelList = BrowserTestUtils.querySelectorDeep(
      grouped.shadowRoot,
      "panel-list"
    );

    Assert.ok(!panelList.hasAttribute("open"), "Panel should start closed");

    const shownPromise = BrowserTestUtils.waitForEvent(
      panelList,
      "shown",
      false,
      null,
      true
    );
    trigger.click();
    await shownPromise;
    await grouped.updateComplete;

    Assert.ok(
      panelList.hasAttribute("open"),
      "Panel should open on the first click"
    );
    Assert.ok(
      grouped.shadowRoot.querySelector(
        ".grouped-chips[data-is-smartwindow-panel-open]"
      ),
      "Trigger should reflect the open state via its data attribute"
    );

    const hiddenPromise = BrowserTestUtils.waitForEvent(
      panelList,
      "hidden",
      false,
      null,
      true
    );
    trigger.click();
    await hiddenPromise;
    await grouped.updateComplete;

    Assert.ok(
      !panelList.hasAttribute("open"),
      "Panel should close on the second click"
    );
    Assert.ok(
      !grouped.shadowRoot.querySelector(
        ".grouped-chips[data-is-smartwindow-panel-open]"
      ),
      "Trigger should no longer reflect the open state"
    );
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

// Check if the grouped chips component emits the event open link
add_task(async function test_grouped_chips_open_dispatches_open_link() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    GROUPED_CHIPS_PAGE
  );
  const browser = tab.linkedBrowser;
  const contentWin = browser.contentWindow;
  const contentDoc = browser.contentDocument;

  try {
    await contentWin.customElements.whenDefined("ai-grouped-chip-container");
    const grouped = contentDoc.createElement("ai-grouped-chip-container");
    // Set chips before connecting so the first render shows the grouped chips,
    // not the panel's empty state.
    grouped.chips = CHIPS;
    contentDoc.body.appendChild(grouped);
    await grouped.updateComplete;

    const trigger = grouped.shadowRoot.querySelector("#grouped-chips-trigger");
    const panel = grouped.shadowRoot.querySelector("smartwindow-panel-list");
    const panelList = BrowserTestUtils.querySelectorDeep(
      grouped.shadowRoot,
      "panel-list"
    );

    const shownPromise = BrowserTestUtils.waitForEvent(
      panelList,
      "shown",
      false,
      null,
      true
    );
    trigger.click();
    await shownPromise;
    await grouped.updateComplete;

    const items = panel.shadowRoot.querySelectorAll("panel-item");
    Assert.equal(
      items.length,
      CHIPS.length,
      "Every chip should render a selectable panel-item"
    );

    // The component dispatches AIChatContent:OpenLink when clicked
    const openLinkPromise = BrowserTestUtils.waitForEvent(
      contentDoc,
      "AIChatContent:OpenLink",
      false,
      null,
      true
    );
    const hiddenPromise = BrowserTestUtils.waitForEvent(
      panelList,
      "hidden",
      false,
      null,
      true
    );
    items[0].click();

    const openLinkEvent = await openLinkPromise;
    Assert.equal(
      openLinkEvent.detail.url,
      CHIPS[0].url,
      "Selecting a grouped chip should request its URL"
    );
    Assert.ok(
      openLinkEvent.detail.preferSwitchToTab,
      "Selecting a grouped chip should prefer switching to a matching tab"
    );

    await hiddenPromise;
    Assert.ok(
      !panelList.hasAttribute("open"),
      "Selecting an item should close the panel"
    );
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_grouped_chips_tab_group_row_opens_group() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    GROUPED_CHIPS_PAGE
  );
  const browser = tab.linkedBrowser;
  const contentWin = browser.contentWindow;
  const contentDoc = browser.contentDocument;

  try {
    await contentWin.customElements.whenDefined("ai-grouped-chip-container");
    const grouped = contentDoc.createElement("ai-grouped-chip-container");
    grouped.chips = [TRIP_PLANNING_GROUP, ...CHIPS.slice(0, 2)];
    contentDoc.body.appendChild(grouped);
    await grouped.updateComplete;

    const trigger = grouped.shadowRoot.querySelector("#grouped-chips-trigger");
    const panel = grouped.shadowRoot.querySelector("smartwindow-panel-list");
    const panelList = BrowserTestUtils.querySelectorDeep(
      grouped.shadowRoot,
      "panel-list"
    );

    const shownPromise = BrowserTestUtils.waitForEvent(
      panelList,
      "shown",
      false,
      null,
      true
    );
    trigger.click();
    await shownPromise;
    await grouped.updateComplete;

    const openTabGroupPromise = BrowserTestUtils.waitForEvent(
      contentDoc,
      "AIChatContent:OpenTabGroup",
      false,
      null,
      true
    );
    panel.shadowRoot.querySelector("panel-item").click();

    const openTabGroupEvent = await openTabGroupPromise;
    Assert.equal(
      openTabGroupEvent.detail.groupId,
      TRIP_PLANNING_GROUP.groupId,
      "Selecting a tab group row should request its tab group"
    );
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});
