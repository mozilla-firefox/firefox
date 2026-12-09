/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar CTA dropdown", () => {
  let mockEngineManager;
  let restoreSignIn;
  let aiWindow;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    restoreSignIn = skipSignIn();
    await openOnlyAIWindowTab(win);
    aiWindow = await AIWindowUI.waitForAiWindow(win.gBrowser.selectedBrowser);
  });

  afterEach(async () => {
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    restoreSignIn?.();
    restoreSignIn = null;
  });

  /**
   * The chevron is the press that matters: moz-button stops propagation
   * there, so panel-list's own dismiss listener never sees it, and the popover
   * API evicts the header's panel from the top layer without panel-list
   * clearing `open` - leaving it painted at a position that no longer resolves.
   */
  it("closes a panel left open in the chat header", async () => {
    const browser = win.gBrowser.selectedBrowser;
    // The chat header is only shown once a chat is under way.
    await startChat(browser, aiWindow, mockEngineManager);
    await typeInSmartbar(browser, "tell me a joke");
    const { panel: ctaPanel, chevron } = await getSmartbarCta(aiWindow);
    const menuRoot = await getChatHeaderMenuRoot(aiWindow);
    const headerPanel = menuRoot.querySelector("#fullpage-more-menu");
    const moreButton = menuRoot.querySelector(
      "[data-l10n-id='aiwindow-fullpage-more']"
    );
    await waitForVisible(moreButton, "The chat header's more button");
    const headerShown = BrowserTestUtils.waitForEvent(headerPanel, "shown");
    EventUtils.synthesizeMouseAtCenter(moreButton, {}, browser.contentWindow);
    await headerShown;
    Assert.ok(headerPanel.open, "The chat header panel should be open");
    const ctaShown = BrowserTestUtils.waitForEvent(ctaPanel, "shown");

    EventUtils.synthesizeMouseAtCenter(chevron, {}, browser.contentWindow);
    await ctaShown;

    Assert.ok(
      !headerPanel.open,
      "The chat header panel should close when the CTA dropdown opens"
    );
    Assert.ok(ctaPanel.open, "The CTA dropdown should be open");
  });
});

/**
 * Submits a prompt, answers it, and waits for the page to switch to the chat
 * layout with the Smartbar cleared.
 *
 * @param {MozBrowser} browser - The browser showing the Smart Window page.
 * @param {Element} aiWindow - The page's ai-window element.
 * @param {MockEngineManager} mockEngineManager
 */
async function startChat(browser, aiWindow, mockEngineManager) {
  await typeInSmartbar(browser, "start a chat");
  await submitSmartbar(browser);
  await mockEngineManager.respondTo({
    purpose: "chat",
    response: "Hello from mock.",
  });
  await TestUtils.waitForCondition(
    () => aiWindow.classList.contains("chat-active"),
    "chat-active should be applied after the first reply"
  );
  await TestUtils.waitForCondition(
    () => aiWindow.smartbar?.value === "",
    "Wait for the Smartbar to clear after submit"
  );
}

/**
 * Waits for the chat header's history menu to render.
 *
 * @param {Element} aiWindow - The ai-window element.
 * @returns {Promise<ShadowRoot>} The history menu's shadow root.
 */
async function getChatHeaderMenuRoot(aiWindow) {
  await TestUtils.waitForCondition(
    () =>
      aiWindow.shadowRoot?.querySelector("smartwindow-history-menu")
        ?.shadowRoot,
    "Wait for the chat header menu to render"
  );
  return aiWindow.shadowRoot.querySelector("smartwindow-history-menu")
    .shadowRoot;
}

/**
 * Waits for the Smartbar's CTA split button to show its chevron.
 *
 * @param {Element} aiWindow - The ai-window element.
 * @returns {Promise<{panel: Element, chevron: Element}>} The CTA dropdown and
 *   the split button's chevron that opens it.
 */
async function getSmartbarCta(aiWindow) {
  const inputCta = aiWindow.smartbar.querySelector("input-cta");
  const mozButton = await TestUtils.waitForCondition(
    () => inputCta.shadowRoot?.querySelector("moz-button"),
    "Wait for the CTA button"
  );
  const chevron = await TestUtils.waitForCondition(
    () => mozButton.shadowRoot?.querySelector("#chevron-button"),
    "Wait for the CTA split button chevron"
  );
  await waitForVisible(chevron, "The CTA split button chevron");
  return { panel: inputCta.shadowRoot.querySelector("panel-list"), chevron };
}

/**
 * Waits for an element to lay out with a non-zero box, so a synthesized click
 * on it can't miss.
 *
 * @param {Element} element
 * @param {string} name - What the element is, for the failure message.
 */
async function waitForVisible(element, name) {
  await TestUtils.waitForCondition(() => {
    const { width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0;
  }, `${name} should be visible`);
}
