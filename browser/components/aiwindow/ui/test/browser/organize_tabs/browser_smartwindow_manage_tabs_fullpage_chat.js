/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * manage_tabs requests made from a fullpage chat, with only the model mocked.
 */

const { GROUP_TABS, manageTabsAction } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/ManageTabs.sys.mjs"
);

let server;

useFilePrefs([["dom.security.https_first", false]]);

add_setup(async function () {
  Services.fog.testResetFOG();
});

describe("manage_tabs from a full-page chat", () => {
  const page = useSharedAIWindow({ engine: true });
  let chatTab;
  let browser;

  add_setup(async function () {
    server = await MLTestUtils.serveSharedHTMLInTab({
      browser: page.win.gBrowser,
    });
    registerCleanupFunction(() => server.cleanup());
  });

  beforeEach(async () => {
    chatTab = page.win.gBrowser.selectedTab;
    browser = page.browser;
  });

  // Without a card nobody can choose the chat tab, so grouping one tab must
  // leave it out.
  it("leaves the chat tab out of a group made without a card", async () => {
    const requested = await server.openTab({ title: "Requested tab" });
    await server.openTab({ title: "Other tab" });
    page.win.gBrowser.selectedTab = chatTab;

    const { conversation, request, respond } = await askWithOpenTabs(
      browser,
      page.engine
    );

    // A real model can only use tokens from get_open_tabs.
    const requestedToken = conversation.urlToToken.get(requested.url);
    Assert.ok(
      requestedToken && JSON.stringify(request.args).includes(requestedToken),
      "The requested tab reaches the model"
    );
    Assert.ok(
      !manageTabsParameters(request).include_chat_tab,
      "include_chat_tab is not offered while its pref is off"
    );

    respond(
      manageTabsCall("call_group_tabs", {
        action: "group_tabs",
        ask_confirmation: false,
        include_chat_tab: true,
        url_tokens: [`§url_token: ${requestedToken}§`],
        label: "Tabs",
      })
    );

    await waitForChange(
      page.win.gBrowser.tabContainer,
      () => requested.tab.group,
      "The requested tab is grouped"
    );
    Assert.deepEqual(
      requested.tab.group.tabs,
      [requested.tab],
      "The group holds only the requested tab"
    );
    Assert.ok(!chatTab.group, "The chat tab is not grouped");
  });

  // Only the user knows whether the chat belongs in the group, so the card
  // offers it unticked. The model is never told about it.
  it("offers the chat tab unticked on a group card", async () => {
    const requested = await server.openTab({ title: "Requested tab" });
    await server.openTab({ title: "Other tab" });
    page.win.gBrowser.selectedTab = chatTab;
    const { conversation, respond } = await askWithOpenTabs(
      browser,
      page.engine
    );
    const requestedToken = conversation.urlToToken.get(requested.url);

    respond(
      manageTabsCall("call_group_tabs", {
        action: "group_tabs",
        ask_confirmation: true,
        url_tokens: [`§url_token: ${requestedToken}§`],
        label: "Tabs",
      })
    );

    const aichatBrowser = await getAichatBrowser(browser);
    const rows = await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const root = content.document.querySelector("ai-chat-content").shadowRoot;
      await ContentTaskUtils.waitForMutationCondition(
        root,
        { childList: true, subtree: true },
        () => root.querySelector("ai-website-confirmation")
      );
      const card = root.querySelector("ai-website-confirmation");
      await card.updateComplete;
      return Array.from(
        card.shadowRoot.querySelectorAll("ai-website-select"),
        ({ wrappedJSObject: row }) => ({ url: row.url, checked: row.checked })
      );
    });
    Assert.deepEqual(
      rows,
      [
        { url: requested.url, checked: true },
        { url: AIWINDOW_URL, checked: false },
      ],
      "Only the requested tab is ticked"
    );

    await confirmTabGroup(aichatBrowser, { chatTab });

    await waitForChange(
      page.win.gBrowser.tabContainer,
      () => requested.tab.group,
      "The requested tab is grouped"
    );
    const groupTabs = requested.tab.group.tabs;
    Assert.ok(
      groupTabs.length == 2 && groupTabs.includes(chatTab),
      "The group holds the requested and the chat tab"
    );

    await typeInSmartbar(browser, "hello");
    await submitSmartbar(browser);

    const { request } = await page.engine.captureRequest({
      purpose: "chat",
    });
    Assert.ok(
      JSON.stringify(request.args).includes(requestedToken),
      "The model is told about the requested tab"
    );
    Assert.ok(
      !JSON.stringify(request.args).includes(AIWINDOW_URL),
      "The model is not told about the chat tab"
    );
  });

  it("offers the chat tab ticked when the call includes it", async () => {
    const requested = await server.openTab({ title: "Requested tab" });
    page.win.gBrowser.selectedTab = chatTab;
    const { conversation } = browser.contentDocument.querySelector("ai-window");
    conversation.addUserMessage("Group these tabs");

    const { toolResult, uiData } = await manageTabsAction(
      {
        action: GROUP_TABS,
        validUrls: new Set([requested.url]),
        ask_confirmation: true,
        include_chat_tab: true,
        label: "Tabs",
        toolCallId: "call_group_tabs",
      },
      conversation
    );

    const chatRow = uiData.properties.tabs.find(tab => tab.isChatTab);
    Assert.ok(chatRow.checked, "The chat tab is offered ticked");
    Assert.equal(
      toolResult.selectedTabs.length,
      1,
      "The model is not told about the chat tab"
    );
  });

  describe("when include_chat_tab is offered", () => {
    usePrefs([["browser.smartwindow.manageTabs.includeChatTab", true]]);

    // A chat about the same topic belongs in the group, so the model can
    // include it even without a card.
    it("groups the chat tab when the model includes it", async () => {
      const requested = await server.openTab({ title: "Requested tab" });
      const other = await server.openTab({ title: "Other tab" });
      page.win.gBrowser.selectedTab = chatTab;

      const { conversation, request, respond } = await askWithOpenTabs(
        browser,
        page.engine
      );

      Assert.ok(
        manageTabsParameters(request).include_chat_tab,
        "include_chat_tab is offered while its pref is on"
      );
      const requestedToken = conversation.urlToToken.get(requested.url);

      respond(
        manageTabsCall("call_group_with_chat", {
          action: "group_tabs",
          ask_confirmation: false,
          include_chat_tab: true,
          url_tokens: [`§url_token: ${requestedToken}§`],
          label: "Tabs",
        })
      );

      await waitForChange(
        page.win.gBrowser.tabContainer,
        () => requested.tab.group,
        "The requested tab is grouped"
      );
      const groupTabs = requested.tab.group.tabs;
      Assert.ok(
        groupTabs.length == 2 && groupTabs.includes(chatTab),
        "The group holds the requested and the chat tab"
      );
      Assert.ok(!other.tab.group, "The other tab is not grouped");

      await typeInSmartbar(browser, "hello");
      await submitSmartbar(browser);

      const followUp = await page.engine.captureRequest({
        purpose: "chat",
      });
      Assert.ok(
        JSON.stringify(followUp.request.args).includes(requestedToken),
        "The model is told about the requested tab"
      );
      Assert.ok(
        !JSON.stringify(followUp.request.args).includes(AIWINDOW_URL),
        "The model is not told about the chat tab"
      );
    });
  });

  // If a manage_tabs call fails we show no card. Let the model reply with what
  // went wrong.
  it("lets the model reply when manage_tabs fails", async () => {
    const requested = await server.openTab({ title: "Requested tab" });
    page.win.gBrowser.selectedTab = chatTab;
    const { conversation, respond } = await askWithOpenTabs(
      browser,
      page.engine
    );
    const requestedToken = conversation.urlToToken.get(requested.url);
    // Tab was closed after submission, but before a reply.
    BrowserTestUtils.removeTab(requested.tab, { skipSessionStore: true });

    respond(
      manageTabsCall("call_close_tabs", {
        action: "close_tabs",
        ask_confirmation: true,
        url_tokens: [`§url_token: ${requestedToken}§`],
      })
    );

    const followUp = await captureFollowUpRequest(page.engine, browser);
    Assert.ok(
      JSON.stringify(followUp.request.args).includes(
        "None of the provided URL tokens match an open tab"
      ),
      "The model is told no tab matched"
    );

    const reply = "Reply from mock.";
    const rendered = promiseReplyRendered(browser, reply);
    followUp.respond(reply);
    await rendered;

    await assertReplyShown(browser, reply);
  });

  it("ends the turn without a follow-up while a card is shown", async () => {
    const requested = await server.openTab({ title: "Requested tab" });
    page.win.gBrowser.selectedTab = chatTab;
    const { conversation, respond } = await askWithOpenTabs(
      browser,
      page.engine
    );
    const requestedToken = conversation.urlToToken.get(requested.url);

    respond(
      manageTabsCall("call_close_tabs", {
        action: "close_tabs",
        ask_confirmation: true,
        url_tokens: [`§url_token: ${requestedToken}§`],
      })
    );

    await Assert.rejects(
      captureFollowUpRequest(page.engine, browser),
      /Generation ended without a follow-up request/,
      "The model gets no further turn while the card is shown"
    );
  });

  // A model that leaves out ask_confirmation must not close tabs unasked.
  it("asks first when close_tabs leaves out ask_confirmation", async () => {
    const requested = await server.openTab({ title: "Requested tab" });
    page.win.gBrowser.selectedTab = chatTab;
    const { conversation, respond } = await askWithOpenTabs(
      browser,
      page.engine
    );
    const requestedToken = conversation.urlToToken.get(requested.url);

    respond(
      manageTabsCall("call_close_tabs", {
        action: "close_tabs",
        url_tokens: [`§url_token: ${requestedToken}§`],
      })
    );

    const aichatBrowser = await getAichatBrowser(browser);
    const rows = await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const card = await ContentTaskUtils.waitForCondition(
        () =>
          content.document
            .querySelector("ai-chat-content")
            ?.shadowRoot?.querySelector("ai-website-confirmation"),
        "Wait for the close card"
      );
      await card.updateComplete;
      return Array.from(
        card.shadowRoot.querySelectorAll("ai-website-select"),
        ({ wrappedJSObject: row }) => row.url
      );
    });
    Assert.ok(
      rows.includes(requested.url),
      "The user is asked to confirm closing the requested tab"
    );
    Assert.ok(
      page.win.gBrowser.tabs.includes(requested.tab),
      "The requested tab stays open until the user confirms"
    );
  });

  // The model did not receive any context for the current tab and asking to
  // close it fails: The user should still receive a reply.
  it("replies when asked to close the full-page chat tab", async () => {
    Assert.deepEqual(
      page.win.gBrowser.tabs,
      [chatTab],
      "Only the chat tab is open"
    );
    const { conversation, openTabsResult, request, respond } =
      await askWithOpenTabs(browser, page.engine);
    Assert.deepEqual(
      openTabsResult.content.body.tabs,
      [],
      "get_open_tabs leaves the chat tab out"
    );
    Assert.ok(
      !JSON.stringify(request.args).includes(AIWINDOW_URL) &&
        !conversation.urlToToken.size,
      "The model receives no URL or token for the chat tab"
    );

    respond(
      manageTabsCall("call_close_active_tab", {
        action: "close_tabs",
        ask_confirmation: true,
        url_tokens: ["§url_token: ACTIVE_TAB§"],
      })
    );

    const followUp = await captureFollowUpRequest(page.engine, browser);
    Assert.ok(
      JSON.stringify(followUp.request.args).includes(
        "No valid URLs were provided to manage_tabs"
      ),
      "The model is told why nothing was closed"
    );

    const reply = "Reply from mock.";
    const rendered = promiseReplyRendered(browser, reply);
    followUp.respond(reply);
    await rendered;

    await assertReplyShown(browser, reply);
    Assert.ok(
      page.win.gBrowser.tabs.includes(chatTab) && !chatTab.closing,
      "The chat tab stays open"
    );
  });

  it("unpins grouped tabs and pins them again on undo", async () => {
    const first = await server.openTab({ title: "Pinned tab" });
    const second = await server.openTab({ title: "Other pinned tab" });
    await pinTabFromContextMenu(first.tab);
    await pinTabFromContextMenu(second.tab);
    await pinTabFromContextMenu(chatTab);
    page.win.gBrowser.selectedTab = chatTab;
    const aichatBrowser = await requestGroupTabs(browser, page.engine, [
      first.url,
      second.url,
    ]);

    await confirmTabGroup(aichatBrowser, { chatTab });

    await waitForChange(
      page.win.gBrowser.tabContainer,
      () => first.tab.group,
      "The pinned tabs are grouped"
    );
    const groupTabs = first.tab.group.tabs;
    Assert.equal(groupTabs.length, 3, "The group holds three tabs");
    Assert.ok(
      groupTabs.includes(second.tab) && groupTabs.includes(chatTab),
      "The group holds the pinned tabs and the checked chat tab"
    );
    Assert.ok(
      !first.tab.pinned && !second.tab.pinned && !chatTab.pinned,
      "The grouped tabs are unpinned"
    );

    await undoTabGroup(aichatBrowser);

    await Promise.all(
      [first.tab, second.tab, chatTab].map(tab =>
        waitForAttribute(
          tab,
          "pinned",
          () => tab.pinned,
          "Undo pins the tab again"
        )
      )
    );
    Assert.ok(
      !first.tab.group && !second.tab.group && !chatTab.group,
      "Undo ungroups the tabs"
    );
  });

  it("moves grouped tabs into the new group and back on undo", async () => {
    const grouped = await server.openTab({ title: "Grouped tab" });
    const ungrouped = await server.openTab({ title: "Ungrouped tab" });
    const kept = await server.openTab({ title: "Kept tab" });
    const lone = await server.openTab({ title: "Lone tab" });
    const oldGroup = page.win.gBrowser.addTabGroup([grouped.tab, kept.tab], {
      label: "Old group",
    });
    const loneGroup = page.win.gBrowser.addTabGroup([lone.tab], {
      label: "Lone group",
    });
    page.win.gBrowser.selectedTab = chatTab;
    const aichatBrowser = await requestGroupTabs(browser, page.engine, [
      grouped.url,
      lone.url,
      ungrouped.url,
    ]);

    await confirmTabGroup(aichatBrowser);

    await waitForChange(
      page.win.gBrowser.tabContainer,
      () => ungrouped.tab.group,
      "The ungrouped tab is grouped"
    );
    const { conversationId } =
      browser.contentDocument.querySelector("ai-window");
    const [prompt] = (
      Glean.smartWindow.browserActionPrompt.testGetValue() ?? []
    ).filter(({ extra }) => extra.chat_id === conversationId);
    Assert.equal(
      prompt.extra.reason,
      "grouped_tab",
      "The card was shown for the grouped tabs"
    );
    const newGroup = ungrouped.tab.group;
    Assert.notEqual(newGroup, oldGroup, "A new group is created");
    Assert.equal(newGroup.tabs.length, 3, "The new group holds three tabs");
    Assert.ok(
      newGroup.tabs.includes(grouped.tab) && newGroup.tabs.includes(lone.tab),
      "The grouped tabs moved into the new group"
    );
    Assert.deepEqual(
      oldGroup.tabs,
      [kept.tab],
      "The old group keeps its other tab"
    );
    await waitForChange(
      page.win.gBrowser.tabContainer,
      () => !loneGroup.isConnected,
      "The emptied group is removed"
    );

    await undoTabGroup(aichatBrowser);

    await waitForChange(
      page.win.gBrowser.tabContainer,
      () => !ungrouped.tab.group,
      "Undo ungroups the new group"
    );
    Assert.equal(grouped.tab.group, oldGroup, "Undo moves a tab back");
    Assert.deepEqual(
      [lone.tab.group.id, lone.tab.group.label, lone.tab.group.color],
      [loneGroup.id, loneGroup.label, loneGroup.color],
      "Undo recreates the removed group"
    );
  });
});

