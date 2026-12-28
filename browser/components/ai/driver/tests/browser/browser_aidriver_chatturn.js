/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);
const { MockEngineManager, MockSearchManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { AuthProvider } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs"
);
const { MODEL_FEATURES, PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { AIWindowUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs"
);
const { RunSearch } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/RunSearch.sys.mjs"
);
const { SEARCH_QUERY_ENDPOINT_PREF, SEARCH_QUERY_APIKEY_PREF } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs"
  );
const { SEARCH_THE_WEB_FAST_PREF } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs"
);
const { GetOpenTabsTool } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/GetOpenTabsTool.sys.mjs"
);
const GET_OPEN_TABS = GetOpenTabsTool.name;
const { IntentClassifier } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/IntentClassifier.sys.mjs"
);

const { handleMessage } = ChromeUtils.importESModule(
  "moz-src:///browser/components/ai/driver/BrowserAIDriver.sys.mjs"
);
const { _setLoadPromptForTesting } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
);

const TEST_SYSTEM_PROMPT = "Test system prompt.";
const CUSTOM_PROMPTS_PREF = "browser.smartwindow.customPrompts";

/** @type {Window} */
let win;

add_setup(async function () {
  win = await BrowserTestUtils.openNewBrowserWindow();
  registerCleanupFunction(() => BrowserTestUtils.closeWindow(win));
  await SpecialPowers.pushPrefEnv({
    set: [["browser.search.suggest.enabled", false]],
  });
  sinon.stub(IntentClassifier, "_createEngine").resolves({
    run() {
      return [
        { label: "chat", score: 0.99 },
        { label: "search", score: 0.01 },
      ];
    },
  });
  // Honors the customPrompts pref so set_system_prompt_override still works.
  _setLoadPromptForTesting(async feature => {
    const raw = Services.prefs.getStringPref(CUSTOM_PROMPTS_PREF, "");
    const overrides = raw ? JSON.parse(raw) : {};
    return overrides[feature] ?? TEST_SYSTEM_PROMPT;
  });
  registerCleanupFunction(() => {
    IntentClassifier._createEngine.restore();
    _setLoadPromptForTesting(null);
    Services.prefs.clearUserPref(CUSTOM_PROMPTS_PREF);
  });
});

add_task(async function test_sidebar_chat_turn_e2e() {
  const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  const mockEngineManager = new MockEngineManager();

  try {
    await handleMessage("open_sidebar");
    const sidebarBrowser = win.document.getElementById("ai-window-browser");
    ok(sidebarBrowser, "The sidebar browser is present.");
    ok(
      sidebarBrowser.contentDocument?.querySelector("ai-window:defined"),
      "The ai-window custom element is defined."
    );

    await handleMessage("submit_chat_turn", "What species is Kit based on?");
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "A mix of a fox and a red panda.",
    });
    await handleMessage("wait_for_turn_complete");

    const messages = await handleMessage("get_rendered_messages");
    const userMessage = messages.find(message => message.role === "user");
    const assistantMessage = messages.find(
      message => message.role === "assistant"
    );

    ok(userMessage, "The user's question was rendered.");
    is(
      userMessage.message,
      "What species is Kit based on?",
      "The rendered user message matches what was submitted."
    );
    ok(assistantMessage, "An assistant message was rendered.");
    ok(
      assistantMessage.hasRendered,
      "The assistant message finished rendering."
    );
    Assert.ok(
      assistantMessage.message.includes("red panda"),
      "The rendered assistant message contains the mocked response."
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    signInStub.restore();
    AIWindowUI.closeSidebar(win);
  }
});

add_task(async function test_wait_for_turn_complete_reports_rendered_reply() {
  const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  const mockEngineManager = new MockEngineManager();

  try {
    await handleMessage("open_sidebar");
    await handleMessage("submit_chat_turn", "What species is Kit based on?");
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "A mix of a fox and a red panda.",
    });

    const result = await handleMessage("wait_for_turn_complete");
    is(
      result.assistantRendered,
      true,
      "wait_for_turn_complete reports that the reply rendered."
    );

    // Read with no further waiting.
    const messages = await handleMessage("get_rendered_messages");
    const assistantMessage = messages.findLast(
      message => message.role === "assistant"
    );
    ok(assistantMessage, "The reply is readable as soon as the wait returns.");
    ok(assistantMessage.hasRendered, "The reply finished rendering.");
    Assert.ok(
      assistantMessage.message.includes("red panda"),
      "The rendered reply is the one the engine returned."
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    signInStub.restore();
    AIWindowUI.closeSidebar(win);
  }
});

