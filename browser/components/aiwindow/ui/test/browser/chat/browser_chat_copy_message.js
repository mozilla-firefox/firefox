/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Trailing slash needed, see promiseNavigateAndLoad in head.js
const WATCHABLE_PAGE = "https://example.com/";
const MODEL_REPLY = "Hello from mock.";

const l10n = new Localization(["preview/aiWindow.ftl"]);

/**
 * Waits for the last assistant message to show `text`, then clicks a button
 * in its footer.
 *
 * @param {MozBrowser} aichatBrowser - The chat content browser
 * @param {string} text - The text the message shows
 * @param {string} buttonSelector - The button, inside the footer's shadow root
 */
async function clickLastAssistantFooterButton(
  aichatBrowser,
  text,
  buttonSelector
) {
  await SpecialPowers.spawn(
    aichatBrowser,
    [text, buttonSelector],
    async (shownText, selector) => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const lastOf = query =>
        [...chatContent.shadowRoot.querySelectorAll(query)].at(-1);
      await ContentTaskUtils.waitForCondition(
        () =>
          lastOf('ai-chat-message[data-message-role="assistant"]')
            ?.shadowRoot?.querySelector(".message-assistant")
            ?.innerText.trim() === shownText,
        "Waiting for the assistant message to show its text"
      );
      const find = () => lastOf("assistant-message-footer");
      await ContentTaskUtils.waitForMutationCondition(
        chatContent.shadowRoot,
        { childList: true, subtree: true },
        find
      );
      const footer = find();
      await footer.updateComplete;
      footer.shadowRoot.querySelector(selector).click();
    }
  );
}

/**
 * Asserts that copying the last assistant message puts `expected` on the
 * clipboard.
 *
 * @param {MozBrowser} aichatBrowser - The chat content browser
 * @param {string} expected - The text the message shows
 */
async function assertLastAssistantMessageCopied(aichatBrowser, expected) {
  // promiseClipboardChange starts watching the clipboard before it calls
  // the click, so the click has to be passed in rather than awaited first
  await SimpleTest.promiseClipboardChange(expected, () =>
    clickLastAssistantFooterButton(
      aichatBrowser,
      expected,
      "moz-button.copy-button"
    )
  );
}

describe("when the user copies an assistant message", () => {
  useHomeRegion("US");
  let gSidebarBrowser;
  let gAichatBrowser;

  const page = useAIWindowPerTest({
    engine: true,
    prefs: [
      ["browser.smartwindow.agent.enabled", true],
      [
        "browser.smartwindow.agent.supportedRegions",
        JSON.stringify([["US", ["en-*"]]]),
      ],
    ],
  });

  beforeEach(async () => {
    ({ sidebarBrowser: gSidebarBrowser } = await openAIWindowSidebar(
      page.win,
      WATCHABLE_PAGE
    ));
    gAichatBrowser = await getAichatBrowser(gSidebarBrowser);
  });

  describe("that is localized", () => {
    it("should copy the text shown rather than the text sent to the model", async () => {
      await typeInSmartbar(gSidebarBrowser, "/watch this page for changes");
      await submitSmartbar(gSidebarBrowser);

      await SpecialPowers.spawn(gAichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const card = await ContentTaskUtils.waitForCondition(
          () => chatContent.shadowRoot?.querySelector("agent-monitor-item"),
          "Waiting for the watch task card"
        );
        await card.updateComplete;
        card.shadowRoot.querySelector("#cancel-create-button").click();
      });

      await assertLastAssistantMessageCopied(
        gAichatBrowser,
        await l10n.formatValue("smartwindow-agent-monitor-canceled")
      );
    });
  });

  describe("that is not localized", () => {
    it("should copy the model's reply", async () => {
      await typeInSmartbar(gSidebarBrowser, "hello");
      await submitSmartbar(gSidebarBrowser);
      await page.engine.respondTo({
        purpose: "chat",
        response: MODEL_REPLY,
      });

      await assertLastAssistantMessageCopied(gAichatBrowser, MODEL_REPLY);
    });
  });
});
