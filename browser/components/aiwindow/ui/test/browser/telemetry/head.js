/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  new URL("../head.js", getRootDirectory(gTestPath)).href,
  this
);

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { MemoryStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs"
);

/**
 * Clears FOG, then opens the Smart Window that the file's tests share. A reset
 * per file keeps each test-verify run's events below the 500 at which Glean
 * submits the "events" ping and drops them, so tests need not reset FOG.
 *
 * @returns {Promise<ChromeWindow>}
 */
function openTelemetryWindow() {
  Services.fog.testResetFOG();
  return openSharedAIWindow();
}

/**
 * Opens a fresh Smart Window full page in the shared window.
 *
 * @param {ChromeWindow} win
 * @returns {Promise<{browser: MozBrowser, aiWindow: Element, chatId: string}>}
 */
async function openTelemetryPage(win) {
  const aiWindow = await openOnlyAIWindowTab(win);
  return {
    browser: win.gBrowser.selectedBrowser,
    aiWindow,
    chatId: aiWindow.conversationId.toString(),
  };
}

/**
 * Events FOG holds for one page. Pages from the file's earlier tests can still
 * be recording.
 *
 * @param {object} metric - A Glean event metric, such as
 *   Glean.smartWindow.chatSubmit.
 * @param {string} chatId - The page's conversation id.
 * @returns {object[]}
 */
function chatEvents(metric, chatId) {
  return (metric.testGetValue() ?? []).filter(
    event => event.extra.chat_id === chatId
  );
}

/**
 * @param {object} metric - A Glean event metric.
 * @param {string} chatId - The page's conversation id.
 * @returns {Promise<object[]>} The page's events, once it has any.
 */
function waitForChatEvents(metric, chatId) {
  return TestUtils.waitForCondition(() => {
    const events = chatEvents(metric, chatId);
    return events.length && events;
  }, "Wait for the page's telemetry events");
}

/**
 * Submits `value` through the page's smartbar.
 *
 * @param {MozBrowser} browser
 * @param {string} value
 * @param {string} action - The smartbar action, such as "chat".
 */
async function dispatchSmartbarCommit(browser, value, action) {
  await SpecialPowers.spawn(browser, [value, action], async (val, act) => {
    const aiWindow = await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector("ai-window"),
      "Wait for ai-window element"
    );
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindow.shadowRoot.querySelector("#ai-window-smartbar"),
      "Wait for Smartbar to be rendered"
    );

    smartbar.ownerDocument.dispatchEvent(
      new content.CustomEvent("smartbar-commit", {
        detail: { value: val, action: act },
        bubbles: true,
        composed: true,
      })
    );
  });
}

/**
 * Hard-deletes every memory, so a test starts from an empty store.
 */
async function clearMemories() {
  const memories = await MemoryStore.getMemories({ includeSoftDeleted: true });
  for (const memory of memories) {
    await MemoryStore.hardDeleteMemory(memory.id, "other");
  }
}

/**
 * @param {string} id
 * @param {string} summary
 * @returns {object} A memory to pass to MemoryStore.addMemory.
 */
function makeMemory(id, summary) {
  return {
    id,
    memory_summary: summary,
    category: "preference",
    intent: "profile",
    reasoning: "Test memory",
    score: 0.5,
    updated_at: Date.now(),
    is_deleted: false,
  };
}
