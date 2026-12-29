/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AITab ToolUI failure cleanup", () => {
  const context = useAITabToolUIWindow();
  const sandbox = useSandbox();
  let generationRequest;
  let conversation;
  let browser;

  beforeEach(async () => {
    const { win, engine } = context;
    generationRequest = await startAITabGeneration(win, engine);
    browser = win.gBrowser.selectedBrowser;
    conversation = getChatConversation(browser);
    await waitForAITabActionLog(browser, "smartwindow-aitab-creating");
  });

  it("updates the action log and retains the generation error", async () => {
    // The reply is not valid JSON two times: the first reply, and the one
    // correction that the model is asked for (Bug 2088277).
    generationRequest.respond("invalid JSON");
    generationRequest = await context.engine.captureRequest({
      purpose: "aitab",
    });
    await checkFailure(
      "invalid JSON",
      "The page could not be created: the model did not return valid JSON. " +
        "Please surface to the user that there was an internal error, but " +
        "the user may try again."
    );
  });

  it("updates the action log and retains the persistence error", async () => {
    // stub create to fake a disk space error
    sandbox
      .stub(AITabStore, "create")
      .rejects(new Error("no space left on device"));

    await checkFailure(
      JSON.stringify(SURFACE),
      "The page could not be created: it could not be saved. Tell the " +
        "user the page could not be saved. Do not try again."
    );
  });

  async function checkFailure(response, expectedError) {
    generationRequest.respond(response);
    const followUp = await context.engine.captureRequest({
      purpose: "chat",
    });
    const toolMessage = conversation.messages.find(
      message => message.content?.tool_call_id === "aitab-call"
    );

    Assert.equal(toolMessage.content.body, expectedError);
    Assert.ok(
      !conversation.messages.some(
        message => message.toolUIData?.toolCallId === "aitab-call"
      ),
      "The failed tool has no AITab UI data"
    );
    const failed = await waitForAITabActionLog(
      browser,
      "smartwindow-aitab-creating-an-aitab-failed"
    );
    Assert.deepEqual(
      failed.rowLabels,
      ["smartwindow-aitab-creating-an-aitab-failed"],
      "The failure replaces the pending row"
    );
    await TestUtils.waitForCondition(
      async () => (await readAITabCard(browser)) === null,
      "The failed generation shows no AITab card"
    );

    followUp.respond({
      text: "The page could not be created.",
      tokens: null,
      isPrompt: false,
    });
  }
});
