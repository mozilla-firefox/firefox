/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ChatStore, ChatConversation, MESSAGE_ROLE } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
  );

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Fullpage history menu", () => {
  let menuRoot;

  beforeEach(async () => {
    sb.stub(openAIEngine, "build");
    await cleanUpConversations();
    await openOnlyAIWindowTab(win);
    const aiWindow = await getFullpageAiWindow(win);
    menuRoot = await getHistoryMenuRoot(aiWindow);
  });

  afterEach(async () => {
    await cleanUpConversations();
  });

  const sb = useSandbox();

  describe("Chat history", () => {
    /**
     * The fullpage "Chat history" button opens a dropdown listing recent chats
     * (with a favicon) plus a "View all chats" shortcut.
     */
    it("lists recent chats with their icons and a View all chats shortcut", async () => {
      await seedConversations(3);

      await openMenu(
        menuRoot,
        "[data-l10n-id='aiwindow-fullpage-chat-history']",
        "fullpage-chats-menu"
      );

      await waitForChange(
        menuRoot,
        () => menuRoot.querySelectorAll(".history-menu-chat").length,
        "Recent chats should be listed"
      );
      Assert.equal(
        menuRoot.querySelectorAll(".history-menu-chat").length,
        3,
        "All three recent chats should be listed"
      );
      Assert.ok(
        menuRoot.querySelector(
          "[data-l10n-id='aiwindow-history-menu-view-all-chats']"
        ),
        "Dropdown should have the View all chats shortcut"
      );

      const chatIcon = menuRoot
        .querySelector(".history-menu-chat")
        .style.getPropertyValue("--panel-item-icon-url");
      Assert.ok(
        chatIcon.includes("page-icon:") || chatIcon.includes("view-chats"),
        `Recent chat rows should render a chat/site icon, got: ${chatIcon}`
      );
    });

    /**
     * "View all chats" opens the Chats section of Firefox View.
     */
    it("opens the Chats section of Firefox View from View all chats", async () => {
      const openTab = sb.stub(win.FirefoxViewHandler, "openTab");

      await openMenu(
        menuRoot,
        "[data-l10n-id='aiwindow-fullpage-chat-history']",
        "fullpage-chats-menu"
      );

      menuRoot
        .querySelector("[data-l10n-id='aiwindow-history-menu-view-all-chats']")
        .click();

      Assert.ok(
        openTab.calledOnceWith("chats"),
        "View all chats should open the Chats section of Firefox View"
      );
    });

    /**
     * Selecting a recent chat whose tab is not open reopens it in a new tab
     * (chats are tab-specific).
     */
    it("reopens a recent chat whose tab is closed in a new tab", async () => {
      await seedConversations(1);
      const opened = Promise.withResolvers();
      const openTrustedLinkIn = sb
        .stub(URILoadingHelper, "openTrustedLinkIn")
        .callsFake(() => opened.resolve());

      await openMenu(
        menuRoot,
        "[data-l10n-id='aiwindow-fullpage-chat-history']",
        "fullpage-chats-menu"
      );

      await waitForChange(
        menuRoot,
        () => menuRoot.querySelector(".history-menu-chat"),
        "Recent chat item should be rendered"
      );

      menuRoot.querySelector(".history-menu-chat").click();

      await opened.promise;
      Assert.equal(
        openTrustedLinkIn.firstCall.args[2],
        "tab",
        "The chat should reopen in a new tab"
      );
    });
  });

  describe("More", () => {
    /**
     * The fullpage "More" button opens a menu with Smart Window settings.
     */
    it("opens the Smart Window preferences from Settings", async () => {
      const openPreferences = sb.stub(win, "openPreferences");

      await openMenu(
        menuRoot,
        "[data-l10n-id='aiwindow-fullpage-more']",
        "fullpage-more-menu"
      );

      menuRoot
        .querySelector("[data-l10n-id='aiwindow-history-menu-settings']")
        .click();

      Assert.ok(
        openPreferences.calledOnceWith("personalizeSmartWindow"),
        "More > Settings should open the Smart Window preferences"
      );
    });
  });
});

