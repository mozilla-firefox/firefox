/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  IntentClassifier:
    "moz-src:///browser/components/aiwindow/models/IntentClassifier.sys.mjs",
});

describe("SmartWindowFirstCharacterTelemetry", () => {
  usePrefs([["browser.smartwindow.firstrun.modelChoice", "0"]]);
  const sb = useSandbox();

  beforeEach(() => {
    sb.stub(lazy.IntentClassifier, "getPromptIntent").resolves("chat");
  });

  useTelemetry();

  it("records the first rendered character after non-text tokens", async () => {
    const visibleText = Promise.withResolvers();
    await MockOpenAIServer.withChatWindow(
      {
        streamChunks: ["§followup:next question§", "Hello", " world."],
        beforeStreamChunk: index =>
          index === 1 ? visibleText.promise : undefined,
      },
      async ({ browser }) => {
        const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
        await getAichatBrowser(browser);
        const { conversation } = aiWindow;
        const followUpReceived = Promise.withResolvers();
        const onMessage = (_event, message) => {
          if (message.tokens?.followup?.includes("next question")) {
            followUpReceived.resolve();
          }
        };
        conversation.on("chat-conversation:message-update", onMessage);
        try {
          await typeInSmartbar(browser, "testing first character telemetry");
          const finished = promiseChatTurnFinished(aiWindow);
          const rendered = promiseAssistantMessageRendered(browser);

          await submitSmartbar(browser);
          await followUpReceived.promise;
          Assert.equal(
            Glean.smartWindow.timeToFirstCharacter.testGetValue(),
            undefined,
            "Non-text tokens do not record a first rendered character"
          );
          visibleText.resolve();
          await Promise.all([finished, rendered]);
          Assert.equal(
            Glean.smartWindow.modelResponse.testGetValue()?.length,
            1,
            "The finished reply reports one model response"
          );

          const request = Glean.smartWindow.modelRequest.testGetValue()[0];
          const response = Glean.smartWindow.modelResponse.testGetValue()[0];
          const firstCharacter =
            Glean.smartWindow.timeToFirstCharacter.testGetValue()[0];

          Assert.equal(
            firstCharacter.extra.request_id,
            request.extra.request_id,
            "First character is associated with the submitted request"
          );
          Assert.equal(
            firstCharacter.extra.chat_id,
            response.extra.chat_id,
            "First character is associated with the response conversation"
          );
          Assert.greaterOrEqual(
            Number(firstCharacter.extra.latency),
            Number(response.extra.latency),
            "The first character is reported no earlier than the first token"
          );
          Assert.equal(
            Glean.smartWindow.timeToFirstCharacter.testGetValue().length,
            1,
            "Only one first-character event is recorded for the response"
          );
        } finally {
          conversation.off("chat-conversation:message-update", onMessage);
          visibleText.resolve();
        }
      }
    );
  });
});
