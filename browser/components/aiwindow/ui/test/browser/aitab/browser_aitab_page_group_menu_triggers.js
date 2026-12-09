/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The "Create AI Tab" entries in page and tab group context menus: when they
 * show, and the page activating one creates while the selected tab shows its
 * progress.
 */

"use strict";

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const TEST_URL = "https://example.com/";
const TEST_URL2 = "https://example.org/";
// A page with real body content, needed to synthesize a contextmenu event.
const TEST_PAGE_URL =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartbar/test_context_url_page.html";

async function openPageContextMenu(win) {
  const menu = win.document.getElementById("contentAreaContextMenu");
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  await BrowserTestUtils.synthesizeMouseAtCenter(
    "p",
    { type: "contextmenu", button: 2 },
    win.gBrowser.selectedBrowser
  );
  await shown;
  return menu;
}

async function openTabGroupMenu(win, group) {
  const { panel } = win.gBrowser.tabGroupMenu;
  const shown = BrowserTestUtils.waitForPopupEvent(panel, "shown");
  win.gBrowser.tabGroupMenu.openEditModal(group);
  await shown;
  return panel;
}

async function clickAndWaitForHidden(panel, button, win) {
  const hidden = BrowserTestUtils.waitForPopupEvent(panel, "hidden");
  EventUtils.synthesizeMouseAtCenter(button, {}, win);
  await hidden;
}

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

  it("hides all three entries when the menu pref is off", async () => {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.aitab.menus", false]],
    });
    try {
      const tab = await BrowserTestUtils.openNewForegroundTab(
        gWin.gBrowser,
        TEST_PAGE_URL
      );
      const tabMenu = await openTabContextMenu(gWin, tab);
      Assert.ok(
        gWin.document.getElementById("context_createAITab").hidden,
        "The tab menu entry is hidden"
      );
      await hidePopupAndWait(tabMenu);

      const pageMenu = await openPageContextMenu(gWin);
      Assert.ok(
        gWin.document.getElementById("context-create-aitab").hidden,
        "The page menu entry is hidden"
      );
      await hidePopupAndWait(pageMenu);

      const group = gWin.gBrowser.addTabGroup([tab]);
      const groupMenu = await openTabGroupMenu(gWin, group);
      Assert.ok(
        gWin.document.getElementById("tabGroupEditor_createAITab").hidden,
        "The tab group menu entry is hidden"
      );
      await hidePopupAndWait(groupMenu);
    } finally {
      await SpecialPowers.popPrefEnv();
    }
  });

  describe("page context menu", () => {
    describe("on an http page", () => {
      let gMenu;

      beforeEach(async () => {
        await BrowserTestUtils.openNewForegroundTab(
          gWin.gBrowser,
          TEST_PAGE_URL
        );
        gMenu = await openPageContextMenu(gWin);
      });

      it("shows the entry", async () => {
        Assert.ok(
          !gWin.document.getElementById("context-create-aitab").hidden,
          "Create AI Tab is shown on an http page"
        );
        await hidePopupAndWait(gMenu);
      });

      it("creates a Smart Page from the current URL and offers to open it in the infobar", async () => {
        const tab = await activateAndWaitForAITabCreation(gWin, () =>
          activateItemAndWait(
            gMenu,
            gWin.document.getElementById("context-create-aitab")
          )
        );
        await assertAITabCreatedFrom(tab, [TEST_PAGE_URL], gMockEngineManager);
      });
    });
  });

  describe("tab group menu", () => {
    describe("for a group with http tabs", () => {
      let gPanel;

      beforeEach(async () => {
        const tab1 = await BrowserTestUtils.openNewForegroundTab(
          gWin.gBrowser,
          TEST_URL
        );
        const tab2 = await BrowserTestUtils.openNewForegroundTab(
          gWin.gBrowser,
          TEST_URL2
        );
        const group = gWin.gBrowser.addTabGroup([tab1, tab2]);
        gPanel = await openTabGroupMenu(gWin, group);
      });

      it("shows the entry", async () => {
        Assert.ok(
          !gWin.document.getElementById("tabGroupEditor_createAITab").hidden,
          "Create AI Tab is shown for the group"
        );
        await hidePopupAndWait(gPanel);
      });

      it("creates a Smart Page from every tab's URL and offers to open it in the infobar", async () => {
        const tab = await activateAndWaitForAITabCreation(gWin, () =>
          clickAndWaitForHidden(
            gPanel,
            gWin.document.getElementById("tabGroupEditor_createAITab"),
            gWin
          )
        );
        await assertAITabCreatedFrom(
          tab,
          [TEST_URL2, TEST_URL],
          gMockEngineManager
        );
      });
    });
  });
});
