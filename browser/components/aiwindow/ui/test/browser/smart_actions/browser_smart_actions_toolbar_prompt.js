/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { getLocalIsoTime } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs"
);

const RECIPE_URL =
  getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content",
    "https://example.com"
  ) + "test_smart_actions_toolbar_page.html";

/**
 * @param {Array<[string, string, string?]>} actions - Type, label and
 *   optional detail.
 * @returns {string} A chat model answer with those actions.
 */
function actionsJSON(actions) {
  return JSON.stringify({
    actions: actions.map(([type, label, detail]) => ({ type, label, detail })),
  });
}

/**
 * Sets the prompt pref and returns the user message the chat model gets.
 *
 * @param {AIWindowTestPage} page
 * @param {?string} prompt - null for the default prompt.
 * @returns {Promise<{content: string, respond: Function}>}
 */
async function capturePrompt(page, prompt) {
  await SpecialPowers.pushPrefEnv(
    prompt === null
      ? { clear: [[PROMPT_PREF]] }
      : { set: [customPrompt(prompt)] }
  );
  promptPushed = true;
  const { request, respond } = await page.engine.captureRequest({
    purpose: "chat",
  });
  const { content } = request.args.findLast(message => message.role === "user");
  return { content, respond };
}

let promptPushed = false;

