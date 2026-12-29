/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ChatConversation } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
);
const { AIWINDOW_EVENT, MESSAGE_ROLE } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs"
);
const { Chat } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Chat.sys.mjs"
);
const { Conversation } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs"
);
const { MemoryStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/MemoryStore.sys.mjs"
);
const { MODEL_FEATURES, SERVICE_TYPES, PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);

const { PlacesTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PlacesTestUtils.sys.mjs"
);
const { MockEngineManager, promptRecordVersion } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { AIWindowUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs"
);
const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
);
const { IntentClassifier } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/IntentClassifier.sys.mjs"
);
const { GetPageContentTool } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/GetPageContentTool.sys.mjs"
);
const { _setRemoteClientForTesting, _clearRemoteClientForTesting } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
  );
const { _setLoadPromptForTesting } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
);

const TEST_MODEL = "test-model";

function getLastAssistantResponse(conversation) {
  return conversation.messages
    .filter(m => m.role == MESSAGE_ROLE.ASSISTANT)
    .filter(m => m.content.type === "text")
    .at(-1);
}

add_task(async function test_chat_tool_call_get_open_tabs() {
  const { AIWindow } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs"
  );

  // Stubbing the isAIWindowActive check to allow tool calls to work in the test environment
  // Using a real AIWindow interferes with the openAIEngine
  // The stub will make the code think the current window is the active AIWindow which allows get_open_tabs to work
  const isAIWindowActiveStub = sinon
    .stub(AIWindow, "isAIWindowActive")
    .callsFake(win => win === window);

  const mockEngineManager = new MockEngineManager();
  let tab1, tab2;
  try {
    tab1 = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      "https://example.com/one",
      true
    );
    tab2 = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      "https://example.com/two",
      true
    );

    const engine = await openAIEngine.build({
      model: TEST_MODEL,
      serviceType: SERVICE_TYPES.AI,
      purpose: PURPOSES.CHAT,
      flowId: null,
      feature: MODEL_FEATURES.CHAT,
    });
    const conversation = new ChatConversation({
      title: "chat title",
      description: "chat desc",
      pageUrl: new URL("https://example.com"),
      pageMeta: {},
    });
    conversation.engine = engine;
    conversation.addUserMessage("List tabs", "https://example.com", 0);
    conversation.addAssistantMessage("text", "");

    const fetchPromise = Chat.fetchWithHistory({ conversation });
    await mockEngineManager.respondToWithToolCall({
      toolName: "get_open_tabs",
      toolParams: {},
    });
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "Here are your tabs.",
    });
    await fetchPromise;

    Assert.equal(
      getLastAssistantResponse(conversation).content.body,
      "Here are your tabs.",
      "Assistant should stream follow-up text"
    );

    const toolMessages = conversation.messages.filter(
      message => message.role === MESSAGE_ROLE.TOOL
    );
    Assert.equal(toolMessages.length, 1, "Tool result recorded");
    Assert.ok(
      Array.isArray(toolMessages[0].content.body.tabs),
      "Tool result should hold a tab list"
    );
    info("got tabs: " + JSON.stringify(toolMessages[0].content.body));
    Assert.equal(
      toolMessages[0].content.body.tabs.length,
      2,
      "Returns both tabs"
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    isAIWindowActiveStub.restore();
    BrowserTestUtils.removeTab(tab1);
    BrowserTestUtils.removeTab(tab2);
  }
});

