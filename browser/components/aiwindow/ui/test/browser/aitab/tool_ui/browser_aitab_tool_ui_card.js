/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AITab ToolUI card", () => {
  const context = useAITabToolUIWindow();

  it("shows an action log while the page is being created", async () => {
    const { win, mockEngine } = context;
    await startAITabGeneration(win, mockEngine);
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
    const { win, mockEngine } = context;
    const generationRequest = await startAITabGeneration(win, mockEngine);
    const conversation = AIWindow.getActiveConversation(win);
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

    await TestUtils.waitForCondition(
      () => conversation.securityProperties.untrustedInput,
      "Wait for generate_page to commit the staged security flags"
    );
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
    const { win, mockEngine } = context;
    const requestedAction = await clickAITabAction(win, mockEngine, 0);
    Assert.deepEqual(requestedAction, { openTarget: "current" });
  });

  it("emits only the new target from Open in new tab", async () => {
    const { win, mockEngine } = context;
    const requestedAction = await clickAITabAction(win, mockEngine, 1);
    Assert.deepEqual(requestedAction, { openTarget: "new" });
  });

  it("keeps the complete state after returning to the chat tab", async () => {
    const { win, mockEngine } = context;
    Services.fog.testResetFOG();
    const generationRequest = await startAITabGeneration(win, mockEngine);
    generationRequest.respond(JSON.stringify(SURFACE));
    const chatTab = win.gBrowser.selectedTab;
    await waitForAITabCardState(chatTab.linkedBrowser, STATE_CHOOSE);
    const initialTabCount = win.gBrowser.tabs.length;

    await SpecialPowers.spawn(chatTab.linkedBrowser, [], async () => {
      const aiWindow = content.document.querySelector("ai-window");
      const chatBrowser = aiWindow.shadowRoot.querySelector("#aichat-browser");
      await SpecialPowers.spawn(chatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const card = chatContent.shadowRoot.querySelector("aitab-tool-ui");
        card.shadowRoot.querySelectorAll("moz-button")[1].click();
      });
    });

    await TestUtils.waitForCondition(
      () => win.gBrowser.tabs.length === initialTabCount + 1,
      "The AITab opens in a new tab"
    );
    const newTab = win.gBrowser.selectedTab;
    win.gBrowser.selectedTab = chatTab;

    await waitForAITabCardState(chatTab.linkedBrowser, STATE_COMPLETE);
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
    BrowserTestUtils.removeTab(newTab);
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

  return SpecialPowers.spawn(
    win.gBrowser.selectedBrowser,
    [buttonIndex],
    async actionIndex => {
      const aiWindow = content.document.querySelector("ai-window");
      const chatBrowser = aiWindow.shadowRoot.querySelector("#aichat-browser");
      return SpecialPowers.spawn(chatBrowser, [actionIndex], async index => {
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
  );
}
