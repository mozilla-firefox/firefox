/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

function triggerSidebarToggleKeybind(win) {
  const modifiers =
    AppConstants.platform === "macosx"
      ? { ctrlKey: true }
      : { ctrlKey: true, altKey: true };
  EventUtils.synthesizeKey("x", modifiers, win);
}

add_setup(async function () {
  // Closing an empty sidebar counts up this pref.
  await SpecialPowers.pushPrefEnv({
    set: [["browser.smartwindow.sidebar.emptyCloseCount", 0]],
  });
});

add_task(
  async function test_aichat_sidebar_toggle_keybinding_in_smartwindow_fullpage() {
    let win;
    try {
      win = await openAIWindow();

      Assert.ok(!AIWindowUI.isSidebarOpen(win), "Should have sidebar closed");
      triggerSidebarToggleKeybind(win);
      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Should have sidebar still closed"
      );
    } finally {
      if (win) {
        await BrowserTestUtils.closeWindow(win);
      }
    }
  }
);

add_task(
  async function test_aichat_sidebar_toggle_keybinding_in_smartwindow_sidebar() {
    let win;
    try {
      const { win: w, sidebarBrowser } = await openAIWindowWithSidebar();
      win = w;

      const box = win.document.getElementById(AIWindowUI.BOX_ID);

      Assert.ok(AIWindowUI.isSidebarOpen(win), "Should have sidebar open");

      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const aiWindow = content.document.querySelector("ai-window");
        const smartbar = await ContentTaskUtils.waitForCondition(
          () => aiWindow.shadowRoot?.querySelector("#ai-window-smartbar"),
          "Wait for Smartbar to be rendered"
        );
        smartbar.inputField.blur();
        await ContentTaskUtils.waitForCondition(
          () => !smartbar.contains(aiWindow.shadowRoot.activeElement),
          "Smartbar should be blurred before re-open"
        );
      });

      triggerSidebarToggleKeybind(win);
      await BrowserTestUtils.waitForMutationCondition(
        box,
        { attributes: true, attributeFilter: ["collapsed"] },
        () => !AIWindowUI.isSidebarOpen(win)
      );
      Assert.ok(!AIWindowUI.isSidebarOpen(win), "Should toggle sidebar closed");

      triggerSidebarToggleKeybind(win);
      await BrowserTestUtils.waitForMutationCondition(
        box,
        { attributes: true, attributeFilter: ["collapsed"] },
        () => AIWindowUI.isSidebarOpen(win)
      );
      Assert.ok(AIWindowUI.isSidebarOpen(win), "Should toggle sidebar open");

      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const aiWindow = content.document.querySelector("ai-window");
        const smartbar = aiWindow.shadowRoot.querySelector(
          "#ai-window-smartbar"
        );
        await ContentTaskUtils.waitForCondition(
          () => smartbar.contains(aiWindow.shadowRoot.activeElement),
          "Smartbar should be focused after re-opening the sidebar"
        );
      });
    } finally {
      if (win) {
        await BrowserTestUtils.closeWindow(win);
      }
    }
  }
);

/**
 * Test that AI chat sidebar is hidden in AI Window.
 */