add_task(async function test_chat_tool_call_search_browsing_history() {
  await PlacesUtils.history.clear();
  await PlacesTestUtils.addVisits([
    { uri: "https://example.com/llama", title: "Llama News" },
    { uri: "https://example.org/guide", title: "Llama Guide" },
  ]);

  const mockEngineManager = new MockEngineManager();

  try {
    const conversation = new ChatConversation({
      title: "chat title",
      description: "chat desc",
      pageUrl: new URL("https://example.com"),
      pageMeta: {},
    });
    conversation.addUserMessage("Search history", "https://example.com", 0);
    conversation.addAssistantMessage("text", "");

    const engine = await openAIEngine.build({
      model: TEST_MODEL,
      serviceType: SERVICE_TYPES.AI,
      purpose: PURPOSES.CHAT,
      flowId: null,
      feature: MODEL_FEATURES.CHAT,
    });
    conversation.engine = engine;
    const fetchPromise = Chat.fetchWithHistory({ conversation });
    await mockEngineManager.respondToWithToolCall({
      toolName: "search_browsing_history",
      toolParams: { searchTerm: "llama", historyLimit: 5 },
    });
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "History ready.",
    });
    await fetchPromise;

    Assert.equal(
      getLastAssistantResponse(conversation).content.body,
      "History ready.",
      "Assistant should stream follow-up text"
    );

    const toolMessages = conversation.messages.filter(
      message => message.role === MESSAGE_ROLE.TOOL
    );
    Assert.equal(toolMessages.length, 1, "Tool result recorded");
    const toolResult = toolMessages[0].content.body;
    info("got history: " + JSON.stringify(toolResult));
    Assert.greaterOrEqual(
      toolResult.results.length,
      1,
      "History tool returns stored visits"
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    await PlacesUtils.history.clear();
  }
});

add_task(async function test_chat_tool_call_get_page_content() {
  const html = `<!DOCTYPE html><html><body><article><h1>Headline</h1><p>Body text.</p></article></body></html>`;
  const { url, server: pageServer } = serveHTML(html);
  const tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, url, true);

  const mockEngineManager = new MockEngineManager();

  try {
    const conversation = new ChatConversation({
      title: "chat title",
      description: "chat desc",
      pageUrl: new URL("https://example.com"),
      pageMeta: {},
    });
    conversation.addUserMessage("Read page", "https://example.com", 0);
    conversation.addAssistantMessage("text", "");

    const engine = await openAIEngine.build({
      model: TEST_MODEL,
      serviceType: SERVICE_TYPES.AI,
      purpose: PURPOSES.CHAT,
      flowId: null,
      feature: MODEL_FEATURES.CHAT,
    });
    conversation.engine = engine;
    const fetchPromise = Chat.fetchWithHistory({ conversation });
    await mockEngineManager.respondToWithToolCall({
      toolName: "get_page_content",
      toolParams: { url_list: [url] },
    });
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "Content ready.",
    });
    await fetchPromise;

    Assert.equal(
      getLastAssistantResponse(conversation).content.body,
      "Content ready.",
      "Assistant should stream follow-up text"
    );

    const toolMessages = conversation.messages.filter(
      message => message.role === MESSAGE_ROLE.TOOL
    );
    Assert.equal(toolMessages.length, 1, "Tool result recorded");
    const contentArray = toolMessages[0].content.body;
    info("got content: " + contentArray);
    Assert.ok(
      Array.isArray(contentArray) &&
        typeof contentArray[0] === "string" &&
        contentArray[0].includes("Headline") &&
        contentArray[0].includes("Body text."),
      "Page content should be extracted"
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    window.document.documentElement.removeAttribute("ai-window");
    BrowserTestUtils.removeTab(tab);
    await new Promise(resolve => pageServer.stop(resolve));
  }
});

