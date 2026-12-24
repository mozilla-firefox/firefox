/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
);
const CHATS_TO_SIDEBAR_PREF =
  "browser.smartwindow.actionsToolbar.moveChatsToSidebar";
const CONTINUE_CHAT_PREF = "browser.smartwindow.actionsToolbar.continueChat";
const DISABLED_PREF = "browser.smartwindow.actionsToolbar.disabledActions";
const EXPERIMENTAL_PREF = "browser.smartwindow.actionsToolbar.experimental";
const LOCAL_ACTIONS_PREF = "browser.smartwindow.actionsToolbar.localActions";
const RECIPE_URL = kindUrl("recipe");
const SEARCH_IN_TAB_PREF = "browser.smartwindow.actionsToolbar.openSearchInTab";
const SIDEBAR_MENU_PREF = "browser.smartwindow.actionsToolbar.sidebarMenu";
const SKIP_PREF = "browser.smartwindow.actionsToolbar.skipPlaceholders";

useFilePrefs([["browser.smartwindow.aitab.enabled", true]]);

describe("Smart actions toolbar menu", () => {
  const page = useToolbarWindow();
  // Popped after each test, so it undoes what the menu changes too.
  usePrefs({
    set: [
      [AUTO_SUGGEST_PREF, false],
      [CHATS_TO_SIDEBAR_PREF, true],
      [CONTINUE_CHAT_PREF, true],
      customPrompt("Suggest for {url}"),
      [EXPERIMENTAL_PREF, true],
      [LOCAL_ACTIONS_PREF, true],
      [SEARCH_IN_TAB_PREF, true],
      [SIDEBAR_MENU_PREF, true],
      [TOOLBAR_PREF, true],
    ],
    clear: [[DISABLED_PREF], [SKIP_PREF]],
  });

  beforeEach(async () => {
    await loadInTab(page.tab, newPageUrl());
  });

  it("opens from the options button at the end of the bar", async () => {
    await waitForSuggestButton(page.win);
    const options = page.win.document.getElementById(
      "smart-actions-toolbar-options"
    );
    Assert.equal(
      options.parentNode.lastElementChild,
      options,
      "The options button ends the bar"
    );
    const menu = page.win.document.getElementById("smart-actions-toolbar-menu");
    const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
    EventUtils.synthesizeMouseAtCenter(options, {}, page.win);
    await shown;

    Assert.ok(
      menu.querySelector('[data-l10n-id="smart-actions-refresh"]'),
      "Offers the bar's options"
    );
    const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
    menu.hidePopup();
    await hidden;
  });

  describe("without offering the experimental items", () => {
    usePrefs([["browser.smartwindow.actionsToolbar.experimentalMenu", false]]);

    it("leaves their checkbox out of the bar's options", async () => {
      const menu = await openMenu(
        page.win,
        await waitForSuggestButton(page.win)
      );

      Assert.ok(
        menu.querySelector("[data-pref=experimental]").hidden,
        "Leaves out the Experimental features checkbox"
      );
      const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
      menu.hidePopup();
      await hidden;
    });
  });

  it("opens its own menu on right-click", async () => {
    const menu = await openMenu(page.win, await waitForSuggestButton(page.win));

    Assert.equal(menu.id, "smart-actions-toolbar-menu", "Opens the bar's menu");
    Assert.equal(
      page.win.document.getElementById("toolbar-context-menu").state,
      "closed",
      "Doesn't open the menu for all toolbars"
    );
    const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
    menu.hidePopup();
    await hidden;
  });

  it("says a suggestion came from the model and copies it", async () => {
    const button = await suggest(page, [
      { type: "chat", label: "Make it vegan", detail: "Without the beef" },
    ]);

    const menu = await openMenu(page.win, button);
    Assert.deepEqual(
      shownItems(menu),
      [
        "smart-actions-menu-from-model",
        "smart-actions-menu-copy-action",
        "smart-actions-menu-auto-suggest",
        "smart-actions-menu-local-actions",
        "smart-actions-menu-search-in-tab",
        "smart-actions-menu-continue-chat",
        "smart-actions-menu-chats-to-sidebar",
        "smart-actions-menu-sidebar-menu",
        "smart-actions-menu-copy-details",
        "smart-actions-menu-copy-prompts",
        "smart-actions-menu-hide-experimental",
      ],
      "The button's items come first"
    );
    await SimpleTest.promiseClipboardChange(
      JSON.stringify(
        {
          source: "model",
          type: "chat",
          label: "Make it vegan",
          detail: "Without the beef",
        },
        null,
        2
      ),
      () => chooseItem(menu, "smart-actions-menu-copy-action")
    );
  });

  it("copies debugging details with the whole answer", async () => {
    const button = await suggest(page, [
      { type: "chat", label: "Make it vegan" },
      { type: "buy", label: "Dropped as an unknown type" },
    ]);
    const pageUrl = page.win.gBrowser.currentURI.specIgnoringRef;

    const menu = await openMenu(page.win, button);
    let details;
    await SimpleTest.promiseClipboardChange(
      data => {
        // Not until it has read the page.
        details = data.startsWith("{") ? JSON.parse(data) : null;
        return !!details;
      },
      () => chooseItem(menu, "smart-actions-menu-copy-details")
    );

    Assert.equal(details.page, pageUrl, "Names the page");
    Assert.equal(
      details.metadata.documentUrl,
      pageUrl,
      "Has what the page declares"
    );
    Assert.deepEqual(
      details.actions,
      [{ source: "model", type: "chat", label: "Make it vegan" }],
      "Lists what the toolbar shows"
    );
    Assert.equal(
      details.prefs.prompt,
      "Suggest for {url}",
      "Has the prompt, since it isn't the default"
    );
    Assert.deepEqual(
      details.request.settings,
      { skipPlaceholders: "page_text,page_anchors" },
      "Says what the prompt left out when it was asked"
    );
    Assert.ok(
      details.request.answer.includes("Dropped as an unknown type"),
      "Keeps the suggestions that were dropped"
    );
    Assert.equal(
      typeof details.request.durationMs,
      "number",
      "Says how long it took"
    );
    Assert.equal(
      details.request.sent,
      undefined,
      "Leaves out what the prompt read from the page"
    );
  });

  it("copies the prompts it sent with what filled them in", async () => {
    await suggest(page, [{ type: "chat", label: "Make it vegan" }]);
    const first = page.win.gBrowser.currentURI.specIgnoringRef;
    await loadInTab(page.tab, newPageUrl());
    const button = await suggest(page, [{ type: "chat", label: "Double it" }]);
    const second = page.win.gBrowser.currentURI.specIgnoringRef;

    let copied;
    await SimpleTest.promiseClipboardChange(
      data => {
        copied = JSON.parse(data);
        return true;
      },
      async () =>
        chooseItem(
          await openMenu(page.win, button),
          "smart-actions-menu-copy-prompts"
        )
    );

    // The shared window can keep earlier tests' pages before these.
    Assert.deepEqual(
      copied.requests.slice(-2).map(request => request.page),
      [first, second],
      "Has each page's request, in the order they were shown"
    );
    const record = copied.requests.at(-1);
    Assert.equal(copied.template, "Suggest for {url}", "Has the template once");
    Assert.equal(record.values.url, second, "Has what filled it in");
    Assert.equal(
      copied.parameters.response_format.json_schema.name,
      "SmartActions",
      "Has the answer's schema once"
    );
    Assert.deepEqual(
      ["parameters", "template"].filter(key => key in record),
      [],
      "Doesn't repeat them for the request"
    );
    Assert.ok(record.answer.includes("Double it"), "Has the answer");
    Assert.deepEqual(
      copied.build,
      {
        buildID: Services.appinfo.appBuildID,
        version: Services.appinfo.version,
      },
      "Says which build filled it in"
    );

    await loadInTab(page.tab, newPageUrl());
    const { respond } = await askForSuggestions(page);
    Assert.equal(
      SmartActionsToolbar.sentPrompts(page.win).requests.at(-1).page,
      second,
      "Leaves out a request still waiting for its answer"
    );
    respond(JSON.stringify({ actions: [] }));
    await waitForToolbar(
      page.win,
      () => !SmartActionsToolbar.debugDetails(page.win).request.loading,
      "Waiting for the answer"
    );
  });

  it("copies the parameters of a request that differ from the latest's", async () => {
    await loadInTab(page.tab, newPageUrl());
    await suggest(page, [{ type: "chat", label: "Make it vegan" }]);
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.actionsToolbar.disabledActions", "search"]],
    });
    onTestFinished(() => SpecialPowers.popPrefEnv());
    await loadInTab(page.tab, newPageUrl());
    await suggest(page, [{ type: "chat", label: "Double it" }]);

    const { parameters, requests } = SmartActionsToolbar.sentPrompts(page.win);

    const offersSearch = ({ response_format: format }) =>
      format.json_schema.schema.properties.actions.items.properties.type.enum.includes(
        "search"
      );
    Assert.ok(
      !offersSearch(parameters),
      "The latest couldn't suggest searches"
    );
    Assert.ok(
      offersSearch(requests.at(-2).parameters),
      "The one before keeps that it could"
    );
    Assert.ok(!requests.at(-1).parameters, "The latest doesn't repeat its own");
  });

  it("refreshes the suggestions", async () => {
    const button = await suggest(page, [
      { type: "chat", label: "Make it vegan" },
    ]);

    await chooseItem(await openMenu(page.win, button), "smart-actions-refresh");
    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    respond(
      JSON.stringify({ actions: [{ type: "chat", label: "Double it" }] })
    );
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).includes("Double it"),
      "Waiting for the new suggestion"
    );
  });

  it("turns suggesting on every page on", async () => {
    const menu = await openMenu(page.win, await waitForSuggestButton(page.win));
    const item = menu.querySelector("[data-pref=autoSuggest]");
    Assert.ok(!item.hasAttribute("checked"), "Starts unchecked");
    Assert.deepEqual(
      shownItems(menu).slice(0, 1),
      ["smart-actions-menu-auto-suggest"],
      "The suggest button has no items of its own"
    );

    await chooseItem(menu, "smart-actions-menu-auto-suggest");

    Assert.ok(Services.prefs.getBoolPref(AUTO_SUGGEST_PREF), "Turned on");
  });

  it("turns opening searches in a new tab off", async () => {
    const menu = await openMenu(page.win, await waitForSuggestButton(page.win));
    Assert.ok(
      menu.querySelector("[data-pref=openSearchInTab]").hasAttribute("checked"),
      "Starts checked"
    );

    await chooseItem(menu, "smart-actions-menu-search-in-tab");

    Assert.ok(
      !Services.prefs.getBoolPref(SEARCH_IN_TAB_PREF),
      "Searches open in the current tab"
    );
  });

  it("turns moving chats to the sidebar off", async () => {
    const menu = await openMenu(page.win, await waitForSuggestButton(page.win));
    Assert.ok(
      menu
        .querySelector("[data-pref=moveChatsToSidebar]")
        .hasAttribute("checked"),
      "Starts checked"
    );

    await chooseItem(menu, "smart-actions-menu-chats-to-sidebar");

    Assert.ok(
      !Services.prefs.getBoolPref(CHATS_TO_SIDEBAR_PREF),
      "The bar keeps its chats"
    );
  });

  it("takes Show Suggestions out of the sidebar menu", async () => {
    const menu = await openMenu(page.win, await waitForSuggestButton(page.win));
    Assert.ok(
      menu.querySelector("[data-pref=sidebarMenu]").hasAttribute("checked"),
      "Starts checked"
    );

    await chooseItem(menu, "smart-actions-menu-sidebar-menu");

    Assert.ok(
      !Services.prefs.getBoolPref(SIDEBAR_MENU_PREF),
      "The sidebar menu leaves it out"
    );
  });

  it("hides local jumps and keeps the recipe Smart Page", async () => {
    await loadInTab(page.tab, RECIPE_URL);
    await waitForLocalActions(page.win, ["smart-actions-jump-recipe"]);
    const menu = await openMenu(page.win, await waitForSuggestButton(page.win));

    await chooseItem(
      await openCustomizeMenu(menu),
      "smart-actions-customize-jump"
    );

    await waitForToolbar(
      page.win,
      () => !hasLocalAction(page.win, "smart-actions-jump-recipe"),
      "The jump is hidden"
    );
    Assert.ok(
      hasLocalAction(page.win, "smart-actions-smart-page-recipe"),
      "Smart Pages are still enabled"
    );
  });

  it("filters cached suggestions without asking again", async () => {
    const button = await suggest(page, [
      { type: "chat", label: "Make it vegan" },
      { type: "search", label: "Chili recipes" },
    ]);
    const engines = page.engine.createEngine.callCount;
    const menu = await openMenu(page.win, button);

    await chooseItem(
      await openCustomizeMenu(menu),
      "smart-actions-customize-chat"
    );

    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).length == 1,
      "One suggestion remains"
    );
    Assert.deepEqual(
      suggestionLabels(page.win),
      ["Chili recipes"],
      "Only the search shows"
    );
    Assert.equal(
      page.engine.createEngine.callCount,
      engines,
      "Uses the cached answer"
    );
  });

  it("asks again once a type is turned back on", async () => {
    Services.prefs.setStringPref(DISABLED_PREF, "chat");
    await suggest(page, [{ type: "search", label: "Chili recipes" }]);

    Services.prefs.clearUserPref(DISABLED_PREF);

    await waitForSuggestButton(page.win);
    Assert.deepEqual(
      suggestionLabels(page.win),
      [],
      "Drops the answer that couldn't have chats"
    );
  });

  it("doesn't ask with every model type turned off", async () => {
    Services.prefs.setStringPref(
      DISABLED_PREF,
      "chat,jump,search,smart_page,watch"
    );
    Services.prefs.setBoolPref(AUTO_SUGGEST_PREF, true);

    await loadInTab(page.tab, newPageUrl());

    const toolbar = page.win.document.getElementById("smart-actions-toolbar");
    await waitForToolbar(page.win, () => toolbar.hidden, "Nothing to show");
    Assert.ok(
      !SmartActionsToolbar.debugDetails(page.win).request,
      "Doesn't ask the model"
    );
  });

  it("hides the local actions", async () => {
    await loadInTab(page.tab, RECIPE_URL);
    const jump = await waitForToolbar(
      page.win,
      () =>
        page.win.document.querySelector(
          `#${TOOLBAR_ID} [data-l10n-id="smart-actions-jump-recipe"]`
        ),
      "Waiting for the recipe's actions"
    );

    const menu = await openMenu(page.win, jump);
    Assert.deepEqual(
      shownItems(menu).slice(0, 2),
      ["smart-actions-menu-from-local", "smart-actions-menu-copy-action"],
      "Says the action was found on this device"
    );
    await chooseItem(menu, "smart-actions-menu-local-actions");

    await waitForToolbar(
      page.win,
      () =>
        !page.win.document.querySelector(
          `#${TOOLBAR_ID} [data-l10n-id="smart-actions-jump-recipe"]`
        ),
      "Waiting for the local actions to go"
    );
    Assert.ok(isSuggestButtonShown(page.win), "Still offers to suggest");
  });

  describe("with a prompt reading the page's facts", () => {
    usePrefs([customPrompt("Facts:\n{page_facts}")]);

    it("leaves the page's facts out without local actions", async () => {
      await loadInTab(page.tab, RECIPE_URL);
      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
      Services.prefs.setBoolPref(LOCAL_ACTIONS_PREF, false);

      const { content } = await askForSuggestions(page);

      Assert.equal(content, "Facts:\n", "Has no facts");
    });
  });

  describe("after hiding the experimental items", () => {
    usePrefs([["browser.smartwindow.actionsToolbar.experimentalMenu", true]]);

    it("leaves them and their checkbox out, keeping what they turned on", async () => {
      const button = await waitForSuggestButton(page.win);

      await chooseItem(
        await openMenu(page.win, button),
        "smart-actions-menu-hide-experimental"
      );

      const reopened = await openMenu(page.win, button);
      Assert.deepEqual(
        shownItems(reopened),
        [],
        "The experimental items are hidden"
      );
      Assert.ok(
        reopened.querySelector("[data-pref=experimental]").hidden,
        "So is their checkbox"
      );
      Assert.ok(
        Services.prefs.getBoolPref(EXPERIMENTAL_PREF),
        "The experimental suggestions stay on"
      );
      const hidden = BrowserTestUtils.waitForPopupEvent(reopened, "hidden");
      reopened.hidePopup();
      await hidden;
    });
  });

  it("turns the experimental items off", async () => {
    const button = await waitForSuggestButton(page.win);
    const menu = await openMenu(page.win, button);
    Assert.ok(
      menu.querySelector("[data-pref=experimental]").hasAttribute("checked"),
      "The checkbox starts checked"
    );

    await chooseItem(menu, "smart-actions-experimental");

    const reopened = await openMenu(page.win, button);
    Assert.deepEqual(
      shownItems(reopened),
      [],
      "The experimental items are hidden"
    );
    const hidden = BrowserTestUtils.waitForPopupEvent(reopened, "hidden");
    reopened.hidePopup();
    await hidden;
  });

  describe("with an action type turned off remotely", () => {
    usePrefs([["browser.smartwindow.actionsToolbar.blockedActions", "watch"]]);

    it("leaves it off the bar and out of Customize Suggestions", async () => {
      await loadInTab(page.tab, kindUrl("event"));
      const button = await waitForSuggestButton(page.win);
      Assert.ok(
        !hasLocalAction(page.win, "smart-actions-watch-event"),
        "Doesn't offer to watch the event"
      );

      const customize = await openCustomizeMenu(
        await openMenu(page.win, button)
      );
      Assert.ok(
        customize.querySelector('[data-action="watch"]').hidden,
        "Leaves watching out of Customize Suggestions"
      );
    });
  });

  describe("without the experimental pref", () => {
    usePrefs({ set: [[EXPERIMENTAL_PREF, false]] });

    it("customizes suggestions without experimental items", async () => {
      const menu = await openMenu(
        page.win,
        await waitForSuggestButton(page.win)
      );
      const types = await openCustomizeMenu(menu);

      Assert.deepEqual(
        [...types.children].map(item => [
          item.dataset.l10nId,
          item.hasAttribute("checked"),
        ]),
        [
          ["smart-actions-customize-chat", true],
          ["smart-actions-customize-search", true],
          ["smart-actions-customize-jump", true],
          ["smart-actions-customize-watch", true],
          ["smart-actions-customize-smart-page", true],
          ["smart-actions-customize-group", true],
          ["smart-actions-customize-back", true],
          ["smart-actions-customize-resume", true],
        ],
        "All suggestion types start checked"
      );
      await chooseItem(types, "smart-actions-customize-search");

      const reopened = await openMenu(
        page.win,
        await waitForSuggestButton(page.win)
      );
      const choices = await openCustomizeMenu(reopened);
      Assert.ok(
        !choices.querySelector("[data-action=search]").hasAttribute("checked"),
        "Search stays unchecked"
      );
      await chooseItem(choices, "smart-actions-customize-search");
      Assert.equal(
        Services.prefs.getStringPref(DISABLED_PREF),
        "",
        "Search is enabled again"
      );
    });

    it("turns the experimental items on", async () => {
      const button = await suggest(page, [
        { type: "chat", label: "Make it vegan" },
      ]);

      const menu = await openMenu(page.win, button);

      Assert.deepEqual(
        shownItems(menu),
        [],
        "Has none of the experimental items"
      );
      Assert.ok(
        menu.querySelector("[data-command=suggestAgain]"),
        "Still offers refreshing"
      );
      Assert.ok(
        !menu.querySelector("[data-pref=experimental]").hasAttribute("checked"),
        "The checkbox starts unchecked"
      );

      await chooseItem(menu, "smart-actions-experimental");

      // The answer lacks the types the model can now suggest.
      await waitForSuggestButton(page.win);
      const reopened = await openMenu(page.win, button);
      Assert.ok(
        shownItems(reopened).includes("smart-actions-menu-copy-details"),
        "The experimental items are shown"
      );
      const hidden = BrowserTestUtils.waitForPopupEvent(reopened, "hidden");
      reopened.hidePopup();
      await hidden;
    });
  });

  describe("with the default prompt", () => {
    usePrefs({ clear: [[PROMPT_PREF]] });

    it("leaves disabled types out of the prompt and discards replies of that type", async () => {
      const menu = await openMenu(
        page.win,
        await waitForSuggestButton(page.win)
      );
      await chooseItem(
        await openCustomizeMenu(menu),
        "smart-actions-customize-search"
      );

      const { content, respond } = await askForSuggestions(page);
      Assert.ok(!content.includes("- search:"), "Leaves out search");
      Assert.ok(content.includes("- chat:"), "Still asks for chats");
      respond(
        JSON.stringify({
          actions: [
            { type: "search", label: "Chili recipes" },
            { type: "chat", label: "Make it vegan" },
          ],
        })
      );

      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes("Make it vegan"),
        "The answer arrived"
      );
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["Make it vegan"],
        "Only enabled types show"
      );
    });

    it("offers only prompt inputs outside Customize Suggestions", async () => {
      const { prompts } = await openPromptMenu(page.win);

      Assert.deepEqual(
        [...prompts.querySelectorAll("[data-placeholder]")].map(item => [
          item.label,
          item.hasAttribute("checked"),
        ]),
        [
          ["{local_actions}", true],
          ["{open_tabs}", true],
          ["{page_anchors}", false],
          ["{page_facts}", true],
          ["{page_metadata}", true],
          ["{page_text}", false],
          ["{time}", true],
        ]
      );
    });

    it("forgets the page's suggestions when the prompt changes", async () => {
      const button = await suggest(page, [
        { type: "chat", label: "Make it vegan" },
      ]);
      const { menu, prompts } = await openPromptMenu(page.win, button);

      await choosePromptItem(menu, prompts, "[data-placeholder=time]");

      await waitForSuggestButton(page.win);
      Assert.ok(
        !suggestionLabels(page.win).includes("Make it vegan"),
        "Drops the suggestion made with the old prompt"
      );
    });

    it("leaves out a part of the prompt", async () => {
      const { menu, prompts } = await openPromptMenu(page.win);

      await choosePromptItem(menu, prompts, "[data-placeholder=time]");
      const { content } = await askForSuggestions(page);

      Assert.ok(!content.includes("It's now"), "Leaves out the time");
      Assert.equal(
        Services.prefs.getStringPref(SKIP_PREF),
        "page_text,page_anchors,time"
      );
    });
  });
});

