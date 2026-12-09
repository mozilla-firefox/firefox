/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The AI Tab feature callouts: which anchor they use depending on whether the
 * sidebar is open, and how their primary button asks the sidebar chat for a
 * page.
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  FeatureCallout: "resource:///modules/asrouter/FeatureCallout.sys.mjs",
  PanelTestProvider: "resource:///modules/asrouter/PanelTestProvider.sys.mjs",
});

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const MESSAGE_ID = "SMARTWINDOW_AITAB_SPLITVIEW_TEST";
const CALLOUT_SELECTOR = `#feature-callout:not(.hidden) .${MESSAGE_ID}_SCREEN`;
const PROMPT =
  "Compare the pages in my split view side by side in a table and put it in a page";

let win;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.aitab.enabled", true],
      ["browser.smartwindow.sidebar.openByDefault", false],
      ["browser.tabs.splitView.enabled", true],
    ],
  });
  win = await withMockedEngines(openSharedAIWindow);
});

describe("AI Tab feature callout", () => {
  let restoreSignIn;
  let mockEngineManager;
  let featureCallout;

  beforeEach(async () => {
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    await openOnlyAIWindowTab(win);
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      "https://example.com/"
    );
  });

  afterEach(async () => {
    if (featureCallout && win.document.querySelector(CALLOUT_SELECTOR)) {
      await endCallout(featureCallout);
    }
    featureCallout = null;
    if (AIWindowUI.isSidebarOpen(win)) {
      AIWindowUI.closeSidebar(win);
      await waitForSidebarClosed(win);
    }
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
    restoreSignIn?.();
    restoreSignIn = null;
  });

  describe("anchor", () => {
    it("is the Ask button when the sidebar is closed", async () => {
      Assert.ok(!AIWindowUI.isSidebarOpen(win), "The sidebar is closed");

      featureCallout = await showCallout();

      Assert.equal(
        featureCallout._getAnchor()?.element,
        win.document.getElementById("smartwindow-ask-button"),
        "The callout is anchored to the Ask button"
      );
    });

    it("is the sidebar Smartbar when the sidebar is open", async () => {
      const { sidebarBrowser } = await openAIWindowSidebar(
        win,
        "https://example.com/"
      );
      await waitForSidebarOpen(win);
      const smartbarWrapper = await TestUtils.waitForCondition(
        () =>
          sidebarBrowser.contentDocument
            .querySelector("ai-window")
            ?.shadowRoot?.querySelector("#smartbar-wrapper"),
        "The sidebar Smartbar is rendered"
      );

      featureCallout = await showCallout();

      Assert.equal(
        featureCallout._getAnchor()?.element,
        smartbarWrapper,
        "The callout is anchored to the sidebar Smartbar"
      );
    });

    it("is the Ask button again once the sidebar is closed", async () => {
      await openAIWindowSidebar(win, "https://example.com/");
      await waitForSidebarOpen(win);
      AIWindowUI.toggleSidebar(win);
      await waitForSidebarClosed(win);

      featureCallout = await showCallout();

      Assert.equal(
        featureCallout._getAnchor()?.element,
        win.document.getElementById("smartwindow-ask-button"),
        "The hidden sidebar Smartbar is skipped"
      );
    });
  });

  describe("primary button", () => {
    it("sends the request to the open sidebar chat", async () => {
      const previousConversation = getSidebarConversation();
      await openAIWindowSidebar(win, "https://example.com/");
      await waitForSidebarOpen(win);
      const conversationBefore = await TestUtils.waitForCondition(() => {
        const conversation = getSidebarConversation();
        return conversation !== previousConversation && conversation;
      }, "The sidebar chat is loaded");
      const tabCount = win.gBrowser.tabs.length;
      featureCallout = await showCallout();

      const { conversation, userMessage } =
        await clickPrimaryAndGetUserMessage(previousConversation);

      Assert.equal(
        conversation,
        conversationBefore,
        "The request goes to the sidebar's current conversation"
      );
      Assert.equal(
        userMessage.content.body,
        PROMPT,
        "The user turn is the message prompt alone"
      );
      Assert.equal(
        conversation.aitabSource,
        "fxms",
        "The request is attributed to the messaging system"
      );
      Assert.equal(win.gBrowser.tabs.length, tabCount, "No tab is opened");
      const { respond } = await mockEngineManager.captureRequest({
        purpose: "chat",
      });
      respond("Mock AI Tab reply.");
    });

    it("opens the sidebar and sends the request when the sidebar is closed", async () => {
      const previousConversation = getSidebarConversation();
      const tabCount = win.gBrowser.tabs.length;
      featureCallout = await showCallout();

      const { userMessage } =
        await clickPrimaryAndGetUserMessage(previousConversation);

      Assert.ok(AIWindowUI.isSidebarOpen(win), "The sidebar is opened");
      Assert.equal(
        userMessage.content.body,
        PROMPT,
        "The user turn is the message prompt alone"
      );
      Assert.equal(win.gBrowser.tabs.length, tabCount, "No tab is opened");
      const { respond } = await mockEngineManager.captureRequest({
        purpose: "chat",
      });
      respond("Mock AI Tab reply.");
    });
  });
});

async function getTestMessage() {
  const messages = await PanelTestProvider.getMessages();
  return messages.find(m => m.id === MESSAGE_ID);
}

/**
 * Shows the test message's callout in the shared window.
 *
 * @returns {Promise<FeatureCallout>}
 */
async function showCallout() {
  const callout = new FeatureCallout({
    win,
    location: "chrome",
    context: "chrome",
    browser: win.gBrowser.selectedBrowser,
    theme: { preset: "chrome" },
  });
  await callout.showFeatureCallout(await getTestMessage());
  await TestUtils.waitForCondition(
    () => win.document.querySelector(CALLOUT_SELECTOR),
    "The AI Tab callout is showing"
  );
  return callout;
}

/**
 * @param {FeatureCallout} callout
 */
async function endCallout(callout) {
  callout.endTour(true);
  await TestUtils.waitForCondition(
    () => !win.document.querySelector(CALLOUT_SELECTOR),
    "The AI Tab callout is gone"
  );
}

/**
 * The sidebar chat's conversation. The sidebar keeps the previous test's
 * conversation until it opens on the selected tab's.
 *
 * @returns {?ChatConversation}
 */
function getSidebarConversation() {
  return AIWindowUI.findAiWindow(
    win.document.getElementById("ai-window-browser")
  )?.conversation;
}

/**
 * Clicks the callout's primary button and waits for the sidebar chat to
 * receive the request.
 *
 * @param {?ChatConversation} previousConversation - The sidebar's conversation
 *   before the test opened it, which must not be the one that is waited for.
 * @returns {Promise<{conversation: ChatConversation, userMessage: object}>}
 */
async function clickPrimaryAndGetUserMessage(previousConversation) {
  win.document.querySelector(`${CALLOUT_SELECTOR} .primary`).click();
  await TestUtils.waitForCondition(
    () => !win.document.querySelector(CALLOUT_SELECTOR),
    "The primary button dismisses the callout"
  );
  await waitForSidebarReady(win);
  let conversation;
  await TestUtils.waitForCondition(() => {
    conversation = getSidebarConversation();
    return (
      conversation !== previousConversation &&
      conversation?.messages.some(m => m.role === MESSAGE_ROLE.USER)
    );
  }, "The sidebar chat received the request");
  return {
    conversation,
    userMessage: conversation.messages.find(m => m.role === MESSAGE_ROLE.USER),
  };
}
