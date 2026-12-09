/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

useFilePrefs(MEMORIES_OFF_PREFS);

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Clicking a starter prompt", () => {
  const sandbox = useSandbox();

  describe("on a new Smart Window page", () => {
    const mock = useMockEngine();

    it("submits the prompt's text as the user message", async () => {
      const { aiWindow, buttons } = await openStartersPage(win);
      const promptText = buttons[0].ariaLabel;

      buttons[0].click();

      await TestUtils.waitForCondition(
        () => pageTurns(mock.engine.fetchWithHistory, aiWindow).length === 1,
        "fetchWithHistory should be called after clicking prompt"
      );
      const userMessage = pageTurns(mock.engine.fetchWithHistory, aiWindow)[0]
        .args[0].conversation.getMessagesInChatCompletionsFormat()
        .findLast(message => message.role === "user");
      Assert.equal(
        userMessage.content,
        promptText,
        "Should submit starter prompt text as user message on New Tab"
      );
    });

    it("hides the starter prompts", async () => {
      const { aiWindow, buttons } = await openStartersPage(win);

      buttons[0].click();

      await waitForChange(
        aiWindow.shadowRoot,
        () => !aiWindow.shadowRoot.querySelector("smartwindow-prompts"),
        "Wait for the starter prompts to go away"
      );
    });

    it("skips memories while they are off", async () => {
      const injectMemories = sandbox
        .stub(ChatConversation.prototype, "injectMemoriesContext")
        .resolves(null);
      const { aiWindow, buttons } = await openStartersPage(win);

      buttons[0].click();

      await TestUtils.waitForCondition(
        () => pageTurns(mock.engine.fetchWithHistory, aiWindow).length === 1,
        "fetchWithHistory should be called after clicking prompt"
      );
      Assert.ok(
        injectMemories.notCalled,
        "injectMemoriesContext should not be called when memories are disabled"
      );
    });

    describe("with memories on", () => {
      usePrefs(MEMORIES_ON_PREFS);

      it("fetches memories once", async () => {
        const injectMemories = sandbox
          .stub(ChatConversation.prototype, "injectMemoriesContext")
          .resolves(null);
        const { buttons } = await openStartersPage(win);

        buttons[0].click();

        await TestUtils.waitForCondition(
          () => injectMemories.called,
          "injectMemoriesContext should be called with memories enabled"
        );
        Assert.ok(
          injectMemories.calledOnce,
          "injectMemoriesContext should be called once"
        );
      });
    });
  });
});

/**
 * The previous test's page can still start its chat turn after the test ends,
 * so only count the turns started from the page under test.
 *
 * @param {sinon.SinonStub} fetchWithHistory
 * @param {Element} aiWindow
 * @returns {sinon.SinonSpyCall[]}
 */
function pageTurns(fetchWithHistory, aiWindow) {
  return fetchWithHistory
    .getCalls()
    .filter(call => call.args[0].conversation.id === aiWindow.conversationId);
}
