/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smartbar CTA dropdown", () => {
  let browser, aiWindow;

  const page = useSharedAIWindow({ engine: true });

  beforeEach(async () => {
    browser = page.browser;
    aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  });

  /**
   * The chevron is the press that matters: moz-button stops propagation
   * there, so panel-list's own dismiss listener never sees it, and the popover
   * API evicts the header's panel from the top layer without panel-list
   * clearing `open` - leaving it painted at a position that no longer resolves.
   */
  it("closes a panel left open in the chat header", async () => {
    // The chat header is only shown once a chat is under way.
    await startChat(browser, aiWindow, page.engine);
    await typeInSmartbar(browser, "tell me a joke");
    const { panel: ctaPanel, chevron } = await getSmartbarCta(aiWindow);
    const menuRoot = await getChatHeaderMenuRoot(aiWindow);
    const headerPanel = menuRoot.querySelector("#fullpage-more-menu");
    const moreButton = menuRoot.querySelector(
      "[data-l10n-id='aiwindow-fullpage-more']"
    );
    await waitForRenderedWidth(moreButton);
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
  await waitForAttribute(
    aiWindow,
    "class",
    () => aiWindow.classList.contains("chat-active"),
    "chat-active should be applied after the first reply"
  );
  await waitForSmartbarIdle(browser);
  Assert.equal(aiWindow.smartbar.value, "", "The Smartbar clears after submit");
}

/**
 * Waits for the chat header's history menu to render.
 *
 * @param {Element} aiWindow - The ai-window element.
 * @returns {Promise<ShadowRoot>} The history menu's shadow root.
 */
async function getChatHeaderMenuRoot(aiWindow) {
  const menu = aiWindow.shadowRoot.querySelector("smartwindow-more-menu");
  await menu.updateComplete;
  return menu.shadowRoot;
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
  await waitForAttribute(
    inputCta,
    "action",
    () => inputCta.action && inputCta.action !== "stop",
    "The CTA has a split action"
  );
  await inputCta.updateComplete;
  const mozButton = inputCta.shadowRoot.querySelector("moz-button");
  await mozButton.updateComplete;
  const chevron = mozButton.shadowRoot.querySelector("#chevron-button");
  await waitForRenderedWidth(chevron);
  return { panel: inputCta.shadowRoot.querySelector("panel-list"), chevron };
}
