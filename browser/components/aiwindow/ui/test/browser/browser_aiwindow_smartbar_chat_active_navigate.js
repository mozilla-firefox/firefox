/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that the Smart bar still recognizes URL-shaped input as a navigation
 * intent while a chat is already active. Without this, queries are suppressed
 * in chat-active state and every Enter press would be routed to chat.
 */

"use strict";

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

/**
 * Drives the smart window into chat-active state and waits for the streamed
 * response to finish, so the smartbar is permanently suppressed but no longer
 * showing the "stop" CTA when we start typing the next message.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 */
async function enterChatActiveState(browser, mockEngineManager) {
  await typeInSmartbar(browser, "hello");
  await submitSmartbar(browser);

  await mockEngineManager.respondTo({
    purpose: "chat",
    response: "Hello from mock.",
  });

  const aiWindowEl = browser.contentDocument?.querySelector("ai-window");
  const aichatBrowser = await TestUtils.waitForCondition(
    () => aiWindowEl.shadowRoot?.querySelector("#aichat-browser"),
    "Wait for aichat-browser"
  );

  await SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () => chatContent.shadowRoot.querySelector("assistant-message-footer")
    );
  });

  await SpecialPowers.spawn(browser, [], async () => {
    const aiWindow = content.document.querySelector("ai-window");
    await ContentTaskUtils.waitForCondition(
      () => aiWindow.classList.contains("chat-active"),
      "Wait for chat-active class"
    );
    const smartbar = aiWindow.shadowRoot.querySelector("#ai-window-smartbar");
    Assert.ok(
      smartbar._permanentlySuppressStartQuery,
      "smartbar queries should be permanently suppressed in chat-active state"
    );
  });
}

add_task(async function test_chat_active_url_is_recognized_as_navigate() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();

  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
    await enterChatActiveState(browser, mockEngineManager);

    await stubLoadURL(browser, { captureURL: true });
    await typeInSmartbar(browser, "https://example.com");
    await waitForSmartbarAction(browser, "navigate");

    await submitSmartbar(browser, { action: null });

    const { called, url } = await getStubLoadURLResult(browser);
    Assert.ok(called, "The load path should run for URL-shaped input");
    Assert.equal(
      url,
      "https://example.com/",
      "The load should receive the fixed-up URL"
    );
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

/**
 * Drives the chat-active state then asserts that the given input is treated
 * as a chat prompt (action stays "chat", the load path does not run).
 *
 * @param {string} input - The value to type into the smartbar.
 */
async function assertChatInputStaysChat(input) {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();

  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
    await enterChatActiveState(browser, mockEngineManager);

    await stubLoadURL(browser, { captureURL: true });

    const commitPromise = SpecialPowers.spawn(browser, [], async () => {
      const aiWindow = content.document.querySelector("ai-window");
      const smartbar = aiWindow.shadowRoot.querySelector("#ai-window-smartbar");
      return new Promise(resolve => {
        smartbar.addEventListener(
          "smartbar-commit",
          e => resolve(e.detail.action),
          { once: true }
        );
      });
    });

    await typeInSmartbar(browser, input);
    await waitForSmartbarAction(browser, "chat");
    await submitSmartbar(browser, { action: null });

    const action = await commitPromise;
    Assert.equal(
      action,
      "chat",
      `Input "${input}" should submit to chat, not navigate`
    );

    const { called } = await getStubLoadURLResult(browser);
    Assert.ok(!called, `_loadURL should NOT be called for input "${input}"`);

    // Answer the second chat turn so it can finish streaming. The mock engine
    // does not auto-respond; without this the request stays pending forever.
    await mockEngineManager.respondTo({
      purpose: "chat",
      response: "Second response from mock.",
    });

    // Wait for the second chat turn to finish streaming before tearing down, so
    // the fire-and-forget #fetchAIResponse request isn't aborted mid-flight,
    // which would surface as an uncaught rejection.
    await SpecialPowers.spawn(browser, [], async () => {
      const aiWindow = content.document.querySelector("ai-window");
      const inputCta = ContentTaskUtils.querySelectorDeep(
        aiWindow,
        "#ai-window-smartbar input-cta"
      );
      await ContentTaskUtils.waitForCondition(
        () => inputCta.getAttribute("action") != "stop",
        "Smartbar should return to idle before teardown"
      );
    });
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
}

add_task(async function test_chat_active_locked_action_wins_over_chat() {
  const restoreSignIn = skipSignIn();
  const mockEngineManager = new MockEngineManager();

  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  try {
    await enterChatActiveState(browser, mockEngineManager);

    await stubOpenSERP(browser);

    // A plain question would normally chat while suppressed; locking "search"
    // must route the suppressed submit through the manual action instead.
    await typeInSmartbar(browser, "tell me about cats");
    await selectExplicitSmartbarAction(browser, "search");
    await waitForSmartbarAction(browser, "search");

    await submitSmartbar(browser, { action: null });

    const searchResult = await getStubOpenSERPResult(browser);
    Assert.ok(
      searchResult.called,
      "A locked search action should submit as a search even in chat-active mode"
    );
    Assert.equal(
      searchResult.terms,
      "tell me about cats",
      `Should have correct search terms`
    );
  } finally {
    await BrowserTestUtils.closeWindow(win);
    restoreSignIn();
    await mockEngineManager.cleanupMocks();
  }
});

add_task(async function test_chat_active_non_url_still_chats() {
  await assertChatInputStaysChat("tell me a story");
});

add_task(async function test_chat_active_url_with_extra_words_still_chats() {
  // A URL mixed with extra words is not a navigation intent — the smart bar
  // should still send it to the assistant.
  await assertChatInputStaysChat("https://example.com testword");
});
