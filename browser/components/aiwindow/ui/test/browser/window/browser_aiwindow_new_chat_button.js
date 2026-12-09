/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("New chat button", () => {
  let mockEngineManager;
  let aiWindow;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    aiWindow = await openOnlyAIWindowTab(win);
  });

  afterEach(async () => {
    if (AIWindowUI.isSidebarOpen(win)) {
      AIWindowUI.closeSidebar(win);
      await waitForSidebarClosed(win);
    }
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
  });

  it("is in the sidebar with its l10n ID", async () => {
    AIWindowUI.toggleSidebar(win);

    const sidebarBrowser = await waitForSidebarReady(win);
    const sidebarAiWindow = await TestUtils.waitForCondition(() => {
      const el = sidebarBrowser.contentDocument.querySelector("ai-window");
      return el?.shadowRoot && el;
    }, "AI Window component should be loaded with shadow root");
    Assert.ok(sidebarAiWindow, "AI Window component should exist in sidebar");
    Assert.equal(
      sidebarAiWindow.mode,
      "sidebar",
      "AI Window should be in sidebar mode"
    );
    const newChatButton = sidebarAiWindow.shadowRoot.querySelector(
      ".new-chat-icon-button"
    );
    Assert.ok(newChatButton, "New chat button should exist in sidebar mode");
    Assert.equal(
      newChatButton.getAttribute("data-l10n-id"),
      "aiwindow-new-chat",
      "Button should have correct l10n ID"
    );
  });

  it("is in the full page history menu", async () => {
    const historyMenu = await TestUtils.waitForCondition(() => {
      const el = aiWindow.shadowRoot?.querySelector("smartwindow-history-menu");
      return el?.shadowRoot && el;
    }, "Wait for AI Window and history menu to render");

    Assert.equal(
      aiWindow.mode,
      "fullpage",
      "AI Window should be in fullpage mode"
    );
    // In fullpage the New chat button lives inside the
    // <smartwindow-history-menu> top-actions row.
    Assert.ok(
      historyMenu.shadowRoot.querySelector(
        "[data-l10n-id='aiwindow-fullpage-new-chat']"
      ),
      "New chat button should exist in fullpage mode"
    );
    Assert.ok(
      aiWindow.shadowRoot.querySelector(".fullpage-header"),
      "Fullpage header container should exist in fullpage mode"
    );
  });

  it("keeps the full page in its chat-active state", async () => {
    await TestUtils.waitForCondition(
      () => aiWindow.shadowRoot,
      "Wait for AI Window to be rendered with shadow root"
    );
    aiWindow.classList.add("chat-active");
    Assert.ok(
      aiWindow.classList.contains("chat-active"),
      "chat-active class should be set before clicking new chat"
    );

    aiWindow.onCreateNewChatClick();

    Assert.ok(
      aiWindow.classList.contains("chat-active"),
      "chat-active class should be retained after new chat click in fullpage mode"
    );
  });
});
