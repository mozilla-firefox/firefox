/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

useFilePrefs([
  // Closing an empty sidebar counts up this pref.
  ["browser.smartwindow.sidebar.emptyCloseCount", 0],
  ["sidebar.revamp", true],
  ["browser.ml.chat.enabled", true],
]);

describe("Smart Window sidebar", () => {
  const page = useSidebarTestWindow({ engine: true });

  add_setup(async () => {
    await page.win.SidebarController.promiseInitialized;
  });

  beforeEach(() => {
    ({ win } = page);
  });

  describe("toggle keybinding", () => {
    it("leaves the sidebar closed on the full page", () => {
      Assert.ok(!AIWindowUI.isSidebarOpen(win), "Should have sidebar closed");

      triggerSidebarToggleKeybind(win);

      Assert.ok(
        !AIWindowUI.isSidebarOpen(win),
        "Should have sidebar still closed"
      );
    });

    it("toggles the sidebar and focuses its Smartbar again", async () => {
      const { sidebarBrowser } = await page.openSidebar();
      const box = win.document.getElementById(AIWindowUI.BOX_ID);
      Assert.ok(AIWindowUI.isSidebarOpen(win), "Should have sidebar open");

      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const aiWindow = content.document.querySelector("ai-window");
        const smartbar = await ContentTaskUtils.waitForCondition(
          () => aiWindow.smartbar,
          "Wait for Smartbar to be rendered"
        );
        smartbar.inputField.blur();
        await ContentTaskUtils.waitForCondition(
          () => !smartbar.contains(aiWindow.shadowRoot?.activeElement),
          "Smartbar should be blurred before re-open"
        );
      });

      triggerSidebarToggleKeybind(win);
      await waitForAttribute(
        box,
        "collapsed",
        () => !AIWindowUI.isSidebarOpen(win),
        "Wait for the sidebar to close"
      );

      Assert.ok(!AIWindowUI.isSidebarOpen(win), "Should toggle sidebar closed");

      triggerSidebarToggleKeybind(win);
      await waitForAttribute(
        box,
        "collapsed",
        () => AIWindowUI.isSidebarOpen(win),
        "Wait for the sidebar to open"
      );

      Assert.ok(AIWindowUI.isSidebarOpen(win), "Should toggle sidebar open");
      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const aiWindow = content.document.querySelector("ai-window");
        const smartbar = aiWindow.smartbar;
        await ContentTaskUtils.waitForCondition(
          () => smartbar.contains(aiWindow.shadowRoot?.activeElement),
          "Smartbar should be focused after re-opening the sidebar"
        );
      });
    });
  });

  describe("classic sidebars in a Smart Window", () => {
    afterEach(() => {
      if (win.SidebarController.isOpen) {
        win.SidebarController.hide();
      }
    });

    it("does not open the AI chat sidebar", async () => {
      const result = await win.SidebarController.show("viewGenaiChatSidebar");

      Assert.equal(
        result,
        false,
        "AI chat sidebar should not open in AI Window"
      );
    });

    it("does not restore the AI chat sidebar", async () => {
      await win.SidebarController.updateUIState({
        command: "viewGenaiChatSidebar",
        panelOpen: true,
      });

      Assert.ok(
        !win.SidebarController.isOpen ||
          win.SidebarController.currentID !== "viewGenaiChatSidebar",
        "AI chat sidebar should not be restored in AI Window"
      );
    });

    it("opens other sidebars", async () => {
      const result = await win.SidebarController.show("viewHistorySidebar");

      Assert.equal(result, true, "History sidebar should open in AI Window");
      Assert.equal(
        win.SidebarController.currentID,
        "viewHistorySidebar",
        "History sidebar should be the current sidebar"
      );
    });
  });

  describe("with vertical tabs", () => {
    const verticalTabs = useAIWindowPerTest({
      prefs: [["sidebar.verticalTabs", true]],
    });

    beforeEach(async () => {
      await verticalTabs.win.SidebarController.promiseInitialized;
    });

    it("hides the AI chat tool", () => {
      const aiChatTool = findAIChatTool(verticalTabs.win);

      Assert.ok(
        aiChatTool,
        "AI chat tool should be in tools list in AI Window"
      );
      Assert.ok(
        aiChatTool.hidden,
        "AI chat tool should be hidden in AI Window"
      );
    });
  });

  describe("in a Classic window", () => {
    let classicWin;

    beforeEach(async () => {
      // The Smart Window the file shares would otherwise pass on its mode.
      classicWin = await BrowserTestUtils.openNewBrowserWindow({
        aiWindow: false,
      });
      await classicWin.SidebarController.promiseInitialized;
    });

    afterEach(async () => {
      if (!classicWin) {
        return;
      }
      if (AIWindow.isAIWindowActive(classicWin)) {
        AIWindow.toggleAIWindow(classicWin, false);
      }
      if (classicWin.SidebarController.isOpen) {
        classicWin.SidebarController.hide();
      }
      await BrowserTestUtils.closeWindow(classicWin);
      classicWin = null;
    });

    it("closes and hides the AI chat sidebar when switching to Smart", async () => {
      const showResult = await classicWin.SidebarController.show(
        "viewGenaiChatSidebar"
      );
      Assert.equal(showResult, true, "AI chat sidebar opens in classic window");
      Assert.equal(
        classicWin.SidebarController.currentID,
        "viewGenaiChatSidebar",
        "AI chat sidebar is the current sidebar"
      );

      AIWindow.toggleAIWindow(classicWin, true);

      Assert.ok(
        !classicWin.SidebarController.isOpen ||
          classicWin.SidebarController.currentID !== "viewGenaiChatSidebar",
        "AI chat sidebar is closed after switching to AI window"
      );
      Assert.ok(
        findAIChatTool(classicWin).hidden,
        "AI chat tool is hidden in AI window mode"
      );
    });

    it("offers the AI chat sidebar again after switching back", async () => {
      AIWindow.toggleAIWindow(classicWin, true);
      Assert.ok(
        findAIChatTool(classicWin).hidden,
        "AI chat tool is hidden in AI window mode"
      );

      AIWindow.toggleAIWindow(classicWin, false);

      Assert.ok(
        !findAIChatTool(classicWin).hidden,
        "AI chat tool is visible after switching back to classic"
      );
      const showResult = await classicWin.SidebarController.show(
        "viewGenaiChatSidebar"
      );
      Assert.equal(
        showResult,
        true,
        "AI chat sidebar opens after switching back to classic"
      );
      Assert.equal(
        classicWin.SidebarController.currentID,
        "viewGenaiChatSidebar",
        "AI chat sidebar is the current sidebar"
      );
    });
  });
});

/**
 * Presses the Smart Window sidebar's toggle shortcut.
 *
 * @param {ChromeWindow} targetWin
 */
function triggerSidebarToggleKeybind(targetWin) {
  const modifiers =
    AppConstants.platform === "macosx"
      ? { ctrlKey: true }
      : { ctrlKey: true, altKey: true };
  EventUtils.synthesizeKey("x", modifiers, targetWin);
}

/**
 * @param {ChromeWindow} targetWin
 * @returns {object|undefined} The AI chat entry of the window's sidebar tools.
 */
function findAIChatTool(targetWin) {
  return targetWin.SidebarController.getTools().find(
    t => t.commandID === "viewGenaiChatSidebar"
  );
}
