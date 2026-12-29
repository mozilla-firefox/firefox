/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/aitab/head.js",
  this
);

/**
 * Gives each test in the enclosing `describe` a mocked engine, the AITab
 * prompts in Remote Settings and a new AI Window whose selected tab is the
 * chat.
 *
 * @returns {AIWindowTestPage & {chatTab: ?MozTabbrowserTab}} The running
 *   test's page.
 */
function useAITabGenerationChat() {
  const sandbox = useSandbox();

  beforeEach(() => {
    sandbox.stub(RemoteSettings("ai-window-aitab"), "get").resolves([]);
    _setRemoteClientForTesting({
      get: sandbox
        .stub()
        .resolves([...MOCK_RS_RECORDS, ...AITAB_GENERATION_RECORDS]),
    });
  });

  afterEach(() => {
    page.chatTab = null;
    _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS });
  });

  const page = useAIWindowPerTest({ engine: true });

  beforeEach(() => {
    page.chatTab = page.win.gBrowser.selectedTab;
  });

  return page;
}

async function submitAITabPrompt(context, prompt, toolParams, title) {
  const browser = context.chatTab.linkedBrowser;
  await typeInSmartbar(browser, prompt);
  await submitSmartbar(browser);
  await context.engine.respondToWithToolCall({
    toolName: "generate_page",
    toolParams,
  });
  await context.engine.respondTo({
    purpose: "aitab",
    response: JSON.stringify(makeAITabSurface(title)),
  });
  if (toolParams.modify_slug) {
    await context.engine.respondTo({
      purpose: "chat",
      response: "The page has been updated.",
    });
  }
  await waitForSmartbarIdle(
    browser,
    "The smartbar finishes processing the prompt"
  );
}

async function createTestAITab(context, title) {
  await submitAITabPrompt(
    context,
    `Create a page about Lisbon hotels with the heading "${title}".`,
    {
      raw_content: "Compare hotels in Lisbon for a weekend visit.",
      focus: title,
    },
    title
  );
  await context.engine.respondTo({
    purpose: "title-generation",
    response: "Lisbon hotels",
  });
  return waitForAITabReadyCard(context.chatTab.linkedBrowser, title);
}

async function reviseTestAITab(context, viewerURL, title) {
  await submitAITabPrompt(
    context,
    `Change the page heading to "${title}".`,
    {
      modify_slug: new URL(viewerURL).searchParams.get("page"),
      modify_instructions: `Change the heading to "${title}".`,
    },
    title
  );
}

async function openGeneratedAITab(context, viewerURL) {
  const opened = BrowserTestUtils.waitForNewTab(
    context.win.gBrowser,
    viewerURL,
    true
  );
  const chatBrowser = await getAichatBrowser(context.chatTab.linkedBrowser);
  await SpecialPowers.spawn(chatBrowser, [], () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const card = Array.from(
      chatContent.shadowRoot.querySelectorAll("aitab-tool-ui")
    ).at(-1);
    card.shadowRoot
      .querySelector('[data-l10n-id="smartwindow-aitab-open-new"]')
      .click();
  });
  return opened;
}

async function waitForAITabHeading(tab, title) {
  await SpecialPowers.spawn(tab.linkedBrowser, [title], async expectedTitle => {
    await ContentTaskUtils.waitForCondition(() => {
      const page = content.document.querySelector("aitab-page");
      const header = page?.shadowRoot?.querySelector("aitab-header");
      return (
        header?.shadowRoot?.querySelector("h1")?.textContent === expectedTitle
      );
    }, `The page renders the heading "${expectedTitle}"`);
  });
}

const PAGE_CONFIG = {
  component: "Page",
  children: [
    {
      id: "hdr",
      component: "Header",
      eyebrow: "From your open tabs",
      title: "Hotels in Lisbon",
      subhead: "4 options gathered from your open tabs",
    },
    {
      id: "note",
      component: "TextBlock",
      lead: "What you are comparing",
      paragraphs: [],
    },
    { id: "plan", component: "Timeline", title: "Booking plan", items: [] },
    { id: "unknown", component: "NotAComponent", title: "Unknown component" },
    { id: "untyped", title: "A block with no component" },
  ],
};
