/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useFilePrefs(MEMORIES_OFF_PREFS);

describe("sidebar conversation starter prompts", () => {
  const mock = useMockEngine();
  let responseContent, starters;

  beforeEach(() => {
    responseContent = ["prompt 1\nprompt 2"];
    starters = answerStarterRequests(mock.engine, responseContent);
  });

  const smartWindow = useAIWindowPerTest();

  describe("when the conversation is empty", () => {
    it("should evict the oldest cached prompts after exceeding the cache limit", async () => {
      for (let i = 0; i <= 20; i++) {
        responseContent[0] = `prompt ${i}a\nprompt ${i}b`;
        const prompts = await navigateToSidebarStarters(
          `https://example.com/${i}`,
          smartWindow.win
        );
        Assert.deepEqual(
          prompts,
          [`prompt ${i}a`, `prompt ${i}b`],
          `Prompts for URI ${i} should be rendered`
        );
      }

      const requestCountAfterFillingCache = starters.requestCount;

      responseContent[0] = "prompt evicted a\nprompt evicted b";
      const prompts = await navigateToSidebarStarters(
        "https://example.com/0",
        smartWindow.win
      );
      Assert.deepEqual(
        prompts,
        ["prompt evicted a", "prompt evicted b"],
        "Evicted prompts should be regenerated for the oldest URI"
      );

      Assert.equal(
        starters.requestCount,
        requestCountAfterFillingCache + 1,
        "Revisiting the oldest URI after the cache limit should generate a new starter request"
      );
    });
  });
});
