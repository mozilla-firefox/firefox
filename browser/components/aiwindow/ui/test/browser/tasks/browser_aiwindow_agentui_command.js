/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AgentUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AgentUI.sys.mjs"
);
const { MonitorUIUtils } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/MonitorUIUtils.sys.mjs"
);

const SUPPORTED_REGIONS_PREF = "browser.smartwindow.agent.supportedRegions";

useFilePrefs([[SUPPORTED_REGIONS_PREF, TEST_MARKETS]]);

describe("the /watch command", () => {
  // Pin the home region to a supported one so the region gate doesn't depend on
  // where the test runs. The region-gate tests below override the pref.
  useHomeRegion(TEST_REGION);

  describe("with the agent enabled", () => {
    let prefsPushed = false;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({ set: [[PREF_AGENT_ENABLED, true]] });
      prefsPushed = true;
      await MonitorAgent._resetForTesting();
    });

    afterEach(async () => {
      await MonitorAgent._resetForTesting();
      if (prefsPushed) {
        await SpecialPowers.popPrefEnv();
        prefsPushed = false;
      }
    });

    const sandbox = useSandbox();

    it("should prefill the condition with the text typed after the command", async () => {
      const { conversation, seeded, assistantMessages } =
        makeConversationStub();
      // The setup message reaches chat as resolved text, so compare it with
      // what its Fluent ID resolves to
      const setupText = new Localization(
        ["browser/aiWindow.ftl"],
        true
      ).formatValueSync("smartwindow-tasks-chat-setup");

      const handled = AgentUI.tryHandleCommand({
        value: `${WATCH_COMMAND} the price drops below $200`,
        contextPageUrl: "https://example.com/product",
        conversation,
      });
      Assert.ok(handled, "The /watch command is handled");
      const { properties } = await seeded;

      Assert.equal(
        properties.agent.condition,
        "the price drops below $200",
        "The watch card is seeded with the text typed after /watch"
      );
      Assert.ok(
        assistantMessages.includes(setupText),
        "The localized monitor-setup message is shown"
      );
    });

    it("should seed an empty condition when typed bare", async () => {
      const { conversation, seeded } = makeConversationStub();

      AgentUI.tryHandleCommand({
        value: WATCH_COMMAND,
        contextPageUrl: "https://example.com/product",
        conversation,
      });
      const { properties } = await seeded;

      Assert.equal(
        properties.agent.condition,
        "",
        "A bare /watch command seeds an empty condition"
      );
    });

    // Only http(s) pages can be watched; internal pages, empty context, and
    // invalid URLs should be rejected with a message and seed no card.
    describe("on a page that can't be watched", () => {
      let listMonitors;

      beforeEach(() => {
        listMonitors = sandbox.spy(MonitorAgent, "listMonitors");
      });

      afterEach(() => {
        listMonitors = null;
      });

      it("should refuse an internal about: page with a message", async () => {
        const contextPageUrl = "about:firefoxview#history";

        const { handled, l10nMessages } = tryWatchCommand(contextPageUrl);

        Assert.ok(
          handled,
          `The /watch command is recognized for "${contextPageUrl}"`
        );
        Assert.ok(
          listMonitors.notCalled,
          `No watch card is seeded for non-watchable page "${contextPageUrl}"`
        );
        Assert.deepEqual(
          l10nMessages,
          ["smartwindow-tasks-chat-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });

      it("should refuse a chrome: page with a message", async () => {
        const contextPageUrl = "chrome://browser/content/browser.xhtml";

        const { handled, l10nMessages } = tryWatchCommand(contextPageUrl);

        Assert.ok(
          handled,
          `The /watch command is recognized for "${contextPageUrl}"`
        );
        Assert.ok(
          listMonitors.notCalled,
          `No watch card is seeded for non-watchable page "${contextPageUrl}"`
        );
        Assert.deepEqual(
          l10nMessages,
          ["smartwindow-tasks-chat-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });

      it("should refuse an empty page URL with a message", async () => {
        const contextPageUrl = "";

        const { handled, l10nMessages } = tryWatchCommand(contextPageUrl);

        Assert.ok(
          handled,
          `The /watch command is recognized for "${contextPageUrl}"`
        );
        Assert.ok(
          listMonitors.notCalled,
          `No watch card is seeded for non-watchable page "${contextPageUrl}"`
        );
        Assert.deepEqual(
          l10nMessages,
          ["smartwindow-tasks-chat-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });

      it("should refuse an invalid URL with a message", async () => {
        const contextPageUrl = "not a url";

        const { handled, l10nMessages } = tryWatchCommand(contextPageUrl);

        Assert.ok(
          handled,
          `The /watch command is recognized for "${contextPageUrl}"`
        );
        Assert.ok(
          listMonitors.notCalled,
          `No watch card is seeded for non-watchable page "${contextPageUrl}"`
        );
        Assert.deepEqual(
          l10nMessages,
          ["smartwindow-tasks-chat-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });
    });

    it("should seed a card without a url in full page mode", async () => {
      const { conversation, seeded, l10nMessages } = makeConversationStub();

      const handled = AgentUI.tryHandleCommand({
        value: `${WATCH_COMMAND} the price drops`,
        contextPageUrl: "about:firefoxview#history",
        conversation,
        isFullPage: true,
      });
      Assert.ok(handled, "The monitoring command is handled in full page mode");
      const { properties } = await seeded;

      Assert.equal(
        properties.agent.url,
        "",
        "The watch card is seeded without a url in full page mode"
      );
      Assert.deepEqual(
        properties.agent.watchUrls,
        [],
        "The watch card is seeded with no watch urls in full page mode"
      );
      Assert.deepEqual(
        l10nMessages,
        [],
        "The page-not-watchable message is not shown in full page mode"
      );
    });

    it("should refuse to create a task without a daily or weekly schedule", async () => {
      const createMonitor = sandbox.spy(MonitorAgent, "createMonitor");
      const { conversation } = makeConversationStub();
      const message = {
        content: {},
        toolUIData: { properties: { agent: {} } },
      };

      const created = await AgentUI.handleCreateMonitor({
        message,
        updateData: {
          condition: "new posts",
          watchUrls: ["https://example.com/watches"],
          schedule: { time: "09:00" },
        },
        conversation,
      });

      Assert.ok(
        !created,
        "A task without a daily or weekly schedule is refused"
      );
      Assert.ok(createMonitor.notCalled, "No monitor is created");
      Assert.equal(message.content.l10nId, undefined, "No confirmation is set");
    });

    it("should give a card created while checks are refused the check limit", async () => {
      const checkLimit = { until: Date.now() + 60000, reason: "throttle" };
      sandbox.stub(MonitorAgent, "checkLimit").returns(checkLimit);

      const message = {
        id: "monitor-msg-limit",
        content: { body: "" },
        toolUIData: { toolCallId: "monitor-limit", properties: { agent: {} } },
      };
      const conversation = {
        messages: [message],
        emit: () => {},
        updateToolUI: () => {},
        resolvePendingToolConfirmation: () => false,
      };

      const handled = await AgentUI.handleUpdate(
        {
          messageId: message.id,
          toolCallId: "monitor-limit",
          updateType: "create-watch",
          updateData: {
            condition: "the price drops",
            watchUrls: ["https://example.com/product"],
            schedule: { frequency: "daily", time: "09:00", weekday: 1 },
          },
        },
        conversation
      );

      Assert.ok(handled, "The create update is handled");
      const { agent } = message.toolUIData.properties;
      Assert.deepEqual(
        agent.checkLimit,
        checkLimit,
        "A card created while checks are refused starts out holding the wait"
      );
    });
  });

  describe("when its card is cancelled", () => {
    it("should replace the setup message with the cancellation message", async () => {
      const message = {
        id: "monitor-msg-1",
        content: { body: "Let’s create a task to watch this page." },
        toolUIDraft: { condition: "new posts" },
        toolUIData: { toolCallId: "monitor-1", properties: { agent: {} } },
      };
      let dismissed = false;
      const conversation = {
        messages: [message],
        emit: () => {},
        updateToolUI: (msg, _data, nextUI) => {
          dismissed = nextUI === null;
          msg.toolUIData = null;
        },
        resolvePendingToolConfirmation: () => false,
      };

      const handled = await AgentUI.handleUpdate(
        {
          messageId: "monitor-msg-1",
          toolCallId: "monitor-1",
          updateType: "cancel-watch",
        },
        conversation
      );

      Assert.ok(handled, "The cancel update is handled");
      Assert.ok(dismissed, "The create card is dismissed");
      Assert.equal(
        message.content.l10nId,
        "smartwindow-tasks-chat-canceled",
        "The setup prompt is replaced with the cancellation message"
      );
      Assert.equal(message.content.link, null, "No tasks link is carried over");
      Assert.equal(
        message.toolUIDraft,
        null,
        "The in-progress draft is dropped"
      );

      // The message is only shown through its Fluent ID, so check that the ID
      // resolves
      const l10n = new Localization(["browser/aiWindow.ftl"], true);
      Assert.ok(
        l10n.formatValueSync("smartwindow-tasks-chat-canceled"),
        "The cancellation message has a localized string"
      );
    });
  });

  describe("when an edit is saved from its card", () => {
    const sandbox = useSandbox();

    beforeEach(async () => {
      await MonitorAgent._resetForTesting();
    });

    afterEach(async () => {
      await MonitorAgent._resetForTesting();
    });

    it("should drop the draft before the card is re-rendered", async () => {
      const id = await MonitorAgent.createMonitor({
        prompt: "new posts",
        watchUrls: ["https://example.com/"],
        pageTitle: "Example",
        schedule: { type: "daily", hour: 9, minute: 0 },
        source: "test",
      });
      const message = {
        id: "monitor-msg-1",
        content: {},
        toolUIDraft: { editing: true, condition: "price drops" },
        toolUIData: {
          toolCallId: "monitor-1",
          uiType: "agent-monitor-item",
          properties: { mode: "display", agent: { id } },
        },
      };
      const draftsSeen = [];
      const conversation = {
        messages: [message],
        emit: (_event, msg) => draftsSeen.push(msg.toolUIDraft),
      };

      sandbox
        .stub(MonitorUIUtils, "resolveWatchUrlTitles")
        .callsFake(async () => {
          await TestUtils.waitForCondition(
            () => draftsSeen.length,
            "Waiting for the monitor observer to re-render the card"
          );
          return [];
        });

      AgentUI.observeMonitorChanges(conversation);
      try {
        await TestUtils.waitForCondition(
          () => draftsSeen.length,
          "Waiting for the initial sync"
        );
        draftsSeen.length = 0;

        const handled = await AgentUI.handleUpdate(
          {
            messageId: "monitor-msg-1",
            toolCallId: "monitor-1",
            updateType: "update-watch",
            updateData: {
              id,
              monitorName: "Example",
              condition: "price drops",
              watchUrls: ["https://example.com/"],
              schedule: { frequency: "daily", time: "09:00" },
            },
          },
          conversation
        );

        Assert.ok(handled, "The update is handled");
        Assert.greater(
          draftsSeen.length,
          1,
          "The card is re-rendered by the observer and by the save"
        );
        Assert.deepEqual(
          draftsSeen,
          draftsSeen.map(() => null),
          "No re-render after saving carries the draft"
        );
      } finally {
        AgentUI.unobserveMonitorChanges(conversation);
      }
    });

    it("should keep the draft when saving fails", async () => {
      const id = await MonitorAgent.createMonitor({
        prompt: "new posts",
        watchUrls: ["https://example.com/"],
        pageTitle: "Example",
        schedule: { type: "daily", hour: 9, minute: 0 },
        source: "test",
      });
      const draft = { editing: true, condition: "price drops" };
      const message = {
        id: "monitor-msg-1",
        content: {},
        toolUIDraft: draft,
        toolUIData: {
          toolCallId: "monitor-1",
          uiType: "agent-monitor-item",
          properties: { mode: "display", agent: { id } },
        },
      };
      const conversation = { messages: [message], emit: () => {} };

      sandbox
        .stub(MonitorAgent, "updateMonitor")
        .rejects(new Error("Save failed"));

      const handled = await AgentUI.handleUpdate(
        {
          messageId: "monitor-msg-1",
          toolCallId: "monitor-1",
          updateType: "update-watch",
          updateData: {
            id,
            monitorName: "Example",
            condition: "price drops",
            watchUrls: ["https://example.com/"],
            schedule: { frequency: "daily", time: "09:00" },
          },
        },
        conversation
      );

      Assert.ok(!handled, "The failed update is not handled");
      Assert.equal(
        message.toolUIDraft,
        draft,
        "The draft is restored after a failed save"
      );
    });
  });

  describe("in a sidebar chat", () => {
    const chat = useWatchableChat();

    beforeEach(async () => {
      await runWatchCommand(chat, "new posts");
    });

    it("should tell the model the watch task was cancelled", async () => {
      const cancelled =
        "User cancelled setting up a watch task. No watch task was created.";

      await SpecialPowers.spawn(chat.aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const card = chatContent.shadowRoot.querySelector("agent-monitor-item");
        card.shadowRoot.querySelector("#cancel-create-button").click();
      });
      await waitForModelText(chat, cancelled);

      Assert.stringContains(
        await sendFollowUp(chat),
        cancelled,
        "The model is told the watch task was cancelled"
      );
    });

    it("should tell the model the watch task was created", async () => {
      await createFromCard(chat);
      await waitForModelText(chat, "User created a watch task in this chat.");

      const history = await sendFollowUp(chat);
      Assert.stringContains(
        history,
        "User created a watch task in this chat.",
        "The model is told a watch task was created"
      );
      Assert.stringMatches(
        history,
        /- \d{4}-\d{2}-\d{2} \d{2}:\d{2} created/,
        "The task's log starts with its creation"
      );
      Assert.stringContains(
        history,
        '"condition":"new posts"',
        "The model is told what the task watches for"
      );
    });

    it("should tell the model the watch task was paused", async () => {
      await createFromCard(chat);

      await SpecialPowers.spawn(chat.aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const card = chatContent.shadowRoot.querySelector("agent-monitor-item");
        // Creating a task from the card expands it, which shows the pause button
        await ContentTaskUtils.waitForMutationCondition(
          card.shadowRoot,
          { childList: true, subtree: true },
          () => card.shadowRoot?.querySelector("#pause-button")
        );
        const pauseButton = card.shadowRoot.querySelector("#pause-button");
        pauseButton.click();
      });
      await waitForModelText(chat, " paused");

      Assert.stringMatches(
        await sendFollowUp(chat),
        /- \d{4}-\d{2}-\d{2} \d{2}:\d{2} paused/,
        "The model is told the watch task was paused"
      );
    });

    it("should tell the model about edits made outside the chat", async () => {
      await createFromCard(chat);

      // The tasks page saves edits through MonitorAgent
      const [monitor] = await MonitorAgent.listMonitors();
      await MonitorAgent.updateMonitor(monitor.id, {
        monitorPrompt: "price drops",
      });
      await waitForModelText(chat, "edited (condition)");

      const history = await sendFollowUp(chat);
      Assert.stringMatches(
        history,
        /- \d{4}-\d{2}-\d{2} \d{2}:\d{2} edited \(condition\)/,
        "The model is told the watch task was edited outside the chat"
      );
      Assert.stringContains(
        history,
        '"condition":"price drops"',
        "The model is told the task's new condition"
      );
    });
  });

  // The region gate has to stop the command before it reaches a handler.
  describe("in an unsupported region", () => {
    let prefsPushed = false;
    let listMonitors;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [
          [PREF_AGENT_ENABLED, true],
          [SUPPORTED_REGIONS_PREF, ""],
        ],
      });
      prefsPushed = true;
      await MonitorAgent._resetForTesting();
      listMonitors = sandbox.spy(MonitorAgent, "listMonitors");
    });

    afterEach(async () => {
      listMonitors = null;
      await MonitorAgent._resetForTesting();
      if (prefsPushed) {
        await SpecialPowers.popPrefEnv();
        prefsPushed = false;
      }
    });

    const sandbox = useSandbox();

    it("should ignore /watch", async () => {
      const { handled, assistantMessages, l10nMessages } = tryWatchCommand(
        "https://example.com/product"
      );

      Assert.ok(
        !handled,
        "The /watch command is not handled in an unsupported region"
      );
      Assert.ok(
        listMonitors.notCalled,
        "No watch card is seeded in an unsupported region"
      );
      Assert.deepEqual(
        [...assistantMessages, ...l10nMessages],
        [],
        "No chat message is added in an unsupported region"
      );
    });
  });

  // A home region listed alongside others is still supported.
  describe("with the home region listed second", () => {
    useHomeRegion("CA");
    let prefsPushed = false;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [
          [PREF_AGENT_ENABLED, true],
          [
            SUPPORTED_REGIONS_PREF,
            JSON.stringify([
              ["US", ["en-*"]],
              ["CA", ["en-*"]],
            ]),
          ],
        ],
      });
      prefsPushed = true;
      await MonitorAgent._resetForTesting();
    });

    afterEach(async () => {
      await MonitorAgent._resetForTesting();
      if (prefsPushed) {
        await SpecialPowers.popPrefEnv();
        prefsPushed = false;
      }
    });

    it("should seed the card", async () => {
      const { conversation, seeded } = makeConversationStub();

      const handled = AgentUI.tryHandleCommand({
        value: `${WATCH_COMMAND} the price drops`,
        contextPageUrl: "https://example.com/product",
        conversation,
      });
      Assert.ok(handled, "The /watch command is handled for a CA home region");
      const { properties } = await seeded;

      Assert.equal(
        properties.agent.condition,
        "the price drops",
        "The watch card is seeded for a CA home region"
      );
    });
  });

  // The agent pref gates the command independently of the region.
  describe("with the agent disabled", () => {
    let prefsPushed = false;
    let listMonitors;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [
          [PREF_AGENT_ENABLED, false],
          [SUPPORTED_REGIONS_PREF, TEST_MARKETS],
        ],
      });
      prefsPushed = true;
      await MonitorAgent._resetForTesting();
      listMonitors = sandbox.spy(MonitorAgent, "listMonitors");
    });

    afterEach(async () => {
      listMonitors = null;
      await MonitorAgent._resetForTesting();
      if (prefsPushed) {
        await SpecialPowers.popPrefEnv();
        prefsPushed = false;
      }
    });

    const sandbox = useSandbox();

    it("should be ignored", async () => {
      const { handled } = tryWatchCommand("https://example.com/product");

      Assert.ok(
        !handled,
        "The /watch command is not handled when the agent is disabled"
      );
      Assert.ok(
        listMonitors.notCalled,
        "No watch card is seeded when the agent is disabled"
      );
    });
  });

  describe("with a localized keyword", () => {
    it("should run the command", async () => {
      const { handled, condition } = await typeLocalizedWatchCommand(
        "fr",
        "surveiller, guetter",
        "/Surveiller le prix baisse"
      );

      Assert.ok(handled, "The localized keyword runs the watch command");
      Assert.equal(
        condition,
        "le prix baisse",
        "The watch card is seeded with the text typed after the keyword"
      );
    });

    it("should run the command for a secondary keyword", async () => {
      const { handled } = await typeLocalizedWatchCommand(
        "fr",
        "surveiller, guetter",
        "/guetter le prix"
      );

      Assert.ok(handled, "Every localized keyword runs the watch command");
    });

    it("should run the command for a keyword in a non-Latin script", async () => {
      const { handled, condition } = await typeLocalizedWatchCommand(
        "ru",
        "наблюдать",
        "/наблюдать цена"
      );

      Assert.ok(handled, "A keyword in a non-Latin script runs the command");
      Assert.equal(condition, "цена", "The text after the keyword is kept");
    });

    it("should split keywords on an ideographic comma", async () => {
      const { handled } = await typeLocalizedWatchCommand(
        "ja",
        "見守る、ウォッチ",
        "/ウォッチ 価格"
      );

      Assert.ok(
        handled,
        "Keywords separated by an ideographic comma are split"
      );
    });

    it("should still run the English keyword", async () => {
      const { handled, condition } = await typeLocalizedWatchCommand(
        "de",
        "beobachten",
        `${WATCH_COMMAND} the price drops`
      );

      Assert.ok(handled, "The English keyword still works in other locales");
      Assert.equal(condition, "the price drops", "The condition is seeded");
    });

    it("should ignore a keyword with spaces", async () => {
      const { handled } = await typeLocalizedWatchCommand(
        "it",
        "due parole",
        "/due parole"
      );

      Assert.ok(!handled, "A keyword with spaces is not registered");
    });
  });
});

