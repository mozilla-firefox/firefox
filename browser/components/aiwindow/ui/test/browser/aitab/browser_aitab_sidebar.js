/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AITAB_PAGE_TYPES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs"
);

const PAGE_SLUG = "sidebar-test-page";
const PAGE_URL = `about:smartpage?page=${PAGE_SLUG}`;
const MESSAGE_SELECTOR = ".smartpage-chat-message";
const USER_PROMPT = "Add a heading";
const ASSISTANT_RESPONSE = "Added a heading.";

/**
 * Stores a page with a one-heading surface.
 *
 * @param {string} slug
 * @param {number} [pageType]
 */
function storePage(slug, pageType = AITAB_PAGE_TYPES.CHAT) {
  return AITabStore.create({
    convId: slug,
    slug,
    title: "Sidebar test",
    pageType,
    components: {
      surface: {
        components: [
          { id: "root", component: "Page", header: "hdr", children: [] },
          { id: "hdr", component: "Header", title: "Sidebar test" },
        ],
        dataModel: {},
      },
    },
  });
}

/**
 * Gives each test in the enclosing `describe` a mocked engine and a new Smart
 * Window showing a stored Smart Page with the sidebar open.
 *
 * @returns {AIWindowTestPage & {sidebarBrowser: ?MozBrowser}} The running
 *   test's page.
 */
function useSidebarTest() {
  let pageStored = false;

  // Declared before the window's hooks, so the page is deleted after its
  // window closes.
  afterEach(async () => {
    if (pageStored) {
      await AITabStore.deleteBySlug(PAGE_SLUG);
      pageStored = false;
    }
  });

  afterEach(() => {
    page.sidebarBrowser = null;
  });

  const page = useAIWindowPerTest({
    engine: true,
    prefs: [
      ["browser.smartwindow.aitab.enabled", true],
      ["browser.smartwindow.sidebar.openByDefault", true],
      ["browser.smartwindow.memories.generateFromConversation", false],
      ["browser.smartwindow.memories.generateFromHistory", false],
    ],
  });

  beforeEach(async () => {
    await storePage(PAGE_SLUG);
    pageStored = true;

    await openEmptySmartPage(page);
  });

  return page;
}

/**
 * Opens a Smart Page in a new tab with the sidebar showing an empty chat.
 *
 * @param {object} context
 * @param {string} [url]
 * @param {boolean} [expectMessage] - Whether the page invites changes, so the
 *   message is waited for.
 * @returns {Promise<MozTabbrowserTab>}
 */
async function openEmptySmartPage(
  context,
  url = PAGE_URL,
  expectMessage = true
) {
  const { win } = context;
  const tab = await context.openTab(url);
  if (!AIWindowUI.isSidebarOpen(win)) {
    await AIWindowUI.openSidebar(win);
  }
  context.sidebarBrowser = await waitForSidebarReady(win);
  await getAichatBrowser(context.sidebarBrowser);
  await waitForMessage(context, expectMessage);
  return tab;
}

async function getSidebarSnapshot(context) {
  const aiWindow = AIWindowUI.findAiWindow(context.sidebarBrowser);
  await aiWindow.updateComplete;
  const message = aiWindow.shadowRoot.querySelector(MESSAGE_SELECTOR);
  return {
    messageShown: !!message,
    icon: message?.querySelector("img").getAttribute("src"),
    l10nId: message?.querySelector("p").getAttribute("data-l10n-id"),
    generating: aiWindow.isGenerating,
    startersShown: aiWindow.showStarters,
  };
}

async function waitForMessage(context, shown) {
  const aiWindow = AIWindowUI.findAiWindow(context.sidebarBrowser);
  await waitForChange(
    aiWindow.shadowRoot,
    () => !!aiWindow.shadowRoot.querySelector(MESSAGE_SELECTOR) === shown,
    `The Smart Page message is ${shown ? "shown" : "hidden"}`
  );
}

async function submitPrompt(context) {
  await typeInSmartbar(context.sidebarBrowser, USER_PROMPT);
  await submitSmartbar(context.sidebarBrowser);
}

async function finishResponse(context) {
  await context.engine.respondTo({
    purpose: "chat",
    response: ASSISTANT_RESPONSE,
  });
  await context.engine.respondTo({
    purpose: "title-generation",
    response: "Updated Smart Page",
  });
  await waitForSmartbarIdle(context.sidebarBrowser);
}

