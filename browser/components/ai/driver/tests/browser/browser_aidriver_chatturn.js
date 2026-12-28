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
const { PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { AIWindowUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs"
);
const { IntentClassifier } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/IntentClassifier.sys.mjs"
);

const { handleMessage } = ChromeUtils.importESModule(
  "moz-src:///browser/components/ai/driver/BrowserAIDriver.sys.mjs"
);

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
  registerCleanupFunction(() => {
    IntentClassifier._createEngine.restore();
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
