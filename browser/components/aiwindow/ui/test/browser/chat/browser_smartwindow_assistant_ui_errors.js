/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_PAGE =
  getRootDirectory(gTestPath) + "test_chat_assistant_error.html";

describe("chat assistant error", () => {
  const tabs = useTabs();

  /**
   * Tests if the error component is cleared when a new user message is sent
   * (which is what happens when the retry button is clicked in the real flow)
   */
  describe("in the chat content", () => {
    let browser;
    let actor;

    beforeEach(async () => {
      const tab = await tabs.open("about:aichatcontent");
      browser = tab.linkedBrowser;
      actor =
        browser.browsingContext.currentWindowGlobal.getActor("AIChatContent");
    });

    it("is cleared when a new user message is sent", async () => {
      await actor.dispatchMessageToChatContent({
        role: "",
        content: { isError: true, status: null },
      });
      await SpecialPowers.spawn(browser, [], async () => {
        const contentEl = content.document.querySelector("ai-chat-content");
        await contentEl.updateComplete;

        let errorEl;
        await ContentTaskUtils.waitForMutationCondition(
          contentEl.shadowRoot,
          { childList: true, subtree: true },
          () => {
            errorEl = contentEl.shadowRoot.querySelector(
              "chat-assistant-error"
            );
            return errorEl;
          }
        );
        Assert.ok(errorEl, "chat-assistant-error component exists");
      });

      // Send a new user message (simulating what happens after retry)
      await actor.dispatchMessageToChatContent({
        role: "user",
        convId: "test-conv-123",
        ordinal: 0,
        content: { body: "hey assistant" },
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const contentEl = content.document.querySelector("ai-chat-content");
        await contentEl.updateComplete;

        const errorEl = contentEl.shadowRoot.querySelector(
          "chat-assistant-error"
        );
        Assert.ok(!errorEl, "error is cleared when new user message is sent");
      });
    });
  });

  /**
   * Tests if the error component returns the correct string/button based on the error subcode
   */
  describe("showing an error status", () => {
    let browser;

    beforeEach(async () => {
      const tab = await tabs.open(TEST_PAGE);
      browser = tab.linkedBrowser;
    });

    it("shows the budget header and body for error 1", async () => {
      const shown = await showError(browser, { error: 1 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-budget-header",
            args: null,
          },
          body: { id: "smartwindow-assistant-error-budget-body", args: null },
          button: null,
        },
        "Budget header and body, without l10n-args or an action button"
      );
    });

    for (const error of [2, 5]) {
      it(`counts down before retrying for error ${error}`, async () => {
        const shown = await showError(browser, { error });

        Assert.deepEqual(
          shown,
          {
            header: {
              id: "smartwindow-assistant-error-rate-limit-header",
              args: null,
            },
            body: {
              id: "smartwindow-assistant-error-rate-limit-body",
              args: null,
            },
            countdown: {
              id: "smartwindow-assistant-error-rate-limit-countdown",
              args: JSON.stringify({ seconds: 60 }),
            },
            button: null,
          },
          "Rate limit header, and the countdown on its own line, without a sign in button"
        );
      });
    }

    it("asks to wait without a countdown for error 6", async () => {
      const shown = await showError(browser, { error: 6 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-many-requests-header",
            args: null,
          },
          body: null,
          button: null,
        },
        "Many requests header, without a countdown or a button"
      );
    });

    it("retries once the rate limit countdown ends", async () => {
      const retried = await SpecialPowers.spawn(browser, [], async () => {
        const errorComponent = content.document.querySelector(
          "chat-assistant-error"
        );
        errorComponent.constructor.RATE_LIMIT_RETRY_SECONDS = 1;
        const fired = ContentTaskUtils.waitForEvent(
          errorComponent,
          "aiChatError:retry-message"
        );
        errorComponent.error = Cu.cloneInto({ error: 2 }, content);
        await fired;
        errorComponent.constructor.RATE_LIMIT_RETRY_SECONDS = 60;
        return true;
      });
      Assert.ok(retried, "aiChatError:retry-message fired after the countdown");
    });

    it("offers a guest to sign in to an account at the daily limit", async () => {
      const resetTime = Date.UTC(2026, 11, 22, 5, 20);
      const shown = await showError(browser, {
        error: 1,
        isGuest: true,
        resetTime,
      });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-guest-budget-header",
            args: null,
          },
          body: {
            id: "smartwindow-assistant-error-guest-budget-body",
            args: JSON.stringify({ resetTime }),
          },
          button: { id: "smartwindow-signin-btn" },
        },
        "Guest budget header, reset time and a sign in button"
      );
      Assert.deepEqual(
        await clickErrorButton(browser, "aiChatError:sign-in"),
        { mozillaAccount: true },
        "The sign in button asks for a Mozilla account"
      );
    });

    it("offers to sign in when access without an account is turned off", async () => {
      const shown = await showError(browser, { error: 15, httpStatus: 401 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-guests-disabled-header",
            args: null,
          },
          body: {
            id: "smartwindow-assistant-error-guests-disabled-body",
            args: null,
          },
          button: { id: "smartwindow-signin-btn" },
        },
        "Kill switch header, body and a sign in button"
      );
      Assert.deepEqual(
        await clickErrorButton(browser, "aiChatError:sign-in"),
        { mozillaAccount: true },
        "The sign in button asks for a Mozilla account"
      );
    });

    it("offers a guest to sign in when guests use up their shared budget", async () => {
      const shown = await showError(browser, { error: 11, isGuest: true });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-guest-pool-header",
            args: null,
          },
          body: {
            id: "smartwindow-assistant-error-guest-pool-body",
            args: null,
          },
          button: { id: "smartwindow-signin-btn" },
        },
        "Guest pool header, body and a sign in button"
      );
      Assert.deepEqual(
        await clickErrorButton(browser, "aiChatError:sign-in"),
        { mozillaAccount: true },
        "The sign in button asks for a Mozilla account"
      );
    });

    it("offers a generic retry for error 11 when signed in", async () => {
      const shown = await showError(browser, { error: 11 });

      Assert.equal(
        shown.header.id,
        "smartwindow-assistant-error-generic-header",
        "The guest pool error is only for guests"
      );
    });

    it("offers a new chat for error 3", async () => {
      const shown = await showError(browser, { error: 3 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-max-length-header",
            args: null,
          },
          body: null,
          button: { id: "smartwindow-clear-btn" },
        },
        "Max-length header and a clear button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:new-chat"),
        "aiChatError:new-chat event fired when button clicked"
      );
    });

    it("shows the capacity header for error 4", async () => {
      const shown = await showError(browser, { error: 4 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-capacity-header",
            args: null,
          },
          body: null,
          button: null,
        },
        "Capacity header only"
      );
    });

    it("offers to sign in when the account token is unavailable", async () => {
      const shown = await showError(browser, {
        clientReason: "fxaTokenUnavailable",
      });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-account-header",
            args: null,
          },
          body: null,
          button: { id: "smartwindow-signin-btn" },
        },
        "Account header and a sign in button"
      );
      Assert.deepEqual(
        await clickErrorButton(browser, "aiChatError:sign-in"),
        { mozillaAccount: false },
        "The sign in button runs the usual sign-in"
      );
    });

    it("offers a retry with the status for HTTP 401", async () => {
      const shown = await showError(browser, { httpStatus: 401 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-http-header",
            args: JSON.stringify({ status: 401 }),
          },
          body: null,
          button: { id: "smartwindow-retry-btn" },
        },
        "HTTP header with the status and a retry button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:retry-message"),
        "aiChatError:retry-message event fired when button clicked"
      );
    });

    it("shows the request-blocked header for error 7", async () => {
      const shown = await showError(browser, { error: 7 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-request-blocked-header",
            args: null,
          },
          body: null,
          button: null,
        },
        "Request-blocked header only"
      );
    });

    it("offers a generic retry for a string error code", async () => {
      const shown = await showError(browser, { error: "server_error" });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-generic-header",
            args: null,
          },
          body: null,
          button: { id: "smartwindow-retry-btn" },
        },
        "Generic header and a retry button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:retry-message"),
        "aiChatError:retry-message event fired when button clicked"
      );
    });

    it("offers a generic retry for an empty error", async () => {
      const shown = await showError(browser, {});

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-generic-header",
            args: null,
          },
          body: null,
          button: { id: "smartwindow-retry-btn" },
        },
        "Generic header and a retry button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:retry-message"),
        "aiChatError:retry-message event fired when button clicked"
      );
    });

    it("offers a generic retry for error 0", async () => {
      const shown = await showError(browser, { error: 0 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-generic-header",
            args: null,
          },
          body: null,
          button: { id: "smartwindow-retry-btn" },
        },
        "Generic header and a retry button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:retry-message"),
        "aiChatError:retry-message event fired when button clicked"
      );
    });

    it("offers a generic retry for an unknown error number", async () => {
      const shown = await showError(browser, { error: 9 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-generic-header",
            args: null,
          },
          body: null,
          button: { id: "smartwindow-retry-btn" },
        },
        "Generic header and a retry button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:retry-message"),
        "aiChatError:retry-message event fired when button clicked"
      );
    });

    it("offers a retry with the status for an unknown error number with HTTP 500", async () => {
      const shown = await showError(browser, { error: 9, httpStatus: 500 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-http-header",
            args: JSON.stringify({ status: 500 }),
          },
          body: null,
          button: { id: "smartwindow-retry-btn" },
        },
        "HTTP header with the status and a retry button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:retry-message"),
        "aiChatError:retry-message event fired when button clicked"
      );
    });

    it("offers a retry with the status for HTTP 502", async () => {
      const shown = await showError(browser, { httpStatus: 502 });

      Assert.deepEqual(
        shown,
        {
          header: {
            id: "smartwindow-assistant-error-http-header",
            args: JSON.stringify({ status: 502 }),
          },
          body: null,
          button: { id: "smartwindow-retry-btn" },
        },
        "HTTP header with the status and a retry button"
      );
      Assert.ok(
        await clickErrorButton(browser, "aiChatError:retry-message"),
        "aiChatError:retry-message event fired when button clicked"
      );
    });
  });
});

