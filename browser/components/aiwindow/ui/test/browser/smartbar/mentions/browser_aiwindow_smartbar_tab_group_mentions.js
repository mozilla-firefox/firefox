/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Smartbar tab group mentions in Smart Window.
 */

"use strict";

const GROUP_ONE = { label: "Group one", color: "blue" };
const GROUP_TWO = { label: "Group two", color: "red" };
const URL_ONE = "https://example.com/one";
const URL_TWO = "https://example.com/two";
const URL_THREE = "https://example.com/three";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smartbar tab group mentions", () => {
  let aiWindow;
  let browser;
  let mockEngineManager;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    aiWindow = await openOnlySmartbarTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  afterEach(async () => {
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
  });

  describe("as context chips and inline mentions", () => {
    let groupOne;
    let groupTwo;
    let groupOneMention;
    let groupTwoMention;

    beforeEach(async () => {
      groupOne = await addTabsInNewGroup(win, [URL_ONE], GROUP_ONE);
      groupTwo = await addTabsInNewGroup(win, [URL_TWO], GROUP_TWO);
      groupOneMention = {
        type: "tabGroup",
        groupId: groupOne.id,
        ...GROUP_ONE,
      };
      groupTwoMention = {
        type: "tabGroup",
        groupId: groupTwo.id,
        ...GROUP_TWO,
      };
      // Selecting a tab group from the panel is wired up in bug 2059787, so the
      // chip and the inline mention are added through the smartbar API here.
      await SpecialPowers.spawn(
        browser,
        [groupOneMention, groupTwoMention],
        async (chipOne, chipTwo) => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          smartbar.addContextMention(chipOne);
          smartbar.addContextMention(chipTwo);
          smartbar.addContextMention({ ...chipOne, label: "Added twice" });
          for (const chip of [chipOne, chipTwo]) {
            smartbar.inputField.insertMention(
              {
                type: "tabGroup",
                id: `group:${chip.groupId}`,
                label: chip.label,
              },
              0
            );
          }
        }
      );
    });

    it("adds a tab group once, keyed by group id", async () => {
      const chips = await getSmartbarContextChips(browser);

      Assert.deepEqual(
        chips.map(chip => chip.groupId),
        [groupOne.id, groupTwo.id],
        "A tab group is added once, keyed by group id"
      );
    });

    it("removes only the tab group whose chip remove button is clicked", async () => {
      await removeSmartbarContextChip(browser, GROUP_TWO.label);

      Assert.deepEqual(
        (await getSmartbarContextChips(browser)).map(chip => chip.groupId),
        [groupOne.id],
        "The chip's remove button removes only that tab group"
      );
    });

    describe("with a tab chip", () => {
      beforeEach(async () => {
        await removeSmartbarContextChip(browser, GROUP_TWO.label);
        const tab = BrowserTestUtils.addTab(
          win.gBrowser,
          "data:text/html,<title>Tab</title>"
        );
        await BrowserTestUtils.waitForMutationCondition(
          tab,
          { attributeFilter: ["label"] },
          () => tab.label == "Tab"
        );
        await openTabContextMenuAndClickTabByLabel(browser, "Tab");
      });

      it("adds the tab next to the tab group", async () => {
        const chips = await getSmartbarContextChips(browser);

        Assert.deepEqual(
          chips.map(chip => chip.label),
          [GROUP_ONE.label, "Tab"],
          "A tab is added next to the tab group"
        );
      });

      it("keeps the tab group when the tab chip is removed", async () => {
        await removeSmartbarContextChip(browser, "Tab");

        Assert.deepEqual(
          (await getSmartbarContextChips(browser)).map(chip => chip.label),
          [GROUP_ONE.label],
          "Removing a tab chip keeps the tab group"
        );
      });
    });

    describe("when submitted", () => {
      beforeEach(async () => {
        await removeSmartbarContextChip(browser, GROUP_TWO.label);
        await typeInSmartbar(browser, " summarize these");
      });

      it("sends each group once, expanded to its tabs", async () => {
        await submitSmartbar(browser);
        await mockEngineManager.respondTo({ purpose: "chat", response: "ok" });

        const { conversation } = aiWindow;
        Assert.deepEqual(
          userMessages(conversation)[0].content.contextMentions.slice(0, 2),
          [groupOneMention, groupTwoMention],
          "A group mentioned as a chip and inline is sent once, and an inline-only group resolves the open group's color"
        );
        Assert.deepEqual(
          sentMentions(conversation, 0).slice(2),
          [
            {
              type: "tab",
              url: URL_ONE,
              groupId: groupOne.id,
              groupLabel: GROUP_ONE.label,
            },
            {
              type: "tab",
              url: URL_TWO,
              groupId: groupTwo.id,
              groupLabel: GROUP_TWO.label,
            },
          ],
          "Each group is expanded to its tabs"
        );
        Assert.ok(
          ![...conversation.seenUrls].some(url => url.startsWith("group:")),
          "Tab group mention ids are not recorded as seen URLs"
        );
      });
    });
  });

  describe("with a tab mentioned with its group and a closed group", () => {
    let groupOne;
    let groupTwo;

    beforeEach(async () => {
      groupOne = await addTabsInNewGroup(win, [URL_ONE, URL_TWO], GROUP_ONE);
      groupTwo = await addTabsInNewGroup(win, [URL_THREE], GROUP_TWO);
      await addContextMentions(browser, [
        { type: "tabGroup", groupId: groupOne.id, ...GROUP_ONE },
        { type: "tab", url: URL_TWO, label: "Two" },
        { type: "tabGroup", groupId: groupTwo.id, ...GROUP_TWO },
      ]);
      // Closing its only tab closes group two.
      BrowserTestUtils.removeTab(groupTwo.tabs[0], { skipSessionStore: true });
      await typeInSmartbar(browser, "compare these");
    });

    it("expands only the open group's other tabs", async () => {
      await submitSmartbar(browser);
      await mockEngineManager.respondTo({ purpose: "chat", response: "ok" });

      Assert.deepEqual(
        sentMentions(aiWindow.conversation, 0),
        [
          {
            type: "tabGroup",
            url: undefined,
            groupId: groupOne.id,
            groupLabel: undefined,
          },
          {
            type: "tab",
            url: URL_TWO,
            groupId: undefined,
            groupLabel: undefined,
          },
          {
            type: "tabGroup",
            url: undefined,
            groupId: groupTwo.id,
            groupLabel: undefined,
          },
          {
            type: "tab",
            url: URL_ONE,
            groupId: groupOne.id,
            groupLabel: GROUP_ONE.label,
          },
        ],
        "A single tab mentioned is not added as a member again and a closed group has no members"
      );
    });

    it("shows the groups and the tab in the sent message", async () => {
      await submitSmartbar(browser);
      await mockEngineManager.respondTo({ purpose: "chat", response: "ok" });

      Assert.deepEqual(
        await getUserMessageChipTypes(browser, 0),
        ["tabGroup", "tab", "tabGroup"],
        "The sent message shows the groups and the tab"
      );
    });

    it("expands the header's tab group chips for a quick prompt", async () => {
      await submitSmartbar(browser);
      await mockEngineManager.respondTo({ purpose: "chat", response: "ok" });
      await addContextMentions(browser, [
        { type: "tabGroup", groupId: groupOne.id, ...GROUP_ONE },
      ]);

      aiWindow.onQuickPromptClicked("summarize these", false);
      await mockEngineManager.respondTo({ purpose: "chat", response: "ok" });

      Assert.ok(
        sentMentions(aiWindow.conversation, 1).some(
          ({ type, url, groupId }) =>
            type == "tab" && url == URL_ONE && groupId == groupOne.id
        ),
        "A quick prompt expands the tab group chips of the header"
      );
    });
  });
});