/**
 * Sends a message from the chat and answers it with a get_open_tabs call.
 *
 * @param {MozBrowser} browser - The chat tab's browser
 * @param {MockEngineManager} mockEngineManager
 * @returns {Promise<{conversation: ChatConversation, openTabsResult: object, request: object, respond: Function}>}
 *   The chat's conversation, the get_open_tabs result, and the request that
 *   follows it with how to answer it
 */
async function askWithOpenTabs(browser, mockEngineManager) {
  await getAichatBrowser(browser);
  await typeInSmartbar(browser, "hello");
  await submitSmartbar(browser);
  const { conversation } = browser.contentDocument.querySelector("ai-window");
  const openTabsResult = await triggerGetOpenTabsToolCall({
    mockEngineManager,
    conversation,
    callId: "call_get_open_tabs",
  });
  const { request, respond } = await mockEngineManager.captureRequest({
    purpose: "chat",
  });
  return { conversation, openTabsResult, request, respond };
}

/**
 * @param {string} id - The tool call id
 * @param {object} args - The manage_tabs arguments
 * @returns {object} A model reply that calls manage_tabs
 */
function manageTabsCall(id, args) {
  return {
    text: "",
    tokens: null,
    isPrompt: false,
    toolCalls: [
      {
        id,
        function: { name: "manage_tabs", arguments: JSON.stringify(args) },
      },
    ],
  };
}