/**
 * @param {ChromeWindow} win
 * @param {Element} target - Where to open the menu.
 * @returns {Promise<XULPopupElement>} The menu a right-click on the toolbar
 *   opens, once open.
 */
async function openMenu(win, target) {
  const menu = win.document.getElementById(
    win.document.getElementById(TOOLBAR_ID).getAttribute("context")
  );
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  EventUtils.synthesizeMouseAtCenter(target, { type: "contextmenu" }, win);
  await shown;
  return menu;
}

/**
 * @param {XULPopupElement} menu
 * @param {string} l10nId - The item to choose.
 */
async function chooseItem(menu, l10nId) {
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  menu.activateItem(menu.querySelector(`[data-l10n-id="${l10nId}"]`));
  await hidden;
}

/**
 * @param {XULPopupElement} menu - The bar's open menu.
 * @returns {Promise<XULPopupElement>} The open Customize Suggestions submenu.
 */
async function openCustomizeMenu(menu) {
  const item = menu.querySelector('[data-l10n-id="smart-actions-customize"]');
  const shown = BrowserTestUtils.waitForPopupEvent(item.menupopup, "shown");
  item.openMenu(true);
  await shown;
  return item.menupopup;
}

/**
 * Opens the menu's prompt submenu.
 *
 * @param {ChromeWindow} win
 * @param {Element} [target] - Where to open the menu, the suggest button
 *   when left out.
 * @returns {Promise<{menu: XULPopupElement, prompts: XULPopupElement}>}
 */