add_task(async function test_chat_tool_call_get_navigation_info() {
  const { GetNavigationInfoTool } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/tools/GetNavigationInfoTool.sys.mjs"
  );

  const FAKE_NAV_RESULTS = [
    {
      url: "about:preferences#manageMemories",
      label: "Manage memories",
      breadcrumb: "Settings > AI Controls > Smart Window > Manage memories",
      description: "Memories are what Smart Window learns from your activity.",
      similarity: 0.85,
    },
  ];

  const sb = sinon.createSandbox();
  sb.stub(GetNavigationInfoTool, "execute").resolves({
    result: FAKE_NAV_RESULTS,
  });

  const mockEngineManager = new MockEngineManager();

  try {
    const conversation = new ChatConversation({
      title: "chat title",
      description: "chat desc",
      pageUrl: new URL("https://example.com"),
      pageMeta: {},
    });
    conversation.addUserMessage(
      "How do I manage memories?",
      "https://example.com",
      0
    );
    conversation.addAssistantMessage("text", "");

    const engine = await openAIEngine.build({
      model: TEST_MODEL,
      serviceType: SERVICE_TYPES.AI,
      purpose: PURPOSES.CHAT,
      flowId: null,
      feature: MODEL_FEATURES.CHAT,
    });
    conversation.engine = engine;
    const fetchPromise = Chat.fetchWithHistory({ conversation });
    await mockEngineManager.respondToWithToolCall({
      toolName: "get_navigation_info",
      toolParams: { query: "manage memories" },
    });
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "Navigation ready.",
    });
    await fetchPromise;

    Assert.equal(
      getLastAssistantResponse(conversation).content.body,
      "Navigation ready.",
      "Assistant should stream follow-up text"
    );

    const toolMessages = conversation.messages.filter(
      message => message.role === MESSAGE_ROLE.TOOL
    );
    Assert.equal(toolMessages.length, 1, "Tool result recorded");

    const navResults = toolMessages[0].content.body;
    info("got nav results: " + JSON.stringify(navResults));
    Assert.equal(navResults.length, 1, "Returns the stubbed nav entry");
    Assert.equal(
      navResults[0].url,
      "about:preferences#manageMemories",
      "Nav entry url flows through"
    );
    Assert.ok(navResults[0].label, "Nav entry has label");
    Assert.ok(navResults[0].breadcrumb, "Nav entry has breadcrumb");
  } finally {
    await mockEngineManager.cleanupMocks();
    sb.restore();
  }
});

add_task(async function test_chat_tool_call_get_user_memories() {
  // Clear existing memories
  const preTestMemories = await MemoryStore.getMemories({
    includeSoftDeleted: true,
  });
  for (const memory of preTestMemories) {
    await MemoryStore.hardDeleteMemory(memory.id);
  }

  // Add temp test memories
  const testMemories = [
    {
      memory_summary: "Loves drinking coffee",
      category: "Food & Drink",
      intent: "Plan / Organize",
      score: 3,
    },
    {
      memory_summary: "Buys dog food online",
      category: "Pets & Animals",
      intent: "Buy / Acquire",
      score: 4,
    },
  ];
  for (const memory of testMemories) {
    await MemoryStore.addMemory(memory);
  }

  const mockEngineManager = new MockEngineManager();

  try {
    const conversation = new ChatConversation({
      title: "chat title",
      description: "chat desc",
      pageUrl: new URL("https://example.com"),
      pageMeta: {},
    });
    conversation.addUserMessage(
      "Tell me everything you know about me",
      "https://example.com",
      0
    );
    conversation.addAssistantMessage("text", "");

    const engine = await openAIEngine.build({
      model: TEST_MODEL,
      serviceType: SERVICE_TYPES.AI,
      purpose: PURPOSES.CHAT,
      flowId: null,
      feature: MODEL_FEATURES.CHAT,
    });
    conversation.engine = engine;
    const fetchPromise = Chat.fetchWithHistory({ conversation });
    await mockEngineManager.respondToWithToolCall({
      toolName: "get_user_memories",
      toolParams: {},
    });
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "Memories ready.",
    });
    await fetchPromise;

    Assert.equal(
      getLastAssistantResponse(conversation).content.body,
      "Memories ready.",
      "Assistant should stream follow-up text"
    );

    const toolMessages = conversation.messages.filter(
      message => message.role === MESSAGE_ROLE.TOOL
    );
    Assert.equal(toolMessages.length, 1, "Tool result recorded");
    const returnedMemories = toolMessages[0].content.body;
    info("got memories: " + returnedMemories);
    Assert.ok(
      returnedMemories.includes("Loves drinking coffee"),
      "Memories tool call should return the 1st expected memory"
    );
    Assert.ok(
      returnedMemories.includes("Buys dog food online"),
      "Memories tool call should return the 2nd expected memory"
    );
    Assert.equal(
      returnedMemories.length,
      2,
      "Memories tool call should return exactly 2 memories"
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    // Clear temp memories
    const postTestMemories = await MemoryStore.getMemories({
      includeSoftDeleted: true,
    });
    for (const memory of postTestMemories) {
      await MemoryStore.hardDeleteMemory(memory.id);
    }
  }
});