describe("the /research command", () => {
  const PREF_RESEARCH_ENABLED = "browser.smartwindow.research.enabled";
  const PRODUCT_PAGE = "https://example.com/product";
  const { ResearchAgent, ResearchLimitError } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs"
  );
  const { ChatStore } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
  );
  const { ResearchNotifications } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/ResearchNotifications.sys.mjs"
  );
  let startReport;
  let updateConversation;
  let trackNotifications;

  /**
   * Stands in for the conversation the research command adds its reply and
   * card to.
   *
   * @returns {{conversation: object, replies: Array<object>, cards: Array<object>}}
   */
  function makeResearchConversation() {
    const replies = [];
    const cards = [];
    const conversation = {
      addUserMessage: () => ({}),
      emit: () => {},
      addAssistantWithL10nMessage: (l10nId, l10nArgs, link) => {
        const reply = { content: { body: "", l10nId, l10nArgs, link } };
        replies.push(reply);
        return reply;
      },
      addUIToolToCurrentMessage: (toolCallId, data) =>
        cards.push({ toolCallId, ...data }),
    };
    return { conversation, replies, cards };
  }

  /**
   * Submits /research input to AgentUI with the research pref set, and waits
   * for its reply when it is handled.
   *
   * @param {object} [options]
   * @param {boolean} [options.researchEnabled=true] - Value of the research pref
   * @param {string} [options.value] - Smartbar input
   * @param {?URL} [options.contextPageUrl] - The current tab, as the smartbar
   *   gives it
   * @param {object} [options.window] - Stand-in for the browser window
   * @returns {Promise<object>} Whether the command was handled, the
   *   conversation, and the replies and cards added to it
   */
  async function submitResearchCommand({
    researchEnabled = true,
    value = "/research camping gear",
    contextPageUrl = new URL(PRODUCT_PAGE),
    window,
  } = {}) {
    await SpecialPowers.pushPrefEnv({
      set: [
        [PREF_AGENT_ENABLED, true],
        [PREF_RESEARCH_ENABLED, researchEnabled],
      ],
    });
    try {
      const { conversation, replies, cards } = makeResearchConversation();
      const handled = AgentUI.tryHandleCommand({
        value,
        contextPageUrl,
        conversation,
        window,
      });
      if (handled) {
        await TestUtils.waitForCondition(
          () => updateConversation.called,
          "Waiting for the research reply to be saved"
        );
      }
      return { handled, conversation, replies, cards };
    } finally {
      await SpecialPowers.popPrefEnv();
    }
  }

  /**
   * A browser window stand-in whose selected tab shows `url`
   *
   * @param {string} url
   * @param {string} label - Title of the selected tab
   * @returns {object}
   */
  function windowShowing(url, label) {
    return {
      gBrowser: {
        selectedTab: { label, linkedBrowser: { currentURI: { spec: url } } },
      },
    };
  }

  beforeEach(() => {
    startReport = sinon
      .stub(ResearchAgent, "startReport")
      .resolves({ reportId: "report-1", id: "report-1" });
    updateConversation = sinon.stub(ChatStore, "updateConversation").resolves();
    trackNotifications = sinon.stub(ResearchNotifications, "track");
  });

  afterEach(() => {
    startReport.restore();
    updateConversation.restore();
    trackNotifications.restore();
  });

  it("should start a report on the typed topic with the current tab", async () => {
    const window = windowShowing(PRODUCT_PAGE, "Camping stove");
    const { handled, conversation } = await submitResearchCommand({ window });

    Assert.ok(handled, "The /research command is handled");
    Assert.ok(startReport.calledOnce, "startReport is called once");
    Assert.ok(
      trackNotifications.calledOnceWith(window, "report-1"),
      "The window shows a bar for the report"
    );
    const {
      topic,
      tabs,
      conversation: startedFrom,
    } = startReport.firstCall.args[0];
    Assert.equal(
      topic,
      "camping gear",
      "startReport receives the topic typed after /research"
    );
    Assert.deepEqual(
      tabs,
      [{ url: PRODUCT_PAGE, title: "Camping stove" }],
      "startReport receives the current tab with its title"
    );
    Assert.equal(
      startedFrom,
      conversation,
      "startReport receives the conversation"
    );
  });

  it("should show the research card in its started step", async () => {
    const { replies, cards } = await submitResearchCommand();

    Assert.deepEqual(
      replies.map(reply => reply.content.l10nId),
      ["smartwindow-research-chat-started"],
      "The chat confirms the report started"
    );
    Assert.ok(
      replies[0].content.body.startsWith("User started a research report"),
      "The model is told the report started"
    );
    Assert.equal(cards.length, 1, "A research card is added");
    const [card] = cards;
    Assert.equal(card.uiType, "ai-research-card", "It's a research card");
    Assert.equal(
      card.toolCallId,
      "research-report-1",
      "The card is named after the report"
    );
    Assert.deepEqual(
      card.properties,
      {
        step: "started",
        reportId: "report-1",
        tabs: [{ url: PRODUCT_PAGE, title: "" }],
      },
      "The card shows the started step with the tab sent"
    );
    Assert.ok(updateConversation.called, "The conversation is saved");
  });

  it("should send no tab from a page that isn't a web page", async () => {
    const { cards } = await submitResearchCommand({
      contextPageUrl: new URL("about:preferences"),
    });

    Assert.deepEqual(
      startReport.firstCall.args[0].tabs,
      [],
      "startReport receives no tabs"
    );
    Assert.deepEqual(cards[0].properties.tabs, [], "The card lists no tabs");
  });

  // The smartbar gives no current tab in full page mode, or when the user
  // removed it from the smartbar.
  it("should send no tab when there is no current tab", async () => {
    const { cards } = await submitResearchCommand({ contextPageUrl: null });

    Assert.deepEqual(
      startReport.firstCall.args[0].tabs,
      [],
      "startReport receives no tabs"
    );
    Assert.deepEqual(cards[0].properties.tabs, [], "The card lists no tabs");
  });

  it("should ask for a topic when none is typed", async () => {
    const { handled, replies, cards } = await submitResearchCommand({
      value: "/research",
    });

    Assert.ok(handled, "The bare /research command is handled");
    Assert.ok(startReport.notCalled, "No report is started");
    Assert.deepEqual(
      replies.map(reply => reply.content.l10nId),
      ["smartwindow-research-chat-no-topic"],
      "The chat asks for a topic"
    );
    Assert.deepEqual(
      replies[0].content.l10nArgs,
      { command: "/research" },
      "The reply names the command"
    );
    Assert.equal(cards.length, 0, "No research card is added");
  });

  it("should explain when too many reports are running", async () => {
    startReport.rejects(new ResearchLimitError(15, 15));

    const { replies, cards } = await submitResearchCommand();

    Assert.deepEqual(
      replies.map(reply => reply.content.l10nId),
      ["smartwindow-research-chat-limit-reached"],
      "The chat says the limit is reached"
    );
    Assert.deepEqual(
      replies[0].content.l10nArgs,
      { count: 15 },
      "The reply gives the limit"
    );
    Assert.equal(
      replies[0].content.link.href,
      "about:smartwindowtasks",
      "The reply links to the Tasks page"
    );
    Assert.equal(cards.length, 0, "No research card is added");
  });

  it("should say when the report couldn't start", async () => {
    startReport.rejects(new Error("Network down"));

    const { replies, cards } = await submitResearchCommand();

    Assert.deepEqual(
      replies.map(reply => reply.content.l10nId),
      ["smartwindow-research-chat-failed"],
      "The chat says the report couldn't start"
    );
    Assert.equal(cards.length, 0, "No research card is added");
  });

  it("should be ignored when research is disabled", async () => {
    const { handled } = await submitResearchCommand({
      researchEnabled: false,
    });

    Assert.ok(!handled, "The /research command is not handled");
    Assert.ok(startReport.notCalled, "startReport is not called");
  });
});

