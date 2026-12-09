/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * When "Use Smart Window by default" is on, Cmd/Ctrl+N opens a Smart Window
 * regardless of whether the current window is a Smart Window or Classic Window.
 */
describe("Cmd+N with Smart Window as the default window", () => {
  let restoreSignIn;

  usePrefs([[PREF_IS_DEFAULT_WINDOW, true]]);

  beforeEach(() => {
    restoreSignIn = skipSignIn();
  });

  afterEach(async () => {
    await closeTestWindows();
    restoreSignIn?.();
    restoreSignIn = null;
  });

  it("opens a Smart Window from a Classic Window", async () => {
    const classicWin = closeAfterTest(
      await BrowserTestUtils.openNewBrowserWindow()
    );
    Assert.ok(
      !classicWin.document.documentElement.hasAttribute("ai-window"),
      "Opener is a classic window"
    );

    const newWin = await openWindowWithCmdN(classicWin);

    Assert.ok(
      newWin.document.documentElement.hasAttribute("ai-window"),
      "Cmd+N from a Classic Window opens a Smart Window when default pref is on"
    );
  });

  it("opens a Smart Window from a Smart Window", async () => {
    const smartWin = closeAfterTest(await openAIWindow());

    const newWin = await openWindowWithCmdN(smartWin);

    Assert.ok(
      newWin.document.documentElement.hasAttribute("ai-window"),
      "Cmd+N from a Smart Window opens a Smart Window when default pref is on"
    );
  });
});

/**
 * Runs the new window command in `opener` and waits for the new window to be
 * flagged as a Smart Window, so a Classic one fails on the timeout.
 *
 * @param {ChromeWindow} opener
 * @returns {Promise<ChromeWindow>} The new window, closed after the test.
 */
async function openWindowWithCmdN(opener) {
  const newWinPromise = BrowserTestUtils.waitForNewWindow();
  opener.document.getElementById("cmd_newNavigator").doCommand();
  const newWin = closeAfterTest(await newWinPromise);
  await BrowserTestUtils.waitForMutationCondition(
    newWin.document.documentElement,
    { attributes: true },
    () => newWin.document.documentElement.hasAttribute("ai-window")
  );
  return newWin;
}
