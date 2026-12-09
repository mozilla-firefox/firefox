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

// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar in chat-active state", () => {
  let browser;
  let mockEngineManager;
  let restoreSignIn;

  beforeEach(async () => {
    restoreSignIn = skipSignIn();
    mockEngineManager = new MockEngineManager();
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
    await enterChatActiveState(browser, mockEngineManager);
  });

  afterEach(async () => {
    restoreSignIn?.();
    restoreSignIn = null;
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
  });

  it("navigates for a URL", async () => {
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
  });

  it("searches with a locked search action", async () => {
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
  });

  it("chats for text that isn't a URL", async () => {
    const input = "tell me a story";
    await stubLoadURL(browser, { captureURL: true });
    const committed = promiseSmartbarCommit(browser);
    await typeInSmartbar(browser, input);
    await waitForSmartbarAction(browser, "chat");

    await submitSmartbar(browser, { action: null });

    const { action } = await committed;
    Assert.equal(
      action,
      "chat",
      `Input "${input}" should submit to chat, not navigate`
    );
    const { called } = await getStubLoadURLResult(browser);
    Assert.ok(!called, `_loadURL should NOT be called for input "${input}"`);
    await finishChatTurn(browser, mockEngineManager);
  });

  // A URL mixed with extra words is not a navigation intent — the smart bar
  // should still send it to the assistant.
  it("chats for a URL with extra words", async () => {
    const input = "https://example.com testword";
    await stubLoadURL(browser, { captureURL: true });
    const committed = promiseSmartbarCommit(browser);
    await typeInSmartbar(browser, input);
    await waitForSmartbarAction(browser, "chat");

    await submitSmartbar(browser, { action: null });

    const { action } = await committed;
    Assert.equal(
      action,
      "chat",
      `Input "${input}" should submit to chat, not navigate`
    );
    const { called } = await getStubLoadURLResult(browser);
    Assert.ok(!called, `_loadURL should NOT be called for input "${input}"`);
    await finishChatTurn(browser, mockEngineManager);
  });
});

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

  const aichatBrowser = await getAichatBrowser(browser);
  await SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector("ai-chat-content")?.shadowRoot,
      "Wait for ai-chat-content"
    );
    await ContentTaskUtils.waitForMutationCondition(
      chatContent,
      { childList: true, subtree: true },
      () => chatContent.querySelector("assistant-message-footer")
    );
  });

  await SpecialPowers.spawn(browser, [], async () => {
    const aiWindow = content.document.querySelector("ai-window");
    await ContentTaskUtils.waitForCondition(
      () => aiWindow.classList.contains("chat-active"),
      "Wait for chat-active class"
    );
    Assert.ok(
      aiWindow.smartbar._permanentlySuppressStartQuery,
      "smartbar queries should be permanently suppressed in chat-active state"
    );
  });
}

/**
 * Answers the second chat turn and waits for it to finish streaming. The mock
 * engine does not auto-respond, and a turn aborted mid-flight would surface
 * as an uncaught rejection.
 *
 * @param {MozBrowser} browser
 * @param {MockEngineManager} mockEngineManager
 */
async function finishChatTurn(browser, mockEngineManager) {
  await mockEngineManager.respondTo({
    purpose: "chat",
    response: "Second response from mock.",
  });
  await SpecialPowers.spawn(browser, [], async () => {
    const inputCta = content.document
      .querySelector("ai-window")
      .smartbar.querySelector("input-cta");
    await ContentTaskUtils.waitForCondition(
      () => inputCta.getAttribute("action") != "stop",
      "Smartbar should return to idle before teardown"
    );
  });
}