/**
 * Stands in for the conversation AgentUI handles commands and updates for.
 *
 * @returns {object} The conversation, a promise of the data the watch card is
 *   seeded with, and the assistant and Fluent messages it was given
 */
function makeConversationStub() {
  let resolveSeeded;
  const seeded = new Promise(resolve => {
    resolveSeeded = resolve;
  });
  const assistantMessages = [];
  const l10nMessages = [];
  const conversation = {
    addUserMessage: () => ({}),
    emit: () => {},
    addAssistantMessage: (_type, body) => assistantMessages.push(body),
    addAssistantWithL10nMessage: l10nId => {
      l10nMessages.push(l10nId);
      return { content: { body: "", l10nId } };
    },
    addUIToolToCurrentMessage: (_id, data) => resolveSeeded(data),
    resolvePendingToolConfirmation: () => false,
  };
  return { conversation, seeded, assistantMessages, l10nMessages };
}

/**
 * Hands `/watch the price drops` to AgentUI. The handler refuses a page that
 * can't be watched before its first await, so those messages are known on
 * return, but a card is seeded only after it awaits the stored monitors.
 *
 * @param {string} contextPageUrl - The page the command is run on
 * @returns {object} Whether the command was handled, and the assistant and
 *   Fluent messages added before the handler's first await
 */
