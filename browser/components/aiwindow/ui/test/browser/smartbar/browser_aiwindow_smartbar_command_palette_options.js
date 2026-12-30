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

    for (const { name, pick } of [
      { name: "click", pick: clickFirstPanelItem },
      { name: "Enter", pick: pressEnterInSmartbar },
    ]) {
      it(`completes /research on ${name} without submitting`, async () => {
        await typeInSmartbar(sidebarBrowser, "/res");
        await waitForPanelOpen(sidebarBrowser);
        await trackSmartbarCommits(sidebarBrowser);

        await pick(sidebarBrowser);

        await SpecialPowers.spawn(sidebarBrowser, [], async () => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          await ContentTaskUtils.waitForCondition(
            () =>
              smartbar.value === "/research " &&
              !smartbar.inputField.isHandlingCommands,
            "Picking /research completes the input and closes the palette"
          );
          Assert.equal(
            smartbar.inputField.selectionStart,
            smartbar.value.length,
            "The cursor is at the end of the input"
          );
        });
        Assert.equal(
          await stopTrackingSmartbarCommits(sidebarBrowser),
          0,
          "Picking /research doesn't submit anything"
        );

        const committed = promiseSmartbarCommit(sidebarBrowser);
        await typeInSmartbar(sidebarBrowser, "solar panels");
        await pressEnterInSmartbar(sidebarBrowser);

        const { action, value } = await committed;
        Assert.equal(action, "chat", "The research command goes to chat");
        Assert.equal(
          value,
          "/research solar panels",
          "The research command is submitted with its topic"
        );
      });
    }

    it("keeps the text after the command when /research is picked", async () => {
      await typeInSmartbar(sidebarBrowser, " solar panels");
      await SpecialPowers.spawn(sidebarBrowser, [], () => {
        content.document
          .querySelector("ai-window")
          .smartbar.inputField.setSelectionRange(0, 0);
      });
      await typeInSmartbar(sidebarBrowser, "/res");
      await waitForPanelOpen(sidebarBrowser);

      await pressEnterInSmartbar(sidebarBrowser);

      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        await ContentTaskUtils.waitForCondition(
          () => smartbar.value.startsWith("/research"),
          "Picking /research completes the typed command"
        );
        Assert.equal(
          smartbar.value,
          "/research solar panels",
          "The text after the command is kept with a single space"
        );
        Assert.equal(
          smartbar.inputField.selectionStart,
          "/research ".length,
          "The cursor is after the command's space"
        );
      });
    });

    it("submits the completed /research, not the typed query, on a second Enter", async () => {
      await typeInSmartbar(sidebarBrowser, "/r");
      await waitForPanelOpen(sidebarBrowser);
      await pressEnterInSmartbar(sidebarBrowser);
      await SpecialPowers.spawn(sidebarBrowser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        await ContentTaskUtils.waitForCondition(
          () => smartbar.value === "/research ",
          "Picking /research completes the input"
        );
      });
      const committed = promiseSmartbarCommit(sidebarBrowser);

      await pressEnterInSmartbar(sidebarBrowser);

      const { value } = await committed;
      Assert.equal(
        value.trim(),
        "/research",
        "The completed command is submitted instead of '/r'"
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

/**
 * Starts counting the smartbar-commit events in the page, replacing any
 * previous count.
 *
 * @param {MozBrowser} browser
 */
async function trackSmartbarCommits(browser) {
  await SpecialPowers.spawn(browser, [], () => {
    const win = content.wrappedJSObject;
    win.smartbarCommitTracking?.abort();
    const controller = new content.AbortController();
    win.smartbarCommitTracking = controller;
    win.smartbarCommitCount = 0;
    content.document.addEventListener(
      "smartbar-commit",
      () => win.smartbarCommitCount++,
      { capture: true, signal: controller.signal }
    );
  });
}

/**
 * Stops counting the smartbar-commit events and removes the listener.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<number>} smartbar-commit events since trackSmartbarCommits
 */
async function stopTrackingSmartbarCommits(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    const win = content.wrappedJSObject;
    win.smartbarCommitTracking.abort();
    const count = win.smartbarCommitCount;
    delete win.smartbarCommitTracking;
    delete win.smartbarCommitCount;
    return count;
  });
}
