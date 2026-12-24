/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const CONTINUE_PREF = "browser.smartwindow.actionsToolbar.continueChat";

describe("Suggestions toolbar chats", () => {
  const page = useToolbarWindow();

  beforeEach(async () => {
    await loadInTab(page.tab, newPageUrl());
    const { respond } = await askForSuggestions(page);
    respond(chatActions("Make it vegan", "Double the batch"));
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).length == 2,
      "Waiting for the chats"
    );
  });

  /**
   * Picks a chat from the bar and answers what it asks.
   *
   * @param {string} label
   * @returns {Promise<Element>} The sidebar's ai-window.
   */
  async function askChat(label) {
    suggestionButtons(page.win)
      .find(button => button.label == label)
      .click();
    // Long enough that the chat scrolls past the question.
    await page.engine.respondTo({
      purpose: "chat",
      response: "Sure, here's how.\n\n".repeat(80),
    });
    const aiWindow = await AIWindowUI.waitForAiWindow(
      page.win.document.getElementById(AIWindowUI.BROWSER_ID)
    );
    await TestUtils.waitForCondition(
      () => userMessages(aiWindow).at(-1)?.content.body == label,
      `Waiting for "${label}" in the chat`
    );
    return aiWindow;
  }

  /**
   * @param {Element} aiWindow
   * @returns {object[]} The chat's messages from the user.
   */
  function userMessages(aiWindow) {
    return (aiWindow.conversation?.messages ?? []).filter(
      ({ role }) => role === MESSAGE_ROLE.USER
    );
  }

  it("asks in the sidebar's chat and scrolls back to what it asked", async () => {
    const aiWindow = await askChat("Make it vegan");
    const { conversationId } = aiWindow;
    await askChat("Double the batch");
    Assert.equal(
      aiWindow.conversationId,
      conversationId,
      "The second chat continues the first one's conversation"
    );

    const aichatBrowser = await getAichatBrowser(
      page.win.document.getElementById("ai-window-browser")
    );
    const { ordinal } = userMessages(aiWindow)[0];
    const questionTop = () =>
      SpecialPowers.spawn(aichatBrowser, [ordinal], index => {
        const bubble = content.document
          .querySelector("ai-chat-content")
          .shadowRoot.querySelector(
            `.chat-bubble-user[data-ordinal="${index}"]`
          );
        return bubble.getBoundingClientRect().top / content.innerHeight;
      });
    await TestUtils.waitForCondition(
      async () => (await questionTop()) < 0,
      "Waiting for the first question to scroll away"
    );

    suggestionButtons(page.win)
      .find(button => button.label == "Make it vegan")
      .click();
    await TestUtils.waitForCondition(async () => {
      const top = await questionTop();
      return top >= 0 && top < 0.5;
    }, "Waiting for the chat to scroll back to the question");
    Assert.deepEqual(
      userMessages(aiWindow).map(({ content }) => content.body),
      ["Make it vegan", "Double the batch"],
      "Doesn't ask again"
    );
  });

  it("marks the chat as private and untrusted", async () => {
    const { conversation } = await askChat("Make it vegan");

    const { privateData, untrustedInput } = conversation.securityProperties;
    Assert.deepEqual(
      { privateData, untrustedInput },
      { privateData: true, untrustedInput: true },
      "What the model wrote from the page isn't trusted as the user's words"
    );
  });

  describe("starting a new chat each time", () => {
    usePrefs([[CONTINUE_PREF, false]]);

    it("asks each chat in a new conversation", async () => {
      const { conversationId } = await askChat("Make it vegan");

      const aiWindow = await askChat("Make it vegan");

      Assert.notEqual(
        aiWindow.conversationId,
        conversationId,
        "Asking again starts a new conversation"
      );
    });
  });
});