add_task(async function test_aichat_sidebar_hidden_in_aiwindow() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["browser.ml.chat.enabled", true],
      ["browser.smartwindow.enabled", true],
    ],
  });

  const aiWin = await BrowserTestUtils.openNewBrowserWindow({ aiWindow: true });
  await aiWin.SidebarController.promiseInitialized;

  const result = await aiWin.SidebarController.show("viewGenaiChatSidebar");
  Assert.equal(result, false, "AI chat sidebar should not open in AI Window");

  await BrowserTestUtils.closeWindow(aiWin);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_aichat_sidebar_not_restored_in_aiwindow() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["browser.ml.chat.enabled", true],
      ["browser.smartwindow.enabled", true],
    ],
  });

  const aiWin = await BrowserTestUtils.openNewBrowserWindow({ aiWindow: true });
  await aiWin.SidebarController.promiseInitialized;

  await aiWin.SidebarController.updateUIState({
    command: "viewGenaiChatSidebar",
    panelOpen: true,
  });

  Assert.ok(
    !aiWin.SidebarController.isOpen ||
      aiWin.SidebarController.currentID !== "viewGenaiChatSidebar",
    "AI chat sidebar should not be restored in AI Window"
  );

  await BrowserTestUtils.closeWindow(aiWin);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_other_sidebars_work_in_aiwindow() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["browser.ml.chat.enabled", true],
      ["browser.smartwindow.enabled", true],
    ],
  });

  const aiWin = await BrowserTestUtils.openNewBrowserWindow({ aiWindow: true });
  await aiWin.SidebarController.promiseInitialized;

  const result = await aiWin.SidebarController.show("viewHistorySidebar");
  Assert.equal(result, true, "History sidebar should open in AI Window");
  Assert.equal(
    aiWin.SidebarController.currentID,
    "viewHistorySidebar",
    "History sidebar should be the current sidebar"
  );

  aiWin.SidebarController.hide();
  await BrowserTestUtils.closeWindow(aiWin);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_aichat_hidden_in_vertical_tabs_aiwindow() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["browser.ml.chat.enabled", true],
      ["browser.smartwindow.enabled", true],
      ["sidebar.verticalTabs", true],
    ],
  });

  const aiWin = await BrowserTestUtils.openNewBrowserWindow({ aiWindow: true });
  await aiWin.SidebarController.promiseInitialized;

  const tools = aiWin.SidebarController.getTools();
  const aiChatTool = tools.find(t => t.commandID === "viewGenaiChatSidebar");

  Assert.ok(aiChatTool, "AI chat tool should be in tools list in AI Window");
  Assert.ok(aiChatTool.hidden, "AI chat tool should be hidden in AI Window");

  await BrowserTestUtils.closeWindow(aiWin);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_aichat_hidden_when_switching_to_aiwindow() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["browser.ml.chat.enabled", true],
      ["browser.smartwindow.enabled", true],
    ],
  });

  const win = await BrowserTestUtils.openNewBrowserWindow();
  await win.SidebarController.promiseInitialized;

  const showResult = await win.SidebarController.show("viewGenaiChatSidebar");
  Assert.equal(showResult, true, "AI chat sidebar opens in classic window");
  Assert.equal(
    win.SidebarController.currentID,
    "viewGenaiChatSidebar",
    "AI chat sidebar is the current sidebar"
  );

  AIWindow.toggleAIWindow(win, true);

  Assert.ok(
    !win.SidebarController.isOpen ||
      win.SidebarController.currentID !== "viewGenaiChatSidebar",
    "AI chat sidebar is closed after switching to AI window"
  );

  const tools = win.SidebarController.getTools();
  const aiChatTool = tools.find(t => t.commandID === "viewGenaiChatSidebar");
  Assert.ok(aiChatTool.hidden, "AI chat tool is hidden in AI window mode");

  AIWindow.toggleAIWindow(win, false);
  await BrowserTestUtils.closeWindow(win);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_aichat_available_when_switching_back_to_classic() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["browser.ml.chat.enabled", true],
      ["browser.smartwindow.enabled", true],
    ],
  });

  const win = await BrowserTestUtils.openNewBrowserWindow();
  await win.SidebarController.promiseInitialized;

  AIWindow.toggleAIWindow(win, true);

  let tools = win.SidebarController.getTools();
  let aiChatTool = tools.find(t => t.commandID === "viewGenaiChatSidebar");
  Assert.ok(aiChatTool.hidden, "AI chat tool is hidden in AI window mode");

  AIWindow.toggleAIWindow(win, false);

  tools = win.SidebarController.getTools();
  aiChatTool = tools.find(t => t.commandID === "viewGenaiChatSidebar");
  Assert.ok(
    !aiChatTool.hidden,
    "AI chat tool is visible after switching back to classic"
  );

  const showResult = await win.SidebarController.show("viewGenaiChatSidebar");
  Assert.equal(
    showResult,
    true,
    "AI chat sidebar opens after switching back to classic"
  );
  Assert.equal(
    win.SidebarController.currentID,
    "viewGenaiChatSidebar",
    "AI chat sidebar is the current sidebar"
  );

  win.SidebarController.hide();
  await BrowserTestUtils.closeWindow(win);
  await SpecialPowers.popPrefEnv();
});
