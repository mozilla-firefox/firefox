/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { UI_TYPES, ToolUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ToolUI.sys.mjs"
);

const { ToolUITelemetry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ToolUITelemetry.sys.mjs"
);
const { ManageTabsTool } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/ManageTabsTool.sys.mjs"
);

/**
 * Runs the manage_tabs tool and returns its outcome in the shape the tests
 * check.
 *
 * @param {object} params
 * @param {ChatConversation} conversation
 * @param {string} mode
 * @param {string} model
 * @param {string} toolCallId
 * @returns {Promise<{ toolResult: object|string, uiData: ?object }>}
 */
async function manageTabs(params, conversation, mode, model, toolCallId) {
  conversation.engine = { model };
  const outcome = await ManageTabsTool.execute(params, {
    conversation,
    mode,
    toolCallId,
  });
  return { toolResult: outcome.result, uiData: outcome.ui ?? null };
}

const { ChatConversation } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
);

/**
 * Telemetry funnel tests for the manage_tabs tool in AI Window.
 *
 * Split out of browser_smartwindow_manage_tabs_tool.js (bug 2070425) to keep
 * each browser-chrome file's peak memory down and avoid an intermittent OOM.
 */

// A second tab makes these tests not test “close all tabs”.
const KEEP_URL = "https://example.org/keep";

// Set up test preferences to avoid network issues
useFilePrefs([["dom.security.https_first", false]]);

add_setup(async function () {
  await Services.fog.testFlushAllChildren();
  Services.fog.testResetFOG();
});

const page = useSharedAIWindow();

