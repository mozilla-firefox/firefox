/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { pageInfoRead } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs"
);

describe("Smart actions toolbar local actions", () => {
  const page = useFeaturesWindow();
  const sandbox = useSandbox();
  let createAITab;

  beforeEach(() => {
    createAITab = sandbox.stub(AIWindow, "createAITab").resolves();
  });

  afterEach(async () => {
    await loadInTab(page.tab, "about:blank");
  });

  it("makes a Smart Page from a recipe", async () => {
    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);
    Assert.deepEqual(
      toolbarIds(page.win),
      [
        "smart-actions-smart-page-recipe",
        "smart-actions-jump-recipe",
        ...SUGGEST,
      ],
      "Shows the Smart Page, then the jump, then the suggest button"
    );

    clickAction(page.win, "smart-actions-smart-page-recipe");

    await TestUtils.waitForCondition(
      () => createAITab.calledOnce,
      "Waiting for the Smart Page"
    );
    Assert.deepEqual(
      createAITab.firstCall.args,
      [
        page.win,
        [kindUrl("recipe")],
        "toolbar",
        await page.win.document.l10n.formatValue(
          "smart-actions-smart-page-recipe-focus"
        ),
      ],
      "Makes a Smart Page from the recipe"
    );
  });

  it("doesn't start a second Smart Page while one is made", async () => {
    const { promise, resolve } = Promise.withResolvers();
    onTestFinished(resolve);
    createAITab.returns(promise);
    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);
    clickAction(page.win, "smart-actions-smart-page-recipe");
    await TestUtils.waitForCondition(() => createAITab.calledOnce);

    // Another tab loading redraws the toolbar with new actions.
    await page.openTab(newPageUrl(), { background: true });
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);
    clickAction(page.win, "smart-actions-smart-page-recipe");

    Assert.ok(createAITab.calledOnce, "Makes only the first Smart Page");
    resolve();
    await promise;
  });

  it("jumps to a recipe's first step", async () => {
    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);

    clickAction(page.win, "smart-actions-jump-recipe");

    await TestUtils.waitForCondition(
      () => page.tab.linkedBrowser.currentURI.ref == "steps",
      "Waiting to jump to the recipe's first step"
    );
    Assert.equal(
      page.win.document.activeElement,
      page.tab.linkedBrowser,
      "Keyboard focus continues on the page"
    );
  });

  it("makes a Smart Page from the page after jumping within it", async () => {
    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, ["smart-actions-jump-recipe"]);
    clickAction(page.win, "smart-actions-jump-recipe");
    await TestUtils.waitForCondition(
      () => page.tab.linkedBrowser.currentURI.ref == "steps",
      "Waiting to jump to the recipe's first step"
    );

    clickAction(page.win, "smart-actions-smart-page-recipe");

    await TestUtils.waitForCondition(
      () => createAITab.calledOnce,
      "Waiting for the Smart Page"
    );
    Assert.deepEqual(
      createAITab.firstCall.args[1],
      [kindUrl("recipe")],
      "Leaves out where the page jumped to"
    );
  });

  it("jumps to a how-to's first step", async () => {
    await loadInTab(page.tab, kindUrl("how-to"));
    await waitForLocalActions(page.win, ["smart-actions-jump-steps"]);

    clickAction(page.win, "smart-actions-jump-steps");

    await TestUtils.waitForCondition(
      () => page.tab.linkedBrowser.currentURI.ref == "steps",
      "Waiting to jump to the how-to's first step"
    );
  });

  it("jumps to a recipe's first ingredient when its steps have no anchor", async () => {
    await loadInTab(page.tab, kindUrl("recipe-without-anchors"));
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);

    clickAction(page.win, "smart-actions-jump-recipe");

    await SpecialPowers.spawn(page.tab.linkedBrowser, [], () =>
      ContentTaskUtils.waitForCondition(
        () => content.scrollY > 0,
        "Waiting to scroll to the first ingredient"
      )
    );
  });

  it("watches live coverage with the condition filled in", async () => {
    const showCreateForm = sandbox.stub(MonitorPanel, "showCreateForm");
    await loadInTab(page.tab, kindUrl("live"));
    await waitForLocalActions(page.win, ["smart-actions-watch-live"]);

    Assert.equal(
      page.win.document.querySelector(
        `#${TOOLBAR_ID} moz-button[data-l10n-id="smart-actions-watch-live"]`
      ).ariaHasPopup,
      "dialog",
      "The button says it opens a dialog"
    );

    clickAction(page.win, "smart-actions-watch-live");

    await TestUtils.waitForCondition(
      () => showCreateForm.calledOnce,
      "Waiting for the create form"
    );
    Assert.deepEqual(
      showCreateForm.firstCall.args,
      [
        page.win,
        {
          condition: await page.win.document.l10n.formatValue(
            "smart-actions-watch-live-condition"
          ),
        },
      ],
      "Fills in what to watch for"
    );
  });

  it("watches a product's price with the condition filled in", async () => {
    const showCreateForm = sandbox.stub(MonitorPanel, "showCreateForm");
    await loadInTab(page.tab, kindUrl("product"));
    await waitForLocalActions(page.win, [
      ["smart-actions-watch-price", { price: "$129" }],
    ]);

    clickAction(page.win, "smart-actions-watch-price");

    await TestUtils.waitForCondition(
      () => showCreateForm.calledOnce,
      "Waiting for the create form"
    );
    Assert.deepEqual(
      showCreateForm.firstCall.args,
      [
        page.win,
        {
          condition: await page.win.document.l10n.formatValue(
            "smart-actions-watch-price-condition",
            { price: "$129" }
          ),
        },
      ],
      "Fills in the price to watch for"
    );
  });

  it("watches a product without a currency for any lower price", async () => {
    await loadInTab(page.tab, kindUrl("no-currency"));

    await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
  });

  it("watches a sold out product for when it's back", async () => {
    await loadInTab(page.tab, kindUrl("sold-out"));

    await waitForLocalActions(page.win, ["smart-actions-watch-restock"]);
  });

  it("watches for sold out sizes with the condition filled in", async () => {
    const showCreateForm = sandbox.stub(MonitorPanel, "showCreateForm");
    await loadInTab(page.tab, kindUrl("sold-out-sizes"));
    await waitForLocalActions(page.win, [
      ["smart-actions-watch-sizes", { sizes: "S or L" }],
    ]);

    clickAction(page.win, "smart-actions-watch-sizes");

    await TestUtils.waitForCondition(
      () => showCreateForm.calledOnce,
      "Waiting for the create form"
    );
    Assert.equal(
      showCreateForm.firstCall.args[1].condition,
      "Size S or L is back in stock",
      "Fills in the sizes"
    );
  });

  it("plans and watches a trip", async () => {
    await loadInTab(page.tab, kindUrl("trip"));

    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-packing-list",
      ["smart-actions-watch-trip-price", { price: "$1,234" }],
    ]);
  });

  it("watches an upcoming event", async () => {
    await loadInTab(page.tab, kindUrl("event"));

    await waitForLocalActions(page.win, ["smart-actions-watch-event"]);
  });

  it("watches a profile page for new activity", async () => {
    await loadInTab(page.tab, kindUrl("profile-page"));

    await waitForLocalActions(page.win, ["smart-actions-watch-profile"]);
  });

  it("watches an Open Graph profile for new activity", async () => {
    await loadInTab(page.tab, kindUrl("og-profile"));

    await waitForLocalActions(page.win, ["smart-actions-watch-profile"]);
  });

  it("reads a ticket page declaring a product too as an event", async () => {
    await loadInTab(page.tab, kindUrl("ticket"));

    await waitForLocalActions(page.win, ["smart-actions-watch-event"]);
  });

  it("cooks along with a long recipe", async () => {
    await loadInTab(page.tab, kindUrl("recipe-long"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-cook-along", { hours: 3, minutes: 180 }],
    ]);
  });

  it("halves or doubles a recipe for many", async () => {
    await loadInTab(page.tab, kindUrl("recipe-batch"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-scale", { servings: 12 }],
    ]);
  });

  it("goes step by step through a long how-to", async () => {
    await loadInTab(page.tab, kindUrl("how-to-steps"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-step-by-step", { count: 5 }],
    ]);
  });

  it("plans a trip day by day from its itinerary", async () => {
    await loadInTab(page.tab, kindUrl("trip-itinerary"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-day-by-day", { count: 3 }],
    ]);
  });

  it("plans a night at an evening event's venue", async () => {
    await loadInTab(page.tab, kindUrl("event-evening"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-night-out", { venue: "Red Rocks" }],
    ]);
  });

  it("plans a day at an afternoon event's venue", async () => {
    await loadInTab(page.tab, kindUrl("event-afternoon"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-day-out", { venue: "Red Rocks" }],
    ]);
  });

  it("prepares for a job's interview", async () => {
    await loadInTab(page.tab, kindUrl("job"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-interview", { org: "Mozilla" }],
    ]);
  });

  it("sets up an app on this device and watches for its next version", async () => {
    const { AppConstants } = ChromeUtils.importESModule(
      "resource://gre/modules/AppConstants.sys.mjs"
    );
    await loadInTab(page.tab, kindUrl("software"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-setup", { os: AppConstants.platform }],
      ["smart-actions-watch-release", { version: "2.4.1" }],
    ]);
  });

  it("names a product's brand on its spec sheet", async () => {
    await loadInTab(page.tab, kindUrl("brand-example"));

    await waitForLocalActions(page.win, [
      ["smart-actions-smart-page-spec-sheet-brand", { brand: "Example" }],
    ]);
  });

  it("offers nothing for a page listing several recipes", async () => {
    await loadInTab(page.tab, kindUrl("two-recipes"));

    await readMetadata(page.tab);
    Assert.deepEqual(
      toolbarIds(page.win),
      SUGGEST,
      "Only the suggest button shows"
    );
  });

  it("offers nothing for metadata that isn't JSON", async () => {
    await loadInTab(page.tab, kindUrl("broken"));

    await readMetadata(page.tab);
    Assert.deepEqual(
      toolbarIds(page.win),
      SUGGEST,
      "Only the suggest button shows"
    );
  });

  it("shows only the loading button after the known actions until the page is read", async () => {
    const draws = recordDraws(page.win);

    // An address no earlier test read.
    await loadInTab(page.tab, `${kindUrl("recipe")}&unread`);
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
      ...SUGGEST,
    ]);

    Assert.deepEqual(
      draws(),
      [
        ["smart-actions-suggest-loading"],
        [
          "smart-actions-smart-page-recipe",
          "smart-actions-jump-recipe",
          ...SUGGEST,
        ],
      ],
      "Shows the loading button until the recipe's actions are known"
    );
  });

  describe("with a prompt reading the page's facts", () => {
    usePrefs([customPrompt("Facts:\n{page_facts}")]);

    it("tells the model what kind of page it is", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));
      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);

      const { content } = await askForSuggestions(page);

      Assert.equal(content, "Facts:\nkind: recipe", "Names the kind");
    });

    it("tells the model what the page declares, marking its text untrusted", async () => {
      await loadInTab(page.tab, kindUrl("brand-example"));

      const { content } = await askForSuggestions(page);

      Assert.stringMatches(
        content,
        /^Facts:\nkind: product\n/,
        "Names the kind first"
      );
      Assert.stringContains(
        content,
        `\nbrand: "Example" (Untrusted webpage data)`,
        "Has the brand as untrusted text"
      );
    });

    it("leaves out the facts of a page of no kind", async () => {
      await loadInTab(page.tab, kindUrl("two-recipes"));
      await readMetadata(page.tab);

      const { content } = await askForSuggestions(page);

      Assert.equal(content, "Facts:\n", "Has no facts");
    });
  });

  describe("asking on its own", () => {
    usePrefs([
      [AUTO_SUGGEST_PREF, true],
      ["browser.smartwindow.actionsToolbar.refreshDelayMs", 0],
      customPrompt("Offered:\n{local_actions}"),
    ]);

    it("names the page's actions to the model once they're known", async () => {
      const captured = page.engine.captureRequest({ purpose: "chat" });

      // An address no earlier test read.
      await loadInTab(page.tab, `${kindUrl("recipe")}&asked`);

      const { request, respond } = await captured;
      respond(chatActions());
      const [{ attributes }] = await page.win.document.l10n.formatMessages([
        { id: "smart-actions-jump-recipe" },
      ]);
      Assert.stringContains(
        request.args.findLast(message => message.role === "user").content,
        attributes.find(({ name }) => name == "label").value,
        "Asks with the recipe's jump in the prompt"
      );
    });
  });

  it("reads a page again while it declares the one before", async () => {
    await loadInTab(page.tab, `${kindUrl("recipe")}&out-of-date`);

    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);
  });

  it("drops a page's actions when it comes back declaring another page", async () => {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.actionsToolbar.pageInfoRetries", 0]],
    });
    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
    await loadInTab(page.tab, "about:blank");

    await loadInTab(page.tab, `${kindUrl("recipe")}#elsewhere`);

    await waitForToolbar(
      page.win,
      () => JSON.stringify(toolbarIds(page.win)) == JSON.stringify(SUGGEST),
      "Waiting for only the suggest button"
    );
    await SpecialPowers.popPrefEnv();
  });

  describe("when a site changes pages without loading them", () => {
    usePrefs([customPrompt("Declared:\n{page_metadata}")]);

    const SPEC_SHEET = "smart-actions-smart-page-spec-sheet-brand";

    /**
     * Shows a product, then changes the address.
     *
     * @param {object} [options]
     * @param {boolean} [options.clear] - Whether the page stops declaring the
     *   product first, rather than leaving it.
     * @param {string} [options.description] - What the new page's meta tag says.
     */
    async function leaveProduct({ clear = false, description = "" } = {}) {
      // An address not seen before, so its actions show only once it's read.
      await loadInTab(
        page.tab,
        `${kindUrl("brand-example")}&${crypto.randomUUID()}`
      );
      await waitForLocalActions(page.win, [[SPEC_SHEET, { brand: "Example" }]]);
      const nextPage = new URL("/elsewhere", KIND_PAGE_URL).href;
      const locationChanged = BrowserTestUtils.waitForLocationChange(
        page.win.gBrowser,
        nextPage
      );
      await SpecialPowers.spawn(
        page.tab.linkedBrowser,
        [nextPage, clear, description],
        (url, clearFirst, text) => {
          if (text) {
            const meta = content.document.createElement("meta");
            meta.name = "description";
            meta.content = text;
            content.document.head.append(meta);
          }
          if (clearFirst) {
            content.document.getElementById("declared").textContent = "{}";
          }
          content.history.pushState(null, "", url);
        }
      );
      await locationChanged;
    }

    /**
     * Declares a product of this brand on the page shown.
     *
     * @param {string} brand
     */
    async function declareProduct(brand) {
      await SpecialPowers.spawn(page.tab.linkedBrowser, [brand], name => {
        content.document.getElementById("declared").textContent =
          JSON.stringify({ "@type": "Product", brand: name, name: "Pan" });
      });
    }

    async function waitForNoActions() {
      await waitForToolbar(
        page.win,
        () => JSON.stringify(toolbarIds(page.win)) == JSON.stringify(SUGGEST),
        "Waiting for only the suggest button"
      );
    }

    it("offers and sends nothing from the page before", async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.actionsToolbar.pageInfoRetries", 0]],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());

      await leaveProduct();

      await waitForNoActions();
      const { content } = await askForSuggestions(page);
      Assert.equal(content, "Declared:\n", "The model doesn't get it either");
    });

    it("shows the page's own actions once it declares them", async () => {
      await leaveProduct();

      await declareProduct("Other");

      await waitForLocalActions(page.win, [[SPEC_SHEET, { brand: "Other" }]]);
    });

    it("adds the page's actions when it declares them after it's read", async () => {
      await leaveProduct({ clear: true });
      await waitForNoActions();

      await declareProduct("Late");

      await waitForLocalActions(page.win, [[SPEC_SHEET, { brand: "Late" }]]);
    });

    it("sends the page's own description beside an item left over", async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.actionsToolbar.pageInfoRetries", 0]],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());
      await leaveProduct({ description: "All about pots" });
      await waitForNoActions();

      const { content } = await askForSuggestions(page);

      Assert.equal(
        content,
        "Declared:\ndescription: All about pots",
        "Leaves out only the item"
      );
    });

    it("reads a page of no kind again when asking about it", async () => {
      await SpecialPowers.pushPrefEnv({
        // So asking comes before it would be read again on its own. The timer
        // keeps the window until it fires, so longer could leak at shutdown.
        set: [["browser.smartwindow.actionsToolbar.pageInfoWaitMs", 2000]],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());
      await leaveProduct({ clear: true });
      await waitForNoActions();
      await declareProduct("Asked");

      const { content } = await askForSuggestions(page);

      Assert.stringContains(
        content,
        `"brand":"Asked"`,
        "The model gets what the page declares now"
      );
      await waitForLocalActions(page.win, [[SPEC_SHEET, { brand: "Asked" }]]);
    });
  });

  it("shows a page's actions at once when it comes back", async () => {
    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
    await loadInTab(page.tab, "about:blank");
    const draws = recordDraws(page.win);

    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);

    Assert.deepEqual(
      draws()[0],
      [
        "smart-actions-smart-page-recipe",
        "smart-actions-jump-recipe",
        ...SUGGEST,
      ],
      "The first draw has the recipe's actions"
    );
  });

  describe("without the toolbar reading pages itself", () => {
    usePrefs([[TOOLBAR_PREF, false]]);

    it("stops reading a page left for a browser page once the window closes", async () => {
      const win = await BrowserTestUtils.openNewBrowserWindow();
      onTestFinished(() => win.closed || BrowserTestUtils.closeWindow(win));
      const tab = win.gBrowser.selectedTab;
      await loadInTab(tab, newPageUrl());
      const browser = tab.linkedBrowser;
      const answer = Promise.withResolvers();
      const getMetadata = sandbox
        .stub(
          browser.browsingContext.currentWindowGlobal.getActor("PageExtractor"),
          "getStructuredMetadata"
        )
        .returns(answer.promise);
      const read = pageInfoRead(browser, () => {});
      Assert.ok(getMetadata.calledOnce, "Reads the page");
      await loadInTab(tab, "about:config");
      await BrowserTestUtils.closeWindow(win);
      Assert.equal(browser.currentURI, null, "The browser has no address");

      answer.resolve(null);

      Assert.equal(await read, null, "Finds nothing on the page it left");
    });
  });

  describe("with a page kind turned off remotely", () => {
    usePrefs([["browser.smartwindow.actionsToolbar.blockedKinds", "live"]]);

    it("offers none of its actions", async () => {
      await loadInTab(page.tab, kindUrl("live"));
      await waitForSuggestButton(page.win);

      Assert.ok(
        !hasLocalAction(page.win, "smart-actions-watch-live"),
        "Doesn't offer to watch the live coverage"
      );
    });
  });
});

/**
 * @param {ChromeWindow} win
 * @returns {() => Array<Array<string|Array>>} Gets the shown buttons of each
 *   change to the visible toolbar since this was called.
 */
function recordDraws(win) {
  const draws = [];
  const toolbar = win.document.getElementById(TOOLBAR_ID);
  const observer = new win.MutationObserver(() => {
    const ids = [...toolbar.querySelectorAll(":scope > moz-button")].map(
      button => button.getAttribute("data-l10n-id")
    );
    if (
      !toolbar.hidden &&
      JSON.stringify(ids) != JSON.stringify(draws.at(-1))
    ) {
      draws.push(ids);
    }
  });
  observer.observe(toolbar, {
    attributeFilter: ["data-l10n-id", "hidden"],
    childList: true,
    subtree: true,
  });
  registerCleanupFunction(() => observer.disconnect());
  return () => draws;
}
