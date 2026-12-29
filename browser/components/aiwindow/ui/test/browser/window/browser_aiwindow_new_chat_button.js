/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("New chat button", () => {
  let win, aiWindow;

  const page = useSharedAIWindow({ engine: true });

  beforeEach(() => {
    win = page.win;
    aiWindow = page.aiWindow;
  });

  afterEach(async () => {
    if (AIWindowUI.isSidebarOpen(win)) {
      AIWindowUI.closeSidebar(win);
      await waitForSidebarClosed(win);
    }
  });

  it("is in the sidebar with its l10n ID", async () => {
    const { sidebarBrowser } = await page.openSidebar("https://example.com/");
    const sidebarAiWindow = AIWindowUI.findAiWindow(sidebarBrowser);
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
    const historyMenu = await waitForChange(
      aiWindow.shadowRoot,
      () => aiWindow.shadowRoot.querySelector("smartwindow-more-menu"),
      "Wait for the history menu to render"
    );
    await historyMenu.updateComplete;

    Assert.equal(
      aiWindow.mode,
      "fullpage",
      "AI Window should be in fullpage mode"
    );
    // In fullpage the New chat button lives inside the
    // <smartwindow-more-menu> top-actions row.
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
