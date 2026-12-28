/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useSidebarStarters();

describe("Token telemetry for a sidebar chat", () => {
  const testWindow = useAIWindowPerTest({ engine: true });
  useTelemetry();

  function answerConversationStarters() {
    return testWindow.engine.respondTo({
      purpose: "convo-starters-sidebar",
      response: "Conversation starter text",
    });
  }

  function answerTitleGeneration() {
    return testWindow.engine.respondTo({
      purpose: "title-generation",
      response: "Title generation text",
    });
  }

  it("records the completion tokens the model reported during two turns", async () => {
    const { sidebarBrowser } = await openAIWindowSidebar(testWindow.win);
    await answerConversationStarters();
    await typeInSmartbar(sidebarBrowser, "What is the capital of France?");
    await submitSmartbar(sidebarBrowser);

    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "The capital of France is Paris.",
        usage: usageWithCompletionTokens(7),
      },
    });

    await answerTitleGeneration();

    await typeInSmartbar(sidebarBrowser, "What about Germany?");
    await submitSmartbar(sidebarBrowser);

    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "The capital of Germany is Berlin.",
        usage: usageWithCompletionTokens(5),
      },
    });

    const responses = await getGleanModelResponses(2);

    Assert.equal(responses.length, 2, "Each turn was recorded");
    Assert.equal(
      responses[0].extra.location,
      "sidebar",
      "The sidebar records the turn"
    );
    Assert.equal(
      Number(responses[0].extra.tokens),
      7,
      "The first turn reports the completion tokens the model returned"
    );
    Assert.equal(
      Number(responses[1].extra.tokens),
      5,
      "The second turn reports its own tokens, not a running total"
    );
  });

  it("sums the tokens across every model request in the turn", async () => {
    const { sidebarBrowser } = await openAIWindowSidebar(testWindow.win);
    await answerConversationStarters();
    await typeInSmartbar(sidebarBrowser, "What tabs do I have open?");
    await submitSmartbar(sidebarBrowser);

    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "",
        usage: usageWithCompletionTokens(3),
        toolCalls: [
          {
            id: "chat-tokens-get-open-tabs",
            type: "function",
            function: { name: "get_open_tabs", arguments: "{}" },
          },
        ],
      },
    });

    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "You have one tab open.",
        usage: usageWithCompletionTokens(7),
      },
    });

    await answerTitleGeneration();

    const responses = await getGleanModelResponses(1);

    Assert.equal(responses.length, 1, "The turn was recorded once");
    Assert.equal(
      Number(responses[0].extra.tokens),
      10,
      "The tool call and the answer that followed it are both counted"
    );
  });
});

/**
 * @param {number} eventCount
 * @returns {Promise<GleanEventRecord[]>} The recorded model_response events.
 */
function getGleanModelResponses(eventCount) {
  return TestUtils.waitForCondition(() => {
    const events = Glean.smartWindow.modelResponse.testGetValue();
    return events?.length === eventCount && events;
  }, `Wait for ${eventCount} model_response events`);
}

/**
 * @param {number} completionTokens
 */
function usageWithCompletionTokens(completionTokens) {
  return {
    prompt_tokens: 1200,
    completion_tokens: completionTokens,
    total_tokens: 1200 + completionTokens,
    prompt_tokens_details: { cached_tokens: 1024 },
  };
}
