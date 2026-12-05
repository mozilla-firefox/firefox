/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);
const { TabStateFlusher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs"
);

describe("AITab ToolUI session restore", () => {
  let prefsPushed = false;

  // Registered before useAITabToolUIWindow so the sidebar pref is set before
  // its window opens, and the chat database is destroyed after it closes.
  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.sidebar.openByDefault", true]],
    });
    prefsPushed = true;
  });

  afterEach(async () => {
    await ChatStore.destroyDatabase();
    if (prefsPushed) {
      prefsPushed = false;
      await SpecialPowers.popPrefEnv();
    }
  });

  const context = useAITabToolUIWindow();

  it("restores a pending AI tab into an existing Smart Window tab", async () => {
    const { sidebarBrowser: sourceSidebarBrowser } = await openAIWindowSidebar(
      context.win,
      SOURCE_URL
    );
    const generationRequest = await startSidebarAITabGeneration(
      sourceSidebarBrowser,
      context.mockEngine
    );
    generationRequest.respond(JSON.stringify(SURFACE));
    await waitForPendingAITabPersisted(sourceSidebarBrowser);
    const savedTabState = await saveTabStateAndReopenWindow(context);

    const tab = context.win.gBrowser.selectedTab;
    const restored = BrowserTestUtils.waitForEvent(tab, "SSTabRestored");
    SessionStore.setTabState(tab, savedTabState);
    await restored;

    const sidebarBrowser = await TestUtils.waitForCondition(
      () => context.win.document.getElementById("ai-window-browser"),
      "The restored tab should open the Smart Window sidebar"
    );
    await getAichatBrowser(sidebarBrowser);
    await TestUtils.waitForCondition(async () => {
      const messages = await getSidebarChatMessages(sidebarBrowser);
      return messages.some(
        m => m.role === "user" && m.message === "Create an AI tab"
      );
    }, "The saved conversation's user message should be rendered");
    const card = await readAITabCard(sidebarBrowser);
    Assert.ok(card, "The restored conversation should contain the AI-tab card");
  });
});

/**
 * Asks the sidebar chat for a page about the source page and answers with a
 * generate_page tool call. Unlike startAITabGeneration, which drives the full
 * page chat, this keeps the conversation in the source tab's sidebar so
 * SessionStore saves it with that tab.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser hosting the chat.
 * @param {MockEngineManager} mockEngine - The mock answering the chat request.
 * @returns {Promise<object>} The captured AITab generation request.
 */
async function startSidebarAITabGeneration(sidebarBrowser, mockEngine) {
  await typeInSmartbar(sidebarBrowser, "Create an AI tab");
  await submitSmartbar(sidebarBrowser);
  const chatRequest = await mockEngine.captureRequest({ purpose: "chat" });
  chatRequest.respond({
    text: "",
    tokens: null,
    isPrompt: false,
    toolCalls: [
      {
        id: "restore-aitab",
        function: {
          name: "generate_page",
          arguments: JSON.stringify({
            url_list: [SOURCE_URL],
            focus: "Session restore",
          }),
        },
      },
    ],
  });
  return mockEngine.captureRequest({ purpose: "aitab" });
}

/**
 * Waits until the sidebar conversation is saved with its AITab card still
 * offering the generated page.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser hosting the chat.
 */
async function waitForPendingAITabPersisted(sidebarBrowser) {
  const conversationId = await getConversationId(sidebarBrowser);
  await TestUtils.waitForCondition(async () => {
    const savedConversation =
      await ChatStore.findConversationById(conversationId);
    return savedConversation?.messages.some(
      message => message.toolUIData?.properties?.state === STATE_CHOOSE
    );
  }, "The pending AI-tab choices should be persisted before closing");
}

/**
 * Saves the selected tab's session state, closes its window and opens a new
 * AI Window in its place, so the test's cleanup closes the new one.
 *
 * @param {{win: Window}} context - The test context from useAITabToolUIWindow.
 * @returns {Promise<string>} The saved tab state.
 */
async function saveTabStateAndReopenWindow(context) {
  const sourceTab = context.win.gBrowser.selectedTab;
  await TabStateFlusher.flush(sourceTab.linkedBrowser);
  const savedTabState = SessionStore.getTabState(sourceTab);
  await BrowserTestUtils.closeWindow(context.win);
  context.win = null;

  context.win = await openAIWindow();
  await getAichatBrowser(context.win.gBrowser.selectedBrowser);
  await TestUtils.waitForCondition(
    () => AIWindow.getActiveConversation(context.win)?.messageCount === 0,
    "The Smart Window start tab should have an empty cached conversation"
  );
  return savedTabState;
}
