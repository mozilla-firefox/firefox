/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_PAGE = "test_assistant_message_footer_page.html";

describe("assistant-message-footer", () => {
  let browser;

  beforeEach(async () => {
    const tab = await openComponentTestPage(
      TEST_PAGE,
      "assistant-message-footer"
    );
    browser = tab.linkedBrowser;
    await SpecialPowers.spawn(browser, [], async () => {
      const footer = content.document.getElementById("footer");
      footer.messageId = "msg-1";
      await footer.updateComplete;
    });
  });

  it("renders copy, retry and applied memories buttons", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const footer = content.document.getElementById("footer");

      const shadow = footer.shadowRoot;
      Assert.ok(shadow, "Footer has a shadow root");
      Assert.ok(
        shadow.querySelector("moz-button.copy-button"),
        "Found copy button"
      );
      Assert.ok(
        shadow.querySelector("moz-button.retry-button"),
        "Found retry button"
      );
      Assert.ok(
        shadow.querySelector("applied-memories-button"),
        "Found applied memories button"
      );
    });
  });

  it("passes the message and its applied memories to the applied memories button", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const footer = content.document.getElementById("footer");

      footer.appliedMemories = [{ memory_summary: "User is vegan" }];
      await footer.updateComplete;

      const appliedButton = footer.shadowRoot.querySelector(
        "applied-memories-button"
      );
      Assert.equal(
        appliedButton.messageId,
        "msg-1",
        "Footer passes messageId to applied memories button"
      );
      Assert.equal(
        appliedButton.appliedMemories.length,
        1,
        "Footer passes appliedMemories to applied memories button"
      );
    });
  });

  it("sends copy-message with the message id when copy is clicked", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const footer = content.document.getElementById("footer");
      const copied = ContentTaskUtils.waitForEvent(footer, "copy-message");

      footer.shadowRoot.querySelector("moz-button.copy-button").click();

      const { detail } = await copied;
      Assert.equal(
        detail.messageId,
        "msg-1",
        "copy-message includes messageId"
      );
    });
  });

  it("sends retry-message with the message id when retry is clicked", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const footer = content.document.getElementById("footer");
      const retried = ContentTaskUtils.waitForEvent(footer, "retry-message");

      footer.shadowRoot.querySelector("moz-button.retry-button").click();

      const { detail } = await retried;
      Assert.equal(
        detail.messageId,
        "msg-1",
        "retry-message includes messageId"
      );
    });
  });

  it("sends thumbs-up with the message id when thumbs up is clicked", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const footer = content.document.getElementById("footer");
      const thumbsUp = footer.shadowRoot.querySelector(
        "moz-button.thumbs-up-button"
      );
      Assert.ok(thumbsUp, "thumbs-up button is visible");
      const upEvent = ContentTaskUtils.waitForEvent(footer, "thumbs-up");

      thumbsUp.click();

      const { detail } = await upEvent;
      Assert.equal(detail.messageId, "msg-1", "thumbs-up includes messageId");
    });
  });

  it("sends thumbs-down with the message id when thumbs down is clicked", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const footer = content.document.getElementById("footer");
      const thumbsDown = footer.shadowRoot.querySelector(
        "moz-button.thumbs-down-button"
      );
      Assert.ok(thumbsDown, "thumbs-down button is visible");
      const downEvent = ContentTaskUtils.waitForEvent(footer, "thumbs-down");

      thumbsDown.click();

      const { detail } = await downEvent;
      Assert.equal(detail.messageId, "msg-1", "thumbs-down includes messageId");
    });
  });

  describe("with hideRetry set", () => {
    beforeEach(async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const footer = content.document.getElementById("footer");
        footer.hideRetry = true;
        await footer.updateComplete;
      });
    });

    it("doesn't render the retry button", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const footer = content.document.getElementById("footer");
        Assert.ok(
          !footer.shadowRoot.querySelector("moz-button.retry-button"),
          "Retry button is not rendered when hideRetry is true"
        );
      });
    });

    it("renders the retry button again once hideRetry is cleared", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const footer = content.document.getElementById("footer");

        footer.hideRetry = false;
        await footer.updateComplete;

        Assert.ok(
          footer.shadowRoot.querySelector("moz-button.retry-button"),
          "Retry button is rendered again once hideRetry is false"
        );
      });
    });
  });
});

describe("assistant-message-footer in a Smart Window chat", () => {
  const mock = useMockEngine();
  let win;
  let browser;

  beforeEach(async () => {
    // Opened after the component test pages above, so it keeps the focus
    // typing in the Smartbar needs.
    win ??= await openSharedAIWindow();
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  it("shows up once the reply's last chunk arrives", async () => {
    const aichatBrowser = await getAichatBrowser(browser);
    await typeInSmartbar(browser, "hello");
    const rendered = promiseAssistantMessageRendered(browser);
    await submitSmartbar(browser);
    const { respond } = await mock.engine.captureRequest({ purpose: "chat" });
    await SpecialPowers.spawn(aichatBrowser, [], () => {
      const root = content.document.querySelector("ai-chat-content").shadowRoot;
      Assert.equal(
        root.querySelector("assistant-message-footer"),
        null,
        "The pending reply has no footer"
      );
    });

    respond("Hello from mock.");
    const {
      detail: { messageId },
    } = await rendered;

    await SpecialPowers.spawn(aichatBrowser, [messageId], id => {
      const root = content.document.querySelector("ai-chat-content").shadowRoot;
      Assert.ok(
        [...root.querySelectorAll("assistant-message-footer")].some(
          footer => (footer.wrappedJSObject ?? footer).messageId === id
        ),
        "The rendered reply has its footer"
      );
    });
  });
});
