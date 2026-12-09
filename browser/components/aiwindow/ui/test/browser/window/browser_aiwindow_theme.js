/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

function hasBrightText(win) {
  return win.document.documentElement.hasAttribute("lwtheme-brighttext");
}

describe("AI window theme", () => {
  describe("with the OS in light mode", () => {
    const page = useAIWindowPerTest({
      prefs: [["ui.systemUsesDarkTheme", 0]],
    });

    it("should follow OS light mode", () => {
      Assert.ok(
        !hasBrightText(page.win),
        "AI window should not have brighttext when OS is light"
      );
    });
  });

  describe("with the OS in dark mode", () => {
    const page = useAIWindowPerTest({
      prefs: [["ui.systemUsesDarkTheme", 1]],
    });

    it("should follow OS dark mode", () => {
      Assert.ok(
        hasBrightText(page.win),
        "AI window should have brighttext when OS is dark"
      );
    });
  });
});
