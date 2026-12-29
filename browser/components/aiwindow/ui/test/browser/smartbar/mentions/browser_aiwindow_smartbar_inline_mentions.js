/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for Smartbar inline @mention functionality.
 *
 * These tests verify that users can trigger and insert inline mention
 * suggestions into the Smartbar editor via the @ trigger.
 */

"use strict";

let providerStub;

add_setup(async function () {
  await Services.fog.testFlushAllChildren();
  Services.fog.testResetFOG();
  providerStub = await stubMentionSearch();
});

describe("Smartbar inline mentions", () => {
  const page = useSharedAIWindow();
  let browser;

  beforeEach(async () => {
    browser = page.browser;
    await waitForSmartbarEditor(browser);
  });

  it("opens after typing @ without leading text", async () => {
    const mentionsOpen = waitForPanelOpen(browser);

    await typeInSmartbar(browser, "@");

    Assert.ok(
      await mentionsOpen,
      "Mentions should open after typing @ without leading text"
    );
  });

  it("opens after typing @ with leading text", async () => {
    const mentionsOpen = waitForPanelOpen(browser);

    await typeInSmartbar(browser, "test @");

    Assert.ok(
      await mentionsOpen,
      "Mentions should open after typing @ with leading text"
    );
  });

  it("shows mention suggestions in the panel", async () => {
    const panelVisible = waitForPanelOpen(browser);

    await typeInSmartbar(browser, "@");

    Assert.ok(
      await panelVisible,
      "Panel list should show mention suggestions after typing @"
    );
    Assert.greater(
      (await getMentionPanelItemIds(browser)).length,
      0,
      "The panel lists a suggestion"
    );
  });

  it("inserts a mention when a suggestion is clicked", async () => {
    await typeInSmartbar(browser, "@");
    await waitForPanelOpen(browser);

    await selectFirstMentionPanelItem(browser);

    Assert.ok(
      await waitForMentionInserted(browser),
      "Editor should contain a mention after clicking on a suggestion"
    );
  });

  it("inserts a mention when Enter is pressed on a suggestion", async () => {
    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
    const list = smartbar.querySelector("smartwindow-panel-list");
    await list.updateComplete;
    const panel = list.shadowRoot.querySelector("panel-list");
    const shown = BrowserTestUtils.waitForEvent(
      panel,
      "shown",
      false,
      event => event.target === panel,
      true
    );
    await typeInSmartbar(browser, "@");
    await shown;

    const win = browser.contentWindow;
    EventUtils.synthesizeKey("KEY_ArrowDown", {}, win);
    const focused = list.shadowRoot.activeElement;
    if (!panel.contains(focused) || !focused.matches("panel-item")) {
      throw new Error("ArrowDown did not focus a mention suggestion");
    }

    const editor = smartbar.querySelector("moz-multiline-editor");
    const inserted = waitForChange(
      editor.shadowRoot,
      () => editor.shadowRoot.querySelector("smartwindow-chip"),
      "The selected mention renders in the editor"
    );
    EventUtils.synthesizeKey("KEY_Enter", {}, win);
    Assert.ok(
      await inserted,
      "Editor should contain a mention after pressing Enter"
    );
  });

  it("lets a filter letter reach the editor while the panel is open", async () => {
    await typeInSmartbar(browser, "@");
    await waitForPanelOpen(browser);

    // The suggestion titles all start with "P", so a panel-list that picked an
    // item by the first letter of its label would swallow this keystroke.
    const state = await SpecialPowers.spawn(browser, [], async () => {
      const smartbar = content.document.querySelector("ai-window").smartbar;
      const panel = smartbar
        .querySelector("smartwindow-panel-list")
        .shadowRoot.querySelector("panel-list");
      const before = smartbar.value;

      const typed = ContentTaskUtils.waitForEvent(
        smartbar.inputField,
        "input",
        false,
        () => smartbar.value === before + "p"
      );
      EventUtils.sendString("p", content);
      await typed;

      let active = content.document.activeElement;
      while (active?.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
      }
      return {
        before,
        after: smartbar.value,
        stillOpen: panel.hasAttribute("open"),
        activeInPanel: panel.contains(active),
        activeLocalName: active?.localName,
      };
    });

    info(`active element while the panel is open: ${state.activeLocalName}`);
    Assert.equal(
      state.after,
      state.before + "p",
      "A filter letter reaches the editor while the mention panel is open"
    );
    Assert.ok(state.stillOpen, "The mention panel stays open");
    Assert.ok(!state.activeInPanel, "Focus stays outside the mention panel");
  });

  describe("with open and recently closed tabs", () => {
    beforeEach(() => {
      providerStub.returns([
        {
          url: "https://example.com/1",
          title: "Page 1",
          icon: "",
          type: MENTION_TYPE.TAB_OPEN,
          timestamp: Date.now(),
        },
        {
          url: "https://example.com/2",
          title: "Page 2",
          icon: "",
          type: MENTION_TYPE.TAB_OPEN,
          timestamp: Date.now() - 500,
        },
        {
          url: "https://example.com/3",
          title: "Page 3",
          icon: "",
          type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
          timestamp: Date.now() - 1000,
        },
      ]);
    });

    afterEach(() => {
      providerStub.returns(MENTION_SUGGESTIONS);
    });

    it("lists them in a single Recent tabs group", async () => {
      await typeInSmartbar(browser, "@");

      await waitForPanelOpen(browser);

      const headers = await getMentionPanelHeaders(browser);
      Assert.equal(headers.length, 1, "Panel should show single unified group");
      Assert.equal(
        headers[0],
        "smartbar-mentions-list-recent-tabs-label",
        "Group should have 'Recent tabs' header"
      );
    });
  });

  describe("with a URL both open and recently closed", () => {
    beforeEach(() => {
      providerStub.returns([
        {
          url: "https://example.com/duplicate",
          title: "Open Tab (Duplicate)",
          icon: "",
          type: MENTION_TYPE.TAB_OPEN,
          timestamp: Date.now(),
        },
        {
          url: "https://example.com/unique1",
          title: "Unique Open Tab",
          icon: "",
          type: MENTION_TYPE.TAB_OPEN,
          timestamp: Date.now() - 500,
        },
        {
          url: "https://example.com/duplicate",
          title: "Closed Tab (Duplicate)",
          icon: "",
          type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
          timestamp: Date.now() - 1000,
        },
        {
          url: "https://example.com/unique2",
          title: "Unique Closed Tab",
          icon: "",
          type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
          timestamp: Date.now() - 2000,
        },
      ]);
    });

    afterEach(() => {
      providerStub.returns(MENTION_SUGGESTIONS);
    });

    it("lists the URL once", async () => {
      await typeInSmartbar(browser, "@");

      await waitForPanelOpen(browser);

      const urls = await getMentionPanelItemIds(browser);
      Assert.equal(
        urls.length,
        3,
        "Should deduplicate by URL (3 unique URLs from 4 results)"
      );
      Assert.ok(
        urls.includes("https://example.com/duplicate"),
        "Should keep first occurrence of duplicate (open tab)"
      );
      Assert.ok(
        urls.includes("https://example.com/unique1"),
        "Should include unique open tab"
      );
      Assert.ok(
        urls.includes("https://example.com/unique2"),
        "Should include unique closed tab"
      );
    });
  });

  describe("with more tabs than browser.urlbar.mentions.maxResults", () => {
    usePrefs([["browser.urlbar.mentions.maxResults", 3]]);

    beforeEach(() => {
      const openTabs = Array.from({ length: 5 }, (_, i) => ({
        url: `https://example.com/tab${i + 1}`,
        title: `Tab ${i + 1}`,
        icon: "",
        type: MENTION_TYPE.TAB_OPEN,
        timestamp: Date.now() - (i + 1) * 1000,
      }));
      const closedTabs = Array.from({ length: 5 }, (_, i) => ({
        url: `https://example.com/closed${i + 1}`,
        title: `Closed ${i + 1}`,
        icon: "",
        type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
        timestamp: Date.now() - (i + 11) * 1000,
      }));
      providerStub.returns([...openTabs, ...closedTabs]);
    });

    afterEach(() => {
      providerStub.returns(MENTION_SUGGESTIONS);
    });

    it("limits the single group to maxResults", async () => {
      await typeInSmartbar(browser, "@");

      await waitForPanelOpen(browser);

      const groups = await SpecialPowers.spawn(browser, [], () =>
        content.document
          .querySelector("ai-window")
          .smartbar.querySelector("smartwindow-panel-list")
          .groups.map(group => group.items.length)
      );
      Assert.equal(groups.length, 1, "Should have single unified group");
      Assert.equal(
        groups[0],
        3,
        "Should limit total results to maxResults (3) after deduplication"
      );
    });
  });

  describe("with an open tab group", () => {
    let group;

    beforeEach(async () => {
      group = await addTabsInNewGroup(
        page.win,
        ["https://example.com/grouped"],
        {
          label: "Trip planning",
          color: "blue",
        }
      );
    });

    it("shows a Groups section above the Tabs section", async () => {
      await typeInSmartbar(browser, "@");

      await waitForPanelOpen(browser);

      const panel = await SpecialPowers.spawn(browser, [], async () => {
        const shadow = content.document
          .querySelector("ai-window")
          .smartbar.querySelector("smartwindow-panel-list").shadowRoot;

        const headers = Array.from(
          shadow.querySelectorAll("panel-item.panel-section-header")
        ).map(header => header.getAttribute("data-l10n-id"));

        const groupRows = Array.from(
          shadow.querySelectorAll(".panel-tab-group-item")
        ).map(row => ({
          label: row
            .querySelector(".panel-tab-group-label")
            ?.textContent.trim(),
          initial: row
            .querySelector(".panel-tab-group-icon")
            ?.shadowRoot.textContent.trim(),
        }));

        const weightOf = item =>
          content.getComputedStyle(
            item.shadowRoot.querySelector("[part=label]")
          ).fontWeight;
        const rows = Array.from(
          shadow.querySelectorAll("panel-item:not(.panel-section-header)")
        );
        const weights = {
          group: weightOf(
            rows.find(item => item.classList.contains("panel-tab-group-label"))
          ),
          tab: weightOf(
            rows.find(item => !item.classList.contains("panel-tab-group-label"))
          ),
        };

        return { headers, groupRows, weights };
      });
      Assert.ok(
        panel.headers.includes("smartbar-mentions-list-tab-groups-label"),
        "Groups section header renders in the mentions panel"
      );
      Assert.less(
        panel.headers.indexOf("smartbar-mentions-list-tab-groups-label"),
        panel.headers.indexOf("smartbar-mentions-list-recent-tabs-label"),
        "Groups section is rendered above the Tabs section"
      );
      Assert.equal(panel.groupRows.length, 1, "The open tab group appears");
      Assert.equal(
        panel.groupRows[0].label,
        "Trip planning",
        "Group label matches the real tab group"
      );
      Assert.equal(
        panel.groupRows[0].initial,
        "T",
        "Chicklet shows the group's initial"
      );
      Assert.equal(
        panel.weights.group,
        panel.weights.tab,
        "A group row's label is weighted like a tab row's, not like a title"
      );
    });

    it("inserts an inline tab group mention when the group is selected", async () => {
      await typeInSmartbar(browser, "@");
      await waitForPanelOpen(browser);

      const result = await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        const shadow = smartbar.querySelector(
          "smartwindow-panel-list"
        ).shadowRoot;
        await ContentTaskUtils.waitForMutationCondition(
          shadow,
          { childList: true, subtree: true },
          () => shadow.querySelector(".panel-tab-group-item panel-item")
        );

        shadow.querySelector(".panel-tab-group-item panel-item").click();

        const editor = smartbar.querySelector("moz-multiline-editor");
        await ContentTaskUtils.waitForMutationCondition(
          editor.shadowRoot,
          { childList: true, subtree: true },
          () =>
            editor.getAllMentions().length &&
            editor.shadowRoot.querySelector("smartwindow-chip")
        );
        const [mention] = editor.getAllMentions();
        return {
          mention: {
            type: mention.type,
            id: mention.id,
            label: mention.label,
            color: mention.color,
          },
          contextChipCount: smartbar.querySelector(
            ".smartbar-context-chips-header"
          ).websites.length,
        };
      });

      Assert.deepEqual(
        result.mention,
        {
          type: "tabGroup",
          id: `group:${group.id}`,
          label: "Trip planning",
          color: "blue",
        },
        "Selecting a tab group with the inline @ command inserts a tab group mention"
      );
      Assert.equal(
        result.contextChipCount,
        0,
        "An inline mention does not also add a context chip"
      );
      await Services.fog.testFlushAllChildren();
      Assert.equal(
        Glean.smartWindow.mentionSelect.testGetValue().at(-1).extra
          .mention_type,
        "tab_group",
        "mention_select tells a tab group selection apart from a tab selection"
      );
    });
  });

  describe("an inline tab group mention", () => {
    it("round-trips its group ID and color through the editor", async () => {
      const mentions = await SpecialPowers.spawn(browser, [], async () => {
        const editor = content.document
          .querySelector("ai-window")
          .smartbar.querySelector("moz-multiline-editor");

        editor.value = "summarize ";
        editor.insertMention(
          {
            type: "tabGroup",
            id: "group:group-1",
            label: "Trip planning",
            color: "blue",
          },
          10
        );
        editor.insertMention(
          { type: "tab", id: "https://example.com/1", label: "Page 1" },
          0
        );

        return editor.getAllMentions().map(({ type, id, label, color }) => ({
          type,
          id,
          label,
          color,
        }));
      });

      Assert.deepEqual(
        mentions.find(mention => mention.type == "tabGroup"),
        {
          type: "tabGroup",
          id: "group:group-1",
          label: "Trip planning",
          color: "blue",
        },
        "A tab group mention round-trips its group ID and color through the editor"
      );
      Assert.equal(
        mentions.find(mention => mention.type == "tab").color,
        null,
        "A tab mention has no color"
      );
    });

    it("renders an icon in the group's color", async () => {
      const chip = await SpecialPowers.spawn(browser, [], async () => {
        const editor = content.document
          .querySelector("ai-window")
          .smartbar.querySelector("moz-multiline-editor");

        editor.value = "summarize ";
        editor.insertMention(
          {
            type: "tabGroup",
            id: "group:group-1",
            label: "Trip planning",
            color: "blue",
          },
          10
        );

        const chipElement = editor.renderRoot.querySelector("smartwindow-chip");
        await chipElement.updateComplete;
        const icon = chipElement.shadowRoot.querySelector("tab-group-icon");
        const probe = content.document.createElement("div");
        probe.style.backgroundColor = "var(--tab-group-blue)";
        content.document.body.appendChild(probe);
        const expectedColor = content.getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          initial: icon?.shadowRoot.textContent.trim(),
          backgroundColor:
            icon && content.getComputedStyle(icon).backgroundColor,
          expectedColor,
          hasFavicon: !!chipElement.shadowRoot.querySelector(".chip-icon"),
          isLink: !!chipElement.shadowRoot.querySelector("a.chip"),
        };
      });

      Assert.equal(
        chip.initial,
        "T",
        "An inline tab group mention renders an icon with the group's initial"
      );
      Assert.equal(
        chip.backgroundColor,
        chip.expectedColor,
        "In the group's color, resolved rather than transparent"
      );
      Assert.notEqual(
        chip.backgroundColor,
        "rgba(0, 0, 0, 0)",
        "The group color resolves"
      );
      Assert.ok(!chip.hasFavicon, "And no favicon");
      Assert.ok(!chip.isLink, "And no link, since a tab group has no URL");
    });
  });
});

/**
 * Returns the ids of the items in the mentions panel's first group.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<string[]>}
 */
function getMentionPanelItemIds(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    const panelList = content.document
      .querySelector("ai-window")
      .smartbar.querySelector("smartwindow-panel-list");
    return (panelList.groups[0]?.items || []).map(item => item.id);
  });
}

/**
 * Returns the Fluent IDs of the mentions panel's section headers.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<string[]>}
 */
function getMentionPanelHeaders(browser) {
  return SpecialPowers.spawn(browser, [], () =>
    Array.from(
      content.document
        .querySelector("ai-window")
        .smartbar.querySelector("smartwindow-panel-list")
        .shadowRoot.querySelectorAll("panel-list .panel-section-header"),
      header => header.getAttribute("data-l10n-id")
    )
  );
}
