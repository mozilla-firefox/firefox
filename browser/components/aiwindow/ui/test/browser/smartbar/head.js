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
 * keyword, see useKeywordIntentEngine.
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
  useKeywordIntentEngine();

  return modelFor("1");
}

/**
 * Answers the intent model by keyword for the rest of the file: URL-shaped
 * input navigates, "search", "find" and "look up" search, and anything else
 * chats.
 */
function useKeywordIntentEngine() {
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
  await SpecialPowers.spawn(browser, [pickIcon], async icon => {
    const inputCta = content.document
      .querySelector("ai-window")
      .smartbar.querySelector("input-cta");
    const mozButton = inputCta.shadowRoot.querySelector("moz-button");
    const chevronButton = await ContentTaskUtils.waitForCondition(
      () => mozButton.shadowRoot.querySelector("#chevron-button"),
      "Wait for chevron button to be rendered"
    );
    const panelList = inputCta.shadowRoot.querySelector("panel-list");
    chevronButton.click();
    await ContentTaskUtils.waitForEvent(panelList, "shown");
    if (icon) {
      panelList.querySelector(`panel-item[icon="${icon}"]`).click();
    }
  });
}

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const TEST_PAGES =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartbar/";
const EXAMPLE_DOMAIN_PAGE = `${TEST_PAGES}test_context_url_page.html`;
const WEBSITE_TITLE_PAGE = `${TEST_PAGES}test_context_url_page2.html`;

/**
 * Makes a page the window's only tab, which opens the sidebar for it.
 *
 * @param {ChromeWindow} win
 * @param {string} url
 * @returns {Promise<MozBrowser>} The sidebar browser.
 */
async function openOnlyPageTab(win, url) {
  await openOnlyAIWindowTab(win);
  await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, url);
  return waitForSidebarReady(win);
}

async function getSmartbarContextChipLabels(browser, expectedUrl) {
  await TestUtils.waitForCondition(
    () => browser.contentDocument?.querySelector("ai-window:defined"),
    "Sidebar ai-window should be loaded"
  );

  return SpecialPowers.spawn(browser, [expectedUrl], async url => {
    const aiWindowElement = await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector("ai-window"),
      "Wait for ai-window to be rendered"
    );
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindowElement.smartbar,
      "Wait for Smartbar to be rendered"
    );
    const chipContainer = await ContentTaskUtils.waitForCondition(
      () => smartbar.querySelector(".smartbar-context-chips-header"),
      "Wait for chip container to be rendered"
    );

    if (url) {
      await ContentTaskUtils.waitForCondition(
        () =>
          Array.isArray(chipContainer.websites) &&
          chipContainer.websites.some(site => site.url.includes(url)),
        `Wait for chip with URL containing "${url}"`
      );
    } else {
      await ContentTaskUtils.waitForCondition(
        () =>
          Array.isArray(chipContainer.websites) &&
          chipContainer.websites.length,
        "Wait for at least one chip"
      );
    }

    const chips = chipContainer.shadowRoot.querySelectorAll("smartwindow-chip");
    const chipLabels = Array.from(chips).map(
      chip => chip.shadowRoot?.querySelector(".chip-label")?.textContent ?? ""
    );

    return chipLabels;
  });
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
  await TestUtils.waitForCondition(
    () => sidebarBrowser.contentDocument?.querySelector("ai-window:defined"),
    "Sidebar ai-window should be loaded"
  );

  const aiWindowEl = sidebarBrowser.contentDocument.querySelector("ai-window");
  const aichatBrowser = await TestUtils.waitForCondition(
    () => aiWindowEl.shadowRoot?.querySelector("#aichat-browser"),
    "Wait for aichat-browser"
  );

  return SpecialPowers.spawn(aichatBrowser, [messageIndex], async msgIndex => {
    const chatContent = await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector("ai-chat-content"),
      "Wait for ai-chat-content"
    );

    const containers = await ContentTaskUtils.waitForCondition(() => {
      const found = chatContent.shadowRoot.querySelectorAll(
        ".chat-bubble-user website-chip-container"
      );
      return found.length > msgIndex ? found : null;
    }, `Wait for user message at index ${msgIndex}`);

    const chipContainer = containers[msgIndex];

    const chips = await ContentTaskUtils.waitForCondition(() => {
      const found =
        chipContainer.shadowRoot.querySelectorAll("smartwindow-chip");
      return found.length ? found : null;
    }, "Wait for context chips to render");

    return Array.from(chips).map(
      chip => chip.shadowRoot?.querySelector(".chip-label")?.textContent ?? ""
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
function promiseSmartbarCommit(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    return new Promise(resolve => {
      content.document.addEventListener(
        "smartbar-commit",
        ({ detail: { action, value, submitType } }) =>
          resolve({ action, value, submitType }),
        { capture: true, once: true }
      );
    });
  });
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
  return SpecialPowers.spawn(browser, [how], async focusMethod => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindowElement.smartbar,
      "Wait for Smartbar to be rendered"
    );
    const background = smartbar.querySelector(".urlbar-background");
    const getBorder = () => {
      const style = content.getComputedStyle(background);
      return `${style.borderTopWidth} ${style.borderTopColor}`;
    };

    smartbar.inputField.blur();
    await ContentTaskUtils.waitForCondition(
      () => !smartbar.focused,
      "Wait for Smartbar to lose focus"
    );
    const blurredBorder = getBorder();

    switch (focusMethod) {
      case "script":
        smartbar.focus();
        break;
      case "mouse":
        EventUtils.synthesizeMouseAtCenter(smartbar.inputField, {}, content);
        await smartbar.lastQueryContextPromise;
        await ContentTaskUtils.waitForCondition(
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
        EventUtils.synthesizeKey("KEY_Tab", { shiftKey: true }, content);
        break;
    }

    await ContentTaskUtils.waitForCondition(
      () => smartbar.focused,
      "Wait for Smartbar to be focused"
    );

    const style = content.getComputedStyle(background);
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
  });
}

/**
 * Puts a page's Smartbar back into an empty, focused state with no open view
 * and queries allowed.
 *
 * @param {MozBrowser} browser
 */
async function resetSmartbar(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    smartbar.unsuppressStartQuery();
    smartbar.view.close();
    smartbar.inputField.blur();
    await ContentTaskUtils.waitForCondition(
      () => !smartbar.focused,
      "Wait for Smartbar to lose focus"
    );
    smartbar.focus();
    await ContentTaskUtils.waitForCondition(
      () => smartbar.focused,
      "Wait for Smartbar to be focused"
    );
    if (smartbar.value) {
      EventUtils.synthesizeKey("a", { accelKey: true }, content);
      EventUtils.synthesizeKey("KEY_Backspace", {}, content);
    }
    await ContentTaskUtils.waitForCondition(
      () =>
        !smartbar.value &&
        !smartbar.hasAttribute("usertyping") &&
        !smartbar.hasAttribute("open"),
      "Wait for an empty Smartbar with the view closed"
    );
  });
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
