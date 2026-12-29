/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

/**
 * Turns on urlbar engagement telemetry and answers the intent model by
 * keyword, see stubKeywordIntentEngine.
 *
 * @returns {Promise<string>} The model the smartbar reports in its telemetry.
 */
async function setupSmartbarTelemetry() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.searchEngagementTelemetry.enabled", true],
      ["browser.smartwindow.firstrun.modelChoice", "1"],
    ],
  });
  stubKeywordIntentEngine();

  return modelFor("1");
}

/**
 * Answers the intent model by keyword for the rest of the file: URL-shaped
 * input navigates, "search", "find" and "look up" search, and anything else
 * chats.
 */
function stubKeywordIntentEngine() {
  gIntentEngineStub.resolves({
    run({ args: [[query]] }) {
      const prompt = query.toLowerCase();
      if (
        ["https://", "www.", ".com"].some(keyword => prompt.includes(keyword))
      ) {
        return [
          { label: "navigate", score: 0.95 },
          { label: "chat", score: 0.05 },
        ];
      }
      if (
        ["search", "find", "look up"].some(keyword => prompt.includes(keyword))
      ) {
        return [
          { label: "search", score: 0.95 },
          { label: "chat", score: 0.05 },
        ];
      }
      return [
        { label: "chat", score: 0.95 },
        { label: "search", score: 0.05 },
      ];
    },
  });
}

async function resetTelemetry() {
  await Services.fog.testFlushAllChildren();
  Services.fog.testResetFOG();
}

/**
 * Opens a page in a background tab, so the smartbar has a tab to offer.
 *
 * @param {ChromeWindow} win
 * @param {string} url
 */
async function addBackgroundTab(win, url) {
  const tab = BrowserTestUtils.addTab(win.gBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, { wantLoad: url });
}

/**
 * Waits for the smartbar's panel list to offer an item.
 *
 * @param {MozBrowser} browser
 * @param {object} [options]
 * @param {boolean} [options.click] whether to then click the first item
 */
async function waitForPanelItem(browser, { click = false } = {}) {
  await SpecialPowers.spawn(browser, [click], async shouldClick => {
    const panel = content.document
      .querySelector("ai-window")
      .smartbar.querySelector("smartwindow-panel-list")
      .shadowRoot.querySelector("panel-list");
    const selector = "panel-item:not(.panel-section-header)";
    await ContentTaskUtils.waitForMutationCondition(
      panel,
      { childList: true, subtree: true },
      () => panel.querySelector(selector)
    );
    if (shouldClick) {
      panel.querySelector(selector).click();
    }
  });
}

/**
 * Waits for the smartbar's panel list to offer an item and clicks the first.
 *
 * @param {MozBrowser} browser
 */
async function clickFirstPanelItem(browser) {
  await waitForPanelItem(browser, { click: true });
}

/**
 * Clicks the smartbar's "add tabs" context button.
 *
 * @param {MozBrowser} browser
 */
async function clickAddTabsButton(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    content.document
      .querySelector("ai-window")
      .smartbar.querySelector("context-icon-button")
      .shadowRoot.querySelector("moz-button")
      .click();
  });
}

/**
 * Opens the smartbar action menu from its chevron button.
 *
 * @param {MozBrowser} browser
 * @param {string} [pickIcon] - Also pick the menu item with this icon.
 */
async function openActionMenu(browser, pickIcon) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const inputCta = smartbar.querySelector("input-cta");
  await inputCta.updateComplete;
  const mozButton = inputCta.shadowRoot.querySelector("moz-button");
  await mozButton.updateComplete;
  const chevronButton = mozButton.shadowRoot.querySelector("#chevron-button");
  const panelList = inputCta.shadowRoot.querySelector("panel-list");
  const shown = BrowserTestUtils.waitForEvent(panelList, "shown");
  chevronButton.click();
  await shown;
  if (pickIcon) {
    panelList.querySelector('panel-item[icon="' + pickIcon + '"]').click();
  }
}

const TEST_PAGES =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartbar/";
const EXAMPLE_DOMAIN_PAGE = `${TEST_PAGES}test_context_url_page.html`;
const WEBSITE_TITLE_PAGE = `${TEST_PAGES}test_context_url_page2.html`;

/**
 * Loads a page in the window's selected tab, which opens the sidebar for it.
 *
 * @param {ChromeWindow} win
 * @param {string} url
 * @returns {Promise<MozBrowser>} The sidebar browser.
 */
async function loadPageWithSidebar(win, url) {
  await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, url);
  return waitForSidebarReady(win);
}

/**
 * @param {MozBrowser} browser - The browser containing the Smartbar.
 * @param {string} expectedUrl - A URL the expected chip must contain.
 * @returns {Promise<string[]>} Names of rendered Smartbar context chips.
 */
async function getSmartbarContextChipLabels(browser, expectedUrl) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const chipContainer = smartbar.querySelector(
    ".smartbar-context-chips-header"
  );
  await chipContainer.updateComplete;
  const chips = await waitForChange(
    chipContainer.shadowRoot,
    () => {
      const rendered = [
        ...chipContainer.shadowRoot.querySelectorAll("smartwindow-chip"),
      ];
      return rendered.some(chip => chip.href.includes(expectedUrl)) && rendered;
    },
    "The Smartbar renders a chip for the expected URL"
  );
  await Promise.all(chips.map(chip => chip.updateComplete));
  return chips.map(
    chip => chip.shadowRoot.querySelector(".chip-label").textContent
  );
}