describe("manage_tabs telemetry funnel", () => {
  let conversation;

  beforeEach(async () => {
    conversation = new ChatConversation({});
  });

  it("records one submit and one complete for closing a tab", async () => {
    const url = "https://example.com/tab-success";
    const [tab] = await openTabsAndKeepOne([url]);

    const { submits, completes } = await captureFunnel(conversation, () =>
      manageTabs(
        { action: "close_tabs", ask_confirmation: false, url_tokens: [url] },
        conversation,
        "sidebar",
        "test-model",
        "tab-success"
      )
    );

    await waitForChange(
      page.win.gBrowser.tabContainer,
      () => !page.win.gBrowser.tabs.includes(tab),
      "The targeted tab is really closed"
    );
    Assert.equal(submits.length, 1, "Records exactly one submit");
    Assert.equal(completes.length, 1, "Records exactly one paired complete");
    Assert.equal(
      submits[0].extra.action,
      "close_tabs",
      "Submit carries the invoked action"
    );
    Assert.equal(
      completes[0].extra.action,
      "close_tabs",
      "Complete carries the same action"
    );
    Assert.equal(
      completes[0].extra.chat_id,
      submits[0].extra.chat_id,
      "The two events share a chat_id, so the funnel can be joined"
    );
    Assert.equal(completes[0].extra.result, "success", "Reports success");
    Assert.equal(completes[0].extra.tabs_affected, "1", "One tab closed");
  });

  it("still completes when the confirmation is cancelled", async () => {
    const url = "https://example.com/tab-cancel";
    const toolCallId = "tab-cancel";
    const [tab] = await openTabsAndKeepOne([url]);

    const { submits, completes } = await captureFunnel(
      conversation,
      async () => {
        const { uiData } = await askToCloseTabs(
          conversation,
          [url],
          toolCallId
        );
        Assert.equal(
          uiData.uiType,
          UI_TYPES.WEBSITE_CONFIRMATION,
          "Deferred to a confirmation card"
        );
        await updateCard(conversation, uiData, toolCallId, {
          updateType: "cancel-tab-selection",
          updateData: { reason: "user_action", actionType: "close_tabs" },
        });
      }
    );

    Assert.ok(page.win.gBrowser.tabs.includes(tab), "The tab is left open");
    Assert.equal(submits.length, 1, "Records one submit for the deferred call");
    Assert.equal(
      completes.length,
      1,
      "A cancelled confirmation still closes the funnel"
    );
    Assert.equal(
      completes[0].extra.result,
      "cancelled",
      "Reports the cancellation"
    );
    Assert.equal(
      conversation.pendingBrowserActionTelemetryCount,
      0,
      "Consumes the stashed submit context"
    );
  });

  it("records one submit and one complete for grouping a tab", async () => {
    const url = "https://example.com/tab-group";
    const [tab] = await openTabsAndKeepOne([url]);

    const { submits, completes } = await captureFunnel(conversation, () =>
      manageTabs(
        {
          action: "group_tabs",
          ask_confirmation: false,
          url_tokens: [url],
          label: "Funnel Group",
        },
        conversation,
        "sidebar",
        "test-model",
        "tab-group"
      )
    );

    Assert.ok(tab.group, "The targeted tab is really in a tab group");
    Assert.equal(submits.length, 1, "Records exactly one submit");
    Assert.equal(completes.length, 1, "Records exactly one paired complete");
    Assert.equal(
      submits[0].extra.action,
      "group_tabs",
      "Submit carries group_tabs"
    );
    Assert.equal(
      completes[0].extra.action,
      "group_tabs",
      "Complete carries group_tabs"
    );
    Assert.equal(completes[0].extra.result, "success", "Reports success");
    Assert.equal(completes[0].extra.tabs_affected, "1", "One tab grouped");
  });

  it("still completes when the tabs close before the confirmation", async () => {
    const url = "https://example.com/tab-closed";
    const toolCallId = "tab-closed";
    const [tab] = await openTabsAndKeepOne([url]);

    const { submits, completes } = await captureFunnel(
      conversation,
      async () => {
        const { uiData } = await askToCloseTabs(
          conversation,
          [url],
          toolCallId
        );
        // The user closes the tab themselves before confirming the card.
        BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
        await updateCard(conversation, uiData, toolCallId, {
          updateType: "confirmation-tab-selection",
          updateData: { selectedTabs: offeredTabs(uiData) },
        });
      }
    );

    Assert.equal(submits.length, 1, "Records one submit");
    Assert.equal(
      completes.length,
      1,
      "A confirmation for tabs that vanished still closes the funnel"
    );
    Assert.equal(completes[0].extra.result, "error", "Reported as an error");
    Assert.equal(
      completes[0].extra.error,
      "tabs_unavailable",
      "Names the reason the action could not run"
    );
  });

  // A cancel racing confirmation should not add a second terminal event.
  it("records one complete when a cancel races the confirmation", async () => {
    const url = "https://example.com/tab-double";
    const toolCallId = "tab-double";
    await openTabsAndKeepOne([url]);

    const { completes } = await captureFunnel(conversation, async () => {
      const { uiData } = await askToCloseTabs(conversation, [url], toolCallId);
      const message = await updateCard(conversation, uiData, toolCallId, {
        updateType: "confirmation-tab-selection",
        updateData: { selectedTabs: offeredTabs(uiData) },
      });
      message.toolUIData.toolCallId = toolCallId;
      await ToolUI.handleUpdate(
        {
          messageId: message.id,
          toolCallId,
          updateType: "cancel-tab-selection",
          updateData: { reason: "auto_cancel", actionType: "close_tabs" },
        },
        conversation,
        page.win,
        "sidebar"
      );
    });

    Assert.equal(
      completes.length,
      1,
      "Only the first terminal event records a complete"
    );
    Assert.equal(
      conversation.pendingBrowserActionTelemetryCount,
      0,
      "The stash is consumed once"
    );
  });

  // `auto_cancel` distinguishes superseded confirmation cards from user a
  // initiated dismissal.
  describe("when a confirmation is cancelled", () => {
    it("records no error for a cancel by the user", async () => {
      const url = "https://example.com/tab-user_action";
      await openTabsAndKeepOne([url]);

      const completes = await cancelCard(conversation, url, "user_action");

      Assert.equal(completes.length, 1, "user_action: one complete");
      Assert.equal(
        completes[0].extra.result,
        "cancelled",
        "user_action: result is cancelled"
      );
      Assert.equal(
        completes[0].extra.error,
        "",
        "user_action: error distinguishes the cancel kind"
      );
    });

    it("records auto_cancel for an automatic cancel", async () => {
      const url = "https://example.com/tab-auto_cancel";
      await openTabsAndKeepOne([url]);

      const completes = await cancelCard(conversation, url, "auto_cancel");

      Assert.equal(completes.length, 1, "auto_cancel: one complete");
      Assert.equal(
        completes[0].extra.result,
        "cancelled",
        "auto_cancel: result is cancelled"
      );
      Assert.equal(
        completes[0].extra.error,
        "auto_cancel",
        "auto_cancel: error distinguishes the cancel kind"
      );
    });
  });

  // `autoCancelActiveConfirmation` builds its own cancel update
  describe("when a newer request supersedes a card", () => {
    it("records the action of a close_tabs card", async () => {
      const url = "https://example.com/auto-cancel-close_tabs";
      await openTabsAndKeepOne([url]);

      const { uiData, responses, completes } = await autoCancelCard(
        conversation,
        "close_tabs",
        url
      );

      Assert.equal(
        uiData.uiType,
        UI_TYPES.WEBSITE_CONFIRMATION,
        "close_tabs: deferred to a card"
      );
      Assert.equal(responses.length, 1, "close_tabs: one prompt response");
      Assert.equal(
        responses[0].extra.action,
        "close_tabs",
        "close_tabs: the response names the superseded card's action"
      );
      Assert.equal(completes.length, 1, "close_tabs: one complete");
      Assert.equal(
        completes[0].extra.action,
        "close_tabs",
        "close_tabs: the complete agrees with the response"
      );
      Assert.equal(
        completes[0].extra.error,
        "auto_cancel",
        "close_tabs: recorded as an auto cancel"
      );
    });

    it("records the action of a group_tabs card", async () => {
      const url = "https://example.com/auto-cancel-group_tabs";
      await openTabsAndKeepOne([url]);

      const { uiData, responses, completes } = await autoCancelCard(
        conversation,
        "group_tabs",
        url
      );

      Assert.equal(
        uiData.uiType,
        UI_TYPES.TAB_GROUP_CONFIRMATION,
        "group_tabs: deferred to a card"
      );
      Assert.equal(responses.length, 1, "group_tabs: one prompt response");
      Assert.equal(
        responses[0].extra.action,
        "group_tabs",
        "group_tabs: the response names the superseded card's action"
      );
      Assert.equal(completes.length, 1, "group_tabs: one complete");
      Assert.equal(
        completes[0].extra.action,
        "group_tabs",
        "group_tabs: the complete agrees with the response"
      );
      Assert.equal(
        completes[0].extra.error,
        "auto_cancel",
        "group_tabs: recorded as an auto cancel"
      );
    });
  });

  // Some offered tabs are not available by confirmation time.
  it("records a partial success when some offered tabs closed first", async () => {
    const urlA = "https://example.com/tab-partial-ok";
    const urlB = "https://example.com/tab-partial-gone";
    const toolCallId = "tab-partial";
    const [, tabB] = await openTabsAndKeepOne([urlA, urlB]);

    const { completes } = await captureFunnel(conversation, async () => {
      const { uiData } = await askToCloseTabs(
        conversation,
        [urlA, urlB],
        toolCallId
      );
      const selectedTabs = offeredTabs(uiData);
      Assert.equal(selectedTabs.length, 2, "Both tabs were offered");
      // The user closes one of the tabs offered before confirming.
      BrowserTestUtils.removeTab(tabB, { skipSessionStore: true });
      await updateCard(conversation, uiData, toolCallId, {
        updateType: "confirmation-tab-selection",
        updateData: { selectedTabs },
      });
    });

    Assert.equal(completes.length, 1, "Records one complete");
    Assert.equal(
      completes[0].extra.result,
      "partial_success",
      "One of two selected tabs closed is a partial success"
    );
    Assert.equal(
      completes[0].extra.tabs_affected,
      "1",
      "Only the surviving tab was closed"
    );
    Assert.equal(
      completes[0].extra.error,
      "some_tabs_failed_to_close",
      "Names the partial-failure code"
    );
  });

  // All offered tabs are not available by confirmation time.
  it("records an error when every offered tab closed first", async () => {
    const urlA = "https://example.com/funnel-total-a";
    const urlB = "https://example.com/funnel-total-b";
    const toolCallId = "funnel-total";
    const [tabA, tabB] = await openTabsAndKeepOne([urlA, urlB]);

    const { completes } = await captureFunnel(conversation, async () => {
      const { uiData } = await askToCloseTabs(
        conversation,
        [urlA, urlB],
        toolCallId
      );
      BrowserTestUtils.removeTab(tabA, { skipSessionStore: true });
      BrowserTestUtils.removeTab(tabB, { skipSessionStore: true });
      await updateCard(conversation, uiData, toolCallId, {
        updateType: "confirmation-tab-selection",
        updateData: { selectedTabs: offeredTabs(uiData) },
      });
    });

    Assert.equal(completes.length, 1, "Records one complete");
    Assert.equal(
      completes[0].extra.result,
      "error",
      "No tab closed is an error, not a partial success"
    );
    Assert.equal(completes[0].extra.tabs_affected, "0", "No tabs affected");
    Assert.equal(
      completes[0].extra.undo_available,
      "false",
      "Nothing to undo when nothing closed"
    );
  });

  it("records no complete for opening tabs", async () => {
    const url = "https://example.com/funnel-open";
    const toolCallId = "funnel-open";
    const tab = await BrowserTestUtils.openNewForegroundTab(
      page.win.gBrowser,
      url
    );
    ToolUI.registerTabKeys(
      toolCallId,
      new Map([["tok-open", tab.permanentKey]])
    );
    const message = conversation.addAssistantMessage("text", "Confirm?");
    message.toolUIData = {
      toolCallId,
      uiType: UI_TYPES.TAB_GROUP_CONFIRMATION,
      properties: { actionType: "open_tabs" },
    };

    const { submits, completes } = await captureFunnel(conversation, () =>
      ToolUI.handleUpdate(
        {
          messageId: message.id,
          toolCallId,
          updateType: "confirm-open-and-group-tabs-selection",
          updateData: { selectedTabs: [{ token: "tok-open", url }] },
        },
        conversation,
        page.win,
        "sidebar"
      )
    );

    Assert.equal(submits.length, 0, "No submit: manage_tabs never ran");
    Assert.equal(completes.length, 0, "Records no complete");
  });

  it("records a partial failure for a tab that is already closing", async () => {
    const ok = "https://example.com/funnel-closing-ok";
    const closing = "https://example.com/funnel-closing-busy";
    const toolCallId = "funnel-closing";
    const [, busy] = await openTabsAndKeepOne([ok, closing]);

    const { completes } = await captureFunnel(conversation, async () => {
      const { uiData } = await askToCloseTabs(
        conversation,
        [ok, closing],
        toolCallId
      );
      // Mark the tab as closing without removing it, so it is still
      // resolvable by permanentKey but rejected by the service's validation.
      busy.closing = true;
      onTestFinished(() => {
        busy.closing = false;
      });
      await updateCard(conversation, uiData, toolCallId, {
        updateType: "confirmation-tab-selection",
        updateData: { selectedTabs: offeredTabs(uiData) },
      });
    });

    Assert.equal(completes.length, 1, "Records one complete");
    Assert.equal(
      completes[0].extra.result,
      "partial_success",
      "An already-closing tab is a real per-tab failure"
    );
    Assert.equal(
      completes[0].extra.tabs_affected,
      "1",
      "Only the healthy tab closed"
    );
    Assert.strictEqual(
      completes[0].extra.undo_available,
      "true",
      "The successful close still offers undo"
    );
  });

  it("records one prompt per confirmation card type", async () => {
    const telemetryData = {
      location: "sidebar",
      chat_id: conversation.id,
      message_seq: 1,
    };

    ToolUITelemetry.recordPromptDisplay(
      { uiType: UI_TYPES.WEBSITE_CONFIRMATION, properties: { tabs: [{}, {}] } },
      telemetryData
    );
    ToolUITelemetry.recordPromptDisplay(
      { uiType: UI_TYPES.TAB_GROUP_CONFIRMATION, properties: { tabs: [{}] } },
      telemetryData
    );
    ToolUITelemetry.recordPromptDisplay(
      {
        uiType: UI_TYPES.TAB_GROUP_CONFIRMATION,
        properties: { actionType: "open_tabs", tabs: [{}] },
      },
      telemetryData
    );
    ToolUITelemetry.recordPromptDisplay(
      { uiType: UI_TYPES.AI_ACTION_RESULT, properties: {} },
      telemetryData
    );
    await Services.fog.testFlushAllChildren();

    const prompts = eventsFor(
      Glean.smartWindow.browserActionPrompt,
      conversation
    );
    Assert.deepEqual(
      prompts.map(prompt => prompt.extra.action),
      ["close_tabs", "group_tabs", "open_tabs"],
      "One prompt per confirmation type, and none for a result card"
    );
    Assert.equal(prompts[0].extra.candidates, "2", "Counts candidate tabs");
  });

  it("records one prompt per card", async () => {
    Services.fog.testResetFOG();
    const chatId = Services.uuid.generateUUID().toString();
    const otherChatId = Services.uuid.generateUUID().toString();
    const card = {
      uiType: UI_TYPES.TAB_GROUP_CONFIRMATION,
      toolCallId: "resume-activity-memory-1",
      properties: { actionType: "open_tabs", tabs: [{}] },
    };
    const telemetryData = {
      location: "fullpage",
      chat_id: chatId,
      message_seq: 1,
    };

    for (let chunk = 0; chunk < 5; chunk++) {
      ToolUITelemetry.recordPromptDisplay(card, telemetryData);
    }
    ToolUITelemetry.recordPromptDisplay(card, {
      ...telemetryData,
      chat_id: otherChatId,
    });
    await Services.fog.testFlushAllChildren();

    const prompts = Glean.smartWindow.browserActionPrompt.testGetValue() ?? [];
    Assert.deepEqual(
      prompts.map(prompt => prompt.extra.chat_id),
      [chatId, otherChatId],
      "One prompt per card, even when the same toolCallId shows in another chat"
    );
  });

  it("records no funnel for an unknown action", async () => {
    const url = "https://example.com/funnel-unknown";
    await BrowserTestUtils.openNewForegroundTab(page.win.gBrowser, url);

    const { submits, completes } = await captureFunnel(conversation, () =>
      manageTabs(
        {
          action: "delete_history",
          ask_confirmation: true,
          url_tokens: [url],
        },
        conversation,
        "sidebar",
        "test-model",
        "funnel-unknown"
      )
    );

    Assert.equal(submits.length, 0, "An invented action is refused first");
    Assert.equal(completes.length, 0, "Records no complete");
  });
});

