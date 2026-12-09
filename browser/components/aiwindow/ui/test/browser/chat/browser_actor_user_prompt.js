/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AIChatContent actor dispatch", () => {
  let tab;
  let browser;
  let actor;

  beforeEach(async () => {
    tab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      "about:aichatcontent"
    );
    browser = tab.linkedBrowser;
    actor =
      browser.browsingContext.currentWindowGlobal.getActor("AIChatContent");
  });

  afterEach(() => {
    if (tab) {
      BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
      tab = null;
    }
    browser = null;
    actor = null;
  });

  it("completes for a user prompt", async () => {
    const result = await actor.dispatchMessageToChatContent({
      role: "user",
      content: "Hello, AI!",
    });

    Assert.equal(
      result,
      undefined, // actor is async instead of query now?
      "dispatchUserPrompt should complete successfully"
    );
  });

  it("completes for a streaming assistant response", async () => {
    const result = await actor.dispatchMessageToChatContent({
      role: "assistant",
      content: "Partial AI response...",
      latestAssistantMessageIndex: 0,
    });

    Assert.equal(
      result,
      undefined, // actor is async instead of query now?
      "Streaming AI response should be dispatched successfully"
    );
  });

  describe("loader", () => {
    // Replayed on tab select or conversation reload.
    it("doesn't show for a previous user message", async () => {
      await actor.dispatchMessageToChatContent({
        role: "user",
        content: { body: "Previous message" },
        convId: "test-conv-id",
        ordinal: 0,
        isPreviousMessage: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const contentEl = content.document.querySelector("ai-chat-content");
        await ContentTaskUtils.waitForCondition(
          () => contentEl.shadowRoot?.querySelector("ai-chat-message"),
          "Wait for the previous user message to render"
        );
        await contentEl.updateComplete;
        Assert.ok(
          !contentEl.shadowRoot.querySelector("chat-assistant-loader"),
          "Loader should not appear when replaying previous user messages"
        );
      });
    });

    it("shows after the user prompt is submitted", async () => {
      await actor.dispatchMessageToChatContent({
        role: "user",
        content: { body: "Show loader please" },
      });

      actor.setGeneratingOnChatContent(true);

      await SpecialPowers.spawn(browser, [], async () => {
        const contentEl = content.document.querySelector("ai-chat-content");
        await contentEl.updateComplete;
        let loaderEl;
        await ContentTaskUtils.waitForMutationCondition(
          contentEl.shadowRoot,
          { childList: true, subtree: true },
          () => {
            loaderEl = contentEl.shadowRoot.querySelector(
              "chat-assistant-loader"
            );
            return loaderEl;
          }
        );
        Assert.ok(loaderEl, "Loader element exists");
        Assert.ok(
          loaderEl.shadowRoot?.querySelector(".chat-assistant-loader"),
          "Loader has the correct content"
        );
      });
    });

    // Regression: intermediate assistant-message-complete events (e.g. from a
    // tool-call sub-response mid-turn) should not hide the loader. Loader
    // visibility is driven solely by setGeneratingOnChatContent.
    describe("after an intermediate assistant-message-complete", () => {
      beforeEach(async () => {
        actor.setGeneratingOnChatContent(true);
        await SpecialPowers.spawn(browser, [], async () => {
          const contentEl = content.document.querySelector("ai-chat-content");
          await ContentTaskUtils.waitForMutationCondition(
            contentEl.shadowRoot,
            { childList: true, subtree: true },
            () => contentEl.shadowRoot.querySelector("chat-assistant-loader")
          );
          Assert.ok(
            contentEl.shadowRoot.querySelector("chat-assistant-loader"),
            "Loader appears when isGenerating is true"
          );
        });

        await actor.dispatchMessageToChatContent({
          role: "assistant-message-complete",
          content: { id: "intermediate-msg-id" },
        });
      });

      it("keeps showing the loader", async () => {
        await SpecialPowers.spawn(browser, [], async () => {
          const contentEl = content.document.querySelector("ai-chat-content");
          await contentEl.updateComplete;
          Assert.ok(
            contentEl.shadowRoot.querySelector("chat-assistant-loader"),
            "Loader stays visible after intermediate assistant-message-complete"
          );
        });
      });

      it("hides the loader once generating stops", async () => {
        actor.setGeneratingOnChatContent(false);

        await SpecialPowers.spawn(browser, [], async () => {
          const contentEl = content.document.querySelector("ai-chat-content");
          await ContentTaskUtils.waitForCondition(
            () => !contentEl.shadowRoot.querySelector("chat-assistant-loader"),
            "Loader hides when isGenerating becomes false"
          );
        });
      });
    });
  });
});
