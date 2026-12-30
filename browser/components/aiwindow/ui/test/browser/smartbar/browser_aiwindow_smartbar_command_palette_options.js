/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useWatchCommand();

describe("Smartbar command palette options", () => {
  const page = useSharedAIWindow();
  let sidebarBrowser;

  beforeEach(async () => {
    ({ sidebarBrowser } = await page.openSidebar());
  });

  describe("with the agent disabled", () => {
    usePrefs([["browser.smartwindow.agent.enabled", false]]);

    it("stays closed when / is typed", async () => {
      await typeInSmartbar(sidebarBrowser, "/");

      const { smartbar } = AIWindowUI.findAiWindow(sidebarBrowser);
      Assert.ok(
        !smartbar.inputField.isHandlingCommands,
        "Command palette stays closed when the agent pref is disabled"
      );
      Assert.deepEqual(
        await getCommandGroups(sidebarBrowser),
        [],
        "The palette lists no commands"
      );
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
