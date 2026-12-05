/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  new URL("../head.js", getRootDirectory(gTestPath)).href,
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

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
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
  if (monitorCount !== undefined) {
    await TestUtils.waitForCondition(
      () => contents.monitors.length === monitorCount,
      `Waiting for the panel to list ${monitorCount} monitors`
    );
  }
  await contents.updateComplete;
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
  await TestUtils.waitForCondition(
    () => !win.document.getElementById(PANEL_ID),
    "Waiting for the monitor panel to be removed"
  );
}

const PREF_AGENT_ENABLED = "browser.smartwindow.agent.enabled";
const WATCH_COMMAND = `/${AGENT_COMMANDS.WATCH}`;

// Trailing slash needed, see promiseNavigateAndLoad in ../head.js
const WATCHABLE_PAGE = "https://example.com/";

/**
 * Opens a Smart Window with its sidebar on a page that can be watched, with
 * the model replaced by a mock engine.
 *
 * @returns {Promise<object>} The sidebar and chat browsers, the mock engine
 *   manager, and a cleanup function
 */
async function openWatchableChat() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF_AGENT_ENABLED, true]] });
  let restoreSignIn = null;
  let mockEngineManager = null;
  let win = null;
  const cleanup = async () => {
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    await mockEngineManager?.cleanupMocks();
    restoreSignIn?.();
    await MonitorAgent._resetForTesting();
    await SpecialPowers.popPrefEnv();
  };

  try {
    await MonitorAgent._resetForTesting();
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    let sidebarBrowser;
    ({ win, sidebarBrowser } = await openAIWindowWithSidebar(WATCHABLE_PAGE));
    const aichatBrowser = await getAichatBrowser(sidebarBrowser);
    return { sidebarBrowser, aichatBrowser, mockEngineManager, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

/**
 * Runs `/watch <condition>` from the sidebar and waits for the create card.
 *
 * @param {object} chat - Result of openWatchableChat
 * @param {string} condition - Text typed after the command
 */
async function runWatchCommand(chat, condition) {
  const { sidebarBrowser, aichatBrowser } = chat;
  await typeInSmartbar(sidebarBrowser, `${WATCH_COMMAND} ${condition}`);
  await submitSmartbar(sidebarBrowser);
  await SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForCondition(
      () =>
        chatContent.shadowRoot.querySelector(
          'agent-monitor-item[mode="create"]'
        ),
      "Waiting for the watch task card"
    );
  });
}

/**
 * Optionally picks a schedule on the create card, names the task and clicks
 * Create.
 *
 * @param {object} chat - Result of openWatchableChat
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
      .querySelector('moz-button[data-l10n-id="ai-tasks-alert-create-button"]')
      .click();
    await ContentTaskUtils.waitForCondition(
      () => card.getAttribute("mode") === "display",
      "Waiting for the card to show the created task"
    );
  });
}

/**
 * Reads the task confirmation that replaced the setup message in chat.
 *
 * @param {object} chat - Result of openWatchableChat
 * @returns {Promise<{l10nId: string, l10nArgs: object, text: string}>} The
 *   saved Fluent id and args, and the text the chat shows
 */
async function readConfirmation(chat) {
  const message = await TestUtils.waitForCondition(
    () =>
      chat.sidebarBrowser.contentDocument
        .querySelector("ai-window")
        ?.conversation?.messages.find(m =>
          m.content?.l10nId?.startsWith("smartwindow-agent-monitor-watching")
        ),
    "Waiting for the task confirmation"
  );
  const { l10nId, l10nArgs } = message.content;
  const text = await SpecialPowers.spawn(
    chat.aichatBrowser,
    [l10nId],
    async id => {
      const chatContent = content.document.querySelector("ai-chat-content");
      let shown = "";
      await ContentTaskUtils.waitForCondition(() => {
        const el = Array.from(
          chatContent.shadowRoot.querySelectorAll("ai-chat-message")
        ).find(m => m.wrappedJSObject.messageL10n?.id === id);
        shown = el?.wrappedJSObject.localizedText ?? "";
        return shown;
      }, "Waiting for the confirmation to render");
      return shown;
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
    new Intl.DateTimeFormat(Services.locale.appLocalesAsBCP47, options).format(
      when
    );
  return {
    time: format({ hour: "numeric", minute: "2-digit" }),
    weekday: format({ weekday: "long" }),
  };
}