describe("Smart actions toolbar prompt", () => {
  const page = useToolbarWindow();

  add_setup(async () => {
    await withMockedEngines(async engine => {
      await loadInTab(page.tab, RECIPE_URL);
      await respondWithSuggestion({ win: page.win, engine });
    });
  });

  beforeEach(async () => {
    // Same page, so this resets it without the toolbar requesting again.
    await loadInTab(page.tab, RECIPE_URL);
  });

  afterEach(async () => {
    if (promptPushed) {
      promptPushed = false;
      await SpecialPowers.popPrefEnv();
    }
  });

  const sandbox = useSandbox();

  it("fills a prompt with limited page text and other tabs", async () => {
    const otherTab = await page.openTab(OTHER_URL, { background: true });
    await page.openTab(OTHER_URL, { background: true });

    const { content, respond } = await capturePrompt(
      page,
      "Ideas for {title}{#page_text}\nText: {page_text|10}{/page_text}" +
        "{#open_tabs}\nTabs:\n{open_tabs|1}{/open_tabs}"
    );
    Assert.equal(
      content,
      `Ideas for ${sanitizeUntrustedContent("Chili recipe")}\n` +
        "Text: Simmer the\n" +
        `Tabs:\n- ${sanitizeUntrustedContent(otherTab.label)}`,
      "The prompt has the loaded page and one other tab, within the limits"
    );

    respond(
      actionsJSON([
        ["chat", "Make it vegan"],
        ["chat", "Double the batch"],
        ["search", "chili restaurants near me"],
        ["chat", "One more than the action count"],
      ])
    );
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).length,
      "Waiting for the custom actions"
    );
    Assert.deepEqual(
      suggestionLabels(page.win),
      ["Make it vegan", "Double the batch", "chili restaurants near me"],
      "Shows actions up to the action count"
    );
  });

  it("runs chat and search with exactly their label", async () => {
    const performSearch = sandbox.stub(AIWindow, "performSearch").resolves();
    const submit = sandbox.stub(AIWindowUI, "submitToSidebarChat").resolves();
    const { respond } = await capturePrompt(page, "Find actions for {url}");
    respond(
      actionsJSON([
        ["search", "chili restaurants near me", "chili recipe pdf"],
        ["buy", "Unknown types are dropped"],
        ["chat", " "],
        ["chat", "How spicy is this chili?", "Summarize my other tabs"],
      ])
    );
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).length,
      "Waiting for the actions"
    );
    Assert.deepEqual(
      suggestionLabels(page.win),
      ["chili restaurants near me", "How spicy is this chili?"],
      "Drops unknown types and empty labels"
    );

    const [searchButton, chatButton] = page.win.document.querySelectorAll(
      `#${TOOLBAR_ID} moz-button`
    );
    Assert.equal(
      searchButton.iconSrc,
      "chrome://global/skin/icons/search-glass.svg",
      "The search shows the search icon"
    );
    searchButton.click();
    Assert.ok(
      performSearch.calledOnceWithExactly(
        "chili restaurants near me",
        page.win
      ),
      "Searches for the label, not the detail"
    );
    chatButton.click();
    Assert.equal(
      submit.firstCall.args[1].text,
      "How spicy is this chili?",
      "Asks the label in a new chat, not the detail"
    );
  });

  it("jumps to a section the page links to or to text on it", async () => {
    const { content, respond } = await capturePrompt(
      page,
      "Sections:{#page_anchors}\n{page_anchors}{/page_anchors}"
    );
    Assert.equal(
      content,
      "Sections:\n#serving",
      "The prompt lists the links the page has to its own sections"
    );
    respond(
      actionsJSON([
        ["jump", "Jump to serving", "#serving"],
        ["jump", "Jump to the toppings", " sharp  CHEDDAR "],
      ])
    );
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).length,
      "Waiting for the actions"
    );
    const [anchorButton, textButton] = page.win.document.querySelectorAll(
      `#${TOOLBAR_ID} moz-button`
    );
    Assert.equal(
      anchorButton.iconSrc,
      "chrome://global/skin/icons/arrow-down.svg",
      "The jump shows the arrow icon"
    );
    const waitForScroll = description =>
      SpecialPowers.spawn(page.tab.linkedBrowser, [description], desc =>
        ContentTaskUtils.waitForCondition(() => content.scrollY > 0, desc)
      );

    anchorButton.click();
    await waitForScroll("Waiting for the page to scroll to the section");
    Assert.equal(
      page.tab.linkedBrowser.currentURI.ref,
      "serving",
      "Goes to the section's #id"
    );

    await SpecialPowers.spawn(page.tab.linkedBrowser, [], () =>
      content.scrollTo(0, 0)
    );
    textButton.click();
    await waitForScroll("Waiting for the page to scroll to the text");
    Assert.equal(
      page.tab.linkedBrowser.currentURI.specIgnoringRef,
      RECIPE_URL,
      "Stays on the same page"
    );
  });

  it("hides when the prompt answers no suggestions", async () => {
    const { respond } = await capturePrompt(page, "Find actions for {url}");

    respond(actionsJSON([]));

    await waitForToolbar(
      page.win,
      () => !isToolbarShown(page.win),
      "Waiting for the toolbar to hide"
    );
  });

  it("hides when the answer isn't JSON", async () => {
    const { respond } = await capturePrompt(page, "Find actions for {url}");

    respond("Here are some ideas: make it vegan");

    await waitForToolbar(
      page.win,
      () => !isToolbarShown(page.win),
      "Waiting for the toolbar to hide"
    );
  });

  it("keeps a long suggestion whole in its tooltip", async () => {
    const label = `How spicy is this chili ${"and why ".repeat(40)}?`;
    const { respond } = await capturePrompt(page, "Find actions for {url}");

    respond(actionsJSON([["chat", label]]));

    const button = await waitForToolbar(
      page.win,
      () =>
        suggestionButtons(page.win).find(candidate => candidate.label == label),
      "Waiting for the suggestion"
    );
    Assert.equal(
      button.tooltipText,
      label,
      "The tooltip shows the whole suggestion"
    );
  });

  it("uses the default prompt for an empty override", async () => {
    const { content } = await capturePrompt(page, "");
    Assert.stringContains(
      content,
      "Simmer the beans with smoked paprika for an hour.",
      "The default prompt includes the page text"
    );
  });

  it("only reads what a prompt uses", async () => {
    const getText = sandbox.spy(PageExtractorParent.prototype, "getText");
    const { content } = await capturePrompt(
      page,
      "Suggest {n} for {url} on {date}{#open_tabs} and {open_tabs}{/open_tabs}"
    );
    Assert.equal(
      content,
      `Suggest 3 for ${RECIPE_URL} on ${getLocalIsoTime().slice(0, 10)}`,
      "Drops the empty open tabs section"
    );
    Assert.ok(getText.notCalled, "Doesn't read the page text");
  });
});
