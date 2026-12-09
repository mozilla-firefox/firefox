/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { UI_TYPES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ToolUI.sys.mjs"
);
const { ToolTabActions } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ToolTabActions.sys.mjs"
);

const { tabManagementService } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/TabManagementService.sys.mjs"
);

const { TabStateFlusher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs"
);

// Import toolFns to stub the manageTabs function
const { toolFns } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
);

/**
 * Test suite for manage_tabs tool functionality in AI Window.
 *
 * The telemetry funnel tests for this tool live in
 * browser_smartwindow_manage_tabs_tool_telemetry.js; the file was split in
 * bug 2070425 to keep each browser-chrome file's peak memory down and avoid an
 * intermittent OOM.
 */

let win;
let otherWin;

add_setup(async function () {
  // Set up test preferences to avoid network issues
  await SpecialPowers.pushPrefEnv({
    set: [["dom.security.https_first", false]],
  });
  otherWin = await withMockedEngines(openSharedAIWindow);
  win = await withMockedEngines(openSharedAIWindow);
});

describe("manage_tabs tool", () => {
  describe("in a full-page chat", () => {
    let sandbox;
    let mockEngineManager;
    let browser;

    beforeEach(async () => {
      sandbox = sinon.createSandbox();
      mockEngineManager = new MockEngineManager();
      await openOnlyAIWindowTab(win);
      await SimpleTest.promiseFocus(win);
      browser = win.gBrowser.selectedBrowser;
    });

    afterEach(async () => {
      sandbox.restore();
      await mockEngineManager?.cleanupMocks();
      mockEngineManager = null;
    });

    it("shows a confirmation card with the tabs to close", async () => {
      sandbox.stub(toolFns, "manageTabs").resolves({
        toolResult: {
          description:
            "The following tabs were found. User confirmation is required to close them.",
          pending: true,
          action: "close_tabs",
          selectedTabs: [
            { url: "https://amazon.com", title: "Amazon", checked: true },
            { url: "https://ebay.com", title: "eBay", checked: true },
          ],
        },
        uiData: {
          uiType: UI_TYPES.WEBSITE_CONFIRMATION,
          toolCallId: "test-tool-call-1",
          properties: {
            tabs: [
              {
                url: "https://amazon.com",
                title: "Amazon",
                linkedPanel: "panel-1",
                checked: true,
              },
              {
                url: "https://ebay.com",
                title: "eBay",
                linkedPanel: "panel-2",
                checked: true,
              },
            ],
            originalUserPrompt: "close my shopping tabs",
          },
        },
      });
      await typeInSmartbar(browser, "close my shopping tabs");
      await submitSmartbar(browser);

      await respondWithCloseTabsCall(
        mockEngineManager,
        "call_manage_1",
        "I found 2 shopping tabs that match your request. Please confirm which ones you'd like to close."
      );

      const confirmationData = await readConfirmationCard(browser);
      Assert.ok(confirmationData, "Confirmation UI data should be available");
      Assert.equal(confirmationData.tabCount, 2, "Should show 2 tabs");
      Assert.ok(
        confirmationData.hasConfirmButton,
        "Should have confirm button"
      );
      Assert.ok(confirmationData.hasCancelButton, "Should have cancel button");
    });

    it("resubmits the original request when a cancelled confirmation is retried", async () => {
      let manageTabsCallCount = 0;
      sandbox.stub(toolFns, "manageTabs").callsFake(async () => {
        manageTabsCallCount++;
        return {
          toolResult: {
            description: "Found tab to close",
            pending: true,
            action: "close_tabs",
            selectedTabs: [
              { url: "https://amazon.com", title: "Amazon", checked: true },
            ],
          },
          uiData: {
            uiType: UI_TYPES.WEBSITE_CONFIRMATION,
            toolCallId: `test-tool-call-${manageTabsCallCount}`,
            properties: {
              tabs: [
                {
                  url: "https://amazon.com",
                  title: "Amazon",
                  linkedPanel: "panel-1",
                  checked: true,
                },
              ],
              originalUserPrompt: "close amazon tab",
            },
          },
        };
      });
      await typeInSmartbar(browser, "close amazon tab");
      await submitSmartbar(browser);
      await respondWithCloseTabsCall(
        mockEngineManager,
        "call_manage_3",
        "I found the Amazon tab. Please confirm if you'd like to close it."
      );
      await waitForChatElement(browser, "ai-website-confirmation");

      // A new prompt auto-cancels the confirmation.
      await typeInSmartbar(browser, "what's the weather?");
      await submitSmartbar(browser);
      await mockEngineManager.respondTo({
        purpose: "chat",
        response:
          "I'd need access to real-time data to tell you the current weather.",
      });

      const hasRetryUI = await waitForChatElement(
        browser,
        ".tool-retry-button"
      );
      Assert.ok(hasRetryUI, "Retry UI should be displayed after cancellation");
      Assert.equal(
        manageTabsCallCount,
        1,
        "manageTabs should have been called once"
      );

      await clickChatElement(browser, ".tool-retry-button");

      const retryMessageFound = await TestUtils.waitForCondition(
        () => hasUserMessageAfterReply(browser, "weather", "close amazon tab"),
        "Waiting for retry message to appear in conversation"
      );
      Assert.ok(
        retryMessageFound,
        "Retry should resubmit 'close amazon tab' as a new message"
      );
    });
  });

  describe("across windows", () => {
    beforeEach(async () => {
      await openOnlyAIWindowTab(win);
      await openOnlyAIWindowTab(otherWin);
    });

    it("closes a tab in a window the chat is not in", async () => {
      const tab = await BrowserTestUtils.openNewForegroundTab(
        otherWin.gBrowser,
        "https://example.com/"
      );
      const tokenToKey = new Map([["token-a", tab.permanentKey]]);
      const selectedTabs = [{ token: "token-a", url: "https://example.com/" }];
      Assert.ok(
        otherWin.gBrowser.tabs.includes(tab),
        "Target tab starts open in the non-interacting window"
      );

      const result = await ToolTabActions.closeSelectedTabs(
        selectedTabs,
        tokenToKey,
        win
      );

      Assert.ok(result, "closeSelectedTabs should report a result");
      Assert.equal(
        result.operationIds.length,
        1,
        "Should surface an undo operationId"
      );
      Assert.equal(
        result.requestedCount,
        1,
        "Should have requested closing one tab"
      );
      await TestUtils.waitForCondition(
        () => !otherWin.gBrowser.tabs.includes(tab),
        "Tab in the non-interacting window should be closed"
      );
      Assert.ok(
        !otherWin.gBrowser.tabs.includes(tab),
        "Target tab is closed in its owning window"
      );
    });

    it("closes each selected tab in its own window", async () => {
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "https://example.com/"
      );
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        otherWin.gBrowser,
        "https://example.org/"
      );
      const tokenToKey = new Map([
        ["token-a", tabA.permanentKey],
        ["token-b", tabB.permanentKey],
      ]);
      const selectedTabs = [
        { token: "token-a", url: "https://example.com/" },
        { token: "token-b", url: "https://example.org/" },
      ];

      const result = await ToolTabActions.closeSelectedTabs(
        selectedTabs,
        tokenToKey,
        win
      );

      Assert.equal(
        result.requestedCount,
        2,
        "Should have requested closing both tabs"
      );
      Assert.ok(!win.gBrowser.tabs.includes(tabA), "Tab in window A is closed");
      Assert.ok(
        !otherWin.gBrowser.tabs.includes(tabB),
        "Tab in window B is closed"
      );
    });

    it("leaves the chat tab out of a group of tabs in another window", async () => {
      const chatTab = win.gBrowser.selectedTab;
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        otherWin.gBrowser,
        "https://example.com/"
      );
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        otherWin.gBrowser,
        "https://example.org/"
      );
      const tokenToKey = new Map([
        ["token-a", tabA.permanentKey],
        ["token-b", tabB.permanentKey],
        ["token-chat", chatTab.permanentKey],
      ]);
      const selectedTabs = [
        { token: "token-a", url: "https://example.com/" },
        { token: "token-b", url: "https://example.org/" },
        { token: "token-chat", url: AIWINDOW_URL, isChatTab: true },
      ];

      const result = await ToolTabActions.createTabGroup({
        tabs: selectedTabs,
        tokenToKey,
        window: win,
        label: "Group",
      });

      Assert.ok(result.success, "Should create the group");
      Assert.deepEqual(
        tabA.group.tabs,
        [tabA, tabB],
        "The group holds the tabs in the other window"
      );
      Assert.ok(!chatTab.group, "The chat tab is not grouped");
    });

    it("restores tabs closed across windows in their own windows on undo", async () => {
      const tabA = await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        "https://example.com/"
      );
      const tabB = await BrowserTestUtils.openNewForegroundTab(
        otherWin.gBrowser,
        "https://example.org/"
      );
      // Flush tab state so SessionStore records the loaded URL for each tab
      await TabStateFlusher.flush(tabA.linkedBrowser);
      await TabStateFlusher.flush(tabB.linkedBrowser);
      const tokenToKey = new Map([
        ["token-a", tabA.permanentKey],
        ["token-b", tabB.permanentKey],
      ]);
      const selectedTabs = [
        { token: "token-a", url: "https://example.com/" },
        { token: "token-b", url: "https://example.org/" },
      ];
      const closeResult = await ToolTabActions.closeSelectedTabs(
        selectedTabs,
        tokenToKey,
        win
      );
      Assert.equal(
        closeResult.operationIds.length,
        2,
        "Should produce one operationId per owning window"
      );
      const tabCountA = win.gBrowser.tabs.length;
      const tabCountB = otherWin.gBrowser.tabs.length;

      const [firstOperationId, secondOperationId] = closeResult.operationIds;
      const firstRestore = await tabManagementService.restoreTabs({
        operationId: firstOperationId,
      });
      const secondRestore = await tabManagementService.restoreTabs({
        operationId: secondOperationId,
      });

      Assert.equal(
        firstRestore.restoredCount,
        1,
        `Operation ${firstOperationId} restores its tab`
      );
      Assert.equal(
        firstRestore.failedTabs.length,
        0,
        `Operation ${firstOperationId} has no restore failures`
      );
      Assert.equal(
        secondRestore.restoredCount,
        1,
        `Operation ${secondOperationId} restores its tab`
      );
      Assert.equal(
        secondRestore.failedTabs.length,
        0,
        `Operation ${secondOperationId} has no restore failures`
      );
      await TestUtils.waitForCondition(
        () =>
          win.gBrowser.tabs.length === tabCountA + 1 &&
          otherWin.gBrowser.tabs.length === tabCountB + 1,
        "Both windows should have their restored tab"
      );
    });
  });

  describe("when opening tabs from a confirmation card", () => {
    beforeEach(async () => {
      await openOnlyAIWindowTab(win);
    });

    // These two tests go through ai-window instead of calling
    // ToolUI.handleUpdate directly. ai-window is what works out which tab the
    // chat is in, so a test that passes the tab in itself would not check that
    // part at all.

    it("groups the full-page chat tab with the tabs it opens", async () => {
      const chatTab = win.gBrowser.selectedTab;
      const aiWindow =
        chatTab.linkedBrowser.contentDocument.querySelector("ai-window");
      const message = addOpenTabsCard(aiWindow, "origin-tab-fullpage");

      await confirmOpenTabs(aiWindow, message, "origin-tab-fullpage", [
        "https://example.com/origin-a",
        "https://example.com/origin-b",
      ]);

      await TestUtils.waitForCondition(
        () => chatTab.group,
        "The fullpage chat tab should join the group it created"
      );
      Assert.ok(
        chatTab.group.tabs.includes(chatTab),
        "The created group holds the chat tab"
      );
      Assert.equal(
        chatTab.group.label,
        "Origin",
        "The group carries the requested label"
      );
    });

    describe("in the sidebar", () => {
      let sidebarBrowser;

      beforeEach(async () => {
        ({ sidebarBrowser } = await openAIWindowSidebar(
          win,
          "https://example.com/sidebar-origin"
        ));
      });

      afterEach(async () => {
        if (AIWindowUI.isSidebarOpen(win)) {
          AIWindowUI.closeSidebar(win);
          await waitForSidebarClosed(win);
        }
      });

      it("leaves the active tab out of the group", async () => {
        const activeTab = win.gBrowser.selectedTab;
        const aiWindow =
          sidebarBrowser.contentDocument.querySelector("ai-window");
        const message = addOpenTabsCard(aiWindow, "origin-tab-sidebar");
        Assert.equal(
          win.gBrowser.tabGroups.length,
          0,
          "The window starts without tab groups"
        );

        await confirmOpenTabs(aiWindow, message, "origin-tab-sidebar", [
          "https://example.com/sidebar-a",
          "https://example.com/sidebar-b",
        ]);

        // Wait for the group so the assertion below is not racing its
        // creation.
        await TestUtils.waitForCondition(
          () => win.gBrowser.tabGroups.length,
          "A group should be created for the opened tabs"
        );
        Assert.ok(
          !activeTab.group,
          "A sidebar conversation must not pull the active web page into the group"
        );
      });
    });
  });

  // Closing the last tab could close the window, so these tests use a window
  // of their own.
  describe("when closing the last tab of another window", () => {
    let lastTabWin;

    beforeEach(async () => {
      lastTabWin = await openAIWindow();
    });

    afterEach(async () => {
      if (lastTabWin && !lastTabWin.closed) {
        await BrowserTestUtils.closeWindow(lastTabWin);
      }
      lastTabWin = null;
    });

    it("keeps that window open with the tab restorable", async () => {
      const tab = lastTabWin.gBrowser.selectedTab;
      BrowserTestUtils.startLoadingURIString(
        tab.linkedBrowser,
        "https://example.com/"
      );
      await BrowserTestUtils.browserLoaded(
        tab.linkedBrowser,
        false,
        "https://example.com/"
      );
      // Flush tab state so SessionStore records the loaded URL
      await TabStateFlusher.flush(tab.linkedBrowser);
      Assert.equal(
        lastTabWin.gBrowser.tabs.length,
        1,
        "Non-interacting window starts with a single tab"
      );
      const tokenToKey = new Map([["token-a", tab.permanentKey]]);
      const selectedTabs = [{ token: "token-a", url: "https://example.com/" }];

      const result = await ToolTabActions.closeSelectedTabs(
        selectedTabs,
        tokenToKey,
        win
      );

      Assert.equal(
        result.operationIds.length,
        1,
        "Should close the last tab and surface an undo operationId"
      );
      Assert.ok(!lastTabWin.closed, "Non-interacting window stays open");
      Assert.equal(
        lastTabWin.gBrowser.tabs.length,
        1,
        "The closed tab was replaced"
      );
      Assert.ok(
        !lastTabWin.gBrowser.tabs.includes(tab),
        "The original tab is closed"
      );

      const restoreResult = await tabManagementService.restoreTabs({
        operationId: result.operationIds[0],
      });

      Assert.equal(
        restoreResult.restoredCount,
        1,
        "The last tab can still be undone in its owning window"
      );
    });
  });
});