describe("Reopening a sidebar chat from the history menu", () => {
  const mock = useMockEngine();

  beforeEach(async () => {
    await cleanUpConversations();
    await openOnlyAIWindowTab(win);
  });

  afterEach(async () => {
    AIWindowUI.closeSidebar(win);
    await cleanUpConversations();
  });

  /**
   * A chat started in the sidebar on a website reopens on that website with
   * the chat in the sidebar, not in fullpage.
   */
  it("reopens the chat on its page with the chat in the sidebar", async () => {
    const pageUrl = "https://example.com/";
    const pageTab = win.gBrowser.selectedTab;
    const { sidebarBrowser } = await openAIWindowSidebar(win, pageUrl);
    await typeInSmartbar(sidebarBrowser, "What is this page about?");
    const convId = getChatConversation(sidebarBrowser).id;
    const persisted = TestUtils.topicObserved(
      AIWINDOW_TOPIC.CONVERSATION_SAVED,
      (_subject, id) => id === convId
    );

    await submitSmartbar(sidebarBrowser);
    await mock.engine.respondTo({ purpose: "chat", response: "Hello" });
    await persisted;

    const saved = await ChatStore.findConversationById(convId);
    Assert.ok(
      saved?.messages.some(m => m.role == MESSAGE_ROLE.USER),
      "The saved chat has its user message"
    );
    Assert.equal(
      saved?.getMostRecentPageVisited()?.href,
      pageUrl,
      "The saved chat should remember the page the prompt was sent from"
    );

    await BrowserTestUtils.openNewForegroundTab(win.gBrowser, AIWINDOW_URL);
    BrowserTestUtils.removeTab(pageTab, { skipSessionStore: true });
    const aiWindow = await getFullpageAiWindow(win);
    const menuRoot = await getHistoryMenuRoot(aiWindow);
    await openMenu(
      menuRoot,
      "[data-l10n-id='aiwindow-fullpage-chat-history']",
      "fullpage-chats-menu"
    );
    await waitForChange(
      menuRoot,
      () => menuRoot.querySelector(".history-menu-chat"),
      "Recent chat item should be rendered"
    );

    const newTabPromise = BrowserTestUtils.waitForNewTab(
      win.gBrowser,
      pageUrl,
      true
    );
    const restored = BrowserTestUtils.waitForEvent(
      win,
      AIWINDOW_EVENT.CONVERSATION_RESTORED,
      false,
      ({ detail }) =>
        detail.mode === "sidebar" && detail.conversationId === convId
    );
    menuRoot.querySelector(".history-menu-chat").click();
    const reopenedTab = await newTabPromise;

    Assert.equal(
      reopenedTab.linkedBrowser.currentURI.spec,
      pageUrl,
      "The chat should reopen on the page it was about"
    );

    await waitForSidebarOpen(win);
    Assert.equal(
      (await restored).detail.tab,
      reopenedTab,
      "The reopened tab received the chat"
    );
    const reopenedSidebar = win.document.getElementById("ai-window-browser");
    Assert.equal(
      reopenedSidebar.getAttribute("data-conversation-id"),
      convId,
      "The reopened chat should be shown in the sidebar"
    );
    const reopenedChat = await getAichatBrowser(reopenedSidebar);
    await SpecialPowers.spawn(
      reopenedChat,
      ["What is this page about?"],
      async prompt => {
        const chat = content.document.querySelector("ai-chat-content");
        await chat.updateComplete;
        Assert.ok(
          Array.from(chat.shadowRoot.querySelectorAll("ai-chat-message")).some(
            el =>
              el.wrappedJSObject.role === "user" &&
              el.wrappedJSObject.message === prompt
          ),
          "The reopened chat's prompt should be rendered in the sidebar"
        );
      }
    );
  });
});

/**
 * Saves conversations titled "History chat N" with one user message each.
 *
 * @param {number} count - Number of conversations to save
 * @returns {Promise<string[]>} The saved conversations' IDs
 */
async function seedConversations(count) {
  const ids = [];
  for (let i = 1; i <= count; i++) {
    const conversation = new ChatConversation({ title: `History chat ${i}` });
    conversation.addUserMessage("message 1", "https://example.com/");
    await ChatStore.updateConversation(conversation);
    ids.push(conversation.id);
  }
  return ids;
}

/**
 * Deletes every saved conversation.
 */
async function cleanUpConversations() {
  let conversations = await ChatStore.findRecentConversations(100);
  while (conversations.length) {
    for (const conv of conversations) {
      await ChatStore.deleteConversationById(conv.id);
    }
    conversations = await ChatStore.findRecentConversations(100);
  }
}

/**
 * Waits for the selected tab's full page ai-window to render.
 *
 * @param {ChromeWindow} aiWin
 * @returns {Promise<Element>} The ai-window element
 */
async function getFullpageAiWindow(aiWin) {
  return AIWindowUI.waitForAiWindowReady(aiWin.gBrowser.selectedBrowser);
}

/**
 * The history menu lives in its own <smartwindow-more-menu> component; its
 * buttons/panels are in that component's shadow root.
 *
 * @param {Element} aiWindow - The ai-window element
 * @returns {Promise<ShadowRoot>} The history menu's shadow root
 */
async function getHistoryMenuRoot(aiWindow) {
  const historyMenu = await waitForChange(
    aiWindow.shadowRoot,
    () => aiWindow.shadowRoot.querySelector("smartwindow-more-menu"),
    "The history menu component renders"
  );
  await historyMenu.updateComplete;
  return historyMenu.shadowRoot;
}

/**
 * Opens one of the history menu's panels from its button.
 *
 * @param {ShadowRoot} menuRoot - The history menu's shadow root
 * @param {string} buttonSelector - Selector of the button opening the panel
 * @param {string} panelId - ID of the panel
 * @returns {Promise<Element>} The shown panel
 */
async function openMenu(menuRoot, buttonSelector, panelId) {
  const panel = menuRoot.querySelector(`#${panelId}`);
  const shown = BrowserTestUtils.waitForEvent(panel, "shown");
  menuRoot.querySelector(buttonSelector).click();
  await shown;
  return panel;
}