/**
 * Retrieves the context chip labels from a user message rendered in the
 * ai-chat-content area. Waits for the aichat-browser, chat content, and
 * chips to be available before reading labels.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser element
 *   (e.g. win.document.getElementById("ai-window-browser"))
 * @param {number} [messageIndex=0] - Zero-based index selecting which user
 *   message to read chips from (0 = first user message, 1 = second, etc.)
 * @returns {Promise<string[]>} Array of chip label strings from the
 *   website-chip-container in the selected user message
 */
async function getUserMessageChipLabels(sidebarBrowser, messageIndex = 0) {
  const aichatBrowser = await getAichatBrowser(sidebarBrowser);

  return SpecialPowers.spawn(aichatBrowser, [messageIndex], async msgIndex => {
    const chatRoot =
      content.document.querySelector("ai-chat-content").shadowRoot;
    const selector = ".chat-bubble-user website-chip-container";
    await ContentTaskUtils.waitForMutationCondition(
      chatRoot,
      { childList: true, subtree: true },
      () => chatRoot.querySelectorAll(selector).length > msgIndex
    );
    const chipContainer = chatRoot.querySelectorAll(selector)[msgIndex];
    await (chipContainer.wrappedJSObject ?? chipContainer).updateComplete;
    const chipRoot = chipContainer.shadowRoot;
    await ContentTaskUtils.waitForMutationCondition(
      chipRoot,
      { childList: true, subtree: true },
      () => chipRoot.querySelector("smartwindow-chip")
    );
    const chips = [...chipRoot.querySelectorAll("smartwindow-chip")];
    await Promise.all(
      chips.map(chip => (chip.wrappedJSObject ?? chip).updateComplete)
    );
    return chips.map(
      chip => chip.shadowRoot.querySelector(".chip-label").textContent
    );
  });
}

/**
 * Resolves with the next smartbar-commit in the page. Call it before the
 * action that commits.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<{action: string, value: string, submitType: string}>}
 */
async function promiseSmartbarCommit(browser) {
  const {
    detail: { action, value, submitType },
  } = await BrowserTestUtils.waitForEvent(
    browser.contentDocument,
    "smartbar-commit",
    true
  );
  return { action, value, submitType };
}

/**
 * @param {{style: string, width: string, color: string}} outline
 *   Computed outline properties.
 * @returns {boolean} Whether the outline paints something visible.
 */
function isVisibleOutline({ style, width, color }) {
  return (
    style != "none" &&
    parseFloat(width) >= 1 &&
    InspectorUtils.colorToRGBA(color)?.a > 0
  );
}

/**
 * Blurs the Smartbar, focuses it again and reports how it is painted.
 *
 * @param {MozBrowser} browser
 * @param {"script"|"mouse"|"keyboard"} how
 *   How to focus the Smartbar input.
 * @returns {Promise<{outline: object, border: string, blurredBorder: string, open: boolean}>}
 */
async function focusSmartbar(browser, how) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const win = browser.contentWindow;
  const background = smartbar.querySelector(".urlbar-background");
  const getBorder = () => {
    const style = win.getComputedStyle(background);
    return `${style.borderTopWidth} ${style.borderTopColor}`;
  };

  smartbar.inputField.blur();
  const blurredBorder = getBorder();
  const focused = BrowserTestUtils.waitForEvent(smartbar.inputField, "focusin");

  switch (how) {
    case "script":
      smartbar.focus();
      break;
    case "mouse":
      EventUtils.synthesizeMouseAtCenter(smartbar.inputField, {}, win);
      await smartbar.lastQueryContextPromise;
      await waitForChange(
        smartbar,
        () =>
          !smartbar.hasAttribute("suppress-focus-border") ||
          smartbar.hasAttribute("open"),
        "Wait for the view to decide whether to open"
      );
      break;
    case "keyboard":
      smartbar
        .querySelector("context-icon-button")
        .shadowRoot.querySelector("moz-button")
        .focus();
      EventUtils.synthesizeKey("KEY_Tab", { shiftKey: true }, win);
      break;
  }

  await focused;

  const style = win.getComputedStyle(background);
  return {
    outline: {
      style: style.outlineStyle,
      width: style.outlineWidth,
      color: style.outlineColor,
    },
    border: getBorder(),
    blurredBorder,
    open: smartbar.hasAttribute("open"),
  };
}

/**
 * Puts a page's Smartbar back into an empty, focused state with no open view
 * and queries allowed.
 *
 * @param {MozBrowser} browser
 */
async function resetSmartbar(browser) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const win = browser.contentWindow;
  smartbar.unsuppressStartQuery();
  smartbar.view.close();
  smartbar.inputField.blur();
  const focused = BrowserTestUtils.waitForEvent(smartbar.inputField, "focusin");
  smartbar.focus();
  await focused;

  if (smartbar.value) {
    const cleared = BrowserTestUtils.waitForEvent(
      smartbar.inputField,
      "input",
      false,
      () => !smartbar.value
    );
    EventUtils.synthesizeKey("a", { accelKey: true }, win);
    EventUtils.synthesizeKey("KEY_Backspace", {}, win);
    await cleared;
  }
  await waitForChange(
    smartbar,
    () =>
      !smartbar.value &&
      !smartbar.hasAttribute("usertyping") &&
      !smartbar.hasAttribute("open"),
    "Wait for an empty Smartbar with the view closed"
  );
}

/**
 * Get the result of a stubbed openSERP call.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<{called: boolean, terms: ?string, engineId: ?string}>}
 */
async function getStubOpenSERPResult(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    return {
      called: content._stubOpenSERPCalled,
      terms: content._stubOpenSERPTerms,
      engineId: content._stubOpenSERPEngine,
    };
  });
}