/**
 * @param {object} request - A captured chat request
 * @returns {object} The parameters manage_tabs is offered with
 */
function manageTabsParameters(request) {
  return request.tools.find(tool => tool.function.name === "manage_tabs")
    .function.parameters.properties;
}

/**
 * Resolves with the next chat request or rejects if generation ends first.
 *
 * @param {MockEngineManager} mockEngineManager
 * @param {MozBrowser} browser
 */
async function captureFollowUpRequest(mockEngineManager, browser) {
  const inputCta = browser.contentDocument
    .querySelector("ai-window")
    .smartbar.querySelector("input-cta");
  return Promise.race([
    mockEngineManager.captureRequest({ purpose: "chat" }),
    waitForAttribute(
      inputCta,
      "action",
      () => inputCta.getAttribute("action") !== "stop",
      "Generation ends"
    ).then(() => {
      throw new Error("Generation ended without a follow-up request");
    }),
  ]);
}

/**
 * @param {MozBrowser} browser - The chat tab's browser.
 * @param {string} reply - The expected assistant reply.
 * @returns {Promise<Event>} The render acknowledgement for the expected reply.
 */
function promiseReplyRendered(browser, reply) {
  const aiWindow = AIWindowUI.findAiWindow(browser);
  const { conversation, conversationId } = aiWindow;
  return BrowserTestUtils.waitForEvent(
    aiWindow,
    AIWINDOW_EVENT.ASSISTANT_MESSAGE_RENDERED,
    false,
    ({ detail }) =>
      detail.conversationId === conversationId &&
      conversation.messages.some(
        message =>
          message.id === detail.messageId && message.content.body === reply
      )
  );
}

