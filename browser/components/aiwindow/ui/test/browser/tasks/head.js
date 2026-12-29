/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const WIDGET_ID = "smartwindow-monitor-button";
const PANEL_ID = "smartwindow-monitor-panel";
const TEST_REGION = "US";
const TEST_MARKETS = JSON.stringify([[TEST_REGION, ["en-*"]]]);

const { MONITOR_CONDITION_MET_TOPIC, MONITOR_RUN_FAILED_TOPIC } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs"
  );

const { MonitorAgent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/MonitorAgent.sys.mjs"
);

const { AGENT_COMMANDS } = ChromeUtils.importESModule(
  "chrome://browser/content/aiwindow/modules/AgentCommands.mjs"
);

/**
 * Turns the monitor button on for the rest of the file, with the home region
 * pinned to a supported market.
 */
async function setupMonitorButton() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.agent.enabled", true],
      ["browser.smartwindow.agent.toolbar.enabled", true],
      ["browser.smartwindow.agent.supportedRegions", TEST_MARKETS],
    ],
  });

  // Pin the home region, otherwise the region gate decides whether the button
  // exists at all and every test here becomes a coin toss.
  const originalRegion = Region.home;
  Region._setHomeRegion(TEST_REGION, false);
  AIWindowToolbarButtons.updateMonitorRegistration();

  registerCleanupFunction(() => {
    Region._setHomeRegion(originalRegion, false);
    AIWindowToolbarButtons.updateMonitorRegistration();
  });
}

function getMonitorButton(win) {
  return win.document.getElementById(WIDGET_ID);
}

function notifyMatch(monitorId) {
  Services.obs.notifyObservers(null, MONITOR_CONDITION_MET_TOPIC, monitorId);
}

function notifyRunFailed(monitorId) {
  Services.obs.notifyObservers(null, MONITOR_RUN_FAILED_TOPIC, monitorId);
}

/**
 * Clicks the monitor button and waits for the panel it opens.
 *
 * @param {ChromeWindow} win
 * @param {number} [monitorCount] - Also wait until the panel lists this many
 *   monitors.
 * @returns {Promise<{panel: XULPopupElement, contents: HTMLElement}>} The
 *   panel and its agent-monitor-panel element.
 */
async function openMonitorPanel(win, monitorCount) {
  const shown = BrowserTestUtils.waitForEvent(
    win.document.getElementById("mainPopupSet"),
    "popupshown"
  );
  EventUtils.synthesizeMouseAtCenter(getMonitorButton(win), {}, win);
  const panel = (await shown).target;
  const contents = panel.querySelector("agent-monitor-panel");
  await contents.updateComplete;
  if (monitorCount !== undefined) {
    await waitForChange(
      contents.shadowRoot,
      () => contents.monitors.length === monitorCount,
      `The panel lists ${monitorCount} monitors`
    );
  }
  return { panel, contents };
}

/**
 * Hides the monitor panel if it is showing and waits for it to leave the DOM.
 *
 * @param {ChromeWindow} win
 */
async function closeMonitorPanel(win) {
  const panel = win.document.getElementById(PANEL_ID);
  if (!panel) {
    return;
  }
  panel.hidePopup();
  await waitForChange(
    win.document.getElementById("mainPopupSet"),
    () => !win.document.getElementById(PANEL_ID),
    "Waiting for the monitor panel to be removed"
  );
}

const PREF_AGENT_ENABLED = "browser.smartwindow.agent.enabled";
const WATCH_COMMAND = `/${AGENT_COMMANDS.WATCH}`;

// Trailing slash needed, see promiseNavigateAndLoad in ../head.js
const WATCHABLE_PAGE = "https://example.com/";

/**
 * Gives each test in the enclosing `describe` a Smart Window with its sidebar
 * on a page that can be watched, with the model replaced by a mock engine.
 *
 * @returns {AIWindowTestPage & {sidebarBrowser: ?MozBrowser,
 *   aichatBrowser: ?MozBrowser}} The running test's window and its chat.
 */
function useWatchableChat() {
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

  const page = useAIWindowPerTest({ engine: true });
  page.sidebarBrowser = null;
  page.aichatBrowser = null;

  beforeEach(async () => {
    ({ sidebarBrowser: page.sidebarBrowser } =
      await page.openSidebar(WATCHABLE_PAGE));
    page.aichatBrowser = await getAichatBrowser(page.sidebarBrowser);
  });

  afterEach(() => {
    page.sidebarBrowser = null;
    page.aichatBrowser = null;
  });

  return page;
}

/**
 * Runs `/watch <condition>` from the sidebar and waits for the create card.
 *
 * @param {object} chat - Result of useWatchableChat
 * @param {string} condition - Text typed after the command
 */
async function runWatchCommand(chat, condition) {
  const { sidebarBrowser, aichatBrowser } = chat;
  await typeInSmartbar(sidebarBrowser, `${WATCH_COMMAND} ${condition}`);
  await submitSmartbar(sidebarBrowser);
  await SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, attributes: true, subtree: true },
      () =>
        chatContent.shadowRoot.querySelector(
          'agent-monitor-item[mode="create"]'
        )
    );
  });
}

