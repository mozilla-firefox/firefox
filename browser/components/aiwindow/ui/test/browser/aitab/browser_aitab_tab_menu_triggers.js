/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The "Create AI Tab" entries in tab context menus: when they show, and the
 * page activating one creates while the selected tab shows its progress.
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AITabStore:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs",
});

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const TEST_URL = "https://example.com/";
const OTHER_URL = "https://example.org/";

describe("Create AI Tab menu triggers in a Smart Window", () => {
  let gWin;
  let gRestoreSignIn;
  let gMockEngineManager;

  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv({
      set: [
        ["browser.smartwindow.aitab.enabled", true],
        ["browser.smartwindow.aitab.menus", true],
      ],
    });
    // The prompts mocked by ../head.js lack the ones generateAITab loads.
    _setRemoteClientForTesting({
      get: async () => [...MOCK_RS_RECORDS, ...AITAB_GENERATION_RECORDS],
    });
    gRestoreSignIn = skipSignIn();
    gMockEngineManager = new MockEngineManager();
    gWin = await openAIWindow();
  });

  afterEach(async () => {
    // Unanswered requests hold suspended async chains that keep the window
    // from being GC'd.
    await gMockEngineManager.cleanupMocks();
    gRestoreSignIn();
    await BrowserTestUtils.closeWindow(gWin);
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
    await SpecialPowers.popPrefEnv();
  });

  describe("tab context menu", () => {
    describe("on an http tab", () => {
      let gTab;
      let gMenu;

      beforeEach(async () => {
        gTab = await BrowserTestUtils.openNewForegroundTab(
          gWin.gBrowser,
          TEST_URL
        );
        gMenu = await openTabContextMenu(gWin, gTab);
      });

      it("shows the entry", async () => {
        Assert.ok(
          !gWin.document.getElementById("context_createAITab").hidden,
          "Create AI Tab is shown for an http tab"
        );
        await hidePopupAndWait(gMenu);
      });

      it("creates a Smart Page from the tab's URL and offers to open it in the infobar", async () => {
        const tab = await activateAndWaitForAITabCreation(gWin, () =>
          activateItemAndWait(
            gMenu,
            gWin.document.getElementById("context_createAITab")
          )
        );
        await assertAITabCreatedFrom(tab, [TEST_URL], gMockEngineManager);
      });
    });

    describe("on a non-http tab", () => {
      it("hides the entry", async () => {
        // The Smart Window's initial tab is a chrome page.
        const menu = await openTabContextMenu(gWin, gWin.gBrowser.selectedTab);
        Assert.ok(
          gWin.document.getElementById("context_createAITab").hidden,
          "Create AI Tab is hidden for a non-http tab"
        );
        await hidePopupAndWait(menu);
      });
    });

    describe("with the AI Tab pref off", () => {
      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["browser.smartwindow.aitab.enabled", false]],
        });
      });

      afterEach(async () => {
        await SpecialPowers.popPrefEnv();
      });

      it("hides the entry", async () => {
        const tab = await BrowserTestUtils.openNewForegroundTab(
          gWin.gBrowser,
          TEST_URL
        );
        const menu = await openTabContextMenu(gWin, tab);
        Assert.ok(
          gWin.document.getElementById("context_createAITab").hidden,
          "Create AI Tab is hidden when the AI Tab pref is off"
        );
        await hidePopupAndWait(menu);
      });
    });
  });

  describe("Smart Page creation", () => {
    let gTab;
    let gCreate;

    beforeEach(async () => {
      gTab = await BrowserTestUtils.openNewForegroundTab(
        gWin.gBrowser,
        TEST_URL
      );
      gCreate = sinon.spy(AITabStore, "create");
    });

    afterEach(() => {
      gCreate.restore();
    });

    it("stops when Stop is clicked", async () => {
      const created = AIWindow.createAITab(gWin, [TEST_URL], "tab_list");
      await gMockEngineManager.captureRequest({ purpose: "aitab" });
      const bar = getAITabNotification(gTab, "aitab-creating");
      await TestUtils.waitForCondition(
        () => !bar._clickjackingDelayActive,
        "Wait for the infobar buttons to accept clicks"
      );
      bar.buttonContainer
        .querySelector(
          'moz-button[data-l10n-id="smartwindow-aitab-creating-notification-stop"]'
        )
        .click();
      await created;
      Assert.ok(
        !getAITabNotification(gTab, "aitab-creating"),
        "The creating infobar closes"
      );
      Assert.ok(
        !getAITabNotification(gTab, "aitab-ready"),
        "No ready infobar appears"
      );
      Assert.ok(gCreate.notCalled, "No page is saved");
    });

    it("stops when the tab is closed", async () => {
      const created = AIWindow.createAITab(gWin, [TEST_URL], "tab_list");
      await gMockEngineManager.captureRequest({ purpose: "aitab" });
      BrowserTestUtils.removeTab(gTab);
      await created;
      Assert.ok(gCreate.notCalled, "No page is saved");
    });

    it("closes the infobar when it fails", async () => {
      const created = AIWindow.createAITab(gWin, [TEST_URL], "tab_list");
      const { reject } = await gMockEngineManager.captureRequest({
        purpose: "aitab",
      });
      reject(new Error("Generation failed"));
      await created;
      Assert.ok(
        !getAITabNotification(gTab, "aitab-creating"),
        "The creating infobar closes"
      );
      Assert.ok(
        !getAITabNotification(gTab, "aitab-ready"),
        "No ready infobar appears"
      );
      Assert.ok(gCreate.notCalled, "No page is saved");
    });

    it("keeps going when the tab navigates", async () => {
      const created = AIWindow.createAITab(gWin, [TEST_URL], "tab_list");
      const { respond } = await gMockEngineManager.captureRequest({
        purpose: "aitab",
      });
      BrowserTestUtils.startLoadingURIString(gTab.linkedBrowser, OTHER_URL);
      await BrowserTestUtils.browserLoaded(
        gTab.linkedBrowser,
        false,
        OTHER_URL
      );
      Assert.ok(
        getAITabNotification(gTab, "aitab-creating"),
        "The creating infobar stays"
      );
      respond(JSON.stringify(makeAITabSurface("Page from tabs")));
      await created;
      Assert.ok(
        getAITabNotification(gTab, "aitab-ready"),
        "The ready infobar appears"
      );
      Assert.ok(gCreate.calledOnce, "The page is saved");
    });
  });
});

describe("Create AI Tab menu triggers in a classic window", () => {
  let gTab;

  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv({
      set: [
        ["browser.smartwindow.aitab.enabled", true],
        ["browser.smartwindow.aitab.menus", true],
      ],
    });
    gTab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TEST_URL);
  });

  afterEach(async () => {
    BrowserTestUtils.removeTab(gTab);
    await SpecialPowers.popPrefEnv();
  });

  it("hides the entry in the tab context menu", async () => {
    const menu = await openTabContextMenu(window, gTab);
    Assert.ok(
      window.document.getElementById("context_createAITab").hidden,
      "Create AI Tab is hidden in a classic window"
    );
    await hidePopupAndWait(menu);
  });
});
