/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AgentUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AgentUI.sys.mjs"
);

const SUPPORTED_REGIONS_PREF = "browser.smartwindow.agent.supportedRegions";

// Pin the home region to a supported one so the region gate doesn't depend on
// where the test runs. The region-gate tests below override the pref.
add_setup(async function () {
  const originalRegion = Region.home;
  Region._setHomeRegion(TEST_REGION, false);
  await SpecialPowers.pushPrefEnv({
    set: [[SUPPORTED_REGIONS_PREF, TEST_MARKETS]],
  });
  registerCleanupFunction(() => {
    Region._setHomeRegion(originalRegion, false);
  });
});

describe("the /watch command", () => {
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

    it("should prefill the condition with the text typed after the command", async () => {
      const { conversation, seeded, assistantMessages } =
        makeConversationStub();
      // The setup message reaches chat as resolved text, so compare it with
      // what its Fluent ID resolves to
      const setupText = new Localization(
        ["preview/aiWindow.ftl"],
        true
      ).formatValueSync("smartwindow-agent-monitor-setup");

      const handled = AgentUI.tryHandleCommand({
        command: AGENT_COMMANDS.WATCH,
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
      let sandbox;
      let listMonitors;

      beforeEach(() => {
        sandbox = sinon.createSandbox();
        listMonitors = sandbox.spy(MonitorAgent, "listMonitors");
      });

      afterEach(() => {
        sandbox?.restore();
        sandbox = null;
        listMonitors = null;
      });

      it("should refuse an internal about: page with a message", async () => {
        const contextPageUrl = "about:firefoxview#history";

        const { handled, l10nMessages } = tryWatchCommand(
          AGENT_COMMANDS.WATCH,
          contextPageUrl
        );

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
          ["smartwindow-agent-monitor-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });

      it("should refuse a chrome: page with a message", async () => {
        const contextPageUrl = "chrome://browser/content/browser.xhtml";

        const { handled, l10nMessages } = tryWatchCommand(
          AGENT_COMMANDS.WATCH,
          contextPageUrl
        );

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
          ["smartwindow-agent-monitor-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });

      it("should refuse an empty page URL with a message", async () => {
        const contextPageUrl = "";

        const { handled, l10nMessages } = tryWatchCommand(
          AGENT_COMMANDS.WATCH,
          contextPageUrl
        );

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
          ["smartwindow-agent-monitor-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });

      it("should refuse an invalid URL with a message", async () => {
        const contextPageUrl = "not a url";

        const { handled, l10nMessages } = tryWatchCommand(
          AGENT_COMMANDS.WATCH,
          contextPageUrl
        );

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
          ["smartwindow-agent-monitor-page-not-watchable"],
          `The page-not-watchable message is shown for "${contextPageUrl}"`
        );
      });
    });

    it("should seed a card without a url in full page mode", async () => {
      const { conversation, seeded, l10nMessages } = makeConversationStub();

      const handled = AgentUI.tryHandleCommand({
        command: AGENT_COMMANDS.WATCH,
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
      const createMonitor = sinon.spy(MonitorAgent, "createMonitor");

      try {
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
        Assert.equal(
          message.content.l10nId,
          undefined,
          "No confirmation is set"
        );
      } finally {
        createMonitor.restore();
      }
    });

    it("should give a card created while checks are refused the check limit", async () => {
      const checkLimit = { until: Date.now() + 60000, reason: "throttle" };
      const originalCheckLimit = MonitorAgent.checkLimit;
      MonitorAgent.checkLimit = () => checkLimit;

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

      try {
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
      } finally {
        MonitorAgent.checkLimit = originalCheckLimit;
      }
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
        "smartwindow-agent-monitor-canceled",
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
      const l10n = new Localization(["preview/aiWindow.ftl"], true);
      Assert.ok(
        l10n.formatValueSync("smartwindow-agent-monitor-canceled"),
        "The cancellation message has a localized string"
      );
    });
  });

  describe("in a sidebar chat", () => {
    let chat;

    beforeEach(async () => {
      chat = await openWatchableChat();
      await runWatchCommand(chat, "new posts");
    });

    afterEach(async () => {
      await chat?.cleanup();
      chat = null;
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
        const pauseButton = await ContentTaskUtils.waitForCondition(
          () => card.shadowRoot?.querySelector("#pause-button"),
          "Waiting for the pause button"
        );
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

  // The region gate has to stop the command before it reaches a handler, both
  // for an explicit palette pick and for a `/watch` the user typed by hand.
  describe("in an unsupported region", () => {
    let prefsPushed = false;
    let sandbox;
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
      sandbox = sinon.createSandbox();
      listMonitors = sandbox.spy(MonitorAgent, "listMonitors");
    });

    afterEach(async () => {
      sandbox?.restore();
      sandbox = null;
      listMonitors = null;
      await MonitorAgent._resetForTesting();
      if (prefsPushed) {
        await SpecialPowers.popPrefEnv();
        prefsPushed = false;
      }
    });

    it("should ignore a /watch picked from the palette", async () => {
      const { handled, assistantMessages, l10nMessages } = tryWatchCommand(
        AGENT_COMMANDS.WATCH,
        "https://example.com/product"
      );

      Assert.ok(
        !handled,
        "The /watch command is not handled in an unsupported region for a palette pick"
      );
      Assert.ok(
        listMonitors.notCalled,
        "No watch card is seeded in an unsupported region for a palette pick"
      );
      Assert.deepEqual(
        [...assistantMessages, ...l10nMessages],
        [],
        "No chat message is added in an unsupported region for a palette pick"
      );
    });

    it("should ignore a /watch typed by hand", async () => {
      const { handled, assistantMessages, l10nMessages } = tryWatchCommand(
        undefined,
        "https://example.com/product"
      );

      Assert.ok(
        !handled,
        "The /watch command is not handled in an unsupported region for typed input"
      );
      Assert.ok(
        listMonitors.notCalled,
        "No watch card is seeded in an unsupported region for typed input"
      );
      Assert.deepEqual(
        [...assistantMessages, ...l10nMessages],
        [],
        "No chat message is added in an unsupported region for typed input"
      );
    });
  });

  // A home region listed alongside others is still supported.
  describe("with the home region listed second", () => {
    let prefsPushed = false;
    let originalRegion;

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
      originalRegion = Region.home;
      Region._setHomeRegion("CA", false);
    });

    afterEach(async () => {
      if (originalRegion !== undefined) {
        Region._setHomeRegion(originalRegion, false);
        originalRegion = undefined;
      }
      await MonitorAgent._resetForTesting();
      if (prefsPushed) {
        await SpecialPowers.popPrefEnv();
        prefsPushed = false;
      }
    });

    it("should seed the card", async () => {
      const { conversation, seeded } = makeConversationStub();

      const handled = AgentUI.tryHandleCommand({
        command: AGENT_COMMANDS.WATCH,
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
    let sandbox;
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
      sandbox = sinon.createSandbox();
      listMonitors = sandbox.spy(MonitorAgent, "listMonitors");
    });

    afterEach(async () => {
      sandbox?.restore();
      sandbox = null;
      listMonitors = null;
      await MonitorAgent._resetForTesting();
      if (prefsPushed) {
        await SpecialPowers.popPrefEnv();
        prefsPushed = false;
      }
    });

    it("should be ignored", async () => {
      const { handled } = tryWatchCommand(
        AGENT_COMMANDS.WATCH,
        "https://example.com/product"
      );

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
 * @param {string} [command] - The palette pick, or undefined for typed input
 * @param {string} contextPageUrl - The page the command is run on
 * @returns {object} Whether the command was handled, and the assistant and
 *   Fluent messages added before the handler's first await
 */
function tryWatchCommand(command, contextPageUrl) {
  const { conversation, assistantMessages, l10nMessages } =
    makeConversationStub();

  const handled = AgentUI.tryHandleCommand({
    command,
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
  const restoreLocale = await useLocalizedWatchKeywords(locale, keywords);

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
 * @param {object} chat - Result of openWatchableChat
 * @param {string} text - Text expected in an assistant message body
 */
async function waitForModelText(chat, text) {
  await TestUtils.waitForCondition(
    () =>
      chat.sidebarBrowser.contentDocument
        .querySelector("ai-window")
        ?.conversation?.messages.some(m => m.content?.body?.includes?.(text)),
    `Waiting for the chat to record "${text}" for the model`
  );
}

/**
 * Sends a follow-up message and returns the assistant turns of the history
 * the model received with it.
 *
 * @param {object} chat - Result of openWatchableChat
 * @returns {Promise<string>}
 */
async function sendFollowUp(chat) {
  const { sidebarBrowser, mockEngineManager } = chat;
  await typeInSmartbar(sidebarBrowser, "What did I just do?");
  await submitSmartbar(sidebarBrowser);
  const { request, respond } = await mockEngineManager.captureRequest({
    purpose: "chat",
  });
  respond("Mock reply.");
  return request.args
    .filter(m => m.role === "assistant")
    .map(m => m.content)
    .join("\n");
}