/**
 * Checks the rendered assistant reply.
 *
 * @param {MozBrowser} browser - The chat tab's browser
 * @param {string} reply
 */
async function assertReplyShown(browser, reply) {
  const aichatBrowser = await getAichatBrowser(browser);
  await SpecialPowers.spawn(aichatBrowser, [reply], text => {
    const chatRoot =
      content.document.querySelector("ai-chat-content").shadowRoot;
    Assert.ok(
      [...chatRoot.querySelectorAll("ai-chat-message")].some(
        message =>
          message.wrappedJSObject.role === "assistant" &&
          message.wrappedJSObject.message === text &&
          message.shadowRoot.querySelector(".message-assistant, .message-user")
      ),
      "The expected reply is shown in the chat"
    );
  });
}

/**
 * Pins a tab through the context menu.
 *
 * @param {MozTabbrowserTab} tab
 */
async function pinTabFromContextMenu(tab) {
  const tabWin = tab.documentGlobal;
  const menu = tabWin.document.getElementById("tabContextMenu");
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  EventUtils.synthesizeMouseAtCenter(
    tab,
    { type: "contextmenu", button: 2 },
    tabWin
  );
  await shown;
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  menu.activateItem(tabWin.document.getElementById("context_pinTab"));
  await hidden;
  await waitForAttribute(tab, "pinned", () => tab.pinned, "The tab is pinned");
}

