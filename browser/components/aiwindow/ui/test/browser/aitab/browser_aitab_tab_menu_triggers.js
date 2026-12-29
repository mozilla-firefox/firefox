/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The "Create AI Tab" entries in tab context menus: when they show, and the
 * page activating one creates while the window shows its progress.
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
});

const TEST_URL = "https://example.com/";
const OTHER_URL = "https://example.org/";

describe("Create AI Tab menu triggers in a Smart Window", () => {
  const page = useSharedAITabWindow({ engine: true });

  describe("tab context menu", () => {
    describe("on an http tab", () => {
      let gTab;
      let gMenu;

      beforeEach(async () => {
        gTab = await BrowserTestUtils.openNewForegroundTab(
          page.win.gBrowser,
          TEST_URL
        );
        gMenu = await openTabContextMenu(page.win, gTab);
      });

      it("shows the entry", async () => {
        Assert.ok(
          !page.win.document.getElementById("context_createAITab").hidden,
          "Create AI Tab is shown for an http tab"
        );
        await hidePopupAndWait(gMenu);
      });

      it("creates a Smart Page from the tab's URL and offers to open it in the infobar", async () => {
        await activateAndWaitForAITabCreation(page.win, () =>
          activateItemAndWait(
            gMenu,
            page.win.document.getElementById("context_createAITab")
          )
        );
        await assertAITabCreatedFrom(page.win, [TEST_URL], page.engine);
      });
    });

    describe("on a non-http tab", () => {
      it("hides the entry", async () => {
        // The Smart Window's own tab is a chrome page.
        const menu = await openTabContextMenu(
          page.win,
          page.win.gBrowser.selectedTab
        );
        Assert.ok(
          page.win.document.getElementById("context_createAITab").hidden,
          "Create AI Tab is hidden for a non-http tab"
        );
        await hidePopupAndWait(menu);
      });
    });

    describe("with the AI Tab pref off", () => {
      usePrefs([["browser.smartwindow.aitab.enabled", false]]);

      it("hides the entry", async () => {
        const tab = await BrowserTestUtils.openNewForegroundTab(
          page.win.gBrowser,
          TEST_URL
        );
        const menu = await openTabContextMenu(page.win, tab);
        Assert.ok(
          page.win.document.getElementById("context_createAITab").hidden,
          "Create AI Tab is hidden when the AI Tab pref is off"
        );
        await hidePopupAndWait(menu);
      });
    });
  });

  describe("Smart Page creation", () => {
    const sandbox = useSandbox();
    let gTab;
    let gCreate;

    beforeEach(async () => {
      gTab = await page.openTab(TEST_URL);
      gCreate = sandbox.spy(AITabStore, "create");
    });

    it("names the source tab, not the selected one, in the infobar", async () => {
      await SpecialPowers.spawn(gTab.linkedBrowser, [], () => {
        content.document.title = "Lisbon guide";
      });
      await waitForAttribute(
        gTab,
        "label",
        () => gTab.label === "Lisbon guide",
        "The tab gets its new title"
      );
      await page.openTab(OTHER_URL);

      const created = AIWindow.createAITab(page.win, [TEST_URL], "tab_list");
      const { respond } = await page.engine.captureRequest({
        purpose: "aitab",
      });

      Assert.deepEqual(
        getAITabNotification(page.win, "aitab-creating").messageL10nArgs,
        { title: "Lisbon guide" },
        "The creating infobar gets the source tab's title"
      );
      respond(JSON.stringify(makeAITabSurface("Page from tabs")));
      await created;
    });

    it("stops when Stop is clicked", async () => {
      const created = AIWindow.createAITab(page.win, [TEST_URL], "tab_list");
      await page.engine.captureRequest({ purpose: "aitab" });
      await clickNotificationButton(
        getAITabNotification(page.win, "aitab-creating"),
        "smartwindow-aitab-creating-notification-stop"
      );
      await created;
      Assert.ok(
        !getAITabNotification(page.win, "aitab-creating"),
        "The creating infobar closes"
      );
      Assert.ok(
        !getAITabNotification(page.win, "aitab-ready"),
        "No ready infobar appears"
      );
      Assert.ok(
        !getAITabNotification(page.win, "aitab-failed"),
        "No failed infobar appears"
      );
      Assert.ok(gCreate.notCalled, "No page is saved");
    });

    it("keeps going when the tab is closed", async () => {
      const created = AIWindow.createAITab(page.win, [TEST_URL], "tab_list");
      const { respond } = await page.engine.captureRequest({
        purpose: "aitab",
      });

      BrowserTestUtils.removeTab(gTab, { skipSessionStore: true });
      respond(JSON.stringify(makeAITabSurface("Page from tabs")));
      await created;

      Assert.ok(
        getAITabNotification(page.win, "aitab-ready"),
        "The ready infobar appears"
      );
      Assert.ok(gCreate.calledOnce, "The page is saved");
    });

    it("says so in the infobar when it fails", async () => {
      const created = AIWindow.createAITab(page.win, [TEST_URL], "tab_list");
      const { reject } = await page.engine.captureRequest({
        purpose: "aitab",
      });
      reject(new Error("Generation failed"));
      await created;
      Assert.ok(
        !getAITabNotification(page.win, "aitab-creating"),
        "The creating infobar closes"
      );
      Assert.equal(
        getAITabNotification(page.win, "aitab-failed").dataset.l10nId,
        "smartwindow-aitab-failed-notification",
        "The failed infobar appears"
      );
      Assert.ok(
        !getAITabNotification(page.win, "aitab-ready"),
        "No ready infobar appears"
      );
      Assert.ok(gCreate.notCalled, "No page is saved");
    });

    it("says the page can't be used in the infobar when the model declines", async () => {
      const created = AIWindow.createAITab(page.win, [TEST_URL], "tab_list");
      await page.engine.respondTo({
        purpose: "aitab",
        response: JSON.stringify({ error: "The page is a cookie notice" }),
      });
      await created;

      Assert.ok(
        !getAITabNotification(page.win, "aitab-creating"),
        "The creating infobar closes"
      );
      const bar = getAITabNotification(page.win, "aitab-failed");
      Assert.equal(
        bar.dataset.l10nId,
        "smartwindow-aitab-declined-notification",
        "The infobar says a Smart Page can't be made from the page"
      );
      Assert.deepEqual(
        JSON.parse(bar.dataset.l10nArgs),
        { sourceCount: 1 },
        "The infobar is about one page"
      );
      Assert.ok(gCreate.notCalled, "No page is saved");
    });

    it("says so in the infobar when it throws an error", async () => {
      sandbox
        .stub(AITab, "generateAITab")
        .rejects(new Error("Generation threw"));
      await AIWindow.createAITab(page.win, [TEST_URL], "tab_list");
      Assert.ok(
        !getAITabNotification(page.win, "aitab-creating"),
        "The creating infobar closes"
      );
      Assert.ok(
        getAITabNotification(page.win, "aitab-failed"),
        "The failed infobar appears"
      );
    });

    it("keeps going when the tab navigates", async () => {
      const created = AIWindow.createAITab(page.win, [TEST_URL], "tab_list");
      const { respond } = await page.engine.captureRequest({
        purpose: "aitab",
      });
      BrowserTestUtils.startLoadingURIString(gTab.linkedBrowser, OTHER_URL);
      await BrowserTestUtils.browserLoaded(
        gTab.linkedBrowser,
        false,
        OTHER_URL
      );
      Assert.ok(
        getAITabNotification(page.win, "aitab-creating"),
        "The creating infobar stays"
      );
      respond(JSON.stringify(makeAITabSurface("Page from tabs")));
      await created;
      Assert.ok(
        getAITabNotification(page.win, "aitab-ready"),
        "The ready infobar appears"
      );
      Assert.ok(gCreate.calledOnce, "The page is saved");
    });
  });
});

describe("Create AI Tab menu triggers in a classic window", () => {
  let gTab;
  usePrefs([
    ["browser.smartwindow.aitab.enabled", true],
    ["browser.smartwindow.aitab.menus", true],
  ]);
  const tabs = useTabs();

  beforeEach(async () => {
    gTab = await tabs.open(TEST_URL);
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
