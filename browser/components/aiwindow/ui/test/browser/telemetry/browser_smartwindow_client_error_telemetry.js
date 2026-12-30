/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartWindowTelemetry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowTelemetry.sys.mjs"
);

PromiseTestUtils.allowMatchingRejectionsGlobally(
  /conversationState\.map is not a function/
);
// The markdown failure is rethrown to preserve the existing UI error state, so
// it also surfaces as an unhandled rejection of the Lit update.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /setHTML failed for telemetry test/
);
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /render failed for telemetry test/
);

useFilePrefs([
  // Errors that earlier files and test-verify reruns recorded count toward
  // the per-session cap.
  ["browser.smartwindow.telemetry.clientErrorCap", 1000],
  ["browser.smartwindow.firstrun.modelChoice", "0"],
]);

describe("Smart Window client_error telemetry", () => {
  describe("on the Smart Window page", () => {
    const page = useSharedAIWindow();
    let browser;
    let aiWindow;
    let chatId;

    beforeEach(() => {
      browser = page.browser;
      aiWindow = browser.contentDocument.querySelector("ai-window");
      chatId = aiWindow.conversationId.toString();
    });

    it("records an uncaught error with its file and line", () => {
      Assert.ok(aiWindow.isConnected, "ai-window is connected");
      const view = browser.contentDocument.defaultView;
      // The file and line are read from the Error object, not from the
      // ErrorEvent. The event's own filename/lineno are only used when no error
      // object is attached, so we set them on the error here.
      const error = new view.TypeError("boom from chrome");
      error.fileName =
        "chrome://browser/content/aiwindow/components/ai-window.mjs";
      error.lineNumber = 42;

      view.dispatchEvent(
        new view.ErrorEvent("error", { error, message: "boom from chrome" })
      );

      const events = chatEvents(Glean.smartWindow.clientError, chatId);
      const event = events.findLast(e => e.extra.name === "TypeError");
      Assert.ok(event, "client_error event for our synthetic error recorded");
      const extra = event.extra;
      Assert.equal(extra.source, "uncaught", "source is uncaught");
      Assert.equal(extra.name, "TypeError", "name is TypeError");
      Assert.equal(
        extra.message,
        "runtime_error",
        "message is sanitized, the error type stays in name"
      );
      Assert.equal(
        extra.filename,
        "chrome://browser/content/aiwindow/components/ai-window.mjs",
        "filename preserved"
      );
      Assert.equal(Number(extra.lineno), 42, "lineno preserved");
      Assert.equal(extra.location, "home", "location populated from ai-window");
    });

    it("records an unhandled rejection", () => {
      const view = browser.contentDocument.defaultView;
      const reason = new view.Error("rejected reason");

      view.dispatchEvent(
        new view.PromiseRejectionEvent("unhandledrejection", {
          reason,
          promise: view.Promise.resolve(),
          cancelable: true,
        })
      );

      const events = chatEvents(Glean.smartWindow.clientError, chatId);
      const event = events.findLast(e => e.extra.name === "Error");
      Assert.ok(event, "client_error for rejected promise recorded");
      Assert.equal(event.extra.source, "uncaught", "source uncaught");
      Assert.equal(
        event.extra.message,
        "runtime_error",
        "message is sanitized"
      );
    });

    it("classifies an error thrown from inside Lit as lit-render", () => {
      const view = browser.contentDocument.defaultView;
      const litError = new view.TypeError("render exploded");
      litError.stack =
        "render@chrome://global/content/vendor/lit.all.mjs:801:9\n" +
        "performUpdate@chrome://global/content/vendor/lit.all.mjs:800:5";

      view.dispatchEvent(new view.ErrorEvent("error", { error: litError }));

      const events = chatEvents(Glean.smartWindow.clientError, chatId);
      const event = events.findLast(e => e.extra.source === "lit-render");
      Assert.ok(event, "client_error for lit error recorded");
      Assert.equal(
        event.extra.source,
        "lit-render",
        "stack frames inside lit.all.mjs classify as lit-render"
      );
      Assert.equal(
        event.extra.message,
        "lit_render_failed",
        "message is sanitized to the lit render key"
      );
    });

    it("records a failed update once when a later one works", async () => {
      const view = browser.contentWindow;
      const error = new view.Error("render failed for telemetry test");
      // Lit rejects with the error again when the element next updates.
      let rejections = 0;
      const isRejection = event => event.reason == error;
      const rejected = BrowserTestUtils.waitForEvent(
        view,
        "unhandledrejection",
        false,
        isRejection
      );
      const rejectedAgain = BrowserTestUtils.waitForEvent(
        view,
        "unhandledrejection",
        false,
        event => isRejection(event) && ++rejections == 2
      );
      aiWindow.render = () => {
        delete aiWindow.render;
        throw error;
      };
      onTestFinished(() => {
        delete aiWindow.render;
      });

      aiWindow.requestUpdate();
      await rejected;
      aiWindow.requestUpdate();
      await rejectedAgain;

      const components = chatEvents(Glean.smartWindow.clientError, chatId).map(
        event => event.extra.component
      );
      Assert.deepEqual(
        components,
        ["ai-window"],
        "Only the update that failed is recorded"
      );
    });
  });

  describe("on a chat content page without a Smart Window", () => {
    const tabs = useTabs();
    const sandbox = useSandbox();
    let browser;
    let recordedBefore;

    beforeEach(async () => {
      const tab = await tabs.open("about:aichatcontent");
      browser = tab.linkedBrowser;
      recordedBefore = countClientErrors();
    });

    it("relays an error the chat content dispatches", async () => {
      const recorded = promiseClientErrorRecorded(sandbox, "markdown");
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-content");
        const chatContent = content.document.querySelector("ai-chat-content");
        Assert.ok(chatContent, "ai-chat-content element exists");

        chatContent.dispatchEvent(
          new content.CustomEvent("AIChatContent:ClientError", {
            bubbles: true,
            composed: true,
            detail: {
              source: "markdown",
              name: "SyntaxError",
              message: "unexpected token",
              filename:
                "chrome://browser/content/aiwindow/modules/ChatMarkdownParser.mjs",
              lineno: 17,
            },
          })
        );
      });

      await recorded;
      const events = clientErrorsSince(recordedBefore);
      const event = events.findLast(e => e.extra.source === "markdown");
      Assert.ok(event, "markdown client_error relayed from content");
      Assert.equal(event.extra.name, "SyntaxError", "name forwarded");
      Assert.equal(
        event.extra.message,
        "markdown_render_failed",
        "message sanitized to markdown key"
      );
      Assert.equal(
        event.extra.filename,
        "chrome://browser/content/aiwindow/modules/ChatMarkdownParser.mjs",
        "filename forwarded"
      );
      Assert.equal(Number(event.extra.lineno), 17, "lineno forwarded");
    });

    it("relays the message key the chat content names", async () => {
      const recorded = promiseClientErrorRecorded(sandbox, "message-data");
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-content");
        const chatContent = content.document.querySelector("ai-chat-content");

        // The shape AIChatContentChild sends for a failure only it can name: the
        // key travels in its own field, alongside the raw message.
        chatContent.dispatchEvent(
          new content.CustomEvent("AIChatContent:ClientError", {
            bubbles: true,
            composed: true,
            detail: {
              source: "message-data",
              messageKey: "message_dispatch_failed",
              name: "TypeError",
              message: "chatContent.dispatchEvent is not a function",
              filename: "",
              lineno: 0,
            },
          })
        );
      });

      await recorded;
      const events = clientErrorsSince(recordedBefore);
      const event = events.findLast(e => e.extra.source === "message-data");
      Assert.ok(event, "message-data client_error relayed from content");
      Assert.equal(
        event.extra.message,
        "message_dispatch_failed",
        "relayed message key wins over the source key and the message text"
      );
    });

    it("records an uncaught error in the chat content window", async () => {
      const recorded = promiseClientErrorRecorded(sandbox, "uncaught");
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-content");
        const view = content.window;
        const err = new view.Error("uncaught from content");

        view.dispatchEvent(new view.ErrorEvent("error", { error: err }));
      });

      await recorded;
      const events = clientErrorsSince(recordedBefore);
      const event = events.findLast(e => e.extra.source === "uncaught");
      Assert.ok(event, "client_error for content window error recorded");
      Assert.equal(event.extra.source, "uncaught", "source uncaught");
      Assert.equal(
        event.extra.message,
        "runtime_error",
        "message is sanitized"
      );
    });

    it("records malformed message data without Smart Window context", async () => {
      const recorded = promiseClientErrorRecorded(sandbox, "message-data");
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-content");
        const chatContent = content.document.querySelector("ai-chat-content");

        chatContent.dispatchEvent(
          new content.CustomEvent("aiChatContentActor:message", {
            bubbles: true,
            detail: null,
          })
        );
      });

      await recorded;
      const events = clientErrorsSince(recordedBefore);
      const event = events.findLast(e => e.extra.source === "message-data");
      Assert.ok(event, "client_error for malformed message data recorded");
      Assert.equal(
        event.extra.message,
        "invalid_message_data",
        "message-data uses the stable invalid data key"
      );
      // This page is not in an ai-window, so there is no context to attach.
      // The correlation fields (location, chat_id, model) should come back
      // empty.
      Assert.equal(event.extra.location, "", "location defaults to empty");
      Assert.equal(event.extra.chat_id, "", "chat_id defaults to empty");
      Assert.equal(event.extra.model, "", "model defaults to empty");
    });

    it("records repeated malformed message data once", async () => {
      const recorded = promiseClientErrorRecorded(sandbox, "message-data");
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-content");
        const chatContent = content.document.querySelector("ai-chat-content");

        for (let i = 0; i < 3; i++) {
          chatContent.dispatchEvent(
            new content.CustomEvent("aiChatContentActor:message", {
              bubbles: true,
              detail: null,
            })
          );
        }
      });

      await recorded;
      const events = clientErrorsSince(recordedBefore);
      const messageDataEvents = events.filter(
        e => e.extra.source === "message-data"
      );
      Assert.equal(
        messageDataEvents.length,
        1,
        "repeated invalid message data is deduped to a single event"
      );
    });

    it("records a Lit render failure", async () => {
      const recorded = promiseClientErrorRecorded(sandbox, "lit-render");
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-content");
        const chatContent = content.document.querySelector("ai-chat-content");
        // Use the underlying object (past the Xray security wrapper) so that
        // setting a property triggers a Lit re-render and requestUpdate() can
        // be called.
        const chatContentJS = chatContent.wrappedJSObject || chatContent;

        chatContentJS.conversationState = {};
        chatContentJS.requestUpdate();
      });

      await recorded;
      const events = clientErrorsSince(recordedBefore);
      const event = events.findLast(e => e.extra.source === "lit-render");
      Assert.ok(event, "client_error for Lit render failure recorded");
      Assert.equal(
        event.extra.message,
        "lit_render_failed",
        "Lit render failure uses the stable message key"
      );
      Assert.equal(
        event.extra.component,
        "ai-chat-content",
        "It names the component that failed to update"
      );
    });

    it("records a markdown failure once and not as lit-render", async () => {
      const recorded = promiseClientErrorRecorded(sandbox, "markdown");
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("ai-chat-message");
        // Patch setHTML on the page's own (content-realm) Element prototype,
        // which is the copy ai-chat-message actually calls when rendering
        // markdown. Going through the Xray wrapper would patch the wrong copy.
        const elementProto = content.wrappedJSObject.Element.prototype;
        const originalSetHTML = elementProto.setHTML;
        elementProto.setHTML = function () {
          throw new content.TypeError("setHTML failed for telemetry test");
        };

        try {
          // Let the failing render run without handling its rejected
          // updateComplete, so the rethrow reaches the window listener exactly
          // as it would in production.
          const rethrown = ContentTaskUtils.waitForEvent(
            content,
            "unhandledrejection"
          );
          const el = content.document.createElement("ai-chat-message");
          content.document.body.append(el);
          const elJS = el.wrappedJSObject || el;

          elJS.role = "assistant";
          el.setAttribute("role", "assistant");
          elJS.message = "**markdown**";
          el.setAttribute("message", "**markdown**");

          await rethrown;
          el.remove();
        } finally {
          elementProto.setHTML = originalSetHTML;
        }
      });

      await recorded;
      const events = clientErrorsSince(recordedBefore);
      const markdownEvents = events.filter(e => e.extra.source === "markdown");
      Assert.equal(
        markdownEvents.length,
        1,
        "markdown failure records exactly one event"
      );
      Assert.equal(
        markdownEvents[0].extra.message,
        "markdown_render_failed",
        "markdown failure uses the stable message key"
      );
      Assert.equal(
        markdownEvents[0].extra.component,
        "ai-chat-message",
        "markdown failure names the message's component"
      );
      Assert.ok(
        !events.some(e => e.extra.source === "lit-render"),
        "rethrown markdown error is not re-reported as lit-render"
      );
    });
  });
});

