/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Long enough that a single assistant reply overflows the scroll container on
// any window size the harness gives us.
const LONG_MESSAGE = "Lorem ipsum dolor sit amet ".repeat(200);

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("chat content overflow", () => {
  let restoreSignIn;
  let mockEngineManager;
  let browser;
  let aichatBrowser;

  beforeEach(async () => {
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
    aichatBrowser = await getAichatBrowser(browser);
  });

  afterEach(async () => {
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    restoreSignIn?.();
    restoreSignIn = null;
  });

  /**
   * Bug 2067087: the attribute has to land on the *first* reply that
   * overflows. It used to take a second turn to appear, because
   * .chat-inner-wrapper was pinned to the scroll container's height, so the
   * ResizeObserver driving the attribute never saw the content grow.
   */
  it("sets the overflowing attribute once the first reply overflows", async () => {
    await sendChatTurn(
      browser,
      mockEngineManager,
      "Tell me a long story",
      LONG_MESSAGE
    );

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      // Let the ResizeObserver deliver the settled size before asserting.
      await new Promise(r =>
        content.requestAnimationFrame(() => content.requestAnimationFrame(r))
      );
      const chatContentWrapper = chatContent.shadowRoot.querySelector(
        ".chat-content-wrapper"
      );

      Assert.ok(chatContentWrapper, "chat-content-wrapper should exist");
      // Distinguishes "the attribute is wrong" from "the reply was not long
      // enough to overflow the harness window".
      Assert.greater(
        chatContentWrapper.scrollHeight,
        chatContentWrapper.clientHeight + 10,
        "Sanity check: a single reply overflows the scroll container"
      );
      await ContentTaskUtils.waitForCondition(
        () => chatContentWrapper.hasAttribute("overflowing"),
        "Wait for the overflowing attribute"
      );
      Assert.ok(
        chatContentWrapper.hasAttribute("overflowing"),
        "overflowing lands on the first reply, without a second turn"
      );
      // Bug 2037529: a scrollable region is inherently tab-focusable so it can
      // be scrolled with the keyboard, which produced a 'blank' focus stop
      // between the chat header and the first chat element. The explicit
      // tabindex="-1" opts out of that behavior.
      Assert.equal(
        chatContentWrapper.getAttribute("tabindex"),
        "-1",
        "chat-content-wrapper must opt out of scrollable-region tab focus"
      );
    });
  });

  it("wraps a long word within the assistant bubble", async () => {
    const longWord = "3." + "1415926535".repeat(100);

    await sendChatTurn(
      browser,
      mockEngineManager,
      "List 1000 digits of pi",
      longWord
    );

    await SpecialPowers.spawn(aichatBrowser, [longWord], async expected => {
      const chatContent = content.document.querySelector("ai-chat-content");
      // The reply text renders in ai-chat-message's own shadow root, which a
      // mutation observer on chatContent.shadowRoot doesn't see.
      const messageText = await ContentTaskUtils.waitForCondition(() => {
        const text = ContentTaskUtils.querySelectorDeep(
          chatContent.shadowRoot,
          ".message-assistant"
        );
        return text?.textContent.includes(expected) && text;
      }, "The long word shows in the reply");
      const bubble = chatContent.shadowRoot.querySelector(
        ".chat-bubble-assistant"
      );
      const range = content.document.createRange();
      range.selectNodeContents(messageText);
      const chatContentWrapper = chatContent.shadowRoot.querySelector(
        ".chat-content-wrapper"
      );

      Assert.lessOrEqual(
        range.getBoundingClientRect().width,
        bubble.getBoundingClientRect().width,
        "The long word wraps within the assistant bubble"
      );
      Assert.lessOrEqual(
        chatContentWrapper.scrollWidth,
        chatContentWrapper.clientWidth,
        "The chat doesn't scroll horizontally"
      );
    });
  });

  it("leaves the overflowing attribute unset for a short conversation", async () => {
    await sendChatTurn(
      browser,
      mockEngineManager,
      "hello this should be a short message that doesn't trigger the overflowing attribute.",
      "Hello from mock."
    );

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const chatContentWrapper = chatContent.shadowRoot.querySelector(
        ".chat-content-wrapper"
      );
      Assert.ok(chatContentWrapper, "chat-content-wrapper should exist");
      // The scroll container can still be collapsed while the window lays out.
      await ContentTaskUtils.waitForCondition(
        () =>
          chatContentWrapper.clientHeight &&
          chatContentWrapper.scrollHeight <=
            chatContentWrapper.clientHeight + 10,
        "Wait for the scroll container to fit the short conversation"
      );
      // Let the ResizeObserver deliver the settled size before asserting.
      await new Promise(r =>
        content.requestAnimationFrame(() => content.requestAnimationFrame(r))
      );

      Assert.lessOrEqual(
        chatContentWrapper.scrollHeight,
        chatContentWrapper.clientHeight + 10,
        "Sanity check: the short conversation fits without scrolling"
      );
      Assert.ok(
        !chatContentWrapper.hasAttribute("overflowing"),
        "chat-content-wrapper should NOT have the overflowing attribute"
      );
    });
  });
});