/**
 * Send a tab group request from the chat tab.
 *
 * @param {MozBrowser} browser - The chat tab's browser
 * @param {MockEngineManager} mockEngineManager
 * @param {Array<string>} urls
 * @returns {Promise<MozBrowser>} The browser containing the chat
 */
async function requestGroupTabs(browser, mockEngineManager, urls) {
  const { conversation, respond } = await askWithOpenTabs(
    browser,
    mockEngineManager
  );
  respond(
    manageTabsCall("call_group_tabs", {
      action: "group_tabs",
      ask_confirmation: false,
      url_tokens: urls.map(
        url => `§url_token: ${conversation.urlToToken.get(url)}§`
      ),
      label: "Tabs",
    })
  );
  return getAichatBrowser(browser);
}

/**
 * Wait for the tab group card and confirm it.
 *
 * @param {MozBrowser} aichatBrowser
 * @param {object} [options]
 * @param {MozTabbrowserTab} [options.chatTab] - Chat tab to tick
 */
async function confirmTabGroup(aichatBrowser, { chatTab = null } = {}) {
  if (chatTab) {
    const inputCta = chatTab.linkedBrowser.contentDocument
      .querySelector("ai-window")
      .smartbar.querySelector("input-cta");
    await waitForAttribute(
      inputCta,
      "action",
      () => inputCta.getAttribute("action") !== "stop",
      "Generation ends"
    );
  }
  await SpecialPowers.spawn(
    aichatBrowser,
    [chatTab && AIWINDOW_URL],
    async chatUrl => {
      const root = content.document.querySelector("ai-chat-content").shadowRoot;
      await ContentTaskUtils.waitForMutationCondition(
        root,
        { childList: true, subtree: true },
        () => root.querySelector("ai-website-confirmation")
      );
      const card = root.querySelector("ai-website-confirmation");
      await card.updateComplete;
      if (chatUrl) {
        const chatRow = Array.from(
          card.shadowRoot.querySelectorAll("ai-website-select")
        ).find(row => row.wrappedJSObject.url === chatUrl);
        chatRow.shadowRoot
          .querySelector("moz-checkbox")
          .shadowRoot.querySelector("input")
          .click();
        await ContentTaskUtils.waitForMutationCondition(
          chatRow,
          { attributes: true, attributeFilter: ["checked"] },
          () => chatRow.hasAttribute("checked")
        );
        await card.updateComplete;
      }
      card.shadowRoot.querySelector("moz-button[type='primary']").click();
    }
  );
}

/**
 * Wait for the undo button and click it.
 *
 * @param {MozBrowser} aichatBrowser
 */
async function undoTabGroup(aichatBrowser) {
  await SpecialPowers.spawn(aichatBrowser, [], async () => {
    const root = content.document.querySelector("ai-chat-content").shadowRoot;
    await ContentTaskUtils.waitForMutationCondition(
      root,
      { childList: true, subtree: true },
      () => root.querySelector("ai-action-confirmation")
    );
    const card = root.querySelector("ai-action-confirmation");
    await card.updateComplete;
    card.shadowRoot.querySelector(".action-confirmation-undo").click();
  });
}
