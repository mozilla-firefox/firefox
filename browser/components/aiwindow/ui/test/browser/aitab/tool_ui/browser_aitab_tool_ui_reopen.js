/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ToolUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ToolUI.sys.mjs"
);

describe("AITab ToolUI when reopening a chat", () => {
  const context = useAITabToolUIWindow();
  useTelemetry();
  let saved;
  let slug;

  beforeEach(async () => {
    const { win, engine, aiWindow } = context;
    const generationRequest = await startAITabGeneration(win, engine);
    const { conversation } = aiWindow;
    const ready = promiseAITabCardStateChanged(
      aiWindow,
      conversation.id,
      STATE_CHOOSE
    );
    generationRequest.respond(JSON.stringify(SURFACE));
    await ready;
    [{ slug }] = await AITabStore.getAITabPagesByConvId(conversation.id);
    saved = await waitForSavedChat(conversation.id, stored =>
      stored.messages.some(
        m => m.toolUIData?.properties?.state === STATE_CHOOSE
      )
    );
  });

  afterEach(async () => {
    if (saved) {
      await ChatStore.deleteConversationById(saved.id);
      saved = null;
    }
  });

  async function reopenSavedConversation(state) {
    const tab = await context.openTab(AIWINDOW_URL);
    await getAichatBrowser(tab.linkedBrowser);
    const aiWindow = AIWindowUI.findAiWindow(tab.linkedBrowser);
    const rendered = promiseAITabCardStateChanged(aiWindow, saved.id, state);
    aiWindow.openConversation(saved);
    await rendered;
    return tab;
  }

  function cardStatesRecorded() {
    return (Glean.smartWindow.aitabCardStateChanged.testGetValue() ?? [])
      .filter(event => event.extra.chat_id === saved.id)
      .map(event => event.extra.card_state);
  }

  it("stops offering to open a page deleted since the chat was closed", async () => {
    await AITabStore.deleteBySlug(slug);

    const tab = await reopenSavedConversation(STATE_DELETED);
    const card = await readAITabCard(tab.linkedBrowser);

    Assert.equal(
      cardStatesRecorded().at(-1),
      STATE_DELETED,
      "Reopening the chat records the deleted card"
    );
    Assert.equal(
      card.heading,
      "smartwindow-aitab-response-card-title-deleted",
      "The card says the page was deleted"
    );
    Assert.equal(card.title, "Lisbon hotels", "The card still names the page");
    Assert.ok(!card.hasTitleLink, "The page title is no longer a link");
    Assert.equal(card.buttonCount, 0, "The open buttons are gone");
  });

  it("rejects duplicate and mismatched card states from chat content", async () => {
    const tab = await reopenSavedConversation(STATE_CHOOSE);
    const aiWindow = AIWindowUI.findAiWindow(tab.linkedBrowser);
    const chatBrowser = await getAichatBrowser(tab.linkedBrowser);
    const states = [];
    const onState = ({ detail }) => states.push(detail.state);
    aiWindow.addEventListener(AIWINDOW_EVENT.AITAB_CARD_STATE_CHANGED, onState);

    await SpecialPowers.spawn(
      chatBrowser,
      [STATE_COMPLETE, STATE_CHOOSE],
      async (complete, choose) => {
        const chat = content.document.querySelector("ai-chat-content");
        const card =
          chat.shadowRoot.querySelector("aitab-tool-ui").wrappedJSObject;
        card.state = complete;
        await card.updateComplete;
        card.state = choose;
        await card.updateComplete;
      }
    );
    const deleted = promiseAITabCardStateChanged(
      aiWindow,
      saved.id,
      STATE_DELETED
    );
    await AITabStore.deleteBySlug(slug);
    await ToolUI.markDeletedAITabCards(aiWindow.conversation);
    await deleted;
    aiWindow.removeEventListener(
      AIWINDOW_EVENT.AITAB_CARD_STATE_CHANGED,
      onState
    );

    Assert.deepEqual(
      states,
      [STATE_DELETED],
      "Only the real deletion passes the parent's check"
    );
    Assert.deepEqual(
      cardStatesRecorded(),
      [STATE_CHOOSE, STATE_CHOOSE, STATE_DELETED],
      "Only the first render in each tab and the real deletion are recorded"
    );
  });

  describe("when the page still exists", () => {
    const sandbox = useSandbox();

    it("keeps offering to open a page that still exists", async () => {
      const check = sandbox.spy(ToolUI, "markDeletedAITabCards");
      const tab = await reopenSavedConversation(STATE_CHOOSE);
      await check.lastCall.returnValue;
      const card = await readAITabCard(tab.linkedBrowser);

      Assert.equal(card.heading, "smartwindow-aitab-response-card-title");
      Assert.equal(card.buttonCount, 2);
    });
  });
});