add_task(async function test_wait_for_turn_complete_waits_for_its_own_reply() {
  const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  const mockEngineManager = new MockEngineManager();

  try {
    await handleMessage("open_sidebar");

    await handleMessage("submit_chat_turn", "Who is Firefox's mascot?");
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "Kit.",
    });
    await handleMessage("wait_for_turn_complete");

    await handleMessage("submit_chat_turn", "What species is Kit?");
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "A mix of a fox and a red panda.",
    });
    const result = await handleMessage("wait_for_turn_complete");

    is(
      result.assistantRendered,
      true,
      "The follow-up turn reports that its own reply rendered."
    );

    const messages = await handleMessage("get_rendered_messages");
    const assistantMessages = messages.filter(
      message => message.role === "assistant"
    );
    is(assistantMessages.length, 2, "Both turns rendered a reply.");
    Assert.ok(
      assistantMessages.at(-1).message.includes("red panda"),
      "The wait returned on the follow-up turn's reply, not the earlier one."
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    signInStub.restore();
    AIWindowUI.closeSidebar(win);
  }
});

add_task(
  async function test_get_conversation_id_returns_the_sidebars_conversation_id() {
    await handleMessage("open_sidebar");
    try {
      const { conversationId } = await handleMessage("get_conversation_id");
      ok(
        conversationId,
        "A conversation id is returned once the sidebar is open."
      );
    } finally {
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(
  async function test_get_conversation_id_throws_before_the_sidebar_opens() {
    AIWindowUI.closeSidebar(win);
    await Assert.rejects(
      handleMessage("get_conversation_id"),
      /The AI Window sidebar is not open/,
      "Asking before the sidebar has opened throws."
    );
  }
);

add_task(
  async function test_get_last_turn_usage_is_null_for_a_fresh_conversation() {
    const firstSignInStub = sinon
      .stub(AuthProvider, "maybeSignIn")
      .resolves(true);
    const mockEngineManager = new MockEngineManager();
    try {
      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "Who is Firefox's mascot?");
      await mockEngineManager.respondTo({
        purpose: PURPOSES.CHAT,
        response: {
          text: "Kit.",
          tokens: null,
          isPrompt: false,
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        },
      });
      await handleMessage("wait_for_turn_complete");

      const populated = await handleMessage("get_last_turn_usage");
      ok(populated.usage, "Usage was captured for the first conversation.");
    } finally {
      await mockEngineManager.cleanupMocks();
      firstSignInStub.restore();
      AIWindowUI.closeSidebar(win);
    }

    // Closing and reopening starts a brand new conversation. Usage must live
    // on that conversation, not on a Chat-wide singleton the new
    // conversation would otherwise inherit stale data from.
    const secondSignInStub = sinon
      .stub(AuthProvider, "maybeSignIn")
      .resolves(true);
    try {
      await handleMessage("open_sidebar");
      const fresh = await handleMessage("get_last_turn_usage");
      is(
        fresh.usage,
        null,
        "A fresh conversation reports no usage yet, not the previous " +
          "conversation's."
      );
    } finally {
      secondSignInStub.restore();
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(
  async function test_get_last_turn_usage_returns_the_turns_token_counts() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();

    try {
      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "Who is Firefox's mascot?");
      await mockEngineManager.respondTo({
        purpose: PURPOSES.CHAT,
        response: {
          text: "Kit.",
          tokens: null,
          isPrompt: false,
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        },
      });
      await handleMessage("wait_for_turn_complete");

      const { usage } = await handleMessage("get_last_turn_usage");
      is(usage.prompt_tokens, 10);
      is(usage.completion_tokens, 5);
      is(usage.total_tokens, 15);
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(
  async function test_get_last_turn_usage_sums_tokens_across_tool_call_requests() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();

    try {
      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "What tabs do I have open?");

      await mockEngineManager.respondTo({
        purpose: PURPOSES.CHAT,
        response: {
          text: "",
          tokens: null,
          isPrompt: false,
          toolCalls: [
            {
              id: "test-tool-call-1",
              function: { name: GET_OPEN_TABS, arguments: "{}" },
            },
          ],
          usage: {
            prompt_tokens: 20,
            completion_tokens: 8,
            total_tokens: 28,
            prompt_tokens_details: { cached_tokens: 12 },
          },
        },
      });
      await mockEngineManager.respondTo({
        purpose: PURPOSES.CHAT,
        response: {
          text: "You have 0 tabs open.",
          tokens: null,
          isPrompt: false,
          usage: {
            prompt_tokens: 10,
            completion_tokens: 5,
            total_tokens: 15,
            prompt_tokens_details: { cached_tokens: 3 },
          },
        },
      });
      await handleMessage("wait_for_turn_complete");

      const { usage } = await handleMessage("get_last_turn_usage");
      is(
        usage.prompt_tokens,
        30,
        "Prompt tokens are summed across both requests the turn made, " +
          "not just the final one."
      );
      is(
        usage.completion_tokens,
        13,
        "Completion tokens are summed across both requests the turn made."
      );
      is(
        usage.total_tokens,
        43,
        "Total tokens are summed across both requests the turn made."
      );
      is(
        usage.prompt_tokens_details.cached_tokens,
        15,
        "Cached tokens are summed across both requests the turn made."
      );
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(async function test_submit_chat_turn_sends_current_tab_context() {
  const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  const mockEngineManager = new MockEngineManager();
  const testUrl =
    "data:text/html,<title>Driver Test Page</title>Hello from the driver test page";

  try {
    await BrowserTestUtils.withNewTab(testUrl, async () => {
      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "What does this page say?");

      const { request, respond } = await mockEngineManager.captureRequest({
        purpose: PURPOSES.CHAT,
      });
      const sentMessages = request.args ?? [];
      const contextMessage = sentMessages.find(
        message => message.role === "user" && message.content?.includes(testUrl)
      );
      ok(
        contextMessage,
        "The current tab's URL was sent as real-time context, matching what a real " +
          "user submitting from the sidebar would send via the implicit current-tab chip."
      );

      respond({ text: "Done.", tokens: null, isPrompt: false });
      await handleMessage("wait_for_turn_complete");
    });
  } finally {
    await mockEngineManager.cleanupMocks();
    signInStub.restore();
    AIWindowUI.closeSidebar(win);
  }
});

add_task(async function test_get_last_turn_messages_includes_tool_calls() {
  const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  const mockEngineManager = new MockEngineManager();

  try {
    await handleMessage("open_sidebar");
    await handleMessage("submit_chat_turn", "What tabs do I have open?");

    const toolCallId = await mockEngineManager.respondToWithToolCall({
      toolName: GET_OPEN_TABS,
      toolParams: {},
    });
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "You have 0 tabs open.",
    });
    await handleMessage("wait_for_turn_complete");

    const { messages } = await handleMessage("get_last_turn_messages");

    is(messages[0]?.role, "user", "The turn starts with a user message.");
    ok(
      messages.some(
        message =>
          message.role === "user" &&
          message.content === "What tabs do I have open?"
      ),
      "The user message matches what was submitted."
    );

    const toolCallMessage = messages.find(
      message => message.role === "assistant" && message.tool_calls
    );
    ok(toolCallMessage, "An assistant message requested a tool call.");
    is(
      toolCallMessage.tool_calls[0].function.name,
      GET_OPEN_TABS,
      "The tool call names the tool the mocked model asked for."
    );
    is(
      toolCallMessage.tool_calls[0].id,
      toolCallId,
      "The tool call id matches the one the mock assigned."
    );

    const toolResultMessage = messages.find(message => message.role === "tool");
    ok(toolResultMessage, "The tool's result is included as a tool message.");
    is(
      toolResultMessage.tool_call_id,
      toolCallId,
      "The tool result is linked back to its tool call by id."
    );
    is(
      toolResultMessage.name,
      GET_OPEN_TABS,
      "The tool result names the tool that produced it."
    );

    const finalMessage = messages[messages.length - 1];
    is(finalMessage.role, "assistant", "The turn ends with the assistant.");
    ok(
      finalMessage.content.includes("0 tabs"),
      "The final assistant message contains the mocked follow-up response."
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    signInStub.restore();
    AIWindowUI.closeSidebar(win);
  }
});

add_task(async function test_get_last_turn_messages_excludes_earlier_turns() {
  const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  const mockEngineManager = new MockEngineManager();

  try {
    await handleMessage("open_sidebar");

    // Send in 2 turns.
    await handleMessage("submit_chat_turn", "Who is Firefox's mascot?");
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "Kit.",
    });
    await handleMessage("wait_for_turn_complete");

    await handleMessage("submit_chat_turn", "What tabs do I have open?");
    const toolCallId = await mockEngineManager.respondToWithToolCall({
      toolName: GET_OPEN_TABS,
      toolParams: {},
    });
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "You have 0 tabs open.",
    });
    await handleMessage("wait_for_turn_complete");

    const { messages } = await handleMessage("get_last_turn_messages");

    // Assert only the last turn is returned.
    is(
      messages[0]?.role,
      "user",
      "The returned turn starts with the follow-up turn's user message."
    );
    is(
      messages[0]?.content,
      "What tabs do I have open?",
      "The first turn's user message is excluded, leaving only the " +
        "follow-up turn's."
    );
    ok(
      !messages.some(
        message =>
          typeof message.content === "string" &&
          message.content.includes("mascot")
      ),
      "The first turn's user message does not appear anywhere in the result."
    );
    ok(
      !messages.some(
        message =>
          typeof message.content === "string" &&
          message.content.includes("Kit.")
      ),
      "The first turn's assistant response does not appear anywhere in " +
        "the result."
    );

    const toolCallMessage = messages.find(
      message => message.role === "assistant" && message.tool_calls
    );
    ok(toolCallMessage, "The follow-up turn's tool call is still included.");
    is(
      toolCallMessage.tool_calls[0].id,
      toolCallId,
      "The tool call id matches the follow-up turn's mocked tool call."
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    signInStub.restore();
    AIWindowUI.closeSidebar(win);
  }
});

add_task(
  async function test_get_last_turn_messages_includes_injected_context() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();
    const testUrl =
      "data:text/html,<title>Driver Test Page</title>Hello from the driver test page";

    try {
      await BrowserTestUtils.withNewTab(testUrl, async () => {
        await handleMessage("open_sidebar");
        await handleMessage("submit_chat_turn", "What does this page say?");
        await mockEngineManager.respondTo({
          purpose: PURPOSES.CHAT,
          response: "It's a test page.",
        });
        await handleMessage("wait_for_turn_complete");

        const { messages } = await handleMessage("get_last_turn_messages");

        const contextIndex = messages.findIndex(
          message =>
            message.role === "user" && message.content?.includes(testUrl)
        );
        Assert.notStrictEqual(
          contextIndex,
          -1,
          "The current tab's URL context is included in the turn's messages."
        );

        const questionIndex = messages.findIndex(
          message =>
            message.role === "user" &&
            message.content === "What does this page say?"
        );
        Assert.notStrictEqual(
          questionIndex,
          -1,
          "The user's question is also included."
        );
        Assert.less(
          contextIndex,
          questionIndex,
          "The injected context comes before the user's question, matching " +
            "the order ChatConversation sends to the model."
        );
      });
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(async function test_get_last_turn_messages_matches_the_wire_format() {
  const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
  const mockEngineManager = new MockEngineManager();

  try {
    await handleMessage("open_sidebar");

    await handleMessage("submit_chat_turn", "Who is Firefox's mascot?");
    await mockEngineManager.respondTo({
      purpose: PURPOSES.CHAT,
      response: "Kit.",
    });
    await handleMessage("wait_for_turn_complete");

    await handleMessage("submit_chat_turn", "What tabs do I have open?");
    const { respond: respondToTool } = await mockEngineManager.captureRequest({
      purpose: PURPOSES.CHAT,
    });
    respondToTool({
      text: "",
      tokens: null,
      isPrompt: false,
      toolCalls: [
        {
          id: "tool-call-1",
          function: { name: GET_OPEN_TABS, arguments: "{}" },
        },
      ],
    });

    const { request: finalRequest, respond: respondFinal } =
      await mockEngineManager.captureRequest({ purpose: PURPOSES.CHAT });
    respondFinal({
      text: "You have 0 tabs open.",
      tokens: null,
      isPrompt: false,
    });

    await handleMessage("wait_for_turn_complete");
    const { messages } = await handleMessage("get_last_turn_messages");

    // The final request is everything sent to the model for this turn
    // except the reply, which hadn't been generated yet when it was sent.
    const sentPortion = messages.slice(0, -1);
    Assert.deepEqual(
      finalRequest.args.slice(finalRequest.args.length - sentPortion.length),
      sentPortion,
      "get_last_turn_messages() matches exactly what was sent to the model."
    );
  } finally {
    await mockEngineManager.cleanupMocks();
    signInStub.restore();
    AIWindowUI.closeSidebar(win);
  }
});

add_task(
  async function test_get_system_prompt_returns_the_real_system_message() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();

    try {
      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "Who illustrated Kit?");
      await mockEngineManager.respondTo({
        purpose: PURPOSES.CHAT,
        response: "Marco Palmieri.",
      });
      await handleMessage("wait_for_turn_complete");

      const { systemPrompt } = await handleMessage("get_system_prompt");
      is(systemPrompt, TEST_SYSTEM_PROMPT, "The system message was returned.");

      const rendered = await handleMessage("get_rendered_messages");
      ok(
        !rendered.some(message => message.role === "system"),
        "The system prompt is not rendered in the sidebar."
      );
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(async function test_get_system_prompt_is_null_before_any_turn() {
  await handleMessage("open_sidebar");
  try {
    const { systemPrompt } = await handleMessage("get_system_prompt");
    is(systemPrompt, null, "No turn has been submitted yet.");
  } finally {
    AIWindowUI.closeSidebar(win);
  }
});

add_task(
  async function test_set_system_prompt_override_replaces_the_real_prompt() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();
    const overrideText =
      "You are a helpful assistant. Answer every question concisely.";

    try {
      await handleMessage("set_system_prompt_override", overrideText);
      await handleMessage("open_sidebar");
      await handleMessage(
        "submit_chat_turn",
        "What are the signature details of Kit?"
      );

      const { request, respond } = await mockEngineManager.captureRequest({
        purpose: PURPOSES.CHAT,
      });
      const sentSystemMessage = (request.args ?? []).find(
        message => message.role === "system"
      );
      is(
        sentSystemMessage?.content,
        overrideText,
        "The override text was sent to the model as the system message."
      );
      respond({
        text:
          "Its tail. It isn't just a signature detail, it's part of Kit's " +
          "personality, helping carry motion and emotion even in still moments.",
        tokens: null,
        isPrompt: false,
      });
      await handleMessage("wait_for_turn_complete");

      const { systemPrompt } = await handleMessage("get_system_prompt");
      is(systemPrompt, overrideText, "The override text replaced the prompt.");
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
      await handleMessage("set_system_prompt_override", TEST_SYSTEM_PROMPT);
    }
  }
);

add_task(
  async function test_set_system_prompt_override_restores_the_original_after_stacking() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();

    try {
      await handleMessage("set_system_prompt_override", "Override A");
      await handleMessage("set_system_prompt_override", "Override B");
      await handleMessage("set_system_prompt_override", null);

      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "Who illustrated Kit?");

      const { request, respond } = await mockEngineManager.captureRequest({
        purpose: PURPOSES.CHAT,
      });
      const sentSystemMessage = (request.args ?? []).find(
        message => message.role === "system"
      );
      is(
        sentSystemMessage?.content,
        TEST_SYSTEM_PROMPT,
        "Clearing after two stacked overrides restores the real prompt, " +
          "not the first override."
      );
      respond({ text: "Marco Palmieri.", tokens: null, isPrompt: false });
      await handleMessage("wait_for_turn_complete");
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
      await handleMessage("set_system_prompt_override", TEST_SYSTEM_PROMPT);
    }
  }
);

add_task(
  async function test_set_system_prompt_override_throws_after_a_turn_has_started() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();

    try {
      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "Who is Firefox's mascot?");
      await mockEngineManager.respondTo({
        purpose: PURPOSES.CHAT,
        response: "Kit.",
      });
      await handleMessage("wait_for_turn_complete");

      await Assert.rejects(
        handleMessage("set_system_prompt_override", "Too late."),
        /must be called before the active conversation's first submit_chat_turn/,
        "Setting an override after the active conversation already started a " +
          "turn throws instead of silently changing its prompt."
      );
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(
  async function test_get_last_turn_tools_returns_the_offered_tool_schemas() {
    const signInStub = sinon.stub(AuthProvider, "maybeSignIn").resolves(true);
    const mockEngineManager = new MockEngineManager();

    try {
      await handleMessage("open_sidebar");
      await handleMessage("submit_chat_turn", "What tabs do I have open?");

      await mockEngineManager.respondToWithToolCall({
        toolName: GET_OPEN_TABS,
        toolParams: {},
      });
      await mockEngineManager.respondTo({
        purpose: PURPOSES.CHAT,
        response: "You have 0 tabs open.",
      });
      await handleMessage("wait_for_turn_complete");

      const { tools } = await handleMessage("get_last_turn_tools");
      ok(Array.isArray(tools) && !!tools.length, "Tools were returned.");
      const openTabsTool = tools.find(
        tool => tool.function?.name === GET_OPEN_TABS
      );
      ok(openTabsTool, "The offered tools include the one called.");
      Assert.strictEqual(
        typeof openTabsTool.function.parameters,
        "object",
        "The tool has a function-calling schema."
      );
    } finally {
      await mockEngineManager.cleanupMocks();
      signInStub.restore();
      AIWindowUI.closeSidebar(win);
    }
  }
);

add_task(async function test_wait_for_turn_complete_without_a_turn_throws() {
  await handleMessage("open_sidebar");
  try {
    await Assert.rejects(
      handleMessage("wait_for_turn_complete"),
      /No turn has been submitted/,
      "Waiting with no in-flight turn throws immediately."
    );
  } finally {
    AIWindowUI.closeSidebar(win);
  }
});
