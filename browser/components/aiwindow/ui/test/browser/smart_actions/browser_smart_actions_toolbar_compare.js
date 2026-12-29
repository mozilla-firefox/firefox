/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AutoTabGroupingSuggestions } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AutoTabGroupingSuggestions.sys.mjs"
);

describe("Smart actions toolbar compare", () => {
  const page = useFeaturesWindow();
  const sandbox = useSandbox();
  let createAITab;

  beforeEach(() => {
    createAITab = sandbox.stub(AIWindow, "createAITab").resolves();
  });

  afterEach(async () => {
    await loadInTab(page.tab, "about:blank");
  });

  describe("grouping related tabs", () => {
    usePrefs([
      ["browser.smartwindow.autoTabGrouping.enabled", true],
      ["browser.smartwindow.autoTabGrouping.minTabsPerGroup", 2],
    ]);

    let labelForGroup;

    beforeEach(() => {
      labelForGroup = sandbox.stub(
        AutoTabGroupingSuggestions,
        "_labelForGroup"
      );
    });

    it("groups the open recipes, with a name when the model gives none", async () => {
      labelForGroup.resolves("");
      await loadInTab(page.tab, kindUrl("recipe"));
      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
      const stew = await page.openTab(kindUrl("recipe-without-anchors"));
      await waitForLocalActions(page.win, [
        ["smart-actions-compare", { count: 2 }],
        "smart-actions-group-recipes",
      ]);

      clickAction(page.win, "smart-actions-group-recipes");

      const group = await TestUtils.waitForCondition(
        () => stew.group,
        "The current tab is grouped"
      );
      onTestFinished(() => group.isConnected && group.ungroupTabs());
      const name = await page.win.document.l10n.formatValue(
        "smart-actions-group-name"
      );
      await TestUtils.waitForCondition(
        () => group.label == name,
        "Gives it the generic name"
      );
      Assert.ok(labelForGroup.calledOnce, "Asked the model first");
    });

    it("groups the open products, names the group and leaves other kinds alone", async () => {
      labelForGroup.resolves("City and road bikes");
      const recipe = await page.openTab(kindUrl("recipe"));
      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
      const product = await page.openTab(kindUrl("product"));
      await waitForLocalActions(page.win, [
        ["smart-actions-watch-price", { price: "$129" }],
      ]);
      const road = await page.openTab(kindUrl("bike-road"));
      await waitForLocalActions(page.win, ["smart-actions-group-products"]);

      let firstLabel;
      const created = BrowserTestUtils.waitForEvent(
        page.win,
        "TabGroupCreate",
        false,
        event => {
          firstLabel = event.target.label;
          return true;
        }
      );
      clickAction(page.win, "smart-actions-group-products");

      const { target: group } = await created;
      Assert.equal(firstLabel, "", "Starts without a name");
      onTestFinished(() => group.isConnected && group.ungroupTabs());
      await TestUtils.waitForCondition(
        () => group.label == "City and road bikes",
        "The model names the group"
      );
      Assert.deepEqual(
        labelForGroup.firstCall.args[0],
        [product, road],
        "Names it from the grouped tabs"
      );
      Assert.deepEqual(group.tabs, [product, road], "Groups the products");
      Assert.ok(!recipe.group, "Leaves the recipe alone");
      await waitForToolbar(
        page.win,
        () => !hasLocalAction(page.win, "smart-actions-group-products"),
        "The group is no longer offered"
      );
    });

    it("lets go of the button before the model names the group", async () => {
      const named = Promise.withResolvers();
      onTestFinished(() => named.resolve(""));
      labelForGroup.returns(named.promise);
      await loadInTab(page.tab, kindUrl("recipe"));
      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
      const stew = await page.openTab(kindUrl("recipe-without-anchors"));
      await waitForLocalActions(page.win, ["smart-actions-group-recipes"]);

      await actionButton(
        page.win,
        "smart-actions-group-recipes"
      ).smartAction.run();

      const { group } = stew;
      onTestFinished(() => group.isConnected && group.ungroupTabs());
      Assert.equal(group.label, "", "The model hasn't answered yet");
      named.resolve("Dinner ideas");
      await TestUtils.waitForCondition(
        () => group.label == "Dinner ideas",
        "Waiting for the model's name"
      );
    });

    it("groups movies only by what they share", async () => {
      await loadInTab(page.tab, kindUrl("movie-drama"));
      await waitForSuggestButton(page.win);
      const comedy = await page.openTab(kindUrl("movie-comedy"));
      await waitForLocalActions(page.win, [
        ["smart-actions-compare-with", { name: "Quiet Harbor" }],
        ["smart-actions-group-named", { name: "Ada Example" }],
      ]);

      const { smartAction } = actionButton(
        page.win,
        "smart-actions-group-named"
      );

      await loadInTab(comedy, kindUrl("movie-other"));

      await waitForLocalActions(page.win, [
        ["smart-actions-compare-with", { name: "Quiet Harbor" }],
      ]);
      Assert.ok(
        !hasLocalAction(page.win, "smart-actions-group-named"),
        "Nothing names a group of them"
      );
      await smartAction.run();
      Assert.ok(!comedy.group, "Nor does a click from just before");
    });

    it("names a group of one line's products for the line", async () => {
      await loadInTab(page.tab, kindUrl("bike-road"));
      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
      await page.openTab(kindUrl("bike-city"));
      await waitForLocalActions(page.win, [
        ["smart-actions-group-named", { name: "Bike" }],
      ]);
    });

    it("names a group of one brand's products for the brand", async () => {
      labelForGroup.resolves("");
      await loadInTab(page.tab, kindUrl("brand-example"));
      await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
      const stockpot = await page.openTab(kindUrl("brand-example-stockpot"));
      await waitForLocalActions(page.win, [
        ["smart-actions-group-named", { name: "Example" }],
      ]);

      clickAction(page.win, "smart-actions-group-named");

      const group = await TestUtils.waitForCondition(
        () => stockpot.group?.label && stockpot.group,
        "Waiting for the named group"
      );
      onTestFinished(() => group.isConnected && group.ungroupTabs());
      Assert.equal(group.label, "Example", "Names it for the brand");
    });
  });

  describe("with a prompt reading local labels", () => {
    usePrefs([customPrompt("Already offered: {local_actions}")]);

    it("tells the model about the comparison across tabs", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));
      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
      await page.openTab(kindUrl("recipe-without-anchors"));
      await waitForLocalActions(page.win, [
        ["smart-actions-compare", { count: 2 }],
      ]);

      const { content, respond } = await askForSuggestions(page);
      respond(chatActions());
      Assert.stringContains(
        content,
        "Compare",
        "Includes the local comparison"
      );
    });
  });

  it("compares the recipes open in the window", async () => {
    await loadInTab(page.tab, kindUrl("recipe"));
    // Read before it's in the background, which keeps it from being read.
    await waitForLocalActions(page.win, [
      "smart-actions-smart-page-recipe",
      "smart-actions-jump-recipe",
    ]);
    await page.openTab(kindUrl("recipe-without-anchors"));
    await waitForLocalActions(page.win, [
      "smart-actions-jump-recipe",
      ["smart-actions-compare", { count: 2 }],
    ]);

    clickAction(page.win, "smart-actions-compare");

    await TestUtils.waitForCondition(
      () => createAITab.calledOnce,
      "Waiting for the Smart Page"
    );
    Assert.deepEqual(
      createAITab.firstCall.args[1].toSorted(),
      [kindUrl("recipe"), kindUrl("recipe-without-anchors")].toSorted(),
      "Compares both recipes"
    );
    const [button] = await page.win.document.l10n.formatMessages([
      { args: { count: 2 }, id: "smart-actions-compare" },
    ]);
    Assert.deepEqual(
      createAITab.firstCall.args[3],
      { title: button.attributes.find(({ name }) => name == "label").value },
      "Names the page by the button's label"
    );
  });

  it("compares a page that declares its recipe after the site changes to it", async () => {
    await loadInTab(page.tab, kindUrl("two-recipes"));
    const nextPage = new URL("/changed", kindUrl("recipe")).href;
    const locationChanged = BrowserTestUtils.waitForLocationChange(
      page.win.gBrowser,
      nextPage
    );
    await SpecialPowers.spawn(page.tab.linkedBrowser, [nextPage], url => {
      content.document.getElementById("declared").textContent = "{}";
      content.history.pushState(null, "", url);
    });
    await locationChanged;
    await readMetadata(page.tab);

    await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
      content.document.getElementById("declared").textContent = JSON.stringify({
        "@type": "Recipe",
        name: "Chili",
      });
    });
    await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);
    await page.openTab(kindUrl("recipe-without-anchors"));

    await waitForLocalActions(page.win, [
      ["smart-actions-compare", { count: 2 }],
    ]);
  });

  it("watches and compares places to stay", async () => {
    await loadInTab(page.tab, kindUrl("stay"));
    await waitForLocalActions(page.win, ["smart-actions-watch-stay"]);
    // In front, so its metadata is read without background throttling.
    await page.openTab(`${kindUrl("stay")}&other`);
    await waitForLocalActions(page.win, [
      "smart-actions-watch-stay",
      ["smart-actions-compare", { count: 2 }],
    ]);

    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);

    await waitForLocalActions(page.win, [
      "smart-actions-watch-stay",
      ["smart-actions-compare", { count: 2 }],
    ]);
  });

  it("names the other tab's brand", async () => {
    await loadInTab(page.tab, kindUrl("brand-example"));
    await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    await page.openTab(kindUrl("brand-test1"));
    await waitForLocalActions(page.win, [
      "smart-actions-watch-product",
      ["smart-actions-compare-with", { name: "Example" }],
    ]);
    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);
    await waitForLocalActions(page.win, [
      "smart-actions-watch-product",
      ["smart-actions-compare-with", { name: "Test1" }],
    ]);
  });

  it("names the first word of another product of the same brand", async () => {
    await loadInTab(page.tab, kindUrl("brand-example"));
    await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    await page.openTab(kindUrl("brand-example-stockpot"));

    // Its name starts with the brand, which is left out.
    await waitForLocalActions(page.win, [
      "smart-actions-watch-product",
      ["smart-actions-compare-with", { name: "Soup" }],
    ]);
    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);
    await waitForLocalActions(page.win, [
      "smart-actions-watch-product",
      ["smart-actions-compare-with", { name: "Stockpot" }],
    ]);
  });

  it("names a page that only has Open Graph tags by its site", async () => {
    await loadInTab(page.tab, kindUrl("brand-test1"));
    await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    await page.openTab(kindUrl("og-product"));

    await waitForLocalActions(page.win, [
      ["smart-actions-watch-price", { price: "$399" }],
      ["smart-actions-compare-with", { name: "Test1" }],
    ]);
    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);
    await waitForLocalActions(page.win, [
      "smart-actions-watch-product",
      ["smart-actions-compare-with-price", { name: "Example", price: "$399" }],
    ]);
  });

  it("names the other tab's site when its page names nothing", async () => {
    await loadInTab(page.tab, kindUrl("unnamed-product"));
    await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    await page.openTab(
      kindUrl("unnamed-product").replace("://example.com", "://example.org")
    );

    await waitForLocalActions(page.win, [
      "smart-actions-watch-product",
      ["smart-actions-compare-with", { name: "example.com" }],
    ]);
  });

  it("keeps the focus on an action that moves", async () => {
    const other = await page.openTab(kindUrl("no-currency"));
    // Read before it's in the background, which keeps it from being read.
    await waitForLocalActions(page.win, ["smart-actions-watch-product"]);
    await page.openTab(kindUrl("product"));
    await waitForLocalActions(page.win, [
      ["smart-actions-watch-price", { price: "$129" }],
      ["smart-actions-compare", { count: 2 }],
    ]);
    page.win.document
      .querySelector(`#${TOOLBAR_ID} [data-l10n-id="smart-actions-suggest"]`)
      .focus();

    BrowserTestUtils.removeTab(other, { skipSessionStore: true });
    await waitForToolbar(
      page.win,
      () => !hasLocalAction(page.win, "smart-actions-compare"),
      "Waiting for the compare action to go"
    );

    Assert.equal(
      page.win.document.activeElement.getAttribute("data-l10n-id"),
      "smart-actions-suggest",
      "The suggest button keeps the focus on its new button"
    );
    // A focused toolbar button keeps vsync running after the test.
    page.win.gBrowser.selectedBrowser.focus();
  });
});