/**
 * Opens a tab for each URL, then one more tab that no test acts on.
 *
 * @param {string[]} urls
 * @returns {Promise<MozTabbrowserTab[]>} The tabs of the URLs
 */
async function openTabsAndKeepOne(urls) {
  const tabs = [];
  for (const url of urls) {
    tabs.push(
      await BrowserTestUtils.openNewForegroundTab(page.win.gBrowser, url)
    );
  }
  await BrowserTestUtils.openNewForegroundTab(page.win.gBrowser, KEEP_URL);
  return tabs;
}

/**
 * @param {object} metric - A Glean event metric
 * @param {ChatConversation} conversation
 * @returns {Array<object>} The events the conversation recorded
 */
function eventsFor(metric, conversation) {
  return (metric.testGetValue() ?? []).filter(
    ({ extra }) => extra.chat_id === conversation.id
  );
}

/**
 * Runs `task` and returns the funnel events the conversation recorded.
 *
 * @param {ChatConversation} conversation
 * @param {Function} task
 * @returns {Promise<{submits: Array<object>, completes: Array<object>}>}
 */
async function captureFunnel(conversation, task) {
  await task();
  await Services.fog.testFlushAllChildren();
  return {
    submits: eventsFor(Glean.smartWindow.browserActionSubmit, conversation),
    completes: eventsFor(Glean.smartWindow.browserActionComplete, conversation),
  };
}

