/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smart Window disclaimer", () => {
  let aiWindow;

  beforeEach(async () => {
    aiWindow = await openOnlyAIWindowTab(win);
    await aiWindow.updateComplete;
  });

  it("is not shown in full page mode", () => {
    Assert.strictEqual(
      aiWindow.shadowRoot.querySelector(".disclaimer"),
      null,
      "Disclaimer should NOT exist in full page mode"
    );
  });

  it("is shown when showDisclaimer is set", async () => {
    aiWindow.showDisclaimer = true;

    await waitForDisclaimer(aiWindow, true);
  });

  describe("once shown", () => {
    beforeEach(async () => {
      aiWindow.showDisclaimer = true;
      await waitForDisclaimer(aiWindow, true);
    });

    it("is removed when showDisclaimer is cleared", async () => {
      aiWindow.showDisclaimer = false;

      await waitForDisclaimer(aiWindow, false);
    });
  });
});

/**
 * Waits for the ai-window's disclaimer to be rendered or removed.
 *
 * @param {Element} aiWindow
 * @param {boolean} shown - Whether to wait for it to be rendered
 */
function waitForDisclaimer(aiWindow, shown) {
  return BrowserTestUtils.waitForMutationCondition(
    aiWindow.shadowRoot,
    { childList: true, subtree: true },
    () => !!aiWindow.shadowRoot.querySelector(".disclaimer") === shown
  );
}