async function setupSmartPageChatEnvironment() {
  const records = [
    MODEL_FEATURES.TITLE_GENERATION,
    MODEL_FEATURES.CONVERSATION_STARTERS_SIDEBAR_SYSTEM,
    MODEL_FEATURES.CONVERSATION_SUGGESTIONS_SIDEBAR_STARTER,
    MODEL_FEATURES.CONVERSATION_SUGGESTIONS_ASSISTANT_LIMITATIONS,
  ].map(feature => ({
    feature,
    model: "test-model",
    service_type: "ai",
    parameters: {},
    prompts:
      feature === MODEL_FEATURES.CONVERSATION_SUGGESTIONS_SIDEBAR_STARTER
        ? "Generate {n} prompts for {current_tab}.\nOpen tabs: {open_tabs}"
        : "Test system prompt.",
    version: promptRecordVersion(feature),
    is_default: true,
  }));
  records.push({
    kind: "params",
    feature: MODEL_FEATURES.CHAT,
    model: "generic",
    model_choice_id: "0",
    service_type: "ai",
    purpose: "chat",
    parameters: {},
    version: promptRecordVersion(MODEL_FEATURES.CHAT),
    is_default: true,
  });

  _setRemoteClientForTesting({ get: async () => records });
  _setLoadPromptForTesting(async () => "Test system prompt.");

  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.aitab.enabled", true],
      ["browser.smartwindow.sidebar.openByDefault", false],
      ["browser.search.suggest.enabled", false],
      ["browser.smartwindow.firstrun.hasCompleted", true],
      ["browser.smartwindow.chat.interactionCount", 0],
    ],
  });

  const intentStub = sinon.stub(IntentClassifier, "_createEngine").resolves({
    run: () => [{ label: "chat", score: 1 }],
  });
  return { intentStub, mockEngine: new MockEngineManager() };
}

function seedSmartPageRecord(bodyText) {
  return AITabStore.create({
    convId: "smartpage-browser-test",
    slug: "test_page",
    title: "Stored test page",
    components: {
      surface: {
        components: [
          {
            id: "root",
            component: "Page",
            header: "header",
            children: ["body"],
          },
          {
            id: "header",
            component: "Header",
            title: "Stored test page",
          },
          { id: "body", component: "TextBlock", lead: bodyText },
        ],
        dataModel: {},
      },
    },
  });
}

async function openSmartPageSidebar(win, smartPageUrl) {
  const smartPageBrowser = win.gBrowser.selectedBrowser;
  BrowserTestUtils.startLoadingURIString(smartPageBrowser, smartPageUrl);
  await BrowserTestUtils.browserLoaded(smartPageBrowser, {
    wantLoad: smartPageUrl,
  });

  // make sure the smart page is loaded
  await SpecialPowers.spawn(smartPageBrowser, [], async () => {
    await content.customElements.whenDefined("aitab-page");
    const page = content.document.querySelector("aitab-page").wrappedJSObject;
    await page.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      Cu.unwaiveXrays(page.shadowRoot),
      { childList: true },
      () => page.shadowRoot.querySelector(".aitab-sheet, aitab-error")
    );
    Assert.equal(page.status, "ready", "The Smart Page is available");
    await Promise.all(
      [...page.shadowRoot.querySelectorAll("*")].map(
        element => element.updateComplete
      )
    );
  });

  await BrowserTestUtils.openNewForegroundTab(
    win.gBrowser,
    "https://example.com/",
    true
  );
  await AIWindowUI.openSidebar(win, null);

  return win.document.getElementById("ai-window-browser");
}

