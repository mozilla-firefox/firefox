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

    conversation = getChatConversation(sidebarBrowser);
  });

  afterEach(() => {
    conversation = null;
  });

  async function getToolResult(url) {
    const callId = await testWindow.engine.respondToWithToolCall({
      toolName: GetPageContentTool.name,
      toolParams: { url_list: [url] },
    });
    await testWindow.engine.captureRequest({ purpose: "chat" });
    return conversation.messages.find(
      message =>
        message.role === MESSAGE_ROLE.TOOL &&
        message.content?.name === GetPageContentTool.name &&
        message.content.tool_call_id === callId
    );
  }

  it("reports the correct URL when a stored Smart Page is missing", async () => {
    const missing = "about:smartpage?page=missing-content-test";
    const toolMessage = await getToolResult(missing);

    Assert.deepEqual(
      toolMessage.content.body,
      [`Could not retrieve the content for the page: ${missing}`],
      "The retrieval error identifies the missing Smart Page"
    );
  });

  it("blocks other about URLs", async () => {
    const toolMessage = await getToolResult("about:config");

    Assert.deepEqual(
      toolMessage.content.body,
      ["This URL is not allowed: about:config"],
      "The Smart Page exception does not allow about:config"
    );
  });
});
