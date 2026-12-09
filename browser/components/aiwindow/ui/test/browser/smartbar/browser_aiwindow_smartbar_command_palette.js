/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const SUPPORTED_REGIONS_PREF = "browser.smartwindow.agent.supportedRegions";
const TEST_REGION = "US";
const TEST_MARKETS = JSON.stringify([[TEST_REGION, ["en-*"]]]);

useFilePrefs([
  ["browser.smartwindow.agent.enabled", true],
  [SUPPORTED_REGIONS_PREF, TEST_MARKETS],
]);

add_setup(async function () {
  const originalRegion = Region.home;
  Region._setHomeRegion(TEST_REGION, false);
  registerCleanupFunction(() => {
    Region._setHomeRegion(originalRegion, false);
  });
});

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
      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        await ContentTaskUtils.waitForCondition(
          () => !smartbar.view?.isOpen,
          "The urlbar results view stays closed while the command palette is open"
        );
      });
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
        await ContentTaskUtils.waitForCondition(
          () => panelList.selectedItemId === "watch",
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

      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        smartbar.inputField.view.focus();
        EventUtils.synthesizeKey("KEY_Escape", {}, content);

        await ContentTaskUtils.waitForCondition(
          () => smartbar.inputField.isHandlingCommands === false,
          "Escape closes the command palette"
        );
      });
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

      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const panelList = content.document
          .querySelector("ai-window")
          .smartbar.querySelector("smartwindow-panel-list");
        await ContentTaskUtils.waitForCondition(
          () => !panelList.groups.length,
          "Command panel empties when nothing matches"
        );
      });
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

    describe("with loads and searches stubbed", () => {
      beforeEach(async () => {
        await stubLoadURL(sidebarBrowser, { captureURL: true });
        await stubOpenSERP(sidebarBrowser);
        await typeInSmartbar(sidebarBrowser, "/wa");
        await waitForPanelOpen(sidebarBrowser);
      });

      it("does not complete the command on Ctrl+Enter", async () => {
        await pressEnterInSmartbar(sidebarBrowser, { ctrlKey: true });

        const { value } = await getSmartbarState(sidebarBrowser);
        Assert.ok(
          !value.startsWith("/watch "),
          "ctrlKey+Enter does not complete the command"
        );
      });

      it("does not complete the command on Alt+Enter", async () => {
        await pressEnterInSmartbar(sidebarBrowser, { altKey: true });

        const { value } = await getSmartbarState(sidebarBrowser);
        Assert.ok(
          !value.startsWith("/watch "),
          "altKey+Enter does not complete the command"
        );
      });

      it("does not complete the command on Meta+Enter", async () => {
        await pressEnterInSmartbar(sidebarBrowser, { metaKey: true });

        const { value } = await getSmartbarState(sidebarBrowser);
        Assert.ok(
          !value.startsWith("/watch "),
          "metaKey+Enter does not complete the command"
        );
      });
    });

    it("stops handling input for an unknown command", async () => {
      await typeInSmartbar(sidebarBrowser, "/wats");

      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        await ContentTaskUtils.waitForCondition(
          () => smartbar.inputField.isHandlingCommands === false,
          "Unknown '/wats' does not keep the command palette handling input"
        );
      });
    });

    it("classifies a command with text as chat", async () => {
      await typeInSmartbar(sidebarBrowser, "/watch watch the price");

      await waitForSmartbarAction(sidebarBrowser, "chat");
    });

    it("does not navigate when a command with text is submitted", async () => {
      await stubLoadURL(sidebarBrowser, { captureURL: true });
      await typeInSmartbar(sidebarBrowser, "/watch watch the price");

      await submitSmartbar(sidebarBrowser, { action: null });

      const { called } = await getStubLoadURLResult(sidebarBrowser);
      Assert.ok(!called, "Submitting a '/command' does not navigate Go");
    });

    describe("with the agent disabled", () => {
      usePrefs([["browser.smartwindow.agent.enabled", false]]);

      it("stays closed when / is typed", async () => {
        await typeInSmartbar(sidebarBrowser, "/");

        await SpecialPowers.spawn(sidebarBrowser, [], async () => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          const panelList = smartbar.querySelector("smartwindow-panel-list");
          await ContentTaskUtils.waitForCondition(
            () =>
              !panelList.groups.length &&
              smartbar.inputField.isHandlingCommands === false,
            "Command palette stays closed when the agent pref is disabled"
          );
        });
      });
    });

    // A mock "fr" locale where the watch command is localized as
    // "/surveiller".
    describe("in another locale", () => {
      usePrefs([
        [SUPPORTED_REGIONS_PREF, JSON.stringify([["US", ["en-*", "fr"]]])],
      ]);
      let restoreLocale;

      beforeEach(async () => {
        restoreLocale = await setLocalizedWatchKeywords(
          "fr",
          "surveiller, guetter"
        );
      });

      afterEach(async () => {
        restoreLocale?.();
        restoreLocale = null;
      });

      it("labels the command with its first localized keyword", async () => {
        await typeInSmartbar(sidebarBrowser, "/");
        await waitForPanelOpen(sidebarBrowser);

        const groups = await getCommandGroups(sidebarBrowser);
        const watch = groups[0]?.items.find(item => item.id === "watch");
        Assert.equal(
          watch?.label,
          "/surveiller",
          "The palette labels the command with its first localized keyword"
        );
      });

      it("filters commands by a localized keyword", async () => {
        await typeInSmartbar(sidebarBrowser, "/gue");
        await waitForPanelOpen(sidebarBrowser);

        const groups = await getCommandGroups(sidebarBrowser);
        Assert.ok(
          groups[0]?.items.some(item => item.id === "watch"),
          "'/gue' matches the watch command through a localized keyword"
        );
      });

      it("filters commands by the English keyword", async () => {
        await typeInSmartbar(sidebarBrowser, "/wat");
        await waitForPanelOpen(sidebarBrowser);

        const groups = await getCommandGroups(sidebarBrowser);
        Assert.ok(
          groups[0]?.items.some(item => item.id === "watch"),
          "'/wat' still matches the watch command in another locale"
        );
      });

      it("submits the localized keyword on Enter", async () => {
        await typeInSmartbar(sidebarBrowser, "/");
        await waitForPanelOpen(sidebarBrowser);
        const committed = promiseSmartbarCommit(sidebarBrowser);

        await pressEnterInSmartbar(sidebarBrowser);

        const { value } = await committed;
        Assert.equal(
          value,
          "/surveiller",
          "Picking the command submits its localized keyword"
        );
      });
    });

    describe("with research enabled", () => {
      usePrefs([["browser.smartwindow.research.enabled", true]]);

      it("lists /research after /watch", async () => {
        await typeInSmartbar(sidebarBrowser, "/");
        await waitForPanelOpen(sidebarBrowser);

        const groups = await getCommandGroups(sidebarBrowser);
        Assert.deepEqual(
          groups.flatMap(group => group.items.map(item => item.id)),
          ["watch", "research"],
          "The palette lists /research after /watch when research is enabled"
        );
      });
    });

    describe("with research disabled", () => {
      usePrefs([["browser.smartwindow.research.enabled", false]]);

      it("only lists /watch", async () => {
        await typeInSmartbar(sidebarBrowser, "/");
        await waitForPanelOpen(sidebarBrowser);

        const groups = await getCommandGroups(sidebarBrowser);
        Assert.deepEqual(
          groups.flatMap(group => group.items.map(item => item.id)),
          ["watch"],
          "The palette only lists /watch when research is disabled"
        );
      });
    });
  });
});

/**
 * Reads the command panel's groups
 *
 * @param {MozBrowser} browser
 * @returns {Promise<Array>} panel groups
 */
async function getCommandGroups(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindow = content.document.querySelector("ai-window");
    const smartbar = aiWindow.smartbar;
    const panelList = smartbar.querySelector("smartwindow-panel-list");
    return panelList.groups;
  });
}

/**
 * Focuses the Smartbar editor and presses Enter.
 *
 * @param {MozBrowser} browser
 * @param {object} [modifiers] - Modifier keys to hold, e.g. `{ shiftKey: true }`.
 */
async function pressEnterInSmartbar(browser, modifiers = {}) {
  await SpecialPowers.spawn(browser, [modifiers], async keyModifiers => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    smartbar.inputField.view.focus();
    EventUtils.synthesizeKey("KEY_Enter", keyModifiers, content);
  });
}

/**
 * @param {MozBrowser} browser
 * @returns {Promise<{value: string, lines: number}>} The Smartbar's value and
 *   the number of lines in its editor.
 */
async function getSmartbarState(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    return {
      value: smartbar.value,
      lines: smartbar.inputField.view.state.doc.childCount,
    };
  });
}