async function openPromptMenu(win, target) {
  const menu = await openMenu(win, target ?? (await waitForSuggestButton(win)));
  const promptMenu = menu.querySelector(
    '[data-l10n-id="smart-actions-menu-prompt"]'
  );
  await TestUtils.waitForCondition(
    () => !promptMenu.hidden,
    "Waiting for the prompt's parts"
  );
  const prompts = promptMenu.menupopup;
  const shown = BrowserTestUtils.waitForPopupEvent(prompts, "shown");
  promptMenu.openMenu(true);
  await shown;
  return { menu, prompts };
}

/**
 * @param {XULPopupElement} menu
 * @param {XULPopupElement} prompts - Its open prompt submenu.
 * @param {string} selector - The submenu item to choose.
 */
async function choosePromptItem(menu, prompts, selector) {
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  prompts.activateItem(prompts.querySelector(selector));
  await hidden;
}

/**
 * @param {XULPopupElement} menu
 * @returns {string[]} The Fluent ids of the visible experimental items.
 */
function shownItems(menu) {
  return [...menu.children]
    .filter(
      item =>
        !item.hidden && item.dataset.l10nId?.startsWith("smart-actions-menu-")
    )
    .map(item => item.dataset.l10nId);
}

/**
 * Asks with a prompt naming only the URL and answers with the suggestions.
 *
 * @param {AIWindowTestPage} page
 * @param {Array<object>} actions - What the model answers.
 * @returns {Promise<MozButton>} The first suggestion's button.
 */
async function suggest(page, actions) {
  const { respond } = await askForSuggestions(page);
  respond(JSON.stringify({ actions }));
  return waitForToolbar(
    page.win,
    () => suggestionButtons(page.win)[0],
    "Waiting for the suggestions"
  );
}
