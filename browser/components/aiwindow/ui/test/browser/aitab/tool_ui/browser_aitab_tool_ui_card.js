/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AITab ToolUI card", () => {
  const context = useAITabToolUIWindow();
  useTelemetry();

  it("shows an action log while the page is being created", async () => {
    const { win, engine } = context;
    await startAITabGeneration(win, engine);
    const loading = await waitForAITabActionLog(
      win.gBrowser.selectedBrowser,
      "smartwindow-aitab-creating"
    );
    Assert.ok(loading.isLoading, "The action log is loading");
    Assert.ok(!loading.hasCard, "The AITab card waits for generation");
    Assert.deepEqual(loading.rowLabels, ["smartwindow-aitab-creating"]);
    Assert.ok(!loading.hasSpinner, "The loading UI suppresses the spinner");
  });

  it("shows the ready card and commits extracted page security flags when the AITab page is generated", async () => {
    const { win, engine } = context;
    const generationRequest = await startAITabGeneration(win, engine);
    const conversation = getChatConversation(win.gBrowser.selectedBrowser);
    Assert.ok(
      JSON.stringify(generationRequest.request.args).includes(
        "Test page for context URL chip"
      ),
      "AITab generation extracted the source page"
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "The extracted page's security flags are staged during generation"
    );

    generationRequest.respond(JSON.stringify(SURFACE));
    const ready = await waitForAITabCardState(
      win.gBrowser.selectedBrowser,
      STATE_CHOOSE
    );
    Assert.equal(ready.title, "Lisbon hotels");
    Assert.equal(ready.buttonCount, 2);

    const completed = await waitForAITabActionLog(
      win.gBrowser.selectedBrowser,
      "smartwindow-aitab-created-an-aitab"
    );
    Assert.ok(!completed.isLoading, "The action log has completed");
    Assert.deepEqual(
      completed.rowLabels,
      ["smartwindow-aitab-created-an-aitab"],
      "The completed result replaces the pending row"
    );

    await waitForSmartbarIdle(win.gBrowser.selectedBrowser);
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "Extracted page content is committed as private data"
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      true,
      "Extracted page content is committed as untrusted input"
    );
  });

  it("emits only the current target from Open here", async () => {
    const { win, engine } = context;
    const requestedAction = await clickAITabAction(win, engine, 0);
    Assert.deepEqual(requestedAction, { openTarget: "current" });
  });

  it("emits only the new target from Open in new tab", async () => {
    const { win, engine } = context;
    const requestedAction = await clickAITabAction(win, engine, 1);
    Assert.deepEqual(requestedAction, { openTarget: "new" });
  });

  it("keeps the complete state after returning to the chat tab", async () => {
    const { win, engine, aiWindow } = context;
    const generationRequest = await startAITabGeneration(win, engine);
    const { conversationId } = aiWindow;
    const ready = promiseAITabCardStateChanged(
      aiWindow,
      conversationId,
      STATE_CHOOSE
    );
    generationRequest.respond(JSON.stringify(SURFACE));
    const { detail: initial } = await ready;
    const chatTab = win.gBrowser.selectedTab;
    const initialTabCount = win.gBrowser.tabs.length;
    const newPageTab = BrowserTestUtils.waitForNewTab(
      win.gBrowser,
      url => url.startsWith("about:smartpage?page=") || url.startsWith("ai://")
    );

    const completed = promiseAITabCardStateChanged(
      aiWindow,
      conversationId,
      STATE_COMPLETE
    );
    const chatBrowser = await getAichatBrowser(chatTab.linkedBrowser);

    await SpecialPowers.spawn(chatBrowser, [], () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const card = chatContent.shadowRoot.querySelector("aitab-tool-ui");
      card.shadowRoot.querySelectorAll("moz-button")[1].click();
    });

    const newTab = await newPageTab;
    onTestFinished(() =>
      BrowserTestUtils.removeTab(newTab, { skipSessionStore: true })
    );
    Assert.equal(
      win.gBrowser.tabs.length,
      initialTabCount + 1,
      "The AITab opens one tab"
    );
    win.gBrowser.selectedTab = chatTab;

    const { detail: final } = await completed;
    Assert.equal(final.messageId, initial.messageId, "The same card changed");
    const card = await readAITabCard(chatTab.linkedBrowser);
    Assert.equal(card.state, STATE_COMPLETE);
    Assert.deepEqual(
      Glean.smartWindow.aitabCardStateChanged
        .testGetValue()
        ?.map(e => e.extra)
        .filter(extra => extra.chat_id === conversationId),
      [
        { chat_id: conversationId, card_state: STATE_CHOOSE },
        { chat_id: conversationId, card_state: STATE_COMPLETE },
      ],
      "The card records its initial and completed states once each"
    );
    const opened = Glean.smartWindow.aitabOpen.testGetValue();
    Assert.equal(
      opened?.length,
      1,
      "Opening the page from the card is recorded"
    );
    Assert.equal(opened[0].extra.open_target, "new");
    Assert.equal(opened[0].extra.card_state, STATE_CHOOSE);
    Assert.ok(opened[0].extra.chat_id, "The open shares the chat id");

    const selected = BrowserTestUtils.waitForEvent(
      win.gBrowser.tabContainer,
      "TabSelect",
      false,
      event => event.target === newTab
    );
    await clickCompletedAITabTitle(chatTab.linkedBrowser);
    await selected;
    const revisited = Glean.smartWindow.aitabOpen.testGetValue();
    Assert.equal(
      revisited.length,
      2,
      "A later open from the finished card is recorded"
    );
    Assert.equal(revisited[1].extra.card_state, STATE_COMPLETE);
    Assert.equal(revisited[1].extra.open_target, "new");
  });
});

/**
 * Generates a page, clicks one of the ready card's buttons and catches the
 * open request it emits before the chat handles it.
 *
 * @param {Window} win - The AI Window whose selected tab hosts the chat.
 * @param {MockEngineManager} mockEngine - The mock answering the requests.
 * @param {number} buttonIndex - The index of the card button to click.
 * @returns {Promise<object>} The aitab-open-request event's detail.
 */
async function clickAITabAction(win, mockEngine, buttonIndex) {
  const generationRequest = await startAITabGeneration(win, mockEngine);
  generationRequest.respond(JSON.stringify(SURFACE));
  await waitForAITabCardState(win.gBrowser.selectedBrowser, STATE_CHOOSE);

  const chatBrowser = await getAichatBrowser(win.gBrowser.selectedBrowser);
  return SpecialPowers.spawn(chatBrowser, [buttonIndex], async index => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const card = chatContent.shadowRoot.querySelector("aitab-tool-ui");
    let requestedAction;
    card.addEventListener(
      "aitab-open-request",
      event => {
        event.stopImmediatePropagation();
        requestedAction = event.detail;
      },
      { capture: true, once: true }
    );
    card.shadowRoot.querySelectorAll("moz-button")[index].click();
    return requestedAction;
  });
}