/**
 * Adds context chips to the Smartbar header.
 *
 * @param {MozBrowser} browser
 * @param {Array<object>} mentions - Context mentions to add
 */
function addContextMentions(browser, mentions) {
  return SpecialPowers.spawn(browser, [mentions], async chips => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    for (const chip of chips) {
      smartbar.addContextMention(chip);
    }
  });
}

/**
 * @param {ChatConversation} conversation
 * @param {number} index - Index of the user message with context mentions
 * @returns {Array<object>} The type, URL and group of each mention it sent.
 */
function sentMentions(conversation, index) {
  return userMessages(conversation)[index].content.contextMentions.map(
    ({ type, url, groupId, groupLabel }) => ({ type, url, groupId, groupLabel })
  );
}

/**
 * @param {ChatConversation} conversation
 * @returns {Array<object>} The messages that sent context mentions.
 */
function userMessages(conversation) {
  return conversation.messages.filter(
    message => message.content?.contextMentions?.length
  );
}

/**
 * Remove a context chip in the smartbar header.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} label - Label of the chip to remove
 */
async function removeSmartbarContextChip(browser, label) {
  await SpecialPowers.spawn(browser, [label], async chipLabel => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    const container = smartbar.querySelector(".smartbar-context-chips-header");
    const chip = () =>
      [...container.shadowRoot.querySelectorAll("smartwindow-chip")].find(
        c => c.label === chipLabel
      );
    await ContentTaskUtils.waitForMutationCondition(
      container.shadowRoot,
      { childList: true, subtree: true },
      chip,
      `Wait for the "${chipLabel}" chip`
    );
    chip().shadowRoot.querySelector(".chip-remove").click();
  });
}

/**
 * Get context mention types of a user message.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {number} messageIndex - Index of the user message
 * @returns {Promise<string[]>} The chip types
 */
async function getUserMessageChipTypes(browser, messageIndex) {
  const aichatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(aichatBrowser, [messageIndex], async msgIndex => {
    await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector("ai-chat-content")?.shadowRoot,
      "Wait for ai-chat-content to render"
    );
    const chatContent = content.document.querySelector("ai-chat-content");
    const chipContainer = () =>
      chatContent.shadowRoot.querySelectorAll(
        ".chat-bubble-user website-chip-container"
      )[msgIndex];
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      chipContainer,
      `Wait for the chips in user message ${msgIndex}`
    );
    const { websites } = chipContainer().wrappedJSObject;
    return websites.map(website => website.type);
  });
}
