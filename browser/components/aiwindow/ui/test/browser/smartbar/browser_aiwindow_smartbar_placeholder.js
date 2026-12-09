/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the smartbar placeholder hints animation.
 */

"use strict";

let win;

add_setup(async function () {
  const mockEngineManager = new MockEngineManager();
  registerCleanupFunction(async () => {
    await mockEngineManager.cleanupMocks();
  });
  win = await openSharedAIWindow();
});

describe("Smartbar placeholder animation", () => {
  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
  });

  it("animates in the full page", async () => {
    const animates = await getPlaceholderAnimation(
      win.gBrowser.selectedBrowser
    );

    Assert.ok(animates, "Smartbar placeholder should animate");
  });

  describe("in the sidebar", () => {
    afterEach(() => {
      AIWindowUI.closeSidebar(win);
    });

    it("does not animate", async () => {
      const { sidebarBrowser } = await openAIWindowSidebar(win);

      const animates = await getPlaceholderAnimation(sidebarBrowser);

      Assert.ok(!animates, "Smartbar placeholder should not animate");
    });

    it("does not animate after browsing from the full page", async () => {
      const fullPageAnimates = await getPlaceholderAnimation(
        win.gBrowser.selectedBrowser
      );
      Assert.ok(fullPageAnimates, "Smartbar placeholder should animate");

      const { sidebarBrowser } = await openAIWindowSidebar(win);

      const animates = await getPlaceholderAnimation(sidebarBrowser);
      Assert.ok(!animates, "Smartbar placeholder should not animate");
    });
  });
});

/**
 * @param {MozBrowser} browser - The browser showing ai-window.
 * @returns {Promise<boolean>} Whether the Smartbar placeholder animates.
 */
async function getPlaceholderAnimation(browser) {
  return SpecialPowers.spawn(
    browser,
    [],
    () =>
      content.document
        .querySelector("ai-window")
        .smartbar.querySelector("moz-multiline-editor").showPlaceholderAnimation
  );
}