/**
 * Optionally picks a schedule on the create card, names the task and clicks
 * Create.
 *
 * @param {object} chat - Result of useWatchableChat
 * @param {object} [schedule] - Schedule to pick, as the card's own values:
 *   '{ frequency: "daily"|"weekly", time: "HH:MM", weekday?: number }'
 */
async function createFromCard(chat, schedule = null) {
  await SpecialPowers.spawn(chat.aichatBrowser, [schedule], async pick => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const card = chatContent.shadowRoot.querySelector("agent-monitor-item");
    await card.updateComplete;
    if (pick) {
      // Frequency, then weekday for weekly schedules, then time.
      const selects = () =>
        Array.from(card.shadowRoot.querySelectorAll("moz-select.form-select"));
      const choose = async (select, value) => {
        // Through the Xray, 'value' would land on the wrapper, not the
        // moz-select's own property.
        select.wrappedJSObject.value = String(value);
        select.dispatchEvent(new content.Event("change", { bubbles: true }));
        await card.updateComplete;
      };
      await choose(selects()[0], pick.frequency);
      if (pick.weekday !== undefined) {
        await choose(selects()[1], pick.weekday);
      }
      await choose(selects().at(-1), pick.time);
    }
    card.shadowRoot.querySelector("moz-input-text").focus();
    EventUtils.sendString("Watches", content);
    card.shadowRoot
      .querySelector(
        'moz-button[data-l10n-id="smartwindow-tasks-form-create-button"]'
      )
      .click();
    await ContentTaskUtils.waitForMutationCondition(
      card,
      { attributes: true, attributeFilter: ["mode"] },
      () => card.getAttribute("mode") === "display"
    );
  });
}

/**
 * Waits for this chat to publish a matching message.
 *
 * @param {object} chat - Result of useWatchableChat.
 * @param {Function} matches - Tests the conversation message.
 * @returns {Promise<object>}
 */
async function waitForWatchChatMessage(chat, matches) {
  const { conversation } = AIWindowUI.findAiWindow(chat.sidebarBrowser);
  const current = conversation.messages.find(matches);
  if (current) {
    return current;
  }
  const updated = Promise.withResolvers();
  const event = "chat-conversation:message-update";
  const onMessage = (_event, message) => {
    if (matches(message)) {
      updated.resolve(message);
    }
  };
  conversation.on(event, onMessage);
  try {
    return await updated.promise;
  } finally {
    conversation.off(event, onMessage);
  }
}

/**
 * Reads the task confirmation that replaced the setup message in chat.
 *
 * @param {object} chat - Result of useWatchableChat
 * @returns {Promise<{l10nId: string, l10nArgs: object, text: string}>} The
 *   saved Fluent id and args, and the text the chat shows
 */
async function readConfirmation(chat) {
  const message = await waitForWatchChatMessage(chat, m =>
    m.content?.l10nId?.startsWith("smartwindow-tasks-chat-watching")
  );
  const { l10nId, l10nArgs } = message.content;
  const text = await SpecialPowers.spawn(
    chat.aichatBrowser,
    [message.id, l10nId],
    async (messageId, id) => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const selector = `ai-chat-message[data-message-id="${content.CSS.escape(messageId)}"]`;
      const findMessage = () => chatContent.shadowRoot.querySelector(selector);
      await ContentTaskUtils.waitForMutationCondition(
        chatContent.shadowRoot,
        { childList: true, attributes: true, subtree: true },
        findMessage
      );
      const element = findMessage();
      const rendered = element.wrappedJSObject;
      await rendered.updateComplete;
      await ContentTaskUtils.waitForMutationCondition(
        element.shadowRoot,
        {
          childList: true,
          characterData: true,
          attributes: true,
          subtree: true,
        },
        () => rendered.messageL10n?.id === id && rendered.localizedText
      );
      return rendered.localizedText;
    }
  );
  return { l10nId, l10nArgs: { ...l10nArgs }, text };
}

/**
 * Formats a schedule's check time the way the confirmation's DATETIME calls
 * do, on the next matching day.
 *
 * @param {number} hour
 * @param {number} minute
 * @param {number} [weekday] - 0 (Sunday) to 6, for weekly schedules
 * @returns {{time: string, weekday: string}}
 */
function formatScheduleTime(hour, minute, weekday) {
  const when = new Date();
  when.setHours(hour, minute, 0, 0);
  if (weekday !== undefined) {
    when.setDate(when.getDate() + ((weekday - when.getDay() + 7) % 7));
  }
  const format = options =>
    new Intl.DateTimeFormat(Services.locale.appLocales, options).format(when);
  return {
    time: format({ hour: "numeric", minute: "2-digit" }),
    weekday: format({ weekday: "long" }),
  };
}