async function submitSmartPageChatPrompt(sidebarBrowser, prompt) {
  await SpecialPowers.spawn(sidebarBrowser, [prompt], async inputText => {
    const aiWindow = content.document.querySelector("ai-window");
    await ContentTaskUtils.waitForMutationCondition(
      aiWindow.shadowRoot,
      { childList: true, subtree: true },
      () => aiWindow.shadowRoot.querySelector("#ai-window-smartbar")
    );
    const smartbar = aiWindow.shadowRoot.querySelector("#ai-window-smartbar");
    const chips = smartbar.querySelector(".smartbar-context-chips-header");
    await ContentTaskUtils.waitForMutationCondition(
      chips.shadowRoot,
      { childList: true, subtree: true },
      () => chips.websites?.length === 1
    );
    // Remove the implicit current-tab chip so it cannot set privateData
    // before GetPageContent runs.
    smartbar.removeContextMention(chips.websites[0].url);

    smartbar.inputField.focus();
    const textApplied = ContentTaskUtils.waitForEvent(
      smartbar.inputField,
      "input"
    );
    EventUtils.sendString(inputText, content);
    await textApplied;
    await smartbar.lastQueryContextPromise;
  });

  await AIWindowTestUtils.selectExplicitSmartbarAction(sidebarBrowser, "chat");
  await AIWindowTestUtils.waitForSmartbarAction(sidebarBrowser, "chat");
  await SpecialPowers.spawn(sidebarBrowser, [], async () => {
    content.document
      .querySelector("ai-window")
      .shadowRoot.querySelector("#ai-window-smartbar")
      .inputField.focus();
    EventUtils.synthesizeKey("KEY_Enter", {}, content);
  });
}

add_task(async function test_chat_tool_call_reads_smartpage_and_sets_flags() {
  const smartPageUrl = "about:smartpage?page=test_page";
  const bodyText = "Stored smart page body text.";
  const { intentStub, mockEngine } = await setupSmartPageChatEnvironment();
  let win;
  let page;

  try {
    page = await seedSmartPageRecord(bodyText);
    win = await AIWindowTestUtils.openReadyAIWindow();
    const sidebarBrowser = await openSmartPageSidebar(win, smartPageUrl);
    info("Submit a chat prompt from the sidebar");
    await submitSmartPageChatPrompt(
      sidebarBrowser,
      "Read the stored test page."
    );

    const firstTurn = await mockEngine.captureRequest({ purpose: "chat" });
    const conversation = AIWindow.getActiveConversation(win);
    if (!conversation) {
      throw new Error("The sidebar request has no active conversation");
    }

    Assert.equal(
      conversation.securityProperties.privateData,
      false,
      "Private data has not been read before the tool call"
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "Untrusted input has not been read before the tool call"
    );

    firstTurn.respond({
      text: "",
      tokens: null,
      isPrompt: false,
      toolCalls: [
        {
          id: "call_read_smartpage",
          function: {
            name: GetPageContentTool.name,
            arguments: JSON.stringify({ url_list: [smartPageUrl] }),
          },
        },
      ],
    });

    const followup = await mockEngine.captureRequest({ purpose: "chat" });
    Assert.ok(
      followup.request.args.some(
        message =>
          message.role === "tool" &&
          message.tool_call_id === "call_read_smartpage" &&
          message.content.includes(bodyText)
      ),
      "The model receives the stored page in the requested tool result"
    );
    const finished = BrowserTestUtils.waitForEvent(
      AIWindowUI.findAiWindow(sidebarBrowser),
      AIWINDOW_EVENT.TURN_FINISHED,
      false,
      event => event.detail.conversationId === conversation.id
    );
    followup.respond("I read the stored page.");
    Assert.equal((await finished).detail.outcome, "completed");
    await mockEngine.respondTo({
      purpose: "title-generation",
      response: "Stored page",
    });

    const toolMessage = conversation.messages.find(
      message => message.role === MESSAGE_ROLE.TOOL
    );
    if (!toolMessage) {
      throw new Error("The completed sidebar turn has no tool result");
    }
    Assert.equal(toolMessage.content.name, GetPageContentTool.name);
    Assert.ok(
      toolMessage.content.body[0].includes(bodyText),
      "The tool result contains text extracted from the stored page"
    );

    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "The chat committed the private-data flag"
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      true,
      "The chat committed the untrusted-input flag"
    );
  } finally {
    await mockEngine.cleanupMocks();
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    if (page) {
      await AITabStore.deleteBySlug(page.slug);
    }
    intentStub.restore();
    _setLoadPromptForTesting(null);
    _clearRemoteClientForTesting();
    await SpecialPowers.popPrefEnv();
  }
});
