/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("smartbar-glow", () => {
  let aiWin;

  beforeEach(async () => {
    // The glow sets :host { display: none } under prefers-reduced-motion,
    // which zeroes the host size and stops the animation tick (so the path
    // never draws). CI runs with reduced motion enabled, so force
    // no-preference here to exercise the glow.
    await SpecialPowers.pushPrefEnv({
      set: [["ui.prefersReducedMotion", 0]],
    });
    aiWin = await openAIWindow();
  });

  afterEach(async () => {
    if (aiWin) {
      await BrowserTestUtils.closeWindow(aiWin);
      aiWin = null;
    }
    await SpecialPowers.popPrefEnv();
  });

  it("renders with a populated path", async () => {
    const browser = aiWin.gBrowser.selectedBrowser;
    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);

    const glow = smartbar.querySelector("smartwindow-smartbar-glow");
    await glow.updateComplete;
    Assert.ok(glow, "smartbar-glow rendered as a child of moz-smartbar");

    Assert.equal(
      glow.referenceElement,
      smartbar.querySelector(".urlbar-background"),
      "SmartbarInput wired referenceElement to .urlbar-background"
    );

    const path = glow.shadowRoot.querySelector(".glow-path");
    Assert.ok(path, "shadow root contains the .glow-path element");

    await waitForAttribute(
      path,
      "d",
      () => path.getAttribute("d"),
      "path d attribute populates after first tick"
    );
    const d = path.getAttribute("d");
    Assert.ok(
      d.startsWith("M") && d.endsWith("Z"),
      `path d looks like a closed polygon: ${d.slice(0, 40)}`
    );
  });

  it("tracks the cursor once the smartbar is no longer focused", async () => {
    const browser = aiWin.gBrowser.selectedBrowser;
    const win = browser.contentWindow;
    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
    const glow = smartbar.querySelector("smartwindow-smartbar-glow");
    await glow.updateComplete;
    const path = glow.shadowRoot.querySelector(".glow-path");
    const bar = smartbar.querySelector(".urlbar-background");

    smartbar.inputField.blur();
    Assert.ok(!smartbar.focused, "The Smartbar is unfocused");

    await waitForAttribute(
      path,
      "d",
      () => path.getAttribute("d"),
      "path d populated"
    );

    const { windowUtils } = win;
    windowUtils.advanceTimeAndRefresh(0);
    try {
      await moveCursor(win, 1, 1);
      windowUtils.advanceTimeAndRefresh(100);
      const leftAtRest = path.getBBox().x;

      const { left, top, width, height } = bar.getBoundingClientRect();
      await moveCursor(win, left + width * 0.85, top + height / 2);
      windowUtils.advanceTimeAndRefresh(100);

      Assert.greater(
        path.getBBox().x,
        leftAtRest,
        "The glow moves right toward the cursor on the unfocused Smartbar"
      );
    } finally {
      windowUtils.restoreNormalRefresh();
    }
  });
});

/**
 * Moves the cursor and waits until the page receives the mousemove event.
 *
 * @param {Window} win
 * @param {number} x - Horizontal coordinate within the window.
 * @param {number} y - Vertical coordinate within the window.
 */
async function moveCursor(win, x, y) {
  const moved = BrowserTestUtils.waitForEvent(win, "mousemove");
  EventUtils.synthesizeMouseAtPoint(x, y, { type: "mousemove" }, win);
  await moved;
}
