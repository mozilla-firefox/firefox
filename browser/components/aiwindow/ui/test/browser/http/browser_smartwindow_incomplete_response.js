/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * A reply whose stream ends before the model finished shows the retryable
 * error instead of completing. MockOpenAIServer is used rather than
 * MockEngineManager so the `finish_reason` travels the real wire, pipeline and
 * engine.
 */

const PARTIAL_REPLY = "The first step is";

describe("Smart Window incomplete replies", () => {
  useTelemetry();

  describe("a reply cut off before the model finished", () => {
    it("shows the retryable error when the model hit its length limit", async () => {
      await assertCutOffReply("length");
    });

    it("shows the retryable error when the stream ends without a finish reason", async () => {
      await assertCutOffReply(null);
    });
  });

  it("completes a finished reply", async () => {
    const { storedReply, rendered, completions, modelResponse } =
      await runTurn("stop");

    Assert.equal(storedReply, PARTIAL_REPLY, "The reply is stored");
    Assert.equal(completions, 1, "The reply is marked complete");
    Assert.ok(
      rendered.assistantMessages.find(message => message.text === PARTIAL_REPLY)
        ?.complete,
      "The reply is shown as complete"
    );
    Assert.equal(rendered.errorHeader, undefined, "No error is shown");
    Assert.ok(
      !modelResponse.extra.error,
      "model_response records no error for a finished reply"
    );
  });

  describe("retrying an unfinished reply", () => {
    it("regenerates a reply that was cut off", async () => {
      await assertRetryRegenerates("cut off", { finishReason: "length" });
    });

    it("regenerates a reply that threw midway", async () => {
      await assertRetryRegenerates("thrown mid-reply", {
        streamError: { message: "Mid-stream failure", code: 500 },
      });
    });
  });
});

/**
 * Submits one chat turn against the mock server and waits for the turn and
 * its conversation view to settle.
 *
 * @param {string|null} finishReason - Sent with the last streamed chunk.
 * @returns {Promise<object>} The turn's stored reply, rendered messages,
 *   error component strings, completion count and model_response event.
 */
async function runTurn(finishReason) {
  let result;
  await MockOpenAIServer.withChatWindow(
    { streamChunks: [PARTIAL_REPLY], finishReason },
    async ({ browser }) => {
      const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
      let completions = 0;
      aiWindow.conversation.on(
        "chat-conversation:message-complete",
        () => completions++
      );

      const aichatBrowser = await getAichatBrowser(browser);
      const expectError = finishReason !== "stop";
      await typeInSmartbar(browser, "How do I set up my router?");
      const turnFinished = promiseChatTurnFinished(aiWindow);
      const replyRendered = expectError
        ? null
        : promiseAssistantMessageRendered(browser);

      await submitSmartbar(browser);
      await Promise.all([turnFinished, replyRendered]);

      const [modelResponse] = Glean.smartWindow.modelResponse.testGetValue();
      const reply = getLastTextReply(aiWindow);
      const rendered = await readRenderedReply(
        aichatBrowser,
        reply.id,
        expectError
      );

      result = {
        storedReply: reply.content.body,
        rendered,
        completions,
        modelResponse,
      };
    }
  );
  return result;
}

/**
 * Runs a turn whose stream ends before the model finished and checks that the
 * partial reply stays, unfinished, with the retryable error.
 *
 * @param {string|null} finishReason - Sent with the last streamed chunk.
 */
async function assertCutOffReply(finishReason) {
  const { storedReply, rendered, completions, modelResponse } =
    await runTurn(finishReason);

  Assert.equal(
    storedReply,
    PARTIAL_REPLY,
    `The partial reply is kept (finish_reason: ${finishReason})`
  );
  const shown = rendered.assistantMessages.find(
    message => message.text === PARTIAL_REPLY
  );
  Assert.ok(shown, "The partial reply stays on screen");
  Assert.ok(!shown.complete, "The partial reply is not shown as complete");
  Assert.equal(completions, 0, "The partial reply is not marked complete");
  Assert.equal(
    rendered.errorHeader,
    "smartwindow-assistant-error-generic-header",
    "The generic error is shown"
  );
  Assert.equal(
    rendered.errorButton,
    "smartwindow-retry-btn",
    "The error offers Retry"
  );
  Assert.equal(
    modelResponse.extra.error,
    "incompleteResponse",
    "model_response records the incomplete reply"
  );
}

/**
 * Retry after a reply fails partway, whether the stream was cut off or threw,
 * regenerates the reply: the half-written attempt is removed from the
 * conversation, the store and the chat view rather than appended to. Both
 * attempts fail the same way here, so a working retry leaves one partial reply.
 *
 * @param {string} failure - Names the failure in assertion messages.
 * @param {object} serverOptions - How MockOpenAIServer fails the reply.
 */
