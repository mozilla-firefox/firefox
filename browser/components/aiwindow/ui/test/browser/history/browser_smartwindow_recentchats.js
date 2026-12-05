const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);

let gAiWindow;

describe("recent chats", () => {
  let historyMenu = null;

  beforeEach(async () => {
    gAiWindow = await openAIWindow();
  });

  afterEach(async () => {
    historyMenu = null;
    await ChatStore.deleteAllConversations();
    if (gAiWindow) {
      await BrowserTestUtils.closeWindow(gAiWindow);
      gAiWindow = null;
    }
  });

  describe("clicking history menu with chats in history", () => {
    beforeEach(async () => {
      await addTestConversations();

      historyMenu = await openHistoryMenu();
    });

    afterEach(async () => {
      if (historyMenu) {
        await closeHistoryMenu(historyMenu);
      }
    });

    it("shows only the 4 most recent conversations", async () => {
      await BrowserTestUtils.waitForMutationCondition(
        historyMenu,
        { childList: true },
        () => historyMenu.querySelectorAll(".recent-chat-item").length
      );

      const recentChatItems = historyMenu.querySelectorAll(".recent-chat-item");
      Assert.equal(
        recentChatItems.length,
        4,
        "History menu should contain 4 items"
      );
    });
  });

  describe("clicking history menu with no chats in history", () => {
    beforeEach(async () => {
      historyMenu = await openHistoryMenu();
    });

    afterEach(async () => {
      if (historyMenu) {
        await closeHistoryMenu(historyMenu);
      }
    });

    it("lists no recent chats", async () => {
      const recentChatItems = historyMenu.querySelectorAll(".recent-chat-item");
      Assert.equal(
        recentChatItems.length,
        0,
        "History menu should not have any recent chat items"
      );
    });
  });

  describe("recent chats click on full window chat", () => {
    beforeEach(async () => {
      await addTestConversations();
      historyMenu = await openHistoryMenu();
    });

    it("opens a chat without a page in a full window tab", async () => {
      // const historyMenu = await openHistoryMenu();

      await BrowserTestUtils.waitForMutationCondition(
        historyMenu,
        { childList: true },
        () => historyMenu.querySelectorAll(".recent-chat-item").length
      );

      const recentChatItem = historyMenu.querySelector(".recent-chat-item");
      Assert.ok(
        !!recentChatItem,
        "History menu should have a recent chat item"
      );

      const expectedConversationId =
        recentChatItem.getAttribute("data-conv-id");

      const newTab = await triggerMenuItem(historyMenu, recentChatItem);

      await BrowserTestUtils.waitForMutationCondition(
        newTab.linkedBrowser,
        { attributes: true },
        () => newTab.linkedBrowser.hasAttribute("data-conversation-id")
      );

      Assert.equal(
        newTab.linkedBrowser.getAttribute("data-conversation-id"),
        expectedConversationId,
        "The tab should have the conversation loaded"
      );

      await BrowserTestUtils.removeTab(newTab);
    });
  });

  describe("recent chats menu item click on chat that navigated to a url", () => {
    beforeEach(async () => {
      await addTestConversations(new URL("https://www.example.com"));
      historyMenu = await openHistoryMenu();
    });

    it("opens the conversation in the sidebar", async () => {
      await BrowserTestUtils.waitForMutationCondition(
        historyMenu,
        { childList: true },
        () => historyMenu.querySelectorAll(".recent-chat-item").length
      );

      const recentChatItem = historyMenu.querySelector(".recent-chat-item");
      Assert.ok(
        !!recentChatItem,
        "History menu should have a recent chat item"
      );

      const expectedConversationId =
        recentChatItem.getAttribute("data-conv-id");

      const newTab = await triggerMenuItem(historyMenu, recentChatItem);

      const sidebarBrowser =
        gAiWindow.document.getElementById("ai-window-browser");
      await TestUtils.waitForCondition(
        () => AIWindowUI.isSidebarOpen(gAiWindow),
        "Sidebar should open"
      );

      Assert.equal(
        sidebarBrowser.getAttribute("data-conversation-id"),
        expectedConversationId,
        "Sidebar should open the selected conversation ID"
      );

      await BrowserTestUtils.removeTab(newTab);
    });
  });

  describe("recent chats menu item click on chat that navigated to several urls", () => {
    beforeEach(async () => {
      const conversation = new ChatConversation({
        title: "Chat on several pages",
      });
      conversation.addUserMessage("message 1", new URL("https://example.com/"));
      conversation.addUserMessage("message 2", new URL("https://example.org/"));
      conversation.addUserMessage("message 3", new URL("https://example.com/"));
      await ChatStore.updateConversation(conversation);
      historyMenu = await openHistoryMenu();
    });

    it("opens the last page a prompt was submitted on", async () => {
      await BrowserTestUtils.waitForMutationCondition(
        historyMenu,
        { childList: true },
        () => historyMenu.querySelectorAll(".recent-chat-item").length
      );

      const recentChatItem = historyMenu.querySelector(".recent-chat-item");

      const newTab = await triggerMenuItem(historyMenu, recentChatItem);

      Assert.equal(
        newTab.linkedBrowser.currentURI.spec,
        "https://example.com/",
        "The tab should open the last page a prompt was submitted on"
      );

      await BrowserTestUtils.removeTab(newTab);
    });
  });
});

