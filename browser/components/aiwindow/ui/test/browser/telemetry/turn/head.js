/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

/* import-globals-from head_request_response_telemetry.js */
Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/telemetry/turn/head_request_response_telemetry.js",
  this
);

/**
 * Gives each testTurnCompletion in the enclosing `describe` a mocked model and
 * a Smart Window of its own, closed before the mock is cleaned up, and resets
 * Glean once the window is open.
 *
 * @param {string} location - The chat request location, "home" for the full
 *   page or "sidebar".
 * @returns {AIWindowTestPage} The window helper's page, with `location` and
 *   `chatBrowser`, the browser the running test chats in.
 */
function useTurnCompletion(location) {
  const page = useAIWindowPerTest({ engine: true });
  page.location = location;
  page.chatBrowser = null;

  beforeEach(async () => {
    page.chatBrowser =
      location === "home"
        ? page.browser
        : (await page.openSidebar()).sidebarBrowser;
  });

  useTelemetry();

  return page;
}

/**
 * Checks completion metadata and work counts across initial and later turns,
 * excluding retries.
 *
 * @param {object} turn - From useTurnCompletion().
 * @param {object} options
 * @param {boolean} options.useTool - Whether the first turn calls tools
 *   before its final response.
 * @returns {Promise<void>}
 */
async function testTurnCompletion(turn, { useTool }) {
  const { chatBrowser: browser, location } = turn;
  const engineManager = turn.engine;

  info(`${location}: Submit the first turn, with tool use: ${useTool}`);
  const submittedAt = ChromeUtils.now();
  await typeInSmartbar(browser, "hello");
  await submitSmartbar(browser);
  let pending = await engineManager.captureRequest({ purpose: "chat" });
  const capturedAt = ChromeUtils.now();
  const context = browser.contentDocument
    .querySelector("ai-window")
    .conversation.compactChatCompletions();
  const [request] = Glean.smartWindow.modelRequest.testGetValue();

  for (const [index, outputTokens] of (useTool ? [3, 7] : []).entries()) {
    pending.respond({
      text: "Let me check your tabs.",
      usage: { completion_tokens: outputTokens },
      toolCalls: [
        {
          id: `first-turn-tool-${index}`,
          type: "function",
          function: { name: "get_open_tabs", arguments: "{}" },
        },
      ],
    });
    pending = await engineManager.captureRequest({ purpose: "chat" });
    Assert.equal(
      Glean.smartWindow.toolCall.testGetValue()?.length,
      index + 1,
      "Each real tool completes before the follow-up model request"
    );
  }

  Assert.equal(
    Glean.smartWindow.timeToTurnComplete.testGetValue(),
    undefined,
    "An unfinished turn does not record completion, even after a tool result"
  );
  const completingAt = ChromeUtils.now();
  let turnFinished = promiseTelemetryTurnFinished(browser);
  pending.respond({ text: "Done.", usage: { completion_tokens: 11 } });
  await turnFinished;

  const events = Glean.smartWindow.timeToTurnComplete.testGetValue();
  Assert.equal(events?.length, 1, "One first-turn event is recorded");
  const { extra } = events[0];
  Assert.equal(extra.location, location, "The request location is retained");
  Assert.equal(
    extra.chat_id,
    request.extra.chat_id,
    "The conversation is retained"
  );
  Assert.equal(
    extra.request_id,
    request.extra.request_id,
    "The original user request is retained after tool use"
  );
  Assert.equal(
    Number(extra.message_seq),
    2,
    "The initial assistant response is identified"
  );
  Assert.equal(
    Number(extra.tool_call_count),
    useTool ? 2 : 0,
    "All attempted tool executions are counted"
  );
  Assert.equal(
    Number(extra.model_request_count),
    useTool ? 3 : 1,
    "The initial model request and all follow-ups are counted"
  );
  Assert.equal(
    Number(extra.output_tokens),
    useTool ? 21 : 11,
    "Output tokens include every model response in the first turn"
  );
  Assert.equal(Number(extra.turn_index), 0, "The initial turn is indexed zero");
  Assert.equal(
    Number(extra.context_message_count),
    context.length,
    "Completion retains the initial context message count"
  );
  Assert.equal(
    Number(extra.context_length),
    JSON.stringify(context).length,
    "Completion retains context size from before any tool follow-ups"
  );
  Assert.ok(extra.model, "The response model is recorded");
  Assert.ok(/^\d+$/.test(extra.duration), "Duration is integer milliseconds");
  Assert.greaterOrEqual(
    Number(extra.duration),
    Math.floor(completingAt - capturedAt),
    "Duration includes the entire pending request and any tool follow-up"
  );
  Assert.lessOrEqual(
    Number(extra.duration),
    Math.ceil(ChromeUtils.now() - submittedAt),
    "Duration starts after submission begins"
  );

  info("Retry the completed first turn");
  const aiWindow = browser.contentDocument.querySelector("ai-window");
  const response = aiWindow.conversation.messages.find(
    message =>
      message.parentMessageId === request.extra.request_id &&
      message.content.type === "text"
  );
  const retry = aiWindow.handleFooterAction({
    action: "retry",
    messageId: response.id,
  });
  await engineManager.respondTo({
    purpose: "chat",
    response: "Retried.",
  });
  await retry;
  Assert.equal(
    Glean.smartWindow.timeToTurnComplete.testGetValue().length,
    1,
    "Retrying the first turn does not record again"
  );
  Assert.equal(
    Glean.smartWindow.accumulatedTimeToFirstChunk.testGetValue()?.length,
    1,
    "Retrying the completed turn keeps only the original timing sample"
  );

  info("Submit a later turn in the same conversation");
  await typeInSmartbar(browser, "another question");
  await submitSmartbar(browser);
  const laterRequest = await engineManager.captureRequest({
    purpose: "chat",
  });
  const laterContext = aiWindow.conversation.compactChatCompletions();

  turnFinished = promiseTelemetryTurnFinished(browser);
  laterRequest.respond({
    text: "Another reply.",
    usage: { completion_tokens: 5 },
  });
  await turnFinished;
  Assert.equal(
    Glean.smartWindow.timeToTurnComplete.testGetValue().length,
    2,
    "Later turns also record completion"
  );
  const later = Glean.smartWindow.timeToTurnComplete.testGetValue()[1].extra;

  Assert.equal(
    Number(later.turn_index),
    1,
    "A retry does not advance the turn index"
  );
  Assert.equal(
    Number(later.model_request_count),
    1,
    "A later turn counts only its own request"
  );
  Assert.equal(
    later.chat_id,
    extra.chat_id,
    "Both turns belong to the same chat"
  );
  Assert.notEqual(
    later.request_id,
    extra.request_id,
    "Each turn retains its own request"
  );
  Assert.equal(
    Number(later.context_message_count),
    laterContext.length,
    "Later turns capture their own context message count"
  );
  Assert.equal(
    Number(later.context_length),
    JSON.stringify(laterContext).length,
    "Later turns capture their own compacted context size"
  );
  Assert.equal(
    Number(later.output_tokens),
    5,
    "Token totals reset for each turn"
  );
  Assert.equal(
    Number(later.tool_call_count),
    0,
    "Tool counts reset for each turn"
  );
}

/**
 * Waits for the submitted turn to finish in the browser's current chat.
 *
 * @param {MozBrowser} browser - The Smart Window document hosting the chat.
 * @returns {Promise<Event>}
 */
function promiseTelemetryTurnFinished(browser) {
  return promiseChatTurnFinished(AIWindowUI.findAiWindow(browser));
}