/**
 * Has manage_tabs ask for confirmation before closing the tabs.
 *
 * @param {ChatConversation} conversation
 * @param {string[]} urls - The tabs to close
 * @param {string} toolCallId
 * @returns {Promise<object>} The tool's result, with the card's uiData
 */
function askToCloseTabs(conversation, urls, toolCallId) {
  return manageTabs(
    { action: "close_tabs", ask_confirmation: true, url_tokens: urls },
    conversation,
    "sidebar",
    "test-model",
    toolCallId
  );
}

/**
 * @param {object} uiData - The card's uiData
 * @returns {Array<{token: string, url: string}>} The tabs the card offers
 */
function offeredTabs(uiData) {
  return uiData.properties.tabs.map(({ token, url }) => ({ token, url }));
}

/**
 * Shows the card in a message and sends the card's update for it.
 *
 * @param {ChatConversation} conversation
 * @param {object} uiData - The card's uiData
 * @param {string} toolCallId
 * @param {{updateType: string, updateData: object}} update
 * @returns {Promise<object>} The message showing the card
 */
async function updateCard(conversation, uiData, toolCallId, update) {
  const message = conversation.addAssistantMessage("text", "Confirm?");
  message.toolUIData = { toolCallId, uiType: uiData.uiType };
  await ToolUI.handleUpdate(
    { messageId: message.id, toolCallId, ...update },
    conversation,
    page.win,
    "sidebar"
  );
  return message;
}

