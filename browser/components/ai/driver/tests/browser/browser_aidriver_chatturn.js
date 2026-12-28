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