/**
 * Shows an error in the test page's chat-assistant-error.
 *
 * @param {MozBrowser} browser - The test page's browser
 * @param {object} error - The component's error
 * @returns {Promise<object>} The Fluent ID (and the header's l10n-args) of the
 *   header, body and action button, each null when not rendered
 */
function showError(browser, error) {
  return SpecialPowers.spawn(browser, [error], async errorObj => {
    const errorComponent = content.document.querySelector(
      "chat-assistant-error"
    );
    Assert.ok(errorComponent, "Error component exists");
    const shadow = errorComponent.shadowRoot;
    Assert.ok(shadow, "Shadow root exists");

    errorComponent.error = Cu.cloneInto(errorObj, content);
    await errorComponent.updateComplete;

    const header = shadow.querySelector(".chat-assistant-error__header");
    const body = shadow.querySelector(".chat-assistant-error__body");
    const countdown = shadow.querySelector(".chat-assistant-error__countdown");
    const button = shadow.querySelector(".chat-assistant-error__button");
    return {
      header: header && {
        id: header.getAttribute("data-l10n-id"),
        args: header.getAttribute("data-l10n-args"),
      },
      body: body && {
        id: body.getAttribute("data-l10n-id"),
        args: body.getAttribute("data-l10n-args"),
      },
      ...(countdown && {
        countdown: {
          id: countdown.getAttribute("data-l10n-id"),
          args: countdown.getAttribute("data-l10n-args"),
        },
      }),
      button: button && { id: button.getAttribute("data-l10n-id") },
    };
  });
}

/**
 * Clicks the error's action button.
 *
 * @param {MozBrowser} browser - The test page's browser
 * @param {string} eventName - The event the click should fire
 * @returns {Promise<object>} Resolves with the event's detail, or an empty
 *   object, once the event fires
 */
function clickErrorButton(browser, eventName) {
  return SpecialPowers.spawn(browser, [eventName], async name => {
    const errorComponent = content.document.querySelector(
      "chat-assistant-error"
    );
    const fired = ContentTaskUtils.waitForEvent(errorComponent, name);
    errorComponent.shadowRoot
      .querySelector(".chat-assistant-error__button")
      .click();
    const event = await fired;
    return { ...event.detail };
  });
}