/**
 * Answers the pending chat request with a close_tabs call to manage_tabs that
 * asks for confirmation, followed by a text reply.
 *
 * @param {MockEngineManager} mockEngineManager
 * @param {string} callId - The tool call id
 * @param {string} text - The reply after the tool call
 */
async function respondWithCloseTabsCall(mockEngineManager, callId, text) {
  await mockEngineManager.respondTo({
    purpose: "chat",
    response: [
      {
        text: "",
        tokens: null,
        isPrompt: false,
        toolCalls: [
          {
            id: callId,
            function: {
              name: "manage_tabs",
              arguments: JSON.stringify({
                action: "close_tabs",
                ask_confirmation: true,
              }),
            },
          },
        ],
      },
      { text, tokens: null, isPrompt: false, toolCalls: null },
    ],
  });
}

/**
 * Waits for an element in the chat that a full-page ai-window shows.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window
 * @param {string} selector - Selector in the ai-chat-content shadow root
 * @returns {Promise<boolean>} True once the element exists
 */
async function waitForChatElement(browser, selector) {
  const aichatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(aichatBrowser, [selector], async sel => {
    await ContentTaskUtils.waitForCondition(
      () =>
        content.document
          .querySelector("ai-chat-content")
          ?.shadowRoot?.querySelector(sel),
      `Wait for ${sel}`
    );
    return true;
  });
}

