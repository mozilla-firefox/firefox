/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Smartbar integration in the Smart Window.
 *
 * These tests focus on the Smartbar integration with the Smart Window rather
 * than covering Smartbar functionality itself in depth.
 */

"use strict";

let win;

add_setup(async function () {
  useKeywordIntentEngine();
  win = await openSharedAIWindow();
});

describe("Smartbar in the Smart Window", () => {
  let aiWindow;
  let browser;
  let smartbar;

  beforeEach(async () => {
    aiWindow = await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
    smartbar = await TestUtils.waitForCondition(
      () => aiWindow.smartbar,
      "Wait for the Smartbar"
    );
  });

  describe("with chat responses stubbed", () => {
    let sb;
    let fetchWithHistoryStub;

    beforeEach(() => {
      sb = sinon.createSandbox();
      fetchWithHistoryStub = sb.stub(Chat, "fetchWithHistory");
      // prevent title generation network requests
      sb.stub(openAIEngine, "build").resolves({});
    });

    afterEach(() => {
      sb?.restore();
      sb = null;
    });

    it("submits a committed prompt to the chat", async () => {
      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "Test prompt",
        "chat"
      );

      await TestUtils.waitForCondition(
        () => fetchWithHistoryStub.calledOnce,
        "Should call fetchWithHistory once"
      );
      const conversation = fetchWithHistoryStub.firstCall.args[0].conversation;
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
        !fetchWithHistoryStub.called,
        "fetchWithHistoryStub should not be called for empty prompts"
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
        !fetchWithHistoryStub.called,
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

      await typeInSmartbar(browser, followupPrompt);
      await submitSmartbar(browser);

      const conversation = fetchWithHistoryStub.firstCall.args[0].conversation;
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
    const searchQuery = "search for cats";
    await stubLoadURL(browser);
    await typeInSmartbar(browser, searchQuery);
    await waitForSmartbarAction(browser, "search");
    await assertSmartbarValue(
      browser,
      searchQuery,
      "Smartbar should have value"
    );

    await submitSmartbar(browser, { useButton: true, action: null });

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
      ({ sidebarBrowser } = await openAIWindowSidebar(win));
    });

    afterEach(() => {
      AIWindowUI.closeSidebar(win);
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
  const aiWindow = await TestUtils.waitForCondition(
    () => browser.contentDocument?.querySelector("ai-window"),
    "Wait for ai-window element"
  );
  const prompts = await TestUtils.waitForCondition(
    () => aiWindow.shadowRoot?.querySelector("smartwindow-prompts"),
    "Wait for smartwindow-prompts"
  );
  const smartbarSlot = await TestUtils.waitForCondition(
    () => aiWindow.shadowRoot.querySelector("#smartbar-slot"),
    "Wait for #smartbar-slot"
  );
  return { prompts, smartbarSlot };
}
