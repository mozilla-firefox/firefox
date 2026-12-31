/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const EXPERIMENTAL_PREF = "browser.smartwindow.actionsToolbar.experimental";
const VISIBLE_PREF = "browser.smartwindow.actionsToolbar.visible";

describe("Smart actions toolbar in the toolbar menu", () => {
  const page = useToolbarWindow();
  usePrefs({ set: [[EXPERIMENTAL_PREF, false]], clear: [[VISIBLE_PREF]] });

  beforeEach(async () => {
    await loadInTab(page.tab, newPageUrl());
  });

  it("hides from its options and shows again from the toolbar menu", async () => {
    await waitForSuggestButton(page.win);
    Services.fog.testResetFOG();

    const menu = await openOptions(
      page.win,
      page.win.document.getElementById("smart-actions-toolbar-options")
    );
    Assert.deepEqual(
      [...menu.children].map(item => item.dataset.l10nId),
      [
        "smart-actions-refresh",
        undefined,
        "smart-actions-visibility",
        "smart-actions-customize",
        "smart-actions-experimental",
      ],
      "Offers reload, visibility and customization controls"
    );
    await chooseVisibility(menu, "never");
    Assert.ok(!Services.prefs.getBoolPref(VISIBLE_PREF), "Set to never show");
    await waitForToolbar(
      page.win,
      () => !isToolbarShown(page.win),
      "Waiting for the toolbar to hide"
    );

    const reload = page.win.document.getElementById("stop-reload-button");
    await chooseVisibility(await openToolbarMenu(page.win, reload), "always");
    Assert.ok(Services.prefs.getBoolPref(VISIBLE_PREF), "Set to always show");
    await waitForSuggestButton(page.win);
    Assert.deepEqual(
      recorded("actionsToolbarVisibility"),
      [
        { source: "options_menu", visible: "false" },
        { source: "toolbar_menu", visible: "true" },
      ],
      "Each choice is recorded with the menu it was made from"
    );
    Assert.deepEqual(
      recorded("actionsToolbarMenuShown"),
      [
        { button: "none", experimental: "false", menu: "options_button" },
        { button: "none", experimental: "false", menu: "toolbar_menu" },
      ],
      "Opening each menu is recorded"
    );
    Assert.deepEqual(
      recorded("actionsToolbarMenuCommand"),
      [
        {
          checked: "true",
          id: "smart-actions-never-show",
          menu: "options_button",
        },
        {
          checked: "true",
          id: "smart-actions-always-show",
          menu: "toolbar_menu",
        },
      ],
      "Each choice is recorded by its Fluent id"
    );
  });

  it("offers Suggestions Toolbar on right-click", async () => {
    const button = await waitForSuggestButton(page.win);
    const menu = page.win.document.getElementById("smart-actions-toolbar-menu");
    const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
    EventUtils.synthesizeMouseAtCenter(
      button,
      { type: "contextmenu" },
      page.win
    );
    await shown;

    Assert.ok(
      menu.querySelector('[data-l10n-id="smart-actions-visibility"]'),
      "Offers the Suggestions Toolbar submenu"
    );
    const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
    menu.hidePopup();
    await hidden;
  });

  describe("with the experimental items", () => {
    usePrefs([[EXPERIMENTAL_PREF, true]]);

    it("lists them after refreshing and hiding the bar", async () => {
      await waitForSuggestButton(page.win);
      const menu = await openOptions(
        page.win,
        page.win.document.getElementById("smart-actions-toolbar-options")
      );

      Assert.deepEqual(
        [...menu.children].slice(0, 6).map(item => item.dataset.l10nId),
        [
          "smart-actions-refresh",
          undefined,
          "smart-actions-visibility",
          "smart-actions-customize",
          "smart-actions-experimental",
          undefined,
        ],
        "The bar's own items come first, then the experimental items"
      );
      Assert.ok(
        menu.querySelector('[data-l10n-id="smart-actions-menu-auto-suggest"]'),
        "Has the other experimental items"
      );
      const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
      menu.hidePopup();
      await hidden;
    });
  });

  it("isn't offered in a Classic window", async () => {
    AIWindow.toggleAIWindow(page.win, false);
    onTestFinished(async () => {
      AIWindow.toggleAIWindow(page.win, true);
      await waitForSuggestButton(page.win);
    });

    const menu = await openToolbarMenu(
      page.win,
      page.win.document.getElementById("stop-reload-button")
    );
    Assert.ok(
      !menu.querySelector("#toggle_smart-actions-toolbar"),
      "Has no submenu for the toolbar"
    );
    const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
    menu.hidePopup();
    await hidden;
  });

  it("says the options menu is open only while its button opened it", async () => {
    const { win } = page;
    await waitForSuggestButton(win);
    const options = win.document.getElementById(
      "smart-actions-toolbar-options"
    );
    Assert.equal(options.getAttribute("aria-expanded"), "false", "Collapsed");

    const menu = await openOptions(win, options);
    Assert.equal(options.getAttribute("aria-expanded"), "true", "Expanded");
    Assert.ok(options.hasAttribute("open"), "Looks open");
    let hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
    menu.hidePopup();
    await hidden;
    Assert.equal(options.getAttribute("aria-expanded"), "false", "Collapsed");
    Assert.ok(!options.hasAttribute("open"), "Looks closed");

    const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
    EventUtils.synthesizeMouseAtCenter(
      await waitForSuggestButton(win),
      { type: "contextmenu" },
      win
    );
    await shown;
    Assert.equal(
      options.getAttribute("aria-expanded"),
      "false",
      "A right-click on the bar doesn't expand the options button"
    );
    hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
    menu.hidePopup();
    await hidden;
  });

  it("moves the focus to the page when the bar hides around it", async () => {
    const { win } = page;
    await waitForSuggestButton(win);
    const options = win.document.getElementById(
      "smart-actions-toolbar-options"
    );
    await SimpleTest.promiseFocus(win);
    options.focus();

    await SpecialPowers.pushPrefEnv({
      set: [
        [
          "browser.smartwindow.actionsToolbar.disabledActions",
          "chat,jump,search,smart_page,watch",
        ],
      ],
    });
    onTestFinished(() => SpecialPowers.popPrefEnv());
    await waitForToolbar(
      win,
      () => !isToolbarShown(win),
      "The bar hides without anything to offer"
    );
    Assert.equal(
      win.document.activeElement,
      page.tab.linkedBrowser,
      "The page takes the focus"
    );
  });

  describe("without Terms of Use consent", () => {
    usePrefs({ clear: [[CONSENT_PREF]] });

    it("isn't offered in the toolbar menu", async () => {
      const menu = await openToolbarMenu(
        page.win,
        page.win.document.getElementById("stop-reload-button")
      );
      Assert.ok(
        !menu.querySelector("#toggle_smart-actions-toolbar"),
        "Has no Suggestions Toolbar entry before consent"
      );
      const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
      menu.hidePopup();
      await hidden;
    });
  });
});

/**
 * @param {ChromeWindow} win
 * @param {Element} target - Where to open the menu.
 * @returns {Promise<XULPopupElement>} The toolbar menu, once open.
 */
async function openToolbarMenu(win, target) {
  const menu = win.document.getElementById("toolbar-context-menu");
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  EventUtils.synthesizeMouseAtCenter(target, { type: "contextmenu" }, win);
  await shown;
  return menu;
}

/**
 * @param {XULPopupElement} menu - The bar's options or toolbar context menu.
 * @param {"always" | "never"} choice
 */
async function chooseVisibility(menu, choice) {
  const submenu = menu.querySelector(
    '[data-l10n-id="smart-actions-visibility"]'
  );
  const shown = BrowserTestUtils.waitForPopupEvent(submenu.menupopup, "shown");
  submenu.openMenu(true);
  await shown;
  const item = submenu.menupopup.querySelector(
    `[data-l10n-id="smart-actions-${choice}-show"]`
  );
  Assert.ok(!item.hasAttribute("checked"), `${choice} isn't checked yet`);
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  submenu.menupopup.activateItem(item);
  await hidden;
}