/**
 * Clicks an element in the chat that a full-page ai-window shows.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window
 * @param {string} selector - Selector in the ai-chat-content shadow root
 */
async function clickChatElement(browser, selector) {
  const aichatBrowser = await getAichatBrowser(browser);
  await SpecialPowers.spawn(aichatBrowser, [selector], async sel => {
    content.document
      .querySelector("ai-chat-content")
      .shadowRoot.querySelector(sel)
      .click();
  });
}

/**
 * Waits for the close-tabs confirmation card and reads what it shows.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window
 * @returns {Promise<{tabCount: number, hasConfirmButton: boolean, hasCancelButton: boolean}>}
 */
async function readConfirmationCard(browser) {
  const aichatBrowser = await getAichatBrowser(browser);
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const card = await ContentTaskUtils.waitForCondition(
      () =>
        content.document
          .querySelector("ai-chat-content")
          ?.shadowRoot?.querySelector("ai-website-confirmation"),
      "Waiting for confirmation UI to appear"
    );
    await card.updateComplete;
    return {
      tabCount: card.shadowRoot.querySelectorAll("ai-website-select").length,
      hasConfirmButton: !!card.shadowRoot.querySelector(
        "moz-button[type='primary']"
      ),
      hasCancelButton: !!card.shadowRoot.querySelector(".close-button"),
    };
  });
}

