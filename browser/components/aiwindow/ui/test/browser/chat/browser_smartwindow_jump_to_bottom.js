/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useSidebarStarters();

// Each test opens its own window: the sidebar's chat document belongs to the
// window, and the messages and scroll positions these tests leave in it would
// otherwise carry over to the next test.
describe("jump-to-bottom button in the sidebar chat", () => {
  const page = useAIWindowPerTest({ engine: true });
  let win;
  let sidebarBrowser;
  let aichatBrowser;

  beforeEach(async () => {
    ({ win, sidebarBrowser } = await openAIWindowSidebar(page.win));
    aichatBrowser = await getAichatBrowser(sidebarBrowser);
  });

  it("starts hidden and disabled", async () => {
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const find = () => content.document.querySelector("ai-chat-content");
      await ContentTaskUtils.waitForMutationCondition(
        content.document,
        { childList: true, subtree: true },
        find
      );
      const chatContent = find();
      await chatContent.updateComplete;

      const btn = chatContent.shadowRoot.querySelector(
        ".jump-to-bottom-button"
      );
      Assert.ok(btn, "Jump-to-bottom button should exist");
      Assert.ok(btn.hasAttribute("disabled"), "Button should start disabled");
      Assert.ok(
        !btn.hasAttribute("visible"),
        "Button should not have visible attribute initially"
      );
      Assert.equal(
        btn.getAttribute("data-l10n-id"),
        "aiwindow-jump-to-bottom",
        "Button should have correct l10n ID"
      );
    });
  });

  it("stays hidden while an empty chat is shorter than its padding", async () => {
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const find = () => content.document.querySelector("ai-chat-content");
      await ContentTaskUtils.waitForMutationCondition(
        content.document,
        { childList: true, subtree: true },
        find
      );
      const chatContent = find();
      await chatContent.updateComplete;
      const wrapper = chatContent.shadowRoot.querySelector(
        ".chat-content-wrapper"
      );
      const btn = chatContent.shadowRoot.querySelector(
        ".jump-to-bottom-button"
      );

      // A sidebar that is still laying out can leave the chat shorter than an
      // empty chat's top padding. The button updates in the frame after the
      // resize, so wait two frames before checking that it stayed hidden.
      wrapper.style.flex = "none";
      wrapper.style.height = "20px";
      await new Promise(r => content.requestAnimationFrame(r));
      await new Promise(r => content.requestAnimationFrame(r));

      Assert.greater(
        wrapper.scrollHeight,
        wrapper.clientHeight * 1.5,
        "The empty chat should scroll by more than half its height"
      );
      Assert.ok(
        !btn.hasAttribute("visible"),
        "Button should stay hidden with nothing to jump to"
      );
    });
  });

  describe("with an overflowing chat", () => {
    beforeEach(async () => {
      await showOverflowingChat(aichatBrowser);
    });

    it("shows once scrolled up past half the viewport", async () => {
      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const wrapper = chatContent.shadowRoot.querySelector(
          ".chat-content-wrapper"
        );
        const btn = chatContent.shadowRoot.querySelector(
          ".jump-to-bottom-button"
        );
        const threshold = wrapper.clientHeight * 0.5;
        const maxScroll = wrapper.scrollHeight - wrapper.clientHeight;
        // The button updates in the frame after the scroll event, so wait two
        // frames before checking that it stayed hidden.
        wrapper.scrollTop = Math.ceil(maxScroll - threshold);
        await new Promise(r => content.requestAnimationFrame(r));
        await new Promise(r => content.requestAnimationFrame(r));
        Assert.ok(
          !btn.hasAttribute("visible"),
          "Button should be hidden when exactly at the 50% threshold"
        );

        wrapper.scrollTop = maxScroll - threshold - 1;

        await ContentTaskUtils.waitForMutationCondition(
          btn,
          { attributes: true, attributeFilter: ["visible"] },
          () => btn.hasAttribute("visible")
        );
      });
    });

    it("scrolls to the bottom and hides when clicked", async () => {
      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const wrapper = chatContent.shadowRoot.querySelector(
          ".chat-content-wrapper"
        );
        const btn = chatContent.shadowRoot.querySelector(
          ".jump-to-bottom-button"
        );
        // Scroll to bottom first (simulates auto-scroll on new messages),
        // then to top so both scroll events actually fire.
        wrapper.scrollTop = wrapper.scrollHeight;
        await new Promise(r => content.requestAnimationFrame(r));
        wrapper.scrollTop = 0;
        await ContentTaskUtils.waitForMutationCondition(
          btn,
          { attributes: true, attributeFilter: ["visible"] },
          () => btn.hasAttribute("visible")
        );
        Assert.ok(
          !btn.hasAttribute("disabled"),
          "Button should not be disabled when visible"
        );

        btn.click();

        await ContentTaskUtils.waitForMutationCondition(
          btn,
          { attributes: true, attributeFilter: ["visible"] },
          () => !btn.hasAttribute("visible")
        );
        Assert.ok(
          btn.hasAttribute("disabled"),
          "Button should be disabled when hidden"
        );
        Assert.ok(
          wrapper.hasAttribute("scrolled-to-bottom"),
          "Wrapper should have scrolled-to-bottom attribute at bottom"
        );
      });
    });
  });

  /**
   * Drives a real conversation turn through the mock engine and switches tabs
   * via a real user action, so both the overflow and the conversation change
   * happen through the production path.
   */
  it("is hidden after switching to a tab with an empty conversation", async () => {
    await page.engine.respondTo({
      purpose: "convo-starters-sidebar",
      response: "A suggested conversation starter.",
    });
    await sendChatTurn(
      sidebarBrowser,
      page.engine,
      "Show a long response",
      "A paragraph of the response.\n\n".repeat(80)
    );
    const previousConversationId = await getConversationId(sidebarBrowser);
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      await chatContent.updateComplete;
      const wrapper = chatContent.shadowRoot.querySelector(
        ".chat-content-wrapper"
      );
      const jumpButton = chatContent.shadowRoot.querySelector(
        ".jump-to-bottom-button"
      );
      wrapper.style.scrollBehavior = "auto";
      await ContentTaskUtils.waitForMutationCondition(
        wrapper,
        { attributes: true, attributeFilter: ["overflowing"] },
        () => wrapper.hasAttribute("overflowing")
      );
      // The last reply auto-scrolled to the bottom, so scrolling up reveals the
      // button.
      wrapper.scrollTop = 0;
      await ContentTaskUtils.waitForMutationCondition(
        jumpButton,
        { attributes: true, attributeFilter: ["visible", "disabled"] },
        () =>
          jumpButton.hasAttribute("visible") &&
          !jumpButton.hasAttribute("disabled")
      );
    });

    // Switch to a new tab, whose sidebar shows a fresh empty conversation. This
    // is the reported repro: the conversation changes without a scroll event.
    const tab = await page.openTab("https://example.com/", {
      background: true,
    });
    const changed = BrowserTestUtils.waitForEvent(
      win,
      AIWINDOW_EVENT.CONVERSATION_CHANGED,
      false,
      ({ detail }) =>
        detail.mode === "sidebar" && detail.tab === tab && detail.conversation
    );
    await BrowserTestUtils.switchTab(win.gBrowser, tab);
    const {
      detail: { conversation },
    } = await changed;
    Assert.notEqual(
      conversation.id,
      previousConversationId,
      "The sidebar switched conversations"
    );
    Assert.equal(
      conversation.messageCount,
      0,
      "The selected tab has an empty conversation"
    );

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const jumpButton = chatContent.shadowRoot.querySelector(
        ".jump-to-bottom-button"
      );
      await ContentTaskUtils.waitForMutationCondition(
        jumpButton,
        { attributes: true, attributeFilter: ["visible", "disabled"] },
        () =>
          !jumpButton.hasAttribute("visible") &&
          jumpButton.hasAttribute("disabled")
      );
    });
  });
});

