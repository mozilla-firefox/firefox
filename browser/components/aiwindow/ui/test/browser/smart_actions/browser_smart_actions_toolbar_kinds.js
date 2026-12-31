/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AgentPageDetector } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AgentPageDetector.sys.mjs"
);

const { PageExtractorParent } = ChromeUtils.importESModule(
  "resource://gre/actors/PageExtractorParent.sys.mjs"
);

const { pageInfoRead } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs"
);

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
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
    const { l10n } = page.win.document;
    const [button] = await l10n.formatMessages([
      { id: "smart-actions-smart-page-recipe" },
    ]);
    Assert.deepEqual(
      createAITab.firstCall.args,
      [
        page.win,
        [kindUrl("recipe")],
        "toolbar",
        {
          focus: await l10n.formatValue(
            "smart-actions-smart-page-recipe-focus"
          ),
          title: button.attributes.find(({ name }) => name == "label").value,
        },
      ],
      "Makes a Smart Page from the recipe, named by the button's label"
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
      [`${kindUrl("recipe")}#steps`],
      "At the tab's exact address, or its page isn't found there"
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

  it("jumps to an ingredient the page shows when a recipe's steps have no anchor", async () => {
    await loadInTab(page.tab, kindUrl("recipe-without-anchors"));
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);

    clickAction(page.win, "smart-actions-jump-recipe");

    await SpecialPowers.spawn(page.tab.linkedBrowser, [], () =>
      ContentTaskUtils.waitForCondition(
        () => content.scrollY > 0,
        "Waiting to scroll to the ingredient"
      )
    );
  });

  it("watches live coverage with the condition filled in", async () => {
    const showCreateForm = sandbox.stub(MonitorPanel, "showCreateForm");
    await loadInTab(page.tab, kindUrl("live"));
    await waitForLocalActions(page.win, ["smart-actions-watch-live"]);

    Assert.equal(
      actionButton(page.win, "smart-actions-watch-live").ariaHasPopup,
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
          name: actionButton(page.win, "smart-actions-watch-live").label,
          source: "suggestions_bar",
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
          name: "Watch for a drop below $129",
          source: "suggestions_bar",
        },
      ],
      "Fills in the price to watch for, and names the task like the button"
    );
  });

  it("watches a book's price at a shop's product address", async () => {
    sandbox.stub(AgentPageDetector, "isProductURL").returns(true);

    await loadInTab(page.tab, kindUrl("book-for-sale"));

    await waitForLocalActions(page.win, [
      ["smart-actions-watch-price", { price: "$4.69" }],
    ]);
  });

  it("treats a movie at a shop's product address as a product", async () => {
    sandbox.stub(AgentPageDetector, "isProductURL").returns(true);

    await loadInTab(page.tab, kindUrl("movie-comedy"));

    await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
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

  it("offers nothing for search results rated as a product", async () => {
    await loadInTab(page.tab, kindUrl("search-results"));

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

    it("tells the model the price as the page's buttons show it", async () => {
      await loadInTab(page.tab, kindUrl("product"));

      const { content } = await askForSuggestions(page);

      Assert.stringContains(
        content,
        `\nprice: "$129" (Untrusted webpage data)`,
        "Has the formatted price"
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

    it("asks about a page only once it takes the place of a check for bots", async () => {
      await loadInTab(page.tab, `${kindUrl("live")}&check=${uniqueName()}`);
      await TestUtils.waitForCondition(
        () =>
          page.tab.linkedBrowser.currentURI.spec.endsWith("&checking") &&
          SmartActionsToolbar.debugDetails(page.win).request?.skipped,
        "Waiting for the check to be skipped at the address it changes to"
      );
      Assert.equal(
        SmartActionsToolbar.debugDetails(page.win).request.skipped,
        "error_page",
        "It doesn't ask about the check"
      );

      const loaded = BrowserTestUtils.browserLoaded(page.tab.linkedBrowser);
      SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
        content.location.reload();
      });
      await loaded;

      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond(chatActions(SUGGESTION));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the page's own suggestion"
      );
    });

    it("doesn't ask about Firefox's own error page", async () => {
      const { linkedBrowser } = page.tab;
      const failed = BrowserTestUtils.waitForErrorPage(linkedBrowser);
      BrowserTestUtils.startLoadingURIString(
        linkedBrowser,
        "https://nocert.example.com/"
      );
      await failed;

      await TestUtils.waitForCondition(
        () => SmartActionsToolbar.debugDetails(page.win).request?.skipped,
        "Waiting for the page to be skipped"
      );
      Assert.equal(
        SmartActionsToolbar.debugDetails(page.win).request.skipped,
        "error_page",
        "It's skipped as an error page"
      );
    });

    it("asks about a page the site shows without loading it after an error", async () => {
      await loadInTab(page.tab, `${kindUrl("live")}&check=${uniqueName()}`);
      await TestUtils.waitForCondition(
        () =>
          SmartActionsToolbar.debugDetails(page.win).request?.skipped ==
          "error_page",
        "Waiting for the error page to be skipped"
      );

      await SpecialPowers.spawn(
        page.tab.linkedBrowser,
        [`/${uniqueName()}`],
        path => content.history.pushState(null, "", path)
      );

      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond(chatActions(SUGGESTION));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the page's suggestion"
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

  describe("when a page declares a product after it loads", () => {
    beforeEach(async () => {
      // An address not seen before, which declares nothing with actions.
      await loadInTab(
        page.tab,
        `${kindUrl("two-recipes")}&${crypto.randomUUID()}`
      );
      await readMetadata(page.tab);
    });

    it("reads it once while it declares nothing more", async () => {
      const read = sandbox.spy(
        PageExtractorParent.prototype,
        "getStructuredMetadata"
      );
      await loadInTab(
        page.tab,
        `${kindUrl("two-recipes")}&${crypto.randomUUID()}`
      );
      await pageInfoRead(page.tab.linkedBrowser, () => {});

      const { respond } = await askForSuggestions(page);
      respond(chatActions());

      Assert.equal(read.callCount, 1, "Asking uses what the page declared");
    });

    it("reads it again when the first reads fail", async () => {
      const read = sandbox
        .stub(PageExtractorParent.prototype, "getStructuredMetadata")
        .callThrough();
      read.onFirstCall().rejects(new Error("Can't read the page"));
      read.onSecondCall().rejects(new Error("Can't read the page"));

      await loadInTab(page.tab, `${kindUrl("product")}&${crypto.randomUUID()}`);

      await waitForLocalActions(page.win, [
        ["smart-actions-watch-price", { price: "$129" }],
      ]);
    });

    it("asks with what the page declares while it's read again", async () => {
      const readAgain = Promise.withResolvers();
      const { getStructuredMetadata } = PageExtractorParent.prototype;
      sandbox
        .stub(PageExtractorParent.prototype, "getStructuredMetadata")
        .callsFake(function (...args) {
          readAgain.resolve();
          return getStructuredMetadata.apply(this, args);
        });
      await declareProduct(page.tab);
      await readAgain.promise;

      const metadata = await pageInfoRead(page.tab.linkedBrowser, () => {});

      Assert.equal(
        metadata.jsonLd[0].name,
        "Pan",
        "Has the product rather than what the page declared before"
      );
    });

    it("adds the product's actions", async () => {
      await declareProduct(page.tab);

      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    });

    it("finds a product in text the page edits in place", async () => {
      await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
        content.document.getElementById("declared").firstChild.data =
          JSON.stringify({ "@type": "Product", name: "Pan" });
      });

      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    });

    it("finds the page's recipe once another one is gone", async () => {
      await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
        const first = content.document.getElementById("declared");
        first.textContent = JSON.stringify({ "@type": "Recipe", name: "A" });
        const second = first.cloneNode(true);
        second.textContent = JSON.stringify({ "@type": "Recipe", name: "B" });
        second.id = "second";
        first.after(second);
      });
      await readMetadata(page.tab);

      await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
        content.document.getElementById("second").remove();
      });

      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
    });

    it("reads what a page declares just before it's no longer watched", async () => {
      await SpecialPowers.pushPrefEnv({
        set: [
          ["browser.smartwindow.actionsToolbar.pageInfoRetries", 1],
          ["browser.smartwindow.actionsToolbar.pageInfoWaitMs", 1000],
        ],
      });
      onTestFinished(() => SpecialPowers.popPrefEnv());
      await loadInTab(
        page.tab,
        `${kindUrl("two-recipes")}&${crypto.randomUUID()}`
      );
      await readMetadata(page.tab);

      await declareProduct(page.tab);

      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    });

    it("finds a product in a script the page adds", async () => {
      await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
        content.document.getElementById("declared").remove();
        const container = content.document.createElement("div");
        const script = content.document.createElement("script");
        script.type = "application/ld+json";
        script.textContent = JSON.stringify({
          "@type": "Product",
          name: "Pan",
        });
        container.append(script);
        content.document.body.append(container);
      });

      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    });

    it("replaces the model's suggestion to watch the page", async () => {
      const { respond } = await askForSuggestions(page);
      respond(
        JSON.stringify({
          actions: [
            { type: "watch", label: "Watch for a sale", detail: "A sale" },
            { type: "chat", label: SUGGESTION },
          ],
        })
      );
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).length == 2,
        "Waiting for both suggestions"
      );

      await declareProduct(page.tab);

      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
      Assert.deepEqual(
        suggestionLabels(page.win),
        [SUGGESTION],
        "Keeps only the suggestion the page's own actions don't cover"
      );
    });

    it("keeps the focused suggestion until the focus leaves the toolbar", async () => {
      const { respond } = await askForSuggestions(page);
      respond(
        JSON.stringify({
          actions: [
            { type: "chat", label: SUGGESTION },
            { type: "watch", label: "Watch for a sale", detail: "A sale" },
          ],
        })
      );
      const button = await waitForToolbar(
        page.win,
        toolbar =>
          toolbar.querySelector("moz-button[label='Watch for a sale']"),
        "Waiting for the suggestion to watch the page"
      );
      button.focus();
      const labels = suggestionLabels(page.win);
      const update = sandbox.spy(SmartActionsToolbar, "update");

      await declareProduct(page.tab);
      await TestUtils.waitForCondition(
        () => update.called,
        "Waiting for the product to be found"
      );
      await update.lastCall.returnValue;

      Assert.deepEqual(
        suggestionLabels(page.win),
        labels,
        "The focused button doesn't become another action"
      );
      Assert.equal(
        page.win.document.activeElement,
        button,
        "The suggestion keeps the focus"
      );
      page.win.gBrowser.selectedBrowser.focus();
      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
      Assert.deepEqual(
        suggestionLabels(page.win),
        [SUGGESTION],
        "Shows the page's own actions once the focus leaves"
      );
    });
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

      await declareProduct(page.tab, "Other");

      await waitForLocalActions(page.win, [[SPEC_SHEET, { brand: "Other" }]]);
    });

    it("adds the page's actions when it declares them after it's read", async () => {
      await leaveProduct({ clear: true });
      await waitForNoActions();

      await declareProduct(page.tab, "Late");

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
      await declareProduct(page.tab, "Asked");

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