/**
 * @param {MozBrowser} browser - The browser hosting the ai-window
 * @param {string} replyWord - A word of the assistant reply
 * @param {string} userText - The user message expected after that reply
 * @returns {boolean} Whether the conversation has the user message after the
 *   reply
 */
function hasUserMessageAfterReply(browser, replyWord, userText) {
  const messages =
    browser.contentDocument.querySelector("ai-window").conversation?.messages ??
    [];
  const bodyOf = message =>
    typeof message.content?.body === "string"
      ? message.content.body.toLowerCase()
      : "";
  const replyIndex = messages.findIndex(
    message =>
      message.role === MESSAGE_ROLE.ASSISTANT &&
      bodyOf(message).includes(replyWord)
  );
  return (
    replyIndex != -1 &&
    messages
      .slice(replyIndex)
      .some(
        message =>
          message.role === MESSAGE_ROLE.USER && bodyOf(message) === userText
      )
  );
}

/**
 * Adds an assistant message carrying an open_tabs confirmation card.
 *
 * @param {Element} aiWindow - The ai-window element of the chat
 * @param {string} toolCallId
 * @returns {object} The message
 */
function addOpenTabsCard(aiWindow, toolCallId) {
  const message = aiWindow.conversation.addAssistantMessage("text", "Confirm?");
  message.toolUIData = {
    toolCallId,
    uiType: UI_TYPES.TAB_GROUP_CONFIRMATION,
    properties: { actionType: "open_tabs" },
  };
  return message;
}

/**
 * Confirms an open_tabs card, opening the URLs in a group labelled "Origin".
 *
 * @param {Element} aiWindow - The ai-window element of the chat
 * @param {object} message - The message carrying the card
 * @param {string} toolCallId
 * @param {string[]} urls - The URLs to open
 */
async function confirmOpenTabs(aiWindow, message, toolCallId, urls) {
  await aiWindow.handleToolUIUpdate({
    messageId: message.id,
    toolCallId,
    updateType: "confirm-open-and-group-tabs-selection",
    updateData: {
      selectedTabs: urls.map((url, index) => ({ token: String(index), url })),
      tabGroupLabel: "Origin",
    },
  });
}
