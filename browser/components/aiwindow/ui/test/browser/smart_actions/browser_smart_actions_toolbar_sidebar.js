/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
);

describe("Suggestions toolbar and the sidebar", () => {
  const page = useFeaturesWindow();
  const sandbox = useSandbox();

  beforeEach(async () => {
    await loadInTab(page.tab, newPageUrl());
  });

  describe("while the bar shows", () => {
    usePrefs([customPrompt("Suggest {n} for {url}")]);
    useTelemetry();
    const ANSWER = JSON.stringify({
      actions: [
        { type: "search", label: "cheaper grinders" },
        { type: "chat", label: "Compare prices" },
        { type: "chat", label: "Find reviews" },
        { type: "search", label: "espresso machines" },
        { type: "chat", label: "Explain the specs" },
      ],
    });

    /**
     * Opens the sidebar, answers the request it shares with the bar and waits
     * for both.
     *
     * @param {string} answer
     * @param {string[]} [texts] - The expected starter labels in order.
     * @returns {Promise<{aiWindow: Element, request: object}>}
     */
    async function openAndAnswer(answer, texts) {
      const aiWindow = await openSidebar(page.win);
      const { request, respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(answer);
      await waitForSettledStarters(aiWindow, texts);
      return { aiWindow, request };
    }

    describe("with chat suggestions turned off", () => {
      usePrefs([
        ["browser.smartwindow.actionsToolbar.disabledActions", "chat"],
      ]);

      it("keeps disabled chats out of the sidebar", async () => {
        const { aiWindow } = await openAndAnswer(ANSWER);
        Assert.ok(
          aiWindow.conversation.transientStarters.every(
            ({ type }) => type != "action"
          ),
          "The sidebar falls back to its static starters"
        );
        await waitForToolbar(
          page.win,
          () => suggestionLabels(page.win).length == 2,
          "The bar keeps both searches"
        );
      });
    });

    it("moves the chats to the open sidebar", async () => {
      const sidebarRequests = startersEngines(page);

      const { aiWindow, request } = await openAndAnswer(ANSWER);

      Assert.ok(
        JSON.stringify(request).includes("Suggest 6 for"),
        "One request asks for the bar's 3 and the sidebar's 3"
      );
      Assert.deepEqual(
        aiWindow.conversation.transientStarters.map(({ text }) => text),
        ["Compare prices", "Find reviews", "Explain the specs"],
        "The sidebar shows the chats"
      );
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).length == 2,
        "Waiting for the bar's suggestions"
      );
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["cheaper grinders", "espresso machines"],
        "The bar keeps the rest"
      );
      Assert.equal(
        startersEngines(page),
        sidebarRequests,
        "The sidebar doesn't ask for starters of its own"
      );
    });

    it("records chats asked for on this view as new", async () => {
      await respondWithSuggestion(page);

      await openSidebar(page.win);

      const shown = await TestUtils.waitForCondition(
        () =>
          recorded("actionsToolbarShown").find(
            ({ surface }) => surface == "sidebar"
          ),
        "Waiting for the chat to be recorded"
      );
      Assert.equal(shown.cached, "false", "It's from this view's request");
    });

    it("records the bar without the chats the sidebar takes", async () => {
      await openAndAnswer(ANSWER);

      await TestUtils.waitForCondition(
        () => sidebarCounts().length,
        "Waiting for the chats to be recorded"
      );
      Assert.deepEqual(
        recorded("actionsToolbarShown")
          .filter(({ surface }) => surface == "bar")
          .map(({ types }) => types)
          .filter(types => types.includes("chat")),
        [],
        "The bar never showed them"
      );
    });

    it("gives the chats back to the bar once the sidebar's chat starts", async () => {
      const { aiWindow } = await openAndAnswer(ANSWER);

      sidebarPrompt(aiWindow, "Compare prices").click();
      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond("Sure.");

      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes("Compare prices"),
        "Waiting for the chats in the bar"
      );
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["cheaper grinders", "Compare prices", "Find reviews"],
        "The bar shows the first ones again"
      );
    });

    it("gives the chats back when a chat starts before the sidebar's starters load", async () => {
      const { respond } = await askForSuggestions(page);
      respond(ANSWER);
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes("Compare prices"),
        "Waiting for the bar's chats"
      );
      const loading = Promise.withResolvers();
      onTestFinished(() => loading.resolve([]));
      sandbox
        .stub(SmartActionsToolbar, "startersForSidebar")
        .returns(loading.promise);
      await openSidebar(page.win);
      await waitForToolbar(
        page.win,
        () => !suggestionLabels(page.win).includes("Compare prices"),
        "Waiting for the bar to leave its chats to the sidebar"
      );

      const sidebar = page.win.document.getElementById(AIWindowUI.BROWSER_ID);
      await typeInSmartbar(sidebar, "Hello");
      await submitSmartbar(sidebar);
      const chat = await page.engine.captureRequest({ purpose: "chat" });
      chat.respond("Hi.");

      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes("Compare prices"),
        "Waiting for the chats in the bar again"
      );
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["cheaper grinders", "Compare prices", "Find reviews"],
        "The bar shows them, since the sidebar never did"
      );
    });

    it("gives the chats back to the bar when the sidebar closes", async () => {
      await openAndAnswer(ANSWER);

      AIWindowUI.closeSidebar(page.win);

      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes("Compare prices"),
        "Waiting for the chats in the bar"
      );
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["cheaper grinders", "Compare prices", "Find reviews"],
        "The bar shows the first ones again"
      );
    });

    const CHATS_BEFORE_HIDE = ["Compare prices", "Find reviews"];
    const SEARCH_ON_BAR = "cheaper grinders";
    const STARTERS_AFTER_HIDE = [...CHATS_BEFORE_HIDE, SEARCH_ON_BAR];
    const HIDE_ANSWER = JSON.stringify({
      actions: [
        { type: "search", label: SEARCH_ON_BAR },
        ...CHATS_BEFORE_HIDE.map(label => ({ type: "chat", label })),
      ],
    });

    it("shows the bar's actions, chats first, once the bar is hidden", async () => {
      const { aiWindow } = await openAndAnswer(HIDE_ANSWER, CHATS_BEFORE_HIDE);

      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.actionsToolbar.visible", false]],
      });

      try {
        const starters = await waitForSettledStarters(
          aiWindow,
          STARTERS_AFTER_HIDE
        );
        Assert.deepEqual(
          starters.map(({ text }) => text),
          STARTERS_AFTER_HIDE,
          "The sidebar adds the bar's search after the chats"
        );
      } finally {
        AIWindowUI.closeSidebar(page.win);
        await SpecialPowers.popPrefEnv();
      }
    });

    it("shows the bar's actions when reopened after hiding the bar", async () => {
      // The bar answers before the sidebar opens, as when it asks on its own.
      const { respond } = await askForSuggestions(page);
      respond(HIDE_ANSWER);
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SEARCH_ON_BAR),
        "Waiting for the bar's search"
      );
      const aiWindow = await openSidebar(page.win);
      await waitForSettledStarters(aiWindow, CHATS_BEFORE_HIDE);
      // As the Ask button does, keeping the chat.
      AIWindowUI.toggleSidebar(page.win);
      await waitForSidebarClosed(page.win);

      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.actionsToolbar.visible", false]],
      });
      try {
        AIWindowUI.toggleSidebar(page.win);

        const starters = await waitForSettledStarters(
          aiWindow,
          STARTERS_AFTER_HIDE
        );
        Assert.deepEqual(
          starters.map(({ text }) => text),
          STARTERS_AFTER_HIDE,
          "The reopened sidebar adds the bar's search after the chats"
        );
      } finally {
        // Clear the tab's keepSidebarOpen state set when reopening.
        AIWindowUI.closeSidebar(page.win, "toggle");
        await SpecialPowers.popPrefEnv();
      }
    });

    it("doesn't ask again after the request fails", async () => {
      let notified = 0;
      const observer = () => notified++;
      Services.obs.addObserver(observer, "smartwindow-actions-changed");
      onTestFinished(() =>
        Services.obs.removeObserver(observer, "smartwindow-actions-changed")
      );
      const aiWindow = await openSidebar(page.win);
      const { reject } = await page.engine.captureRequest({ purpose: "chat" });

      reject(new Error("The model is unavailable"));

      await waitForSuggestButton(page.win, "smart-actions-suggest-error");
      await waitForSettledStarters(aiWindow);
      Assert.equal(
        notified,
        0,
        "The failure doesn't make the sidebar ask again"
      );
    });

    describe("without moving chats to the sidebar", () => {
      usePrefs([
        ["browser.smartwindow.actionsToolbar.moveChatsToSidebar", false],
      ]);

      it("keeps the bar's suggestions and shows its chats too", async () => {
        const { aiWindow, request } = await openAndAnswer(ANSWER);

        Assert.ok(
          JSON.stringify(request).includes("Suggest 3 for"),
          "Asks only for the bar's 3"
        );
        Assert.deepEqual(
          aiWindow.conversation.transientStarters.map(({ text }) => text),
          ["Compare prices", "Find reviews", "Explain the specs"],
          "The sidebar shows the chats, including the bar's"
        );
        await waitForToolbar(
          page.win,
          () => suggestionLabels(page.win).length == 3,
          "Waiting for the bar's suggestions"
        );
        Assert.deepEqual(
          suggestionLabels(page.win),
          ["cheaper grinders", "Compare prices", "Find reviews"],
          "The bar keeps its first suggestions"
        );
      });
    });

    it("shows its own starters when the bar has none to spare", async () => {
      const { aiWindow } = await openAndAnswer(
        JSON.stringify({
          actions: [
            { type: "search", label: "cheaper grinders" },
            { type: "search", label: "espresso machines" },
          ],
        })
      );

      const starters = aiWindow.conversation.transientStarters;
      Assert.ok(
        starters.length && starters.every(({ type }) => type != "action"),
        "The sidebar shows its static starters"
      );
    });
  });

  describe("with automatic suggestions", () => {
    usePrefs([[AUTO_SUGGEST_PREF, true]]);

    it("reuses the page's suggestions after switching to Classic and back", async () => {
      await respondWithSuggestion(page);
      const engines = page.engine.createEngine.callCount;

      AIWindow.toggleAIWindow(page.win, false);
      try {
        Assert.ok(!isToolbarShown(page.win), "Classic hides the bar");
      } finally {
        AIWindow.toggleAIWindow(page.win, true);
      }

      await waitForToolbar(
        page.win,
        () =>
          isToolbarShown(page.win) &&
          suggestionLabels(page.win).includes(SUGGESTION),
        "The cached suggestion returns"
      );
      Assert.equal(
        page.engine.createEngine.callCount,
        engines,
        "Reuses the answer"
      );
    });
  });

  describe("while an automatic request is waiting", () => {
    usePrefs([
      [AUTO_SUGGEST_PREF, true],
      ["browser.smartwindow.actionsToolbar.refreshDelayMs", 60_000],
      ["browser.smartwindow.actionsToolbar.visible", true],
    ]);

    it("drops the pending request when the bar is hidden", async () => {
      await loadInTab(page.tab, newPageUrl());
      await waitForSuggestButton(page.win, "smart-actions-suggest-loading");

      Services.prefs.setBoolPref(
        "browser.smartwindow.actionsToolbar.visible",
        false
      );
      await waitForToolbar(
        page.win,
        () => !isToolbarShown(page.win),
        "The bar is hidden"
      );
      Services.prefs.setBoolPref(AUTO_SUGGEST_PREF, false);
      Services.prefs.setBoolPref(
        "browser.smartwindow.actionsToolbar.visible",
        true
      );

      await waitForSuggestButton(page.win);
    });
  });

  describe("while the bar is set to never show", () => {
    usePrefs([
      ["browser.smartwindow.actionsToolbar.actionCount", 4],
      ["browser.smartwindow.actionsToolbar.refreshDelayMs", 60_000],
      // The sidebar asks right away rather than after this.
      ["browser.smartwindow.actionsToolbar.visible", false],
    ]);
    useTelemetry();

    it("asks again once a pause ends", async () => {
      const blockedUntil =
        "browser.smartwindow.conversationStarters.blockedUntil";
      await SpecialPowers.pushPrefEnv({
        set: [[blockedUntil, Math.ceil((Date.now() + 60_000) / 1000)]],
      });
      const aiWindow = await openSidebar(page.win);
      await waitForSettledStarters(aiWindow);
      AIWindowUI.closeSidebar(page.win);
      await SpecialPowers.popPrefEnv();

      const reopened = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(chatActions("Compare prices"));

      const starters = await waitForSettledStarters(reopened);
      Assert.ok(
        starters.some(({ text }) => text == "Compare prices"),
        "The sidebar shows the suggestion asked for after the pause"
      );
    });

    it("keeps the suggestions when jumping within the page", async () => {
      const aiWindow = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(chatActions("Compare prices"));
      await waitForSettledStarters(aiWindow, ["Compare prices"]);
      const load = sandbox.spy(aiWindow, "loadStarterPrompts");
      const getStarters = sandbox.spy(
        SmartActionsToolbar,
        "startersForSidebar"
      );

      await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
        content.location.hash = "section";
      });
      await TestUtils.waitForCondition(
        () => load.called,
        "Waiting for the sidebar to follow the page"
      );
      await load.lastCall.returnValue;

      Assert.ok(getStarters.notCalled, "It doesn't load them again");
    });

    it("shows the bar's suggestions in the sidebar", async () => {
      const sidebarRequests = startersEngines(page);

      const aiWindow = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      const labels = ["Compare prices", "Find reviews"];
      respond(
        JSON.stringify({
          actions: [
            ...labels.map(label => ({ type: "chat", label })),
            {
              type: "watch",
              label: "Watch for a sale",
              detail: "The price drops",
            },
            { label: "cheaper alternatives", type: "search" },
          ],
        })
      );

      const starters = await waitForSettledStarters(aiWindow);
      const ask = "chrome://browser/content/aiwindow/assets/ask-icon.svg";
      Assert.deepEqual(
        starters.map(({ text, type, iconSrc }) => ({ text, type, iconSrc })),
        [
          ...labels.map(text => ({ text, type: "action", iconSrc: ask })),
          {
            text: "Watch for a sale",
            type: "action",
            iconSrc: "chrome://browser/content/aiwindow/assets/agent-watch.svg",
          },
        ],
        "The sidebar shows up to 3 of the bar's 4 suggestions"
      );
      Assert.equal(
        sidebarPrompt(aiWindow, "Watch for a sale").ariaHasPopup,
        "dialog",
        "The Watch suggestion announces that it opens a dialog"
      );
      Assert.equal(
        startersEngines(page),
        sidebarRequests,
        "The sidebar doesn't ask for starters of its own"
      );
    });

    it("shows chats before the bar's other actions", async () => {
      const aiWindow = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(
        JSON.stringify({
          actions: [
            { label: "cheaper alternatives", type: "search" },
            { type: "chat", label: "Compare prices" },
            { type: "chat", label: "Find reviews" },
          ],
        })
      );

      const starters = await waitForSettledStarters(aiWindow);
      Assert.deepEqual(
        starters.map(({ text }) => text),
        ["Compare prices", "Find reviews", "cheaper alternatives"],
        "The chats come first"
      );
      Assert.ok(
        starters.every(({ iconSrc }) => iconSrc),
        "Each keeps its icon, since they aren't all chats"
      );
    });

    it("shows only chats without icons, like its own starters", async () => {
      const aiWindow = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(chatActions("Compare prices", "Find reviews"));

      const starters = await waitForSettledStarters(aiWindow);
      Assert.deepEqual(
        starters.map(({ text, iconSrc }) => ({ text, iconSrc })),
        [
          { text: "Compare prices", iconSrc: undefined },
          { text: "Find reviews", iconSrc: undefined },
        ],
        "The chats have no icons"
      );
    });

    it("records opening the sidebar again as another view", async () => {
      const sidebarShown = () =>
        recorded("actionsToolbarShown").filter(
          ({ surface }) => surface == "sidebar"
        );
      const aiWindow = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond(chatActions("Compare prices"));
      await waitForSettledStarters(aiWindow);
      await TestUtils.waitForCondition(
        () => sidebarShown().length == 1,
        "Waiting for the chat to be recorded"
      );

      AIWindowUI.closeSidebar(page.win);
      await openSidebar(page.win);

      const shown = await TestUtils.waitForCondition(
        () => sidebarShown().length == 2 && sidebarShown(),
        "Waiting for the chat to be recorded again"
      );
      Assert.deepEqual(
        shown.map(({ same_page }) => same_page),
        ["false", "false"],
        "Each opening is a view"
      );
    });

    it("records a tab's suggestions each time it's switched back to", async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.sidebar.openByDefault", true]],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());
      const answer = async (...labels) => {
        const { respond } = await page.engine.captureRequest({
          purpose: "chat",
        });
        respond(chatActions(...labels));
      };
      const aiWindow = await openSidebar(page.win);
      await answer("Compare prices", "Find reviews");
      await TestUtils.waitForCondition(
        () => sidebarCounts().join() == "2",
        "Waiting for the first tab's chats"
      );
      const otherTab = await page.openTab(newPageUrl());
      await answer("Summarize it");
      await TestUtils.waitForCondition(
        () => sidebarCounts().join() == "2,1",
        "Waiting for the second tab's chat"
      );

      // The first time back loads them again, and later ones don't.
      for (const [tab, counts] of [
        [page.tab, "2,1,2"],
        [otherTab, "2,1,2,1"],
        [page.tab, "2,1,2,1,2"],
      ]) {
        await BrowserTestUtils.switchTab(page.win.gBrowser, tab);
        await TestUtils.waitForCondition(
          () => sidebarCounts().join() == counts,
          `Waiting for the views to be ${counts}`
        );
      }
      sidebarPrompt(aiWindow, "Find reviews").click();
      await page.engine.captureRequest({ purpose: "chat" });
      const click = await waitForClick("chat");
      Assert.equal(click.count, "2", "Counts the buttons it was clicked among");
    });

    it("doesn't record a tab's last suggestions for the page it moved to", async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.sidebar.openByDefault", true]],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());
      await openSidebar(page.win);
      const first = await page.engine.captureRequest({ purpose: "chat" });
      first.respond(chatActions("Compare prices", "Find reviews"));
      await TestUtils.waitForCondition(
        () => sidebarCounts().join() == "2",
        "Waiting for the first page's chats"
      );
      await page.openTab("about:blank");
      await loadInTab(page.tab, newPageUrl());

      await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);

      const second = await page.engine.captureRequest({ purpose: "chat" });
      second.respond(chatActions("Summarize it"));
      await TestUtils.waitForCondition(
        () => sidebarCounts().length > 1,
        "Waiting for the second page's chat"
      );
      Assert.equal(
        sidebarCounts().join(),
        "2,1",
        "Only the new page's chat is recorded for it"
      );
    });

    it("runs a suggestion picked in the sidebar", async () => {
      const aiWindow = await openSidebar(page.win);
      const suggestion = await page.engine.captureRequest({ purpose: "chat" });
      suggestion.respond(
        JSON.stringify({ actions: [{ type: "chat", label: "Compare prices" }] })
      );
      await waitForSettledStarters(aiWindow);

      sidebarPrompt(aiWindow, "Compare prices").click();

      const { request } = await page.engine.captureRequest({ purpose: "chat" });
      Assert.ok(
        JSON.stringify(request).includes("Compare prices"),
        "The suggestion is asked in a chat"
      );
      const shown = recorded("actionsToolbarShown").at(-1);
      const [{ flow_id, model }] = recorded("actionsToolbarRequest");
      Assert.deepEqual(
        shown,
        {
          cached: "false",
          count: "1",
          flow_id,
          lengths: String("Compare prices".length),
          model,
          same_page: "false",
          sources: "model",
          surface: "sidebar",
          types: "chat",
        },
        "The suggestion is recorded as shown in the sidebar"
      );
      const { chat_id, shown_ms, ...click } = await waitForClick("chat");
      Assert.ok(chat_id, "The click has the chat it started");
      Assert.greaterOrEqual(Number(shown_ms), 0, "How long it showed");
      Assert.deepEqual(
        click,
        {
          count: "1",
          flow_id,
          // Clicked from script, like a keyboard does.
          input: "keyboard",
          length: String("Compare prices".length),
          model,
          position: "1",
          repeated: "false",
          source: "model",
          surface: "sidebar",
          type: "chat",
        },
        "The click is recorded as made in the sidebar"
      );
    });

    it("doesn't record suggestions for a tab left before they came", async () => {
      await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      await page.openTab("about:blank");

      respond(chatActions("Compare prices"));

      await TestUtils.waitForCondition(
        () => recorded("actionsToolbarRequest").length,
        "Waiting for the answer"
      );
      await SmartActionsToolbar.startersForSidebar(page.win, page.tab);
      Assert.deepEqual(
        recorded("actionsToolbarShown").filter(
          ({ surface }) => surface == "sidebar"
        ),
        [],
        "The sidebar never showed them"
      );
    });

    it("counts moving the suggestions to the bar as the same view", async () => {
      const aiWindow = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond(
        JSON.stringify({
          actions: [{ label: "cheaper alternatives", type: "search" }],
        })
      );
      await waitForSettledStarters(aiWindow);

      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.actionsToolbar.visible", true]],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());

      // The bar of the last test's page can still be recorded in this one.
      const { flow_id: flowId } = recorded("actionsToolbarRequest").at(-1);
      const shown = await TestUtils.waitForCondition(
        () =>
          recorded("actionsToolbarShown").find(
            ({ flow_id, surface }) => flow_id == flowId && surface == "bar"
          ),
        "Waiting for the bar to be recorded"
      );
      Assert.equal(shown.cached, "false", "It's from this view's request");
    });

    it("runs a pending action only once", async () => {
      const pending = Promise.withResolvers();
      onTestFinished(() => pending.resolve());
      const createAITab = sandbox
        .stub(AIWindow, "createAITab")
        .returns(pending.promise);
      const aiWindow = await openSidebar(page.win);
      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond(
        JSON.stringify({
          actions: [{ type: "smart_page", label: "Make a packing list" }],
        })
      );
      await waitForSettledStarters(aiWindow);

      const chip = sidebarPrompt(aiWindow, "Make a packing list");
      chip.click();
      chip.click();

      Assert.equal(
        createAITab.callCount,
        1,
        "A second click keeps the pending Smart Page"
      );
    });
  });

  describe("from the sidebar's Show Suggestions submenu", () => {
    usePrefs({ clear: [["browser.smartwindow.actionsToolbar.visible"]] });

    /**
     * @param {Element} aiWindow
     * @returns {Promise<ShadowRoot>} The sidebar menu, open on its Show
     *   Suggestions submenu.
     */
    async function openSuggestions(aiWindow) {
      const root = aiWindow.shadowRoot.querySelector(
        "smartwindow-more-menu"
      ).shadowRoot;
      const panel = root.querySelector("#history-menu");
      await openPanelList(panel, () =>
        root.querySelector(".history-menu-button").click()
      );
      (
        await TestUtils.waitForCondition(
          () => root.querySelector('[data-l10n-id="smart-actions-placement"]'),
          "Waiting for the Suggestions item"
        )
      ).click();
      await TestUtils.waitForCondition(
        () =>
          root.querySelector(
            '[data-l10n-id="smart-actions-placement-sidebar"]'
          ),
        "Waiting for the choices"
      );
      return root;
    }

    /**
     * @param {ShadowRoot} root
     * @returns {Array<[string, boolean]>} Each choice and whether it's checked.
     */
    function choices(root) {
      return [...root.querySelectorAll('panel-item[type="checkbox"]')].map(
        item => [item.dataset.l10nId, item.checked]
      );
    }

    describe("with the sidebar menu's choice turned off", () => {
      usePrefs([["browser.smartwindow.actionsToolbar.sidebarMenu", false]]);

      it("leaves Show Suggestions out of the sidebar's menu", async () => {
        const aiWindow = await openSidebar(page.win);
        const { respond } = await page.engine.captureRequest({
          purpose: "chat",
        });
        respond(
          JSON.stringify({
            actions: [
              { type: "chat", label: "Compare prices" },
              { type: "search", label: "Bike reviews" },
            ],
          })
        );
        await waitForSettledStarters(aiWindow, ["Compare prices"]);
        const menu = aiWindow.shadowRoot.querySelector("smartwindow-more-menu");
        const panel = menu.shadowRoot.querySelector("#history-menu");
        await openPanelList(panel, () =>
          menu.shadowRoot.querySelector(".history-menu-button").click()
        );
        await aiWindow.updateComplete;
        await menu.updateComplete;

        Assert.ok(
          menu.shadowRoot.querySelector(
            '[data-l10n-id="aiwindow-history-menu-chat-history"]'
          ),
          "The menu shows its other items"
        );
        Assert.ok(
          !menu.shadowRoot.querySelector(
            '[data-l10n-id="smart-actions-placement"]'
          ),
          "No Show Suggestions item"
        );
        const hidden = BrowserTestUtils.waitForEvent(panel, "hidden");
        panel.hide();
        await hidden;
      });
    });

    describe("with automatic suggestions", () => {
      usePrefs([[AUTO_SUGGEST_PREF, true]]);

      it("moves suggestions to the sidebar and back without asking again", async () => {
        const aiWindow = await openSidebar(page.win);
        const { respond } = await page.engine.captureRequest({
          purpose: "chat",
        });
        respond(
          JSON.stringify({
            actions: [
              { type: "chat", label: "Compare prices" },
              { type: "search", label: "Bike reviews" },
            ],
          })
        );
        await waitForSettledStarters(aiWindow, ["Compare prices"]);
        const engines = page.engine.createEngine.callCount;

        const root = await openSuggestions(aiWindow);
        Assert.deepEqual(choices(root), [
          ["smart-actions-placement-toolbar", true],
          ["smart-actions-placement-sidebar", false],
        ]);
        const hidden = BrowserTestUtils.waitForEvent(
          root.querySelector("#history-menu"),
          "hidden"
        );
        // The bar hiding makes the sidebar taller, which would close the menu
        // if it came while reopening it.
        const resized = BrowserTestUtils.waitForEvent(
          aiWindow.documentGlobal,
          "resize"
        );
        root
          .querySelector('[data-l10n-id="smart-actions-placement-sidebar"]')
          .click();
        await hidden;
        await resized;

        await waitForSettledStarters(aiWindow, [
          "Compare prices",
          "Bike reviews",
        ]);
        Assert.ok(
          !isToolbarShown(page.win),
          "Only the sidebar shows suggestions"
        );
        const reopened = await openSuggestions(aiWindow);
        Assert.deepEqual(choices(reopened), [
          ["smart-actions-placement-toolbar", false],
          ["smart-actions-placement-sidebar", true],
        ]);
        reopened
          .querySelector('[data-l10n-id="smart-actions-placement-toolbar"]')
          .click();

        await waitForSettledStarters(aiWindow, ["Compare prices"]);
        await waitForToolbar(
          page.win,
          () =>
            isToolbarShown(page.win) &&
            suggestionLabels(page.win).includes("Bike reviews"),
          "The search returns to the bar"
        );
        Assert.equal(
          page.engine.createEngine.callCount,
          engines,
          "Reuses the answer"
        );
      });
    });
  });
});

/**
 * @param {AIWindowTestPage} page
 * @returns {number} How many engines were built for sidebar starters.
 */
function startersEngines(page) {
  return page.engine.createEngine
    .getCalls()
    .filter(call => call.args[0]?.purpose == "convo-starters-sidebar").length;
}

/**
 * @returns {string[]} How many buttons each recorded view of the sidebar had.
 */
function sidebarCounts() {
  return recorded("actionsToolbarShown")
    .filter(({ surface }) => surface == "sidebar")
    .map(({ count }) => count);
}

/**
 * @param {Element} aiWindow
 * @param {string[]} [texts] - The expected starter labels in order.
 * @returns {Promise<object[]>} The sidebar's starters, once settled.
 */
function waitForSettledStarters(aiWindow, texts) {
  return waitForSidebarStarters(
    aiWindow.documentGlobal.browsingContext.topChromeWindow,
    texts &&
      (starters =>
        starters.length == texts.length &&
        starters.every(({ text }, i) => text == texts[i]))
  );
}
