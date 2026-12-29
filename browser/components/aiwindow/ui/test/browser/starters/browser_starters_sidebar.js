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
    it("should load new prompts when the tab changes URL", async () => {
      const firstPrompts = await navigateToSidebarStarters(
        "https://example.com",
        smartWindow.win
      );
      Assert.ok(AIWindowUI.isSidebarOpen(smartWindow.win), "Sidebar is open");
      Assert.deepEqual(
        firstPrompts,
        ["prompt 1", "prompt 2"],
        "Should display first set of prompts"
      );

      responseContent[0] = "prompt 3\nprompt 4";

      const secondPrompts = await navigateToSidebarStarters(
        "https://example.org",
        smartWindow.win
      );
      Assert.deepEqual(
        secondPrompts,
        ["prompt 3", "prompt 4"],
        "Should display updated prompts after URL change"
      );
    });

    it("should not reload prompts when background tabs change URL", async () => {
      const updateNewChatContentSpy = sinon.spy(
        AIWindowUI,
        "updateNewChatContent"
      );
      onTestFinished(() => updateNewChatContentSpy.restore());

      const firstPrompts = await navigateToSidebarStarters(
        "https://example.com",
        smartWindow.win
      );
      Assert.ok(AIWindowUI.isSidebarOpen(smartWindow.win), "Sidebar is open");
      Assert.deepEqual(
        firstPrompts,
        ["prompt 1", "prompt 2"],
        "Should display first set of prompts"
      );

      responseContent[0] = "prompt 3\nprompt 4";
      updateNewChatContentSpy.resetHistory();

      await smartWindow.openTab("https://example.org/", {
        background: true,
      });

      Assert.deepEqual(
        getSidebarPromptButtons(smartWindow.win),
        ["prompt 1", "prompt 2"],
        "Should continue to display initial starter prompts after background URL load"
      );
      Assert.equal(
        0,
        updateNewChatContentSpy.callCount,
        "There should not be any more calls to update starter prompts"
      );
    });

    it("should load new prompts when navigating back to a previously visited URI", async () => {
      const firstPrompts = await navigateToSidebarStarters(
        "https://example.com",
        smartWindow.win
      );
      Assert.ok(AIWindowUI.isSidebarOpen(smartWindow.win), "Sidebar is open");
      Assert.deepEqual(
        firstPrompts,
        ["prompt 1", "prompt 2"],
        "First set of prompts was rendered"
      );

      const requestCountAfterFirstLoad = starters.requestCount;

      responseContent[0] = "prompt 3\nprompt 4";
      const secondPrompts = await navigateToSidebarStarters(
        "https://example.org",
        smartWindow.win
      );
      Assert.deepEqual(
        secondPrompts,
        ["prompt 3", "prompt 4"],
        "Second set of prompts was rendered"
      );
      Assert.equal(
        starters.requestCount,
        requestCountAfterFirstLoad + 1,
        "Navigating to a new URI should generate a new starter request"
      );

      responseContent[0] = "prompt 5\nprompt 6";
      const returnedPrompts = await navigateToSidebarStarters(
        "https://example.com",
        smartWindow.win
      );
      Assert.deepEqual(
        returnedPrompts,
        ["prompt 5", "prompt 6"],
        "Should display newly generated prompts when navigating back"
      );
      Assert.equal(
        starters.requestCount,
        requestCountAfterFirstLoad + 2,
        "Navigating back to a previously visited URI should generate a new starter request"
      );
    });
  });
});
