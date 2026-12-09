/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the input-model-select component in the sidebar Smartbar.
 */

"use strict";

add_setup(async function () {
  _clearModelsDataCacheForTesting();
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
    ],
  });
});

describe("Smartbar model select", () => {
  let mockEngineManager;
  let prefsPushed = false;

  beforeEach(() => {
    mockEngineManager = new MockEngineManager();
  });

  afterEach(async () => {
    if (prefsPushed) {
      await SpecialPowers.popPrefEnv();
      prefsPushed = false;
    }
    await mockEngineManager.cleanupMocks();
  });

  // The sidebar's one ai-window follows whichever tab is selected, so each
  // test gets a window of its own.
  describe("in the sidebar", () => {
    let sidebarWin;

    beforeEach(async () => {
      sidebarWin = null;
      await SpecialPowers.pushPrefEnv({
        set: [
          ["browser.smartwindow.firstrun.modelChoice", DEFAULT_MODEL_CHOICE_ID],
        ],
      });
      prefsPushed = true;
      sidebarWin = await openAIWindow();
    });

    afterEach(async () => {
      if (sidebarWin) {
        await BrowserTestUtils.closeWindow(sidebarWin);
      }
    });

    it("follows a default change in the full page and the sidebar", async () => {
      const browserFullpage = sidebarWin.gBrowser.selectedBrowser;

      // Open second tab with sidebar
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      // Both tabs match the default
      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;
      await waitForSelectedModel(browserFullpage, defaultModel);
      await waitForSelectedModel(browserSidebar, defaultModel);

      // Change the default model
      const newModel = FALLBACK_MODELS["1"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "1"
      );
      await waitForSelectedModel(browserFullpage, newModel);
      await waitForSelectedModel(browserSidebar, newModel);
    });

    it("keeps a tab's model switch across tab switches", async () => {
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;
      const fastModel = FALLBACK_MODELS["1"].model;

      // Tab B starts with the default and then overrides
      await waitForSelectedModel(browserSidebar, defaultModel);
      await switchSmartbarModel(browserSidebar, "1");

      // Tab A stays on the default
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, defaultModel);

      // Tab B restores its override choice
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabB);
      await waitForSelectedModel(browserSidebar, fastModel);
    });

    // Change default while override tab is focused: Override tab keeps model
    // choice and the background tab mirrors default when switching back to tab.
    it("keeps the focused tab's override when the default changes", async () => {
      // Tab A mirrors the default and tab B overrides model choice
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      // Tab B stays focused as the override tab.
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      await switchSmartbarModel(browserSidebar, "1");

      // Change the default model
      const newDefaultModel = FALLBACK_MODELS["3"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );

      // Focused override tab B does not change
      Assert.equal(
        (await getSmartbarModelSelectData(browserSidebar)).selectedModelId,
        FALLBACK_MODELS["1"].model,
        "Override tab B should keep its picked model"
      );

      // Tab A updates to the new default on switching back
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, newDefaultModel);
    });

    // Change default while tab without override is focused: Default tab choice
    // changes and the override tab restores its pick when switching back to
    // the tab.
    it("updates the focused tab without an override when the default changes", async () => {
      // Tab A overrides the default model
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);
      await switchSmartbarModel(browserSidebar, "1");

      // Tab B mirrors the default and stays focused while the default changes
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );

      // Change the default model
      const newDefaultModel = FALLBACK_MODELS["3"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );

      // Focused tab B changes to the new default
      await waitForSelectedModel(browserSidebar, newDefaultModel);

      // Background override tab A keeps its model when switching back
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["1"].model);
    });

    // Model override persists even after the global default changes to match.
    it("keeps an override after the default changes to match it", async () => {
      // Tab A overrides the default model
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);
      await switchSmartbarModel(browserSidebar, "1");

      // Tab B mirrors the default
      await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );

      // Move the default to match the override of tab A
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "1"
      );

      // Tab A keeps its override even though it now matches the default
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["1"].model);

      // Change the default model away again
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );
      // Tab A keeps the overridden model instead of following the default
      await waitForSelectedModel(browserSidebar, FALLBACK_MODELS["1"].model);
    });

    // Typing in the smartbar should not persist a model override.
    it("does not keep a model override from typing in the smartbar", async () => {
      // Tab A mirrors the default
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.com/"
      );
      Assert.ok(AIWindowUI.isSidebarOpen(sidebarWin), "Sidebar should be open");
      const browserSidebar = await waitForSidebarReady(sidebarWin);

      // Type into the smartbar without picking a model from the select
      const defaultModel = FALLBACK_MODELS[DEFAULT_MODEL_CHOICE_ID].model;
      await waitForSelectedModel(browserSidebar, defaultModel);
      await typeInSmartbar(browserSidebar, "Hello there");

      // Open tab B and change the global default
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        sidebarWin.gBrowser,
        "https://example.org/"
      );
      const newDefaultModel = FALLBACK_MODELS["3"].model;
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );
      await waitForSelectedModel(browserSidebar, newDefaultModel);

      // Tab A should mirror the new default
      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabA);
      await waitForSelectedModel(browserSidebar, newDefaultModel);

      await BrowserTestUtils.switchTab(sidebarWin.gBrowser, tabB);
      await waitForSelectedModel(browserSidebar, newDefaultModel);
    });
  });
});
