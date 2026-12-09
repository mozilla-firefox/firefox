/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);

// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes. This is expected and doesn't affect test behavior.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("stopping generation from the Smartbar", () => {
  let mockEngineManager;
  let browser;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  afterEach(async () => {
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    browser = null;
  });

  it("shows the stop button during generation", async () => {
    await typeInSmartbar(browser, "test message");

    await submitSmartbar(browser);

    await waitForStopButton(browser);
    Assert.equal(
      await getCtaAction(browser),
      "stop",
      "Stop button should be visible during generation"
    );
  });

  it("shows the current action once generation completes after typing during it", async () => {
    await typeInSmartbar(browser, "first message");
    await submitSmartbar(browser);
    await waitForStopButton(browser);
    await typeInSmartbar(browser, "second message");

    await mockEngineManager.respondTo({
      purpose: "chat",
      response: ["Hello", " from", " mock."],
    });

    const action = await SpecialPowers.spawn(browser, [], async () => {
      const inputCta = content.document
        .querySelector("ai-window")
        .smartbar.querySelector("input-cta");
      await ContentTaskUtils.waitForMutationCondition(
        inputCta,
        { attributes: true, attributeFilter: ["action"] },
        () => inputCta.getAttribute("action") !== "stop"
      );
      return inputCta.getAttribute("action");
    });
    Assert.equal(
      action,
      "chat",
      "Smartbar CTA should show current action after generation completes"
    );
  });

  describe("when stop is clicked", () => {
    beforeEach(async () => {
      await typeInSmartbar(browser, "test message");
      await submitSmartbar(browser);
      await waitForStopButton(browser);

      await submitSmartbar(browser, { useButton: true });
    });

    it("replaces the stop button", async () => {
      const stopButtonGone = await SpecialPowers.spawn(
        browser,
        [],
        async () => {
          const inputCta = content.document
            .querySelector("ai-window")
            .smartbar.querySelector("input-cta");
          await ContentTaskUtils.waitForCondition(
            () => inputCta.getAttribute("action") != "stop",
            "Stop button should disappear after clicking stop"
          );
          return inputCta.getAttribute("action") != "stop";
        }
      );

      Assert.ok(
        stopButtonGone,
        "Stop button should disappear after clicking stop"
      );
    });

    it("dismisses the loading spinner", async () => {
      const aichatBrowser = await getAichatBrowser(browser);
      const loaderGone = await SpecialPowers.spawn(
        aichatBrowser,
        [],
        async () => {
          const chatContent = await ContentTaskUtils.waitForCondition(
            () => content.document.querySelector("ai-chat-content"),
            "Wait for ai-chat-content"
          );
          await ContentTaskUtils.waitForCondition(
            () =>
              !chatContent.shadowRoot?.querySelector("chat-assistant-loader"),
            "Loading spinner should be dismissed after stop"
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
  await SpecialPowers.spawn(browser, [], async () => {
    const inputCta = content.document
      .querySelector("ai-window")
      .smartbar.querySelector("input-cta");
    await ContentTaskUtils.waitForCondition(
      () => inputCta.getAttribute("action") == "stop",
      "Wait for stop button to appear"
    );
  });
}

/**
 * @param {MozBrowser} browser
 * @returns {Promise<?string>} The action the Smartbar's input-cta shows.
 */
function getCtaAction(browser) {
  return SpecialPowers.spawn(browser, [], () =>
    content.document
      .querySelector("ai-window")
      .smartbar.querySelector("input-cta")
      .getAttribute("action")
  );
}
