/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ResearchAgent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs"
);
const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);

const TASKS_PAGE_URL = "about:smartwindowtasks";

const SAVED_RESEARCH_CARD = {
  userMessage: "/research cat food",
  assistantMessage: "",
  messageId: "research-msg-1",
  toolUIData: {
    toolCallId: "research-report-1",
    uiType: "ai-research-card",
    properties: {
      step: "started",
      reportId: "report-1",
      tabs: [{ url: "https://example.com/cat-food", title: "Cat food guide" }],
    },
  },
};

useFilePrefs([["browser.smartwindow.research.enabled", true]]);

/**
 * Waits for the research card in the chat and reads its action log row.
 *
 * @param {MozBrowser} aichatBrowser
 * @returns {Promise<{step: string, labelL10nId: string, rows: Array<object>}>}
 */
async function readResearchCard(aichatBrowser) {
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const card = await ContentTaskUtils.waitForCondition(
      () => chatContent.shadowRoot?.querySelector("ai-research-card"),
      "Waiting for the research card"
    );
    await card.updateComplete;
    const result =
      card.shadowRoot.querySelector("ai-action-result").wrappedJSObject;
    return {
      step: card.wrappedJSObject.step,
      labelL10nId: result.labelL10nId,
      rows: JSON.parse(JSON.stringify(result.rows)),
    };
  });
}

describe("Research card in a Smart Window chat", () => {
  describe("after the /research command", () => {
    const chat = useWatchableChat();
    let startReport;

    beforeEach(async () => {
      startReport = sinon
        .stub(ResearchAgent, "startReport")
        .resolves({ reportId: "report-1", id: "report-1" });
      await typeInSmartbar(chat.sidebarBrowser, "/research cat food");
      await submitSmartbar(chat.sidebarBrowser);
    });

    afterEach(() => {
      startReport.restore();
    });

    it("starts the report with the current tab", async () => {
      await readResearchCard(chat.aichatBrowser);

      Assert.ok(startReport.calledOnce, "startReport is called once");
      const { topic, tabs } = startReport.firstCall.args[0];
      Assert.equal(topic, "cat food", "The report is on the typed topic");
      Assert.deepEqual(
        tabs.map(tab => tab.url),
        [WATCHABLE_PAGE],
        "The current tab is sent"
      );
    });

    it("logs the tab sent in its action log", async () => {
      const { step, labelL10nId, rows } = await readResearchCard(
        chat.aichatBrowser
      );

      Assert.equal(step, "started", "The card shows its started step");
      Assert.equal(
        labelL10nId,
        "smartwindow-research-card-started-log",
        "The action log says the report started"
      );
      Assert.deepEqual(
        rows.map(row => ({
          labelL10nId: row.labelL10nId,
          labelL10nArgs: row.labelL10nArgs,
        })),
        [
          {
            labelL10nId: "smartwindow-research-card-tabs-log",
            labelL10nArgs: { count: 1 },
          },
        ],
        "The tab row has a label, so it lines up like other action log rows"
      );
      Assert.deepEqual(
        rows.flatMap(row => row.items.map(item => item.url)),
        [WATCHABLE_PAGE],
        "The action log lists the current tab"
      );
    });

    it("opens the Tasks page from its link", async () => {
      const newTab = BrowserTestUtils.waitForNewTab(
        chat.win.gBrowser,
        TASKS_PAGE_URL,
        true
      );
      await SpecialPowers.spawn(chat.aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const card = await ContentTaskUtils.waitForCondition(
          () => chatContent.shadowRoot?.querySelector("ai-research-card"),
          "Waiting for the research card"
        );
        const link = await ContentTaskUtils.waitForCondition(() => {
          const anchor = card.shadowRoot.querySelector(
            'a[data-l10n-name="tasks"]'
          );
          return anchor?.textContent ? anchor : null;
        }, "Waiting for the localized Tasks link");
        link.click();
      });

      const tab = await newTab;
      Assert.equal(
        tab.linkedBrowser.currentURI.spec,
        TASKS_PAGE_URL,
        "The link opens the Tasks page"
      );
      BrowserTestUtils.removeTab(tab);
    });

    it("is saved with the conversation", async () => {
      await readResearchCard(chat.aichatBrowser);
      const { conversation } =
        chat.sidebarBrowser.contentDocument.querySelector("ai-window");

      const saved = await TestUtils.waitForCondition(async () => {
        const stored = await ChatStore.findConversationById(conversation.id);
        return stored?.messages.find(
          message => message.toolUIData?.uiType === "ai-research-card"
        );
      }, "Waiting for the research card to be saved");
      Assert.equal(
        saved.toolUIData.properties.step,
        "started",
        "The saved card is in its started step"
      );
    });
  });

  describe("from a saved chat", () => {
    const page = useSharedAIWindow({ engine: true });

    it("renders its started step", async () => {
      const aichatBrowser = await getAichatBrowser(page.browser);
      await setupConversationWithToolUI(aichatBrowser, SAVED_RESEARCH_CARD);

      const { step, rows } = await readResearchCard(aichatBrowser);
      Assert.equal(step, "started", "The card shows its started step");
      Assert.deepEqual(
        rows.flatMap(row => row.items),
        [{ url: "https://example.com/cat-food", label: "Cat food guide" }],
        "The action log lists the saved tab"
      );
    });
  });
});
