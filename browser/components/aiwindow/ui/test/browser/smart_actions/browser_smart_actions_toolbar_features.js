/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);

describe("Smart actions toolbar suggested features", () => {
  const FEATURES_PROMPT =
    "{#can_watch}watch{/can_watch} {#can_smart_page}smart_page{/can_smart_page}{#local_actions}\n{local_actions}{/local_actions}";
  const page = useFeaturesWindow();
  const sandbox = useSandbox();
  usePrefs([customPrompt(FEATURES_PROMPT)]);

  describe("with a prompt reading the page's metadata", () => {
    usePrefs([customPrompt("Declares:\n{page_metadata}")]);

    it("tells the model what the page declares", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));

      const { content } = await askForSuggestions(page);

      Assert.stringMatches(
        content,
        /^Declares:\n\{"@type":"Recipe",.*\}$/,
        "Has the page's item"
      );
    });

    it("sends the page's own item first, without what it points to", async () => {
      await loadInTab(page.tab, kindUrl("busy"));

      const { content } = await askForSuggestions(page);

      Assert.equal(
        content,
        [
          "Declares:",
          JSON.stringify({
            "@type": "Recipe",
            name: "Chili",
            description: `${"x".repeat(300)}…`,
            recipeIngredient: ["beans", "onion", "garlic", "+2 more"],
          }),
          JSON.stringify({ "@type": "Organization", name: "Example Kitchen" }),
          "description: Chili with beans",
          "og:type: article",
        ].join("\n"),
        "Sends each item on its own, the site's last, and leaves out reviews, images and repeated tags"
      );
    });
  });

  describe("with a metadata limit shorter than a block", () => {
    usePrefs([customPrompt("Declares:\n{page_metadata|40}")]);

    it("leaves out a block that doesn't fit the limit", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));

      const { content } = await askForSuggestions(page);

      Assert.equal(content, "Declares:\n", "Leaves the block out whole");
    });
  });

  it("tells the model it can suggest watching and Smart Pages", async () => {
    await loadInTab(page.tab, newPageUrl());

    const content = await askModel(page, []);

    Assert.equal(content, "watch smart_page", "Offers both features");
  });

  it("watches for what the model suggests", async () => {
    const showCreateForm = sandbox.stub(MonitorPanel, "showCreateForm");
    await loadInTab(page.tab, newPageUrl());
    await askModel(page, [
      {
        type: "watch",
        label: "Watch for new chapters",
        detail: "A new chapter is posted",
      },
    ]);

    clickSuggestion(page.win, "Watch for new chapters");

    Assert.deepEqual(
      showCreateForm.firstCall?.args,
      [
        page.win,
        {
          condition: "A new chapter is posted",
          name: "Watch for new chapters",
          source: "suggestions_bar",
        },
      ],
      "Fills in the condition and name the model wrote"
    );
  });

  it("makes the Smart Page the model suggests from this page", async () => {
    const createAITab = sandbox.stub(AIWindow, "createAITab").resolves();
    const url = newPageUrl();
    await loadInTab(page.tab, url);
    await askModel(page, [
      { type: "smart_page", label: "Make a packing list" },
    ]);

    clickSuggestion(page.win, "Make a packing list");

    await TestUtils.waitForCondition(
      () => createAITab.calledOnce,
      "Waiting for the Smart Page"
    );
    Assert.deepEqual(
      createAITab.firstCall.args,
      [
        page.win,
        [url],
        "toolbar",
        { focus: "Make a packing list", title: "Make a packing list" },
      ],
      "Makes a Smart Page from this page, focused on and named by the label"
    );
  });

  it("allows a different watch alongside a local one", async () => {
    await loadInTab(page.tab, kindUrl("live"));
    await waitForLocalActions(page.win, ["smart-actions-watch-live"]);

    const content = await askModel(page, [
      { type: "watch", label: "Watch for a sale", detail: "It goes on sale" },
      { type: "chat", label: "Is it worth it?" },
    ]);

    Assert.stringContains(
      content,
      "watch smart_page",
      "Still offers both types"
    );
    Assert.stringContains(
      content,
      "Watch for updates",
      "Includes the local watch label"
    );
    Assert.deepEqual(
      suggestionLabels(page.win),
      ["Watch for a sale", "Is it worth it?"],
      "Keeps the model's suggestions"
    );
  });

  describe("with a prompt offering jumps", () => {
    usePrefs([
      ["browser.smartwindow.actionsToolbar.actionCount", 4],
      ["browser.smartwindow.actionsToolbar.skipPlaceholders", ""],
      customPrompt(
        "{local_actions}\nText:{#page_text} {page_text|50}{/page_text}"
      ),
    ]);

    it("sends local labels and allows other tasks of the same types", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));
      await waitForLocalActions(page.win, [
        "smart-actions-smart-page-recipe",
        "smart-actions-jump-recipe",
      ]);

      const content = await askModel(page, [
        { type: "smart_page", label: "Make a shopping list" },
        {
          type: "jump",
          label: "Jump to the beans",
          detail: "2 cups dried pinto beans",
        },
      ]);

      Assert.stringContains(
        content,
        "Make a recipe",
        "Includes the local Smart Page"
      );
      Assert.stringContains(
        content,
        "Jump to the recipe",
        "Includes the local jump"
      );
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["Make a shopping list", "Jump to the beans"],
        "Keeps both complementary suggestions"
      );
    });
  });

  describe("with a prompt asking for a number of actions", () => {
    usePrefs([customPrompt("Suggest {n}")]);

    it("asks the model only for what fits beside the local actions", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));
      await waitForLocalActions(page.win, [
        "smart-actions-smart-page-recipe",
        "smart-actions-jump-recipe",
      ]);

      const content = await askModel(page, [
        { type: "chat", label: "Make it vegan" },
        { type: "chat", label: "Can I freeze it?" },
      ]);

      Assert.equal(
        content,
        "Suggest 4",
        "Asks for the one action left and the sidebar's 3"
      );
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["Make it vegan"],
        "Shows only what fits within the action count"
      );
    });
  });

  it("says what kind of action each suggestion is", async () => {
    await loadInTab(page.tab, newPageUrl());

    await askModel(page, [
      { type: "search", label: "Lisbon hotels" },
      { type: "chat", label: "What is this?" },
    ]);

    const tooltips = () =>
      suggestionButtons(page.win).map(button =>
        button.getAttribute("tooltiptext")
      );
    await TestUtils.waitForCondition(
      () => tooltips().every(Boolean),
      "The suggestions' tooltips are localized"
    );
    Assert.deepEqual(
      tooltips(),
      ["Search the web for “Lisbon hotels”", "Ask Smart Window: What is this?"],
      "Each tooltip has the whole label and its kind of action"
    );
  });

  describe("without the experimental pref", () => {
    usePrefs([["browser.smartwindow.actionsToolbar.experimental", false]]);

    it("leaves watching and Smart Pages to the toolbar", async () => {
      await loadInTab(page.tab, newPageUrl());

      const content = await askModel(page, [
        { type: "watch", label: "Watch for a sale", detail: "It goes on sale" },
        { type: "smart_page", label: "Make a packing list" },
        { type: "chat", label: "What is this?" },
      ]);

      Assert.equal(content, " ", "Doesn't offer watching or Smart Pages");
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["What is this?"],
        "Drops the model's watch and Smart Page suggestions"
      );
    });
  });

  describe("with the model's types chosen remotely", () => {
    usePrefs([
      ["browser.smartwindow.actionsToolbar.experimental", false],
      ["browser.smartwindow.actionsToolbar.modelTypes", "chat,watch"],
    ]);

    it("lets the model suggest only those types", async () => {
      await loadInTab(page.tab, newPageUrl());

      const content = await askModel(page, [
        { type: "watch", label: "Watch for a sale", detail: "It goes on sale" },
        { type: "search", label: "Lisbon hotels" },
        { type: "chat", label: "What is this?" },
      ]);

      Assert.equal(content, "watch ", "Offers watching");
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["Watch for a sale", "What is this?"],
        "Drops the model's search suggestion"
      );
    });
  });

  describe("when a rollout lets the model suggest more types", () => {
    usePrefs([
      ["browser.smartwindow.actionsToolbar.experimental", false],
      ["browser.smartwindow.actionsToolbar.modelTypes", "chat"],
    ]);

    it("asks again rather than keep the answer without them", async () => {
      await loadInTab(page.tab, newPageUrl());
      await askModel(page, [{ type: "chat", label: "What is this?" }]);

      Services.prefs.setStringPref(
        "browser.smartwindow.actionsToolbar.modelTypes",
        "chat,watch"
      );

      await waitForSuggestButton(page.win);
      Assert.deepEqual(
        suggestionLabels(page.win),
        [],
        "Forgets the answer asked without watching"
      );
    });
  });

  describe("with Smart Pages off", () => {
    usePrefs([["browser.smartwindow.aitab.enabled", false]]);

    it("doesn't suggest Smart Pages when they are off", async () => {
      await loadInTab(page.tab, newPageUrl());

      const content = await askModel(page, [
        { type: "smart_page", label: "Make a packing list" },
        { type: "chat", label: "What is this?" },
      ]);

      Assert.equal(content, "watch ", "Doesn't offer Smart Pages");
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["What is this?"],
        "Drops the model's Smart Page suggestion"
      );
    });
  });

  it("records exposure for a Smart Window once enrolled", async () => {
    const unenroll = await NimbusTestUtils.enrollWithFeatureConfig({
      featureId: "smartActionsToolbar",
      value: { modelTypes: "chat,watch" },
    });
    onTestFinished(unenroll);
    Assert.equal(
      Services.prefs.getStringPref(
        "browser.smartwindow.actionsToolbar.modelTypes"
      ),
      "chat,watch",
      "The rollout sets the model's types"
    );
    // Nimbus records it once per session, and not in every build's Glean.
    const { promise: exposure, resolve } = Promise.withResolvers();
    sandbox
      .stub(NimbusFeatures.smartActionsToolbar, "recordExposureEvent")
      .callsFake(resolve);

    await loadInTab(page.tab, newPageUrl());

    Assert.deepEqual(
      await exposure,
      { once: true },
      "Records the toolbar's exposure once per session"
    );
  });
});

/**
 * Asks for suggestions and answers with these actions.
 *
 * @param {AIWindowTestPage} page
 * @param {object[]} actions
 * @returns {Promise<string>} The prompt the model got.
 */
async function askModel(page, actions) {
  const { content, respond } = await askForSuggestions(page);
  respond(JSON.stringify({ actions }));
  await waitForToolbar(
    page.win,
    () =>
      !page.win.document.querySelector(
        `#${TOOLBAR_ID} [data-l10n-id="smart-actions-suggest-loading"]`
      ),
    "Waiting for the answer"
  );
  return content;
}

/**
 * @param {ChromeWindow} win
 * @param {string} label - Which suggestion's button to click.
 */
function clickSuggestion(win, label) {
  suggestionButtons(win)
    .find(button => button.label == label)
    .click();
}
