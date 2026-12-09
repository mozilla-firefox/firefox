/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * A reply whose stream ends before the model finished shows the retryable
 * error instead of completing. MockOpenAIServer is used rather than
 * MockEngineManager so the `finish_reason` travels the real wire, pipeline and
 * engine.
 */

const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);

const PARTIAL_REPLY = "The first step is";

describe("Smart Window incomplete replies", () => {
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
 * Submits one chat turn against the mock server and waits for its
 * model_response event.
 *
 * @param {string|null} finishReason - Sent with the last streamed chunk.
 * @returns {Promise<object>} The turn's stored reply, rendered messages,
 *   error component strings, completion count and model_response event.
 */
async function runTurn(finishReason) {
  let result;
  await MockOpenAIServer.withServer(
    { streamChunks: [PARTIAL_REPLY], finishReason },
    async () => {
      Services.fog.testResetFOG();
      const win = await openAIWindow();
      try {
        const browser = win.gBrowser.selectedBrowser;
        const aiWindow = browser.contentDocument.querySelector("ai-window");
        let completions = 0;
        aiWindow.conversation.on(
          "chat-conversation:message-complete",
          () => completions++
        );

        await typeInSmartbar(browser, "How do I set up my router?");
        await submitSmartbar(browser);

        const [modelResponse] = await TestUtils.waitForCondition(
          () => Glean.smartWindow.modelResponse.testGetValue(),
          "Wait for the model_response event"
        );
        await TestUtils.waitForCondition(
          () => !aiWindow.isGenerating,
          "Wait for the turn to end"
        );

        const expectError = finishReason !== "stop";
        const aichatBrowser = await getAichatBrowser(browser);
        const rendered = await SpecialPowers.spawn(
          aichatBrowser,
          [expectError],
          async waitForError => {
            const contentEl = await ContentTaskUtils.waitForCondition(
              () => content.document.querySelector("ai-chat-content"),
              "Wait for ai-chat-content"
            );
            await contentEl.updateComplete;
            if (waitForError) {
              await ContentTaskUtils.waitForCondition(
                () =>
                  contentEl.shadowRoot.querySelector("chat-assistant-error"),
                "Wait for the error to render"
              );
            }
            const errorEl = contentEl.shadowRoot.querySelector(
              "chat-assistant-error"
            );
            await errorEl?.updateComplete;
            const assistantMessages = () =>
              Array.from(
                contentEl.shadowRoot.querySelectorAll("ai-chat-message"),
                el => el.wrappedJSObject || el
              ).filter(el => el.role === "assistant");
            if (!waitForError) {
              await ContentTaskUtils.waitForCondition(
                () => assistantMessages().some(el => el.complete),
                "Wait for the reply to be marked complete"
              );
            }
            return {
              assistantMessages: assistantMessages().map(el => ({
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

        result = {
          storedReply: aiWindow.conversation.messages.findLast(
            m => m.role === MESSAGE_ROLE.ASSISTANT && m.content?.type === "text"
          )?.content.body,
          rendered,
          completions,
          modelResponse,
        };
      } finally {
        await BrowserTestUtils.closeWindow(win);
      }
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
  await MockOpenAIServer.withServer(
    {
      streamChunks: [PARTIAL_REPLY],
      ...serverOptions,
      onRequest: body => {
        if (body.stream) {
          chatRequests.push(body);
        }
      },
    },
    async () => {
      Services.fog.testResetFOG();
      const win = await openAIWindow();
      try {
        const browser = win.gBrowser.selectedBrowser;
        const aiWindow = browser.contentDocument.querySelector("ai-window");
        const aichatBrowser = await getAichatBrowser(browser);

        await typeInSmartbar(browser, "How do I set up my router?");
        await submitSmartbar(browser);
        await TestUtils.waitForCondition(
          () => Glean.smartWindow.modelResponse.testGetValue()?.length === 1,
          `Wait for the first attempt (${failure})`
        );

        await SpecialPowers.spawn(aichatBrowser, [], async () => {
          const contentEl = content.document.querySelector("ai-chat-content");
          const errorEl = await ContentTaskUtils.waitForCondition(
            () => contentEl.shadowRoot.querySelector("chat-assistant-error"),
            "Wait for the error to render"
          );
          await errorEl.updateComplete;
          errorEl.shadowRoot
            .querySelector(".chat-assistant-error__button")
            .click();
        });

        await TestUtils.waitForCondition(
          () => Glean.smartWindow.modelResponse.testGetValue()?.length === 2,
          "Wait for the retried attempt"
        );
        await TestUtils.waitForCondition(
          () => !aiWindow.isGenerating && !aiWindow._isRetrying,
          "Wait for the retry to end"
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
              m =>
                m.role === MESSAGE_ROLE.ASSISTANT && m.content?.type === "text"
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

        const shown = await SpecialPowers.spawn(aichatBrowser, [], async () => {
          const contentEl = content.document.querySelector("ai-chat-content");
          await ContentTaskUtils.waitForCondition(
            () => contentEl.shadowRoot.querySelector("chat-assistant-error"),
            "Wait for the retried attempt's error to render"
          );
          return Array.from(
            contentEl.shadowRoot.querySelectorAll("ai-chat-message"),
            el => el.wrappedJSObject || el
          )
            .filter(el => el.role === "assistant")
            .map(el => el.message);
        });
        Assert.deepEqual(
          shown,
          [PARTIAL_REPLY],
          `The screen shows one reply, not the attempts joined (${failure})`
        );
      } finally {
        await BrowserTestUtils.closeWindow(win);
      }
    }
  );
}
