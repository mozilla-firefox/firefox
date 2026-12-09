/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);
const { ToolUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ToolUI.sys.mjs"
);

describe("AITab ToolUI when reopening a chat", () => {
  const context = useAITabToolUIWindow();
  let saved;
  let slug;

  beforeEach(async () => {
    const { win, mockEngine } = context;
    const generationRequest = await startAITabGeneration(win, mockEngine);
    generationRequest.respond(JSON.stringify(SURFACE));
    await waitForAITabCardState(win.gBrowser.selectedBrowser, STATE_CHOOSE);
    const conversation = AIWindow.getActiveConversation(win);
    [{ slug }] = await AITabStore.getAITabPagesByConvId(conversation.id);
    await TestUtils.waitForCondition(async () => {
      saved = await ChatStore.findConversationById(conversation.id);
      return saved?.messages.some(
        m => m.toolUIData?.properties?.state === STATE_CHOOSE
      );
    }, "The card is saved with the conversation");
  });

  afterEach(async () => {
    if (saved) {
      await ChatStore.deleteConversationById(saved.id);
      saved = null;
    }
  });

  async function reopenSavedConversation() {
    const tab = await BrowserTestUtils.openNewForegroundTab(
      context.win.gBrowser,
      AIWINDOW_URL
    );
    const chatBrowser = await getAichatBrowser(tab.linkedBrowser);
    await TestUtils.waitForCondition(
      () => chatBrowser.currentURI.spec === "about:aichatcontent",
      "The new tab's chat content loads"
    );
    tab.linkedBrowser.contentDocument
      .querySelector("ai-window")
      .openConversation(saved);
    return tab;
  }

  it("stops offering to open a page deleted since the chat was closed", async () => {
    await AITabStore.deleteBySlug(slug);

    const tab = await reopenSavedConversation();
    const card = await waitForAITabCardState(tab.linkedBrowser, STATE_DELETED);

    Assert.equal(
      card.heading,
      "smartwindow-aitab-response-card-title-deleted",
      "The card says the page was deleted"
    );
    Assert.equal(card.title, "Lisbon hotels", "The card still names the page");
    Assert.ok(!card.hasTitleLink, "The page title is no longer a link");
    Assert.equal(card.buttonCount, 0, "The open buttons are gone");
    BrowserTestUtils.removeTab(tab);
  });

  it("keeps offering to open a page that still exists", async () => {
    const sandbox = sinon.createSandbox();
    const check = sandbox.spy(ToolUI, "markDeletedAITabCards");
    let tab;
    try {
      tab = await reopenSavedConversation();
      await check.lastCall.returnValue;
    } finally {
      sandbox.restore();
    }
    const card = await waitForAITabCardState(tab.linkedBrowser, STATE_CHOOSE);

    Assert.equal(card.heading, "smartwindow-aitab-response-card-title");
    Assert.equal(card.buttonCount, 2);
    BrowserTestUtils.removeTab(tab);
  });
});