/**
 * @returns {number} How many client_error events FOG holds.
 */
function countClientErrors() {
  return Glean.smartWindow.clientError.testGetValue()?.length ?? 0;
}

/**
 * A chat content page outside a Smart Window gives its events no chat_id, so
 * tell a test's events apart by when they were recorded.
 *
 * @param {number} recordedBefore - countClientErrors() before the test's
 *   action.
 * @returns {object[]} The client_error events recorded since.
 */
function clientErrorsSince(recordedBefore) {
  return (Glean.smartWindow.clientError.testGetValue() ?? []).slice(
    recordedBefore
  );
}

/**
 * Waits for the parent to record the error reported by chat content.
 *
 * @param {object} sandbox - The active test's Sinon sandbox.
 * @param {string} source - The error source expected from the actor.
 * @returns {Promise<void>}
 */
function promiseClientErrorRecorded(sandbox, source) {
  const { promise, resolve } = Promise.withResolvers();
  const record = SmartWindowTelemetry.recordClientErrorDetail;
  sandbox
    .stub(SmartWindowTelemetry, "recordClientErrorDetail")
    .callsFake(function (detail, context) {
      record.call(this, detail, context);
      if (detail.source === source && !context?.chat_id) {
        resolve();
      }
    });
  return promise;
}
