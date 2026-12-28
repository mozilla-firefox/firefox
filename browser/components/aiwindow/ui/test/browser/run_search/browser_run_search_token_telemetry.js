/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useSidebarStarters();

describe("Token telemetry across a search handoff", () => {
  // With no search endpoint, every search_the_web call hands off.
  usePrefs([[SEARCH_QUERY_ENDPOINT_PREF, ""]]);
  const testWindow = useAIWindowPerTest({ engine: true });
  const sandbox = useSandbox();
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

  it("splits the turn's tokens between the two halves", async () => {
    sandbox.stub(RunSearch, "runSearch").resolves("Mock search results");

    const { sidebarBrowser } = await openAIWindowSidebar(testWindow.win);
    await answerConversationStarters();
    await typeInSmartbar(sidebarBrowser, "What is the latest tech news?");
    await submitSmartbar(sidebarBrowser);

    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "",
        usage: usageWithCompletionTokens(3),
        toolCalls: [
          {
            id: "run-search-tokens",
            type: "function",
            function: {
              name: "search_the_web",
              arguments: JSON.stringify({ query: "latest tech news" }),
            },
          },
        ],
      },
    });

    await testWindow.engine.respondTo({
      purpose: "chat",
      response: {
        text: "Here is what I found.",
        usage: usageWithCompletionTokens(7),
      },
    });

    await answerTitleGeneration();

    const responses = await getGleanModelResponses(2);

    Assert.equal(responses.length, 2, "Each half of the turn records an event");
    Assert.equal(
      Number(responses[0].extra.tokens),
      3,
      "The handed-off half reports what it generated"
    );
    Assert.equal(
      Number(responses[1].extra.tokens),
      7,
      "The resumed half reports only what it generated"
    );
  });
});

/**
 * @param {number} eventCount
 * @returns {Promise<GleanEventRecord[]>}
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
