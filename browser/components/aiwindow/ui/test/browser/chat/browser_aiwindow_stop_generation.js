/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes. This is expected and doesn't affect test behavior.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

describe("stopping generation from the Smartbar", () => {
  const page = useSharedAIWindow({ engine: true });
  let browser;

  beforeEach(() => {
    browser = page.browser;
  });

  afterEach(async () => {
    browser = null;
  });

  it("shows the stop button during generation", async () => {
    await typeInSmartbar(browser, "test message");
    const started = BrowserTestUtils.waitForEvent(
      page.aiWindow,
      AIWINDOW_EVENT.TURN_STARTED
    );

    await submitSmartbar(browser);

    const { detail } = await started;
    await page.aiWindow.updateComplete;
    Assert.equal(
      detail.conversationId,
      page.aiWindow.conversationId,
      "The started turn belongs to the chat being shown"
    );
    Assert.equal(
      page.smartbar.querySelector("input-cta").getAttribute("action"),
      "stop",
      "Stop button should be visible during generation"
    );
  });

  it("shows the current action once generation completes after typing during it", async () => {
    await typeInSmartbar(browser, "first message");
    await submitSmartbar(browser);
    await waitForStopButton(browser);
    await typeInSmartbar(browser, "second message");

    const finished = promiseChatTurnFinished(page.aiWindow);
    await page.engine.respondTo({
      purpose: "chat",
      response: ["Hello", " from", " mock."],
    });
    const { detail } = await finished;
    await page.aiWindow.updateComplete;

    Assert.equal(detail.outcome, "completed", "The model finished the turn");
    Assert.equal(
      page.smartbar.querySelector("input-cta").getAttribute("action"),
      "chat",
      "Smartbar CTA should show current action after generation completes"
    );
  });

  describe("when stop is clicked", () => {
    beforeEach(async () => {
      await typeInSmartbar(browser, "test message");
      await submitSmartbar(browser);
      await waitForStopButton(browser);

      const finished = promiseChatTurnFinished(page.aiWindow);
      await submitSmartbar(browser, { useButton: true });

      const { detail } = await finished;
      Assert.equal(detail.outcome, "stopped", "Clicking Stop ends the turn");
    });

    it("replaces the stop button", async () => {
      const inputCta = page.smartbar.querySelector("input-cta");
      await waitForAttribute(
        inputCta,
        "action",
        () => inputCta.getAttribute("action") != "stop",
        "Stop button should disappear after clicking stop"
      );

      Assert.notEqual(
        inputCta.getAttribute("action"),
        "stop",
        "Stop button should disappear after clicking stop"
      );
    });

    it("dismisses the loading spinner", async () => {
      const aichatBrowser = await getAichatBrowser(browser);
      const loaderGone = await SpecialPowers.spawn(
        aichatBrowser,
        [],
        async () => {
          const find = () => content.document.querySelector("ai-chat-content");
          await ContentTaskUtils.waitForMutationCondition(
            content.document,
            { childList: true, subtree: true },
            find
          );
          const chatContent = find();
          await chatContent.updateComplete;
          await ContentTaskUtils.waitForMutationCondition(
            chatContent.shadowRoot,
            { childList: true, subtree: true },
            () => !chatContent.shadowRoot.querySelector("chat-assistant-loader")
          );
          return !chatContent.shadowRoot?.querySelector(
            "chat-assistant-loader"
          );
        }
      );

      Assert.ok(loaderGone, "Loading spinner should be dismissed after stop");
    });
  });
});

/**
 * Waits for the input-cta to show the stop button.
 *
 * @param {MozBrowser} browser
 */
async function waitForStopButton(browser) {
  const inputCta =
    AIWindowUI.findAiWindow(browser).smartbar.querySelector("input-cta");
  await waitForAttribute(
    inputCta,
    "action",
    () => inputCta.getAttribute("action") == "stop",
    "Wait for stop button to appear"
  );
}
