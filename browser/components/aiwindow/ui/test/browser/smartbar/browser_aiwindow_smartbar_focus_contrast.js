/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests the Smartbar focus indicator with the accessibility theme, which
 * means forced colors on Windows and an increased contrast preference
 * elsewhere. The theme is set once for the file, since switching it restyles
 * every window.
 */

"use strict";

let browser;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({ set: [["ui.useAccessibilityTheme", 1]] });
  const win = await openSharedAIWindow();
  browser = win.gBrowser.selectedBrowser;
});

describe("Smartbar focus with the accessibility theme", () => {
  let forcedColors;
  let focusOutlineColor;

  beforeEach(async () => {
    await resetSmartbar(browser);
    let prefersContrast;
    ({ prefersContrast, forcedColors, focusOutlineColor } =
      await SpecialPowers.spawn(browser, [], async () => {
        const aiWindowElement = content.document.querySelector("ai-window");
        const smartbar = await ContentTaskUtils.waitForCondition(
          () => aiWindowElement.smartbar,
          "Wait for Smartbar to be rendered"
        );
        const probe = content.document.createElement("div");
        probe.style.outlineColor = "var(--focus-outline-color)";
        smartbar.querySelector(".urlbar-background").append(probe);
        const color = content.getComputedStyle(probe).outlineColor;
        probe.remove();
        return {
          prefersContrast: content.matchMedia("(prefers-contrast)").matches,
          forcedColors: content.matchMedia("(forced-colors)").matches,
          focusOutlineColor: color,
        };
      }));
    Assert.ok(prefersContrast, "Sanity check: a contrast mode is active");
  });

  it("shows a focus indicator on script focus", async () => {
    const { outline, border, blurredBorder } = await focusSmartbar(
      browser,
      "script"
    );

    Assert.ok(
      isVisibleOutline(outline) || border != blurredBorder,
      "Focus indicator after script focus"
    );
    if (!forcedColors) {
      Assert.equal(
        outline.color,
        focusOutlineColor,
        "The ring uses the focus outline color after script focus"
      );
    }
  });

  it("shows a focus indicator on mouse focus", async () => {
    const { outline, border, blurredBorder } = await focusSmartbar(
      browser,
      "mouse"
    );

    Assert.ok(
      isVisibleOutline(outline) || border != blurredBorder,
      "Focus indicator after mouse focus"
    );
    if (!forcedColors) {
      Assert.equal(
        outline.color,
        focusOutlineColor,
        "The ring uses the focus outline color after mouse focus"
      );
    }
  });

  it("shows a focus indicator on keyboard focus", async () => {
    const { outline, border, blurredBorder } = await focusSmartbar(
      browser,
      "keyboard"
    );

    Assert.ok(
      isVisibleOutline(outline) || border != blurredBorder,
      "Focus indicator after keyboard focus"
    );
    if (!forcedColors) {
      Assert.equal(
        outline.color,
        focusOutlineColor,
        "The ring uses the focus outline color after keyboard focus"
      );
    }
  });
});