async function assertRetryRegenerates(failure, serverOptions) {
  const chatRequests = [];
  await MockOpenAIServer.withChatWindow(
    {
      streamChunks: [PARTIAL_REPLY],
      ...serverOptions,
      onRequest: body => {
        if (body.stream) {
          chatRequests.push(body);
        }
      },
    },
    async ({ browser }) => {
      const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
      const aichatBrowser = await getAichatBrowser(browser);

      await typeInSmartbar(browser, "How do I set up my router?");
      const firstFinished = promiseChatTurnFinished(aiWindow);

      await submitSmartbar(browser);
      await firstFinished;
      Assert.equal(
        Glean.smartWindow.modelResponse.testGetValue()?.length,
        1,
        `The first attempt reports a response (${failure})`
      );

      const retryFinished = promiseChatTurnFinished(aiWindow);
      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        const root =
          content.document.querySelector("ai-chat-content").shadowRoot;
        const getError = () => root.querySelector("chat-assistant-error");
        await ContentTaskUtils.waitForMutationCondition(
          root,
          { childList: true, subtree: true },
          getError
        );
        const errorEl = getError();
        await (errorEl.wrappedJSObject ?? errorEl).updateComplete;
        errorEl.shadowRoot
          .querySelector(".chat-assistant-error__button")
          .click();
      });

      await retryFinished;
      Assert.equal(
        Glean.smartWindow.modelResponse.testGetValue()?.length,
        2,
        "The retry reports a second response"
      );
      Assert.ok(
        !aiWindow.isGenerating && !aiWindow._isRetrying,
        "The retry is idle once its turn finishes"
      );

      Assert.equal(chatRequests.length, 2, "Retry sent a second request");
      Assert.ok(
        !chatRequests[1].messages.some(
          message =>
            message.role === "assistant" &&
            String(message.content).includes(PARTIAL_REPLY)
        ),
        `The retry does not send the failed reply back (${failure})`
      );

      const assistantBodies = messages =>
        messages
          .filter(
            m => m.role === MESSAGE_ROLE.ASSISTANT && m.content?.type === "text"
          )
          .map(m => m.content.body);
      Assert.deepEqual(
        assistantBodies(aiWindow.conversation.messages),
        [PARTIAL_REPLY],
        `The retried reply replaces the failed one (${failure})`
      );

      await ChatStore.endStreamingWrites(aiWindow.conversationId);
      const stored = await ChatStore.findConversationById(
        aiWindow.conversationId
      );
      Assert.deepEqual(
        assistantBodies(stored.messages),
        [PARTIAL_REPLY],
        `Reopening the chat shows the reply once (${failure})`
      );

      const rendered = await readRenderedReply(
        aichatBrowser,
        getLastTextReply(aiWindow).id,
        true
      );
      Assert.deepEqual(
        rendered.assistantMessages.map(message => message.text),
        [PARTIAL_REPLY],
        `The screen shows one reply, not the attempts joined (${failure})`
      );
    }
  );
}

/**
 * @param {Element} aiWindow - The Smart Window hosting the conversation.
 * @returns {ChatMessage} The latest assistant text reply.
 */
function getLastTextReply(aiWindow) {
  return aiWindow.conversation.messages.findLast(
    message =>
      message.role === MESSAGE_ROLE.ASSISTANT &&
      message.content?.type === "text"
  );
}

/**
 * Reads the visible replies and error after the identified message renders.
 *
 * @param {MozBrowser} browser - The chat content browser.
 * @param {string} messageId - The assistant message produced by this attempt.
 * @param {boolean} expectError - Whether this attempt ends with an error.
 * @returns {Promise<object>}
 */
function readRenderedReply(browser, messageId, expectError) {
  return SpecialPowers.spawn(
    browser,
    [messageId, expectError],
    async (id, waitForError) => {
      const contentEl = content.document.querySelector("ai-chat-content");
      await (contentEl.wrappedJSObject ?? contentEl).updateComplete;
      const root = contentEl.shadowRoot;
      const getError = () => root.querySelector("chat-assistant-error");
      if (waitForError) {
        const escapedId = content.CSS.escape(id);
        const replySelector = `ai-chat-message[data-message-id="${escapedId}"]`;
        await ContentTaskUtils.waitForMutationCondition(
          root,
          { childList: true, subtree: true, attributes: true },
          () => getError() && root.querySelector(replySelector)
        );
      }
      const errorEl = getError();
      await (errorEl?.wrappedJSObject ?? errorEl)?.updateComplete;
      const assistantMessages = Array.from(
        root.querySelectorAll("ai-chat-message"),
        el => el.wrappedJSObject ?? el
      ).filter(el => el.role === "assistant");
      return {
        assistantMessages: assistantMessages.map(el => ({
          text: el.message,
          complete: el.complete,
        })),
        errorHeader: errorEl?.shadowRoot
          ?.querySelector(".chat-assistant-error__header")
          ?.getAttribute("data-l10n-id"),
        errorButton: errorEl?.shadowRoot
          ?.querySelector(".chat-assistant-error__button")
          ?.getAttribute("data-l10n-id"),
      };
    }
  );
}