async function waitForChatMessages(context) {
  const chatBrowser = await getAichatBrowser(context.sidebarBrowser);
  await SpecialPowers.spawn(chatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () =>
        chatContent.shadowRoot.querySelectorAll("ai-chat-message").length === 2
    );
  });
}

async function reopenChatTab(context) {
  const { win } = context;
  const tab = win.gBrowser.selectedTab;
  const conversationId = await getConversationId(context.sidebarBrowser);

  await waitForSavedChat(
    conversationId,
    conversation => conversation.messageCount === 2
  );

  await openEmptySmartPage(context);
  await TabStateFlusher.flush(tab.linkedBrowser);

  const sessionUpdate = BrowserTestUtils.waitForSessionStoreUpdate(tab);
  BrowserTestUtils.removeTab(tab);
  await sessionUpdate;

  const restoredTab = SessionStore.undoCloseTab(win, 0, win);
  await BrowserTestUtils.browserLoaded(
    restoredTab.linkedBrowser,
    false,
    PAGE_URL
  );
  context.sidebarBrowser = await waitForSidebarReady(win);

  await waitForChatMessages(context);
}

async function startNewChat(context) {
  await SpecialPowers.spawn(context.sidebarBrowser, [], () => {
    content.document
      .querySelector("ai-window")
      .shadowRoot.querySelector(".new-chat-icon-button")
      .click();
  });
}

describe("AI Tab sidebar message", () => {
  const context = useSidebarTest();

  it("shows the Smart Window icon and localized message in an empty chat", async () => {
    const snapshot = await getSidebarSnapshot(context);

    Assert.equal(
      snapshot.icon,
      "chrome://browser/content/aiwindow/assets/smart-window.svg",
      "The Smart Window icon is displayed"
    );
    Assert.equal(
      snapshot.l10nId,
      "smartwindow-aitab-empty-chat-message",
      "The localized message is displayed"
    );
    Assert.ok(!snapshot.startersShown, "Conversation starters are hidden");
  });

  it("hides the message before the submitted prompt receives a response", async () => {
    await submitPrompt(context);

    Assert.ok(
      !(await getSidebarSnapshot(context)).messageShown,
      "Submitting removes the message"
    );

    await finishResponse(context);

    Assert.ok(
      !(await getSidebarSnapshot(context)).messageShown,
      "The message stays hidden after the response"
    );
  });

  it("hides the message when a closed chat tab is restored", async () => {
    await submitPrompt(context);
    await finishResponse(context);

    await reopenChatTab(context);

    Assert.ok(
      !(await getSidebarSnapshot(context)).messageShown,
      "The empty-state message does not overlap restored messages"
    );
  });

  it("shows the message again after starting a new chat", async () => {
    await submitPrompt(context);
    await finishResponse(context);
    const settled = promiseSidebarStarters(
      context.win,
      ({ pageUrl, outcome }) => pageUrl === PAGE_URL && outcome === "published"
    );

    await startNewChat(context);
    const { starters } = await settled;

    Assert.deepEqual(
      starters,
      [],
      "A Smart Page publishes an empty starter set"
    );
    Assert.ok(
      (await getSidebarSnapshot(context)).messageShown,
      "The new empty chat displays the message"
    );
  });
});

describe("AI Tab sidebar message for pages that cannot be modified", () => {
  const context = useSidebarTest();

  for (const [name, pageType] of [
    ["research", AITAB_PAGE_TYPES.RESEARCH],
    ["digest", AITAB_PAGE_TYPES.DIGEST],
  ]) {
    it(`does not invite changes to a ${name} page`, async () => {
      const slug = `sidebar-test-${name}`;
      await storePage(slug, pageType);
      onTestFinished(() => AITabStore.deleteBySlug(slug));

      await openEmptySmartPage(context, `about:smartpage?page=${slug}`, false);
      Assert.ok(
        !(await getSidebarSnapshot(context)).messageShown,
        `The message is hidden on the ${name} page`
      );

      await openEmptySmartPage(context);
      Assert.ok(
        (await getSidebarSnapshot(context)).messageShown,
        "It is shown again on a page that can be modified"
      );
    });
  }
});
