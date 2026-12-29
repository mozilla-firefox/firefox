/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The "Create AI Tab" entries in page and tab group context menus: when they
 * show, and the page activating one creates while the window shows its
 * progress.
 */

"use strict";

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
  const page = useSharedAITabWindow({ engine: true });

  describe("with the menu pref off", () => {
    usePrefs([["browser.smartwindow.aitab.menus", false]]);

    it("hides all three entries when the menu pref is off", async () => {
      const tab = await BrowserTestUtils.openNewForegroundTab(
        page.win.gBrowser,
        TEST_PAGE_URL
      );
      const tabMenu = await openTabContextMenu(page.win, tab);
      Assert.ok(
        page.win.document.getElementById("context_createAITab").hidden,
        "The tab menu entry is hidden"
      );
      await hidePopupAndWait(tabMenu);

      const pageMenu = await openPageContextMenu(page.win);
      Assert.ok(
        page.win.document.getElementById("context-create-aitab").hidden,
        "The page menu entry is hidden"
      );
      await hidePopupAndWait(pageMenu);

      const group = page.win.gBrowser.addTabGroup([tab]);
      const groupMenu = await openTabGroupMenu(page.win, group);
      Assert.ok(
        page.win.document.getElementById("tabGroupEditor_createAITab").hidden,
        "The tab group menu entry is hidden"
      );
      await hidePopupAndWait(groupMenu);
    });
  });

  describe("page context menu", () => {
    describe("on an http page", () => {
      let gMenu;

      beforeEach(async () => {
        await BrowserTestUtils.openNewForegroundTab(
          page.win.gBrowser,
          TEST_PAGE_URL
        );
        gMenu = await openPageContextMenu(page.win);
      });

      it("shows the entry", async () => {
        Assert.ok(
          !page.win.document.getElementById("context-create-aitab").hidden,
          "Create AI Tab is shown on an http page"
        );
        await hidePopupAndWait(gMenu);
      });

      it("creates a Smart Page from the current URL and offers to open it in the infobar", async () => {
        await activateAndWaitForAITabCreation(page.win, () =>
          activateItemAndWait(
            gMenu,
            page.win.document.getElementById("context-create-aitab")
          )
        );
        await assertAITabCreatedFrom(page.win, [TEST_PAGE_URL], page.engine);
      });
    });
  });

  describe("tab group menu", () => {
    describe("for a group with http tabs", () => {
      let gPanel;

      beforeEach(async () => {
        const tab1 = await BrowserTestUtils.openNewForegroundTab(
          page.win.gBrowser,
          TEST_URL
        );
        const tab2 = await BrowserTestUtils.openNewForegroundTab(
          page.win.gBrowser,
          TEST_URL2
        );
        const group = page.win.gBrowser.addTabGroup([tab1, tab2]);
        gPanel = await openTabGroupMenu(page.win, group);
      });

      it("shows the entry", async () => {
        Assert.ok(
          !page.win.document.getElementById("tabGroupEditor_createAITab")
            .hidden,
          "Create AI Tab is shown for the group"
        );
        await hidePopupAndWait(gPanel);
      });

      it("creates a Smart Page from every tab's URL and offers to open it in the infobar", async () => {
        await activateAndWaitForAITabCreation(page.win, () =>
          clickAndWaitForHidden(
            gPanel,
            page.win.document.getElementById("tabGroupEditor_createAITab"),
            page.win
          )
        );
        await assertAITabCreatedFrom(
          page.win,
          [TEST_URL2, TEST_URL],
          page.engine
        );
      });
    });
  });
});
