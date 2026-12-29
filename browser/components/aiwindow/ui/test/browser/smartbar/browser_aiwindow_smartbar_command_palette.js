/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useWatchCommand();

describe("Smartbar command palette", () => {
  const page = useSharedAIWindow();
  let browser;

  beforeEach(() => {
    browser = page.browser;
  });

  describe("in the full page", () => {
    it("opens without the urlbar results view", async () => {
      await typeInSmartbar(browser, "/");
      await waitForPanelOpen(browser);

      const groups = await getCommandGroups(browser);
      Assert.ok(
        groups[0]?.items.some(item => item.id === "watch"),
        "The command palette opens in the full-page smartbar"
      );
      const { smartbar } = AIWindowUI.findAiWindow(browser);
      Assert.ok(
        !smartbar.view.isOpen,
        "The urlbar results view stays closed while the command palette is open"
      );
    });

    it("switches the new tab into the chat view when a command runs", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const aiWindow = content.document.querySelector("ai-window");
        Assert.ok(
          !aiWindow.classList.contains("chat-active"),
          "Full page starts on the new-tab starter view"
        );
      });
      await typeInSmartbar(browser, "/watch");
      await waitForPanelOpen(browser);

      await pressEnterInSmartbar(browser);

      const { aiWindow } = page;
      await waitForAttribute(
        aiWindow,
        "class",
        () => aiWindow.classList.contains("chat-active"),
        "Running a command switches the new tab into the chat view"
      );
    });
  });

  describe("in the sidebar", () => {
    let sidebarBrowser;

    beforeEach(async () => {
      ({ sidebarBrowser } = await page.openSidebar());
    });

    it("opens with the tasks group when / is typed", async () => {
      await typeInSmartbar(sidebarBrowser, "/");
      await waitForPanelOpen(sidebarBrowser);

      const groups = await getCommandGroups(sidebarBrowser);
      Assert.equal(groups.length, 1, "One command group is shown");
      Assert.equal(
        groups[0].headerL10nId,
        "smartbar-command-tasks-header",
        "Group has the tasks header"
      );
      Assert.ok(
        groups[0].items.some(item => item.id === "watch"),
        "The watch command is listed"
      );
    });

    it("keeps a command selected and runs it on Enter", async () => {
      await typeInSmartbar(sidebarBrowser, "/");
      await waitForPanelOpen(sidebarBrowser);
      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        const panelList = smartbar.querySelector("smartwindow-panel-list");
        Assert.equal(
          panelList.selectedItemId,
          "watch",
          "The first command is selected by default"
        );
        smartbar.inputField.view.focus();

        EventUtils.synthesizeKey("KEY_ArrowDown", {}, content);

        Assert.equal(
          panelList.selectedItemId,
          "watch",
          "ArrowDown keeps a command selected"
        );
      });
      const committed = promiseSmartbarCommit(sidebarBrowser);

      await pressEnterInSmartbar(sidebarBrowser);

      const { action, value, submitType } = await committed;
      Assert.equal(action, "chat", "Command is submitted to chat");
      Assert.equal(value, "/watch", "Command value is submitted");
      Assert.equal(submitType, "enter", "Enter key records submitType 'enter'");
    });

    it("submits a clicked command to chat", async () => {
      await typeInSmartbar(sidebarBrowser, "/");
      await waitForPanelOpen(sidebarBrowser);
      const committed = promiseSmartbarCommit(sidebarBrowser);

      await clickFirstPanelItem(sidebarBrowser);

      const { action, value, submitType } = await committed;
      Assert.equal(action, "chat", "Command is submitted to chat");
      Assert.equal(value, "/watch", "Command value is submitted");
      Assert.equal(
        submitType,
        "button",
        "Clicking a palette item records submitType 'button'"
      );
    });

    it("closes on Escape", async () => {
      await typeInSmartbar(sidebarBrowser, "/");
      await waitForPanelOpen(sidebarBrowser);

      const { smartbar } = AIWindowUI.findAiWindow(sidebarBrowser);
      const panelList = smartbar
        .querySelector("smartwindow-panel-list")
        .shadowRoot.querySelector("panel-list");
      const hidden = BrowserTestUtils.waitForEvent(panelList, "hidden");
      smartbar.inputField.view.focus();
      EventUtils.synthesizeKey("KEY_Escape", {}, sidebarBrowser.contentWindow);
      await hidden;
      Assert.ok(
        !smartbar.inputField.isHandlingCommands,
        "Escape closes the command palette"
      );
    });

    it("filters commands by the typed query", async () => {
      await typeInSmartbar(sidebarBrowser, "/wat");
      await waitForPanelOpen(sidebarBrowser);
      const groups = await getCommandGroups(sidebarBrowser);
      Assert.ok(
        groups[0]?.items.some(item => item.id === "watch"),
        "'/wat' matches the watch command"
      );

      await typeInSmartbar(sidebarBrowser, "xyz");

      Assert.deepEqual(
        await getCommandGroups(sidebarBrowser),
        [],
        "Command panel empties when nothing matches"
      );
    });

    it("inserts a line break instead of completing on Shift+Enter", async () => {
      await typeInSmartbar(sidebarBrowser, "/wa");
      await waitForPanelOpen(sidebarBrowser);

      await pressEnterInSmartbar(sidebarBrowser, { shiftKey: true });

      const { value, lines } = await getSmartbarState(sidebarBrowser);
      Assert.ok(
        !value.startsWith("/watch "),
        "Shift+Enter does not complete the command"
      );
      Assert.equal(lines, 2, "Shift+Enter inserts a line break");
    });
  });
});
