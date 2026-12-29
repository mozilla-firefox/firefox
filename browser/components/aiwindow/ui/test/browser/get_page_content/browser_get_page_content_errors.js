/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Get Page Content errors", () => {
  const testWindow = useAIWindowPerTest({ engine: true });
  let conversation;

  beforeEach(async () => {
    const { sidebarBrowser } = await openAIWindowSidebar(testWindow.win);

    await typeInSmartbar(sidebarBrowser, "What does that page say?");
    await submitSmartbar(sidebarBrowser);

    conversation = await TestUtils.waitForCondition(
      () => getChatConversation(sidebarBrowser),
      "The Smartbar submission creates a conversation"
    );
  });

  afterEach(() => {
    conversation = null;
  });

  it("reports the correct URL when a stored Smart Page is missing", async () => {
    const missing = "about:smartpage?page=missing-content-test";

    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "",
        tokens: null,
        isPrompt: false,
        toolCalls: [
          {
            id: "call_missing_smartpage",
            function: {
              name: GetPageContentTool.name,
              arguments: JSON.stringify({ url_list: [missing] }),
            },
          },
        ],
      },
    });

    const toolMessage = await TestUtils.waitForCondition(
      () =>
        conversation.messages.find(
          message =>
            message.role === MESSAGE_ROLE.TOOL &&
            message.content?.name === GetPageContentTool.name &&
            !message.content.body?.pending
        ),
      "The missing Smart Page result reaches the conversation"
    );

    Assert.deepEqual(
      toolMessage.content.body,
      [`Could not retrieve the content for the page: ${missing}`],
      "The retrieval error identifies the missing Smart Page"
    );
  });

  it("blocks other about URLs", async () => {
    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "",
        tokens: null,
        isPrompt: false,
        toolCalls: [
          {
            id: "call_blocked_about_url",
            function: {
              name: GetPageContentTool.name,
              arguments: JSON.stringify({ url_list: ["about:config"] }),
            },
          },
        ],
      },
    });

    const toolMessage = await TestUtils.waitForCondition(
      () =>
        conversation.messages.find(
          message =>
            message.role === MESSAGE_ROLE.TOOL &&
            message.content?.name === GetPageContentTool.name &&
            !message.content.body?.pending
        ),
      "The blocked URL result reaches the conversation"
    );

    Assert.deepEqual(
      toolMessage.content.body,
      ["This URL is not allowed: about:config"],
      "The Smart Page exception does not allow about:config"
    );
  });
});