/**
 * Has the user or Smart Window cancel a close_tabs card.
 *
 * @param {ChatConversation} conversation
 * @param {string} url - The tab the card offers
 * @param {"user_action"|"auto_cancel"} reason
 * @returns {Promise<Array<object>>} The complete events recorded
 */
async function cancelCard(conversation, url, reason) {
  const toolCallId = `tab-${reason}`;
  const { completes } = await captureFunnel(conversation, async () => {
    const { uiData } = await askToCloseTabs(conversation, [url], toolCallId);
    await updateCard(conversation, uiData, toolCallId, {
      updateType: "cancel-tab-selection",
      updateData: { reason, actionType: "close_tabs" },
    });
  });
  return completes;
}

/**
 * Shows a card for the action and cancels it as a newer request would.
 *
 * @param {ChatConversation} conversation
 * @param {"close_tabs"|"group_tabs"} action
 * @param {string} url - The tab the card offers
 * @returns {Promise<{uiData: object, responses: Array<object>, completes: Array<object>}>}
 *   The card's uiData and the events recorded
 */
async function autoCancelCard(conversation, action, url) {
  const toolCallId = `auto-cancel-${action}`;
  const { uiData } = await manageTabs(
    {
      action,
      ask_confirmation: true,
      url_tokens: [url],
      label: "Auto Cancel Group",
    },
    conversation,
    "sidebar",
    "test-model",
    toolCallId
  );
  const message = conversation.addAssistantMessage("text", "Confirm?");
  message.toolUIData = { toolCallId, uiType: uiData.uiType };

  await ToolUI.autoCancelActiveConfirmation(conversation, page.win, "sidebar");
  await Services.fog.testFlushAllChildren();

  return {
    uiData,
    responses: eventsFor(
      Glean.smartWindow.browserActionPromptResponse,
      conversation
    ),
    completes: eventsFor(Glean.smartWindow.browserActionComplete, conversation),
  };
}