/**
 * Saves five conversations titled "Chat N" with one user message each.
 *
 * @param {URL} [pageUrl] - Page the messages were sent from, none by default
 */
async function addTestConversations(pageUrl) {
  for (let i = 1; i <= 5; i++) {
    const conversation = new ChatConversation({ title: `Chat ${i}` });
    conversation.addUserMessage("message 1", pageUrl);
    await ChatStore.updateConversation(conversation);
  }
}

/**
 * Opens the History menu of the Smart Window, or populates it directly on
 * macOS where the native menubar replaces the XUL one.
 *
 * @returns {Promise<Element>} The History menu popup
 */
async function openHistoryMenu() {
  const historyMenu = gAiWindow.document.getElementById("historyMenuPopup");
  Assert.ok(!!historyMenu, "History menu popup should be in DOM");

  if (AppConstants.platform === "macosx") {
    // On macOS, the XUL menubar is collapsed because the native macOS menubar
    // is used instead. This means openMenu(true) fails silently — the XUL
    // popup manager cannot show popups for collapsed elements (no layout frames
    // exist). Instead, we populate the menu by calling AIWindow.appMenu()
    // directly with a synthetic event, which mirrors what the native menubar
    // code path does via nsMenuX::OnOpen() -> popupshowing -> browser-menubar.js.
    const event = new gAiWindow.Event("popupshowing", { bubbles: true });
    Object.defineProperty(event, "target", { value: historyMenu });
    await AIWindow.appMenu(event, gAiWindow);
    return historyMenu;
  }

  const historyMenubarItem = gAiWindow.document.getElementById("history-menu");
  const menuShown = BrowserTestUtils.waitForEvent(historyMenu, "popupshown");
  historyMenubarItem.openMenu(true);
  await menuShown;
  await TestUtils.waitForTick();

  return historyMenu;
}

/**
 * Closes the History menu, or removes its recent chat items on macOS.
 *
 * @param {Element} historyMenu - The History menu popup
 */
async function closeHistoryMenu(historyMenu) {
  if (AppConstants.platform === "macosx") {
    for (const item of historyMenu.querySelectorAll(".recent-chat-item")) {
      item.remove();
    }

    return;
  }

  const historyMenubarItem = gAiWindow.document.getElementById("history-menu");
  const menuClosed = BrowserTestUtils.waitForEvent(historyMenu, "popuphidden");
  historyMenubarItem.openMenu(false);
  await menuClosed;
}

/**
 * Activates a menu item and waits for the tab it opens.
 *
 * @param {Element} menu - The popup containing the item
 * @param {Element} menuItem - The item to activate
 * @returns {Promise<MozTabbrowserTab>} The opened tab
 */
async function triggerMenuItem(menu, menuItem) {
  const newTabPromise = BrowserTestUtils.waitForNewTab(gAiWindow.gBrowser);

  if (AppConstants.platform === "macosx") {
    menuItem.dispatchEvent(new gAiWindow.Event("command", { bubbles: true }));
    return newTabPromise;
  }

  const menuHidden = BrowserTestUtils.waitForEvent(menu, "popuphidden");
  menu.activateItem(menuItem);
  await menuHidden;

  return newTabPromise;
}
