/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let sharedWindow;

add_setup(async function () {
  sharedWindow = await withMockedEngines(openSharedAIWindow);
});

// Incomplete usage stays out of token totals, genuine zero counts are kept, and
// execution failures are told apart from rejected tool calls.
describe("First-turn work count telemetry", () => {
  let engineManager = null;
  let browser;

  beforeEach(async () => {
    engineManager = new MockEngineManager();
    await openOnlyAIWindowTab(sharedWindow);
    browser = sharedWindow.gBrowser.selectedBrowser;
    Services.fog.testResetFOG();
  });

  afterEach(async () => {
    await engineManager?.cleanupMocks();
    engineManager = null;
    Services.fog.testResetFOG();
  });

  describe("when a chat model response has no usage", () => {
    it("omits the token total when the tool call response has none", async () => {
      const extra = await completeToolTurn(browser, engineManager, {
        initialTokens: undefined,
        finalTokens: 7,
      });

      Assert.equal(
        Number(extra.tool_call_count),
        1,
        "Executed tools count even when they fail; rejected calls do not"
      );
      Assert.ok(
        !("output_tokens" in extra),
        "Missing usage in any chat model response omits the token total"
      );
    });

    it("omits the token total when the final response has none", async () => {
      const extra = await completeToolTurn(browser, engineManager, {
        initialTokens: 3,
        finalTokens: undefined,
      });

      Assert.equal(
        Number(extra.tool_call_count),
        1,
        "Executed tools count even when they fail; rejected calls do not"
      );
      Assert.ok(
        !("output_tokens" in extra),
        "Missing usage in any chat model response omits the token total"
      );
    });
  });

  describe("when every chat model response has usage", () => {
    it("records a genuine zero token total", async () => {
      const extra = await completeToolTurn(browser, engineManager, {
        initialTokens: 0,
        finalTokens: 0,
      });

      Assert.equal(
        Number(extra.tool_call_count),
        1,
        "Executed tools count even when they fail; rejected calls do not"
      );
      Assert.equal(
        Number(extra.output_tokens),
        0,
        "Complete usage is summed, including a genuine zero total"
      );
    });

    it("counts a tool that fails to execute", async () => {
      const extra = await completeToolTurn(browser, engineManager, {
        initialTokens: 3,
        finalTokens: 7,
        toolName: "unknown_tool",
      });

      Assert.equal(
        Number(extra.tool_call_count),
        1,
        "Executed tools count even when they fail; rejected calls do not"
      );
      Assert.equal(
        Number(extra.output_tokens),
        10,
        "Complete usage is summed, including a genuine zero total"
      );
    });

    it("does not count a tool call rejected for malformed arguments", async () => {
      const extra = await completeToolTurn(browser, engineManager, {
        initialTokens: 3,
        finalTokens: 7,
        args: "{",
      });

      Assert.equal(
        Number(extra.tool_call_count),
        0,
        "Executed tools count even when they fail; rejected calls do not"
      );
      Assert.equal(
        Number(extra.output_tokens),
        10,
        "Complete usage is summed, including a genuine zero total"
      );
    });
  });
});

/**
 * Submits a turn whose first response calls a tool, answers the follow-up
 * request, and waits for the turn to complete.
 *
 * @param {MozBrowser} browser The page's browser.
 * @param {MockEngineManager} engineManager
 * @param {object} options
 * @param {number} [options.initialTokens] Completion tokens of the tool call
 *   response, or none to omit its usage.
 * @param {number} [options.finalTokens] Completion tokens of the final
 *   response, or none to omit its usage.
 * @param {string} [options.toolName] Tool the model calls.
 * @param {string} [options.args] JSON arguments of the tool call.
 * @returns {Promise<object>} The extras of the turn completion event.
 */
async function completeToolTurn(
  browser,
  engineManager,
  { initialTokens, finalTokens, toolName = "get_open_tabs", args = "{}" }
) {
  await typeInSmartbar(browser, "check my tabs");
  await submitSmartbar(browser);
  await engineManager.respondTo({
    purpose: "chat",
    response: {
      text: "",
      usage:
        initialTokens === undefined
          ? undefined
          : { completion_tokens: initialTokens },
      toolCalls: [
        {
          id: "work-count-tool",
          type: "function",
          function: { name: toolName, arguments: args },
        },
      ],
    },
  });
  const pending = await engineManager.captureRequest({ purpose: "chat" });
  pending.respond({
    text: "Done.",
    usage:
      finalTokens === undefined
        ? undefined
        : { completion_tokens: finalTokens },
  });
  await TestUtils.waitForCondition(
    () => Glean.smartWindow.modelResponse.testGetValue()?.length === 1,
    "The turn completes after the tool result"
  );

  const [event] = Glean.smartWindow.timeToTurnComplete.testGetValue();
  return event.extra;
}
