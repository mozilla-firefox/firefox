/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("ai-chat-content in a tab", () => {
  it("receives aiChatContentActor:message events", async () => {
    await BrowserTestUtils.withNewTab("about:aichatcontent", async browser => {
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-content");
        const chatElement = content.document.querySelector("ai-chat-content");
        Assert.ok(chatElement, "ai-chat-content element should be present");

        let messageReceived = false;
        chatElement.addEventListener("aiChatContentActor:message", () => {
          messageReceived = true;
        });

        chatElement.dispatchEvent(
          new content.CustomEvent("aiChatContentActor:message", {
            detail: {
              content: "Test response",
              latestAssistantMessageIndex: 0,
              role: "assistant",
            },
            bubbles: true,
          })
        );

        Assert.ok(messageReceived, "AI response event should be received");
      });
    });
  });
});
