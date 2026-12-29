/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Trailing slash needed, see promiseNavigateAndLoad in head.js
const WATCHABLE_PAGE = "https://example.com/";
const MODEL_REPLY = "Hello from mock.";

const l10n = new Localization(["browser/aiWindow.ftl"]);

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

      const expected = await l10n.formatValue(
        "smartwindow-tasks-chat-canceled"
      );
      const messageId = await SpecialPowers.spawn(
        gAichatBrowser,
        [expected],
        shownText => {
          const root =
            content.document.querySelector("ai-chat-content").shadowRoot;
          return ContentTaskUtils.waitForCondition(() => {
            const reply = [
              ...root.querySelectorAll(
                'ai-chat-message[data-message-role="assistant"]'
              ),
            ].at(-1);
            return (
              reply?.shadowRoot
                ?.querySelector(".message-assistant")
                ?.innerText.trim() === shownText && reply.dataset.messageId
            );
          }, "Wait for the existing message to show the localized cancellation");
        }
      );
      await assertAssistantMessageCopied(gAichatBrowser, messageId, expected);
    });
  });

  describe("that is not localized", () => {
    it("should copy the model's reply", async () => {
      await typeInSmartbar(gSidebarBrowser, "hello");
      const rendered = promiseAssistantMessageRendered(gSidebarBrowser);

      await submitSmartbar(gSidebarBrowser);
      await page.engine.respondTo({
        purpose: "chat",
        response: MODEL_REPLY,
      });

      const {
        detail: { messageId },
      } = await rendered;
      await assertAssistantMessageCopied(
        gAichatBrowser,
        messageId,
        MODEL_REPLY
      );
    });
  });
});

/**
 * Copies one assistant message through its footer and checks the clipboard.
 *
 * @param {MozBrowser} aichatBrowser - The chat content browser
 * @param {string} messageId - ID of the assistant message to copy
 * @param {string} expected - The text the message shows
 */
async function assertAssistantMessageCopied(
  aichatBrowser,
  messageId,
  expected
) {
  // promiseClipboardChange starts watching the clipboard before it calls
  // the click, so the click has to be passed in rather than awaited first
  await SimpleTest.promiseClipboardChange(expected, () =>
    SpecialPowers.spawn(aichatBrowser, [messageId], async id => {
      const root = content.document.querySelector("ai-chat-content").shadowRoot;
      let footer;
      await ContentTaskUtils.waitForMutationCondition(
        root,
        { childList: true, subtree: true },
        () => {
          footer = [...root.querySelectorAll("assistant-message-footer")].find(
            element => (element.wrappedJSObject ?? element).messageId === id
          );
          return footer;
        }
      );
      await (footer.wrappedJSObject ?? footer).updateComplete;
      footer.shadowRoot.querySelector("moz-button.copy-button").click();
    })
  );
}
