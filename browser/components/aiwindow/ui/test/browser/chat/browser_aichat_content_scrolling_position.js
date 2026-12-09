/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const LONG_MESSAGE = "Lorem ipsum dolor sit amet ".repeat(15);

// Each test opens its own window: the sidebar's chat document belongs to the
// window, and the conversations and scroll positions these tests leave in it
// would otherwise carry over to the next test.
describe("sidebar chat scroll position after switching tabs", () => {
  let restoreSignIn;
  let mockEngineManager;
  let win;
  let sidebarBrowser;
  let aichatBrowser;
  let chatTab;
  let conversationId;

  beforeEach(async () => {
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    ({ win, sidebarBrowser } = await openAIWindowWithSidebar());
    aichatBrowser = await getAichatBrowser(sidebarBrowser);
    chatTab = win.gBrowser.selectedTab;
    for (let i = 0; i < 4; i++) {
      await sendChatTurn(
        sidebarBrowser,
        mockEngineManager,
        `Turn ${i}: ${LONG_MESSAGE}`,
        LONG_MESSAGE
      );
    }
    conversationId = await getConversationId(sidebarBrowser);
  });

  afterEach(async () => {
    if (win) {
      await BrowserTestUtils.closeWindow(win);
      win = null;
    }
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    restoreSignIn?.();
    restoreSignIn = null;
  });

  it("restores the position of a chat left scrolled up", async () => {
    const targetScrollTop = 100;
    // Disable smooth scrolling so wrapper.scrollTop = X is applied
    // synchronously; without this the save would capture an intermediate
    // scrollTop value.
    await SpecialPowers.spawn(
      aichatBrowser,
      [targetScrollTop],
      async target => {
        const wrapper = content.document
          .querySelector("ai-chat-content")
          .shadowRoot.querySelector(".chat-content-wrapper");
        wrapper.style.scrollBehavior = "auto";
        Assert.greater(
          wrapper.scrollHeight,
          wrapper.clientHeight + 200,
          "The conversation should overflow with room to scroll up"
        );
        wrapper.scrollTop = target;
        Assert.equal(
          wrapper.scrollTop,
          target,
          "scrollTop should be applied immediately"
        );
      }
    );

    await switchAwayAndBack(win, sidebarBrowser, chatTab, conversationId);

    await SpecialPowers.spawn(
      aichatBrowser,
      [targetScrollTop],
      async expected => {
        const wrapper = content.document
          .querySelector("ai-chat-content")
          .shadowRoot.querySelector(".chat-content-wrapper");
        await ContentTaskUtils.waitForCondition(
          () => Math.abs(wrapper.scrollTop - expected) <= 1,
          `The conversation's scrollTop should be restored to ${expected}`
        );
      }
    );
  });

  it("scrolls a chat left at the bottom to the bottom of its content", async () => {
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const wrapper = content.document
        .querySelector("ai-chat-content")
        .shadowRoot.querySelector(".chat-content-wrapper");
      wrapper.style.scrollBehavior = "auto";
      wrapper.scrollTop = wrapper.scrollHeight;
    });

    await switchAwayAndBack(win, sidebarBrowser, chatTab, conversationId);

    // wasAtBottom should send us to the bottom of the actual content.
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const wrapper = chatContent.shadowRoot.querySelector(
        ".chat-content-wrapper"
      );
      const innerWrapper = chatContent.shadowRoot.querySelector(
        ".chat-inner-wrapper"
      );
      await ContentTaskUtils.waitForCondition(() => {
        const lastChild = innerWrapper.lastElementChild;
        if (!lastChild) {
          return false;
        }
        const lastChildRect = lastChild.getBoundingClientRect();
        const wrapperRect = wrapper.getBoundingClientRect();
        return lastChildRect.bottom <= wrapperRect.bottom + 5;
      }, "Last actual content should align with viewport bottom");
    });
  });
});

/**
 * Opens a second tab, which makes the sidebar leave the chat for a fresh
 * conversation and save the chat's scroll position, then switches back to
 * the chat's tab.
 *
 * @param {ChromeWindow} win
 * @param {MozBrowser} sidebarBrowser
 * @param {MozTabbrowserTab} chatTab - The tab the chat was sent from
 * @param {string} conversationId - The chat's conversation id
 */
async function switchAwayAndBack(win, sidebarBrowser, chatTab, conversationId) {
  await BrowserTestUtils.openNewForegroundTab(
    win.gBrowser,
    "https://example.com/"
  );
  await TestUtils.waitForCondition(
    async () => (await getConversationId(sidebarBrowser)) !== conversationId,
    "Sidebar should switch away from the chat"
  );

  await BrowserTestUtils.switchTab(win.gBrowser, chatTab);
  await TestUtils.waitForCondition(
    async () => (await getConversationId(sidebarBrowser)) === conversationId,
    "Sidebar should restore the chat"
  );
}