/**
 * Fills the chat with enough messages to scroll, with instant scrolling.
 *
 * @param {MozBrowser} aichatBrowser
 */
async function showOverflowingChat(aichatBrowser) {
  await SpecialPowers.spawn(aichatBrowser, [], async () => {
    const find = () => content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      content.document,
      { childList: true, subtree: true },
      find
    );
    const chatContent = find();
    await chatContent.updateComplete;
    const wrapper = chatContent.shadowRoot.querySelector(
      ".chat-content-wrapper"
    );
    wrapper.style.scrollBehavior = "auto";

    const messages = [];
    for (let i = 0; i < 20; i++) {
      messages[i] = {
        role: i % 2 === 0 ? "user" : "assistant",
        body: `Test message ${i}. `.repeat(5),
        convId: "test-conv",
        ordinal: i,
        ...(i % 2 !== 0 ? { messageId: `msg-${i}`, appliedMemories: [] } : {}),
      };
    }
    (chatContent.wrappedJSObject || chatContent).conversationState =
      Cu.cloneInto(messages, content);
    await chatContent.updateComplete;

    await ContentTaskUtils.waitForMutationCondition(
      wrapper,
      { attributes: true, attributeFilter: ["overflowing"] },
      () => wrapper.hasAttribute("overflowing")
    );
  });
}