function tryWatchCommand(contextPageUrl) {
  const { conversation, assistantMessages, l10nMessages } =
    makeConversationStub();

  const handled = AgentUI.tryHandleCommand({
    value: `${WATCH_COMMAND} the price drops`,
    contextPageUrl,
    conversation,
  });

  return { handled, assistantMessages, l10nMessages };
}

/**
 * Types a command into AgentUI under a mock locale with localized watch
 * keywords and resolves with the seeded watch condition.
 *
 * @param {string} locale - Mock app locale
 * @param {string} keywords - Value of smartbar-command-watch-keywords
 * @param {string} value - Typed smartbar input
 * @returns {Promise<{handled: boolean, condition: ?string}>}
 */
async function typeLocalizedWatchCommand(locale, keywords, value) {
  await SpecialPowers.pushPrefEnv({
    set: [
      [PREF_AGENT_ENABLED, true],
      [SUPPORTED_REGIONS_PREF, JSON.stringify([["US", ["en-*", locale]]])],
    ],
  });
  await MonitorAgent._resetForTesting();
  const restoreLocale = await setLocalizedWatchKeywords(locale, keywords);

  try {
    const { conversation, seeded } = makeConversationStub();
    const handled = AgentUI.tryHandleCommand({
      value,
      contextPageUrl: "https://example.com/product",
      conversation,
    });
    if (!handled) {
      return { handled, condition: null };
    }
    const { properties } = await seeded;
    return { handled, condition: properties.agent.condition };
  } finally {
    restoreLocale();
    await MonitorAgent._resetForTesting();
    await SpecialPowers.popPrefEnv();
  }
}

/**
 * Waits for the chat to hold text meant for the model, so a follow-up isn't
 * sent before the card action has been recorded.
 *
 * @param {object} chat - Result of useWatchableChat
 * @param {string} text - Text expected in an assistant message body
 */
async function waitForModelText(chat, text) {
  await waitForWatchChatMessage(
    chat,
    m => typeof m.content?.body === "string" && m.content.body.includes(text)
  );
}

/**
 * Sends a follow-up message and returns the assistant turns of the history
 * the model received with it.
 *
 * @param {object} chat - Result of useWatchableChat
 * @returns {Promise<string>}
 */
async function sendFollowUp(chat) {
  const { sidebarBrowser, engine } = chat;
  await typeInSmartbar(sidebarBrowser, "What did I just do?");
  await submitSmartbar(sidebarBrowser);
  const { request, respond } = await engine.captureRequest({
    purpose: "chat",
  });
  respond("Mock reply.");
  return request.args
    .filter(m => m.role === "assistant")
    .map(m => m.content)
    .join("\n");
}
