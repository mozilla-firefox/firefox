/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Smartbar integration in the Smart Window.
 *
 * These tests focus on the Smartbar integration with the Smart Window rather
 * than covering Smartbar functionality itself in depth.
 */

"use strict";

add_setup(async function () {
  stubKeywordIntentEngine();
});

describe("Smartbar in the Smart Window", () => {
  const page = useSharedAIWindow();
  let aiWindow;
  let browser;
  let smartbar;

  beforeEach(() => {
    ({ browser, aiWindow } = page);
    ({ smartbar } = aiWindow);
  });

  describe("with a mocked model", () => {
    const mock = useMockEngine();

    it("submits a committed prompt to the chat", async () => {
      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "Test prompt",
        "chat"
      );

      await mock.engine.captureRequest({ purpose: "chat" });
      Assert.ok(
        mock.engine.fetchWithHistory.calledOnce,
        "Should call fetchWithHistory once"
      );
      const conversation =
        mock.engine.fetchWithHistory.firstCall.args[0].conversation;
      const messages = conversation.getMessagesInChatCompletionsFormat();
      const userMessage = messages.findLast(message => message.role === "user");
      Assert.equal(
        userMessage.content,
        "Test prompt",
        "Should submit correct value"
      );
    });

    it("does not chat for an empty commit", async () => {
      await AIWindowTestUtils.dispatchSmartbarCommit(browser, "", "chat");

      Assert.ok(
        !mock.engine.fetchWithHistory.called,
        "fetchWithHistory should not be called for empty prompts"
      );
    });

    it("navigates instead of chatting for a URL", async () => {
      const loaded = BrowserTestUtils.browserLoaded(
        browser,
        false,
        "https://example.com/"
      );
      await typeInSmartbar(browser, "https://example.com/");
      await waitForSmartbarAction(browser, "navigate");

      await submitSmartbar(browser, { action: null });

      await loaded;
      Assert.ok(
        !mock.engine.fetchWithHistory.called,
        "fetchWithHistory should not be called for navigate action"
      );
      Assert.equal(
        browser.currentURI.spec,
        "https://example.com/",
        "Browser should navigate to the correct URL"
      );
    });

    it("runs a search for the initial prompt", async () => {
      const lastSearchBefore = smartbar._lastSearchString;

      await typeInSmartbar(browser, "Initial prompt");

      Assert.notEqual(
        lastSearchBefore,
        smartbar._lastSearchString,
        "_lastSearchString should change when search runs for initial prompt"
      );
    });

    it("suppresses the search for follow-up prompts", async () => {
      const prompt = "Follow-up prompt";
      await typeInSmartbar(browser, prompt);
      await AIWindowTestUtils.dispatchSmartbarCommit(browser, prompt, "chat");
      await mock.engine.respondTo({ purpose: "chat", response: "Reply" });
      const lastSearchBefore = smartbar._lastSearchString;

      await typeInSmartbar(browser, prompt);

      Assert.equal(
        lastSearchBefore,
        smartbar._lastSearchString,
        "_lastSearchString should not change when queries are suppressed"
      );
    });

    it("submits follow-up prompts", async () => {
      const initialPrompt = "First prompt";
      const followupPrompt = "Follow-up prompt";
      await typeInSmartbar(browser, initialPrompt);
      await submitSmartbar(browser);
      await mock.engine.respondTo({ purpose: "chat", response: "Reply" });

      await typeInSmartbar(browser, followupPrompt);
      await submitSmartbar(browser);
      await mock.engine.captureRequest({ purpose: "chat" });

      const conversation =
        mock.engine.fetchWithHistory.lastCall.args[0].conversation;
      const messages = conversation.getMessagesInChatCompletionsFormat();
      const initialUserMessage = messages.find(
        message => message.content === initialPrompt
      );
      Assert.equal(
        initialUserMessage.content,
        initialPrompt,
        "Should submit correct value"
      );
      const followupUserMessage = messages.find(
        message => message.content === followupPrompt
      );
      Assert.equal(
        followupUserMessage.content,
        followupPrompt,
        "Should submit correct value"
      );
    });

    it("clears after a chat submit", async () => {
      const initialPrompt = "First prompt";
      await typeInSmartbar(browser, initialPrompt);
      Assert.equal(smartbar.value, initialPrompt, "Smartbar should have value");

      await submitSmartbar(browser);

      Assert.equal(smartbar.value, "", "Smartbar should be cleared");
    });
  });

  it("navigates with the explicit navigate action", async () => {
    const testURL = "https://example.org/";
    const loaded = BrowserTestUtils.browserLoaded(browser, false, testURL);
    await typeInSmartbar(browser, testURL);
    await selectExplicitSmartbarAction(browser, "navigate");
    // Picking an action locks the button but does not submit.
    await waitForSmartbarAction(browser, "navigate");

    await submitSmartbar(browser, { action: null });

    await loaded;
    Assert.equal(
      browser.currentURI.spec,
      testURL,
      "Browser should navigate to the correct URL with explicit navigation"
    );
  });

  it("searches with the explicit search action", async () => {
    const searchQuery = "tell me about cats";
    await stubOpenSERP(browser);
    await typeInSmartbar(browser, searchQuery);
    await selectExplicitSmartbarAction(browser, "search");
    // Picking an action locks the button but does not submit.
    await waitForSmartbarAction(browser, "search");
    const beforeSubmit = await getStubOpenSERPResult(browser);
    Assert.ok(
      !beforeSubmit.called,
      "Selecting an action should not submit on its own"
    );

    await submitSmartbar(browser, { action: null });

    const searchResult = await getStubOpenSERPResult(browser);
    Assert.ok(
      searchResult.called,
      "controller.openSERP should get called for explicit search action"
    );
    Assert.equal(
      searchResult.terms,
      searchQuery,
      "Search terms should match the query"
    );
  });

  it("clears after a search submit", async () => {
    const searchQuery = "Search for tickets to the botanical garden";
    await stubLoadURL(browser);
    // UrlbarProviderAiChat reuses the last intent for a related string within
    // its debounce window, so typing can keep a prefix's intent; search() runs
    // a single query.
    smartbar.search(searchQuery);
    await smartbar.lastQueryContextPromise;
    await waitForSmartbarAction(browser, "search");
    await assertSmartbarValue(
      browser,
      searchQuery,
      "Smartbar should have value"
    );

    const committed = promiseSmartbarCommit(browser);
    await submitSmartbar(browser, { useButton: true, action: null });

    const { action, value } = await committed;
    Assert.equal(action, "search", "The CTA committed a search");
    Assert.equal(value, searchQuery, "The search uses the entered terms");
    await assertSmartbarValue(browser, "", "Smartbar should be cleared");
  });

  it("clears after a navigate submit", async () => {
    const testURL = "https://example.org/";
    await stubLoadURL(browser);
    await typeInSmartbar(browser, testURL);
    await waitForSmartbarAction(browser, "navigate");
    await assertSmartbarValue(browser, testURL, "Smartbar should have value");

    await submitSmartbar(browser, { action: null });

    await assertSmartbarValue(browser, "", "Smartbar should be cleared");
  });

  it("caps the input at 32000 characters", async () => {
    const editor = smartbar.querySelector("moz-multiline-editor");

    await BrowserTestUtils.waitForMutationCondition(
      editor,
      { attributes: true },
      () => editor.maxLength > 0
    );

    // 32k is the MAX_INPUT_LENGTH from SmartbarInput.mjs
    Assert.equal(
      editor.maxLength,
      32000,
      "Smartbar editor should have maxLength set to 32000"
    );
  });

  it("puts the prompts after the Smartbar in the full page", async () => {
    const { prompts, smartbarSlot } = await getPromptsAndSmartbarSlot(browser);

    Assert.ok(
      smartbarSlot.compareDocumentPosition(prompts) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      "smartwindow-prompts should follow smartbar-slot in fullpage DOM order"
    );
  });

  describe("in the sidebar", () => {
    let sidebarBrowser;

    beforeEach(async () => {
      ({ sidebarBrowser } = await page.openSidebar());
    });

    it("puts the Smartbar after the prompts", async () => {
      const { prompts, smartbarSlot } =
        await getPromptsAndSmartbarSlot(sidebarBrowser);

      Assert.ok(
        prompts.compareDocumentPosition(smartbarSlot) &
          Node.DOCUMENT_POSITION_FOLLOWING,
        "smartbar-slot should follow smartwindow-prompts in sidebar DOM order"
      );
    });
  });
});

/**
 * Waits for a page's starter prompts and Smartbar slot.
 *
 * @param {MozBrowser} browser - The browser showing ai-window.
 * @returns {Promise<{prompts: Element, smartbarSlot: Element}>}
 */
async function getPromptsAndSmartbarSlot(browser) {
  const { shadowRoot } = await AIWindowUI.waitForAiWindowReady(browser);
  return waitForChange(
    shadowRoot,
    () => {
      const prompts = shadowRoot.querySelector("smartwindow-prompts");
      const smartbarSlot = shadowRoot.querySelector("#smartbar-slot");
      return prompts && smartbarSlot && { prompts, smartbarSlot };
    },
    "Wait for prompts and the Smartbar slot"
  );
}
