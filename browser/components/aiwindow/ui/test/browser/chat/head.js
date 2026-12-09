/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

/**
 * @type {import("../../AIWindowTestUtils.sys.mjs")}
 */
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

/**
 * Action log that the parent attaches to a get_open_tabs tool message.
 */
const OPEN_TABS_ACTION_LOG = {
  uiType: "action-log",
  label: { l10nId: "action-log-got-open-tabs" },
  pendingLabel: { l10nId: "action-log-getting-open-tabs" },
  row: {
    labelL10nId: "action-log-got-open-tabs",
    labelL10nArgs: null,
    items: [],
  },
};

/**
 * Opens about:aichatcontent in a new tab of the test window, outside a Smart
 * Window, and waits for its ai-chat-content element to be defined.
 *
 * @returns {Promise<MozTabbrowserTab>}
 */
async function openChatContentTab() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:aichatcontent"
  );
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    await content.customElements.whenDefined("ai-chat-content");
  });
  return tab;
}

/**
 * Dispatches events to a page's ai-chat-content in order, as
 * AIChatContentChild does, then waits for it to render them.
 *
 * @param {MozBrowser} browser - Browser showing about:aichatcontent
 * @param {Array<[string, object]>} events - Each event's name after the
 *   `aiChatContentActor:` prefix, such as "message", and its detail
 */
async function dispatchToChatContent(browser, events) {
  await SpecialPowers.spawn(browser, [events], async list => {
    const chatContent = content.document.querySelector("ai-chat-content");
    for (const [name, detail] of list) {
      chatContent.dispatchEvent(
        new content.CustomEvent(`aiChatContentActor:${name}`, {
          detail: Cu.cloneInto(detail, content),
          bubbles: true,
        })
      );
    }
    await chatContent.wrappedJSObject.updateComplete;
  });
}

/**
 * Sends a prompt through the Smartbar, answers it with a mocked reply and
 * waits for the reply's bubble to render with its footer.
 *
 * @param {MozBrowser} browser - The browser whose ai-window has the Smartbar
 * @param {MockEngineManager} mockEngineManager
 * @param {string} prompt
 * @param {string} reply
 */
async function sendChatTurn(browser, mockEngineManager, prompt, reply) {
  const aichatBrowser = await getAichatBrowser(browser);
  const repliesBefore = await SpecialPowers.spawn(aichatBrowser, [], () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    return (
      chatContent?.shadowRoot?.querySelectorAll(".chat-bubble-assistant")
        .length ?? 0
    );
  });

  await typeInSmartbar(browser, prompt);
  await submitSmartbar(browser);
  await mockEngineManager.respondTo({ purpose: "chat", response: reply });

  await SpecialPowers.spawn(
    aichatBrowser,
    [repliesBefore + 1],
    async expected => {
      await content.customElements.whenDefined("ai-chat-content");
      const chatContent = content.document.querySelector("ai-chat-content");
      await ContentTaskUtils.waitForMutationCondition(
        chatContent.shadowRoot,
        { childList: true, subtree: true },
        () => {
          const bubbles = chatContent.shadowRoot.querySelectorAll(
            ".chat-bubble-assistant"
          );
          return (
            bubbles.length >= expected &&
            bubbles[bubbles.length - 1].querySelector(
              "assistant-message-footer"
            )
          );
        }
      );
      // Drain the rAF chain inside #scrollUserMessageIntoView so a pending
      // scrollIntoView for the last user message fires before the test reads
      // or sets the scroll position.
      await new Promise(r =>
        content.requestAnimationFrame(() => content.requestAnimationFrame(r))
      );
    }
  );
}
