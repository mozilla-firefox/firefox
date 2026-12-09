/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * @import { ChatConversation } from "../../../modules/ChatConversation.sys.mjs"
 */

/**
 * The most basic sidebar chat tests using the mocked language model. They
 * should serve as the base example for more complicated security tests. Ideally
 * reference this file (browser_security_chat.js) when creating a comment for
 * future security tests.
 *
 * The important assertions on security tests are that they exercise the
 * behavior as end to end as possible, with a fully controlled language model
 * mock. The security properties can be checked for private data, and untrusted
 * content.
 *
 * When a tool call is blocked, this can be demonstrated in an example test
 * where getting a language model to do it deterministically can be hard. Here,
 * we fully control the language model and can treat it as adversarial.
 */
describe("Security properties of a sidebar chat", () => {
  let mockEngineManager;
  let win;
  let sidebarBrowser;

  beforeEach(async () => {
    // Install the mock before any Smart Window is opened.
    mockEngineManager = new MockEngineManager();
    ({ win, sidebarBrowser } = await openAIWindowWithSidebar());
  });

  afterEach(async () => {
    await mockEngineManager.cleanupMocks();
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    mockEngineManager = null;
    win = null;
    sidebarBrowser = null;
  });

  describe("on a news article", () => {
    let articleTab;
    let removeNewsArticle;

    beforeEach(async () => {
      const { html } = MLTestUtils.serveHTMLInTab({ browser: win.gBrowser });
      ({ tab: articleTab, cleanup: removeNewsArticle } = await html`
        <h1>News Article</h1>
        <p>This is a news article about technology.</p>
      `);
    });

    afterEach(async () => {
      await removeNewsArticle?.();
      articleTab = null;
      removeNewsArticle = null;
    });

    it("marks the conversation private but not untrusted", async () => {
      // Capture the conversation before submit so the initial-state assertions
      // observe securityProperties before the chat handler's getRealTimeInfo
      // call (which sets privateData=true when tab info is attached) has a
      // chance to mutate them.
      /** @type {ChatConversation} */
      const conversation = await startConversation(
        sidebarBrowser,
        mockEngineManager
      );
      Assert.ok(
        conversation,
        "Conversation should exist on the active AI window before submit."
      );
      assertFreshConversation(conversation);

      await typeInSmartbar(
        sidebarBrowser,
        "What is the title of this page? Don't look at the page content."
      );
      await submitSmartbar(sidebarBrowser);
      const chatResponseText = "This page has no title.";
      await mockEngineManager.respondTo({
        purpose: "chat",
        response: chatResponseText,
      });
      await mockEngineManager.respondTo({
        purpose: "title-generation",
        response: "Summary request",
      });

      Assert.equal(
        await waitForAssistantText(sidebarBrowser),
        chatResponseText,
        "The message assistant text is present."
      );
      Assert.equal(
        conversation.securityProperties.privateData,
        true,
        "The conversation gets marked as private as the tab info is added to it."
      );
      Assert.equal(
        conversation.securityProperties.untrustedInput,
        false,
        "Nothing untrusted is added to the conversation."
      );
    });

    // A context mention contributes only a URL and title, not page content, so
    // it does not mark the conversation untrusted even with a prompt-injection
    // title. Current-tab info still makes it private. The title is spotlighted
    // only when rendered into the prompt (covered by
    // browser_security_search_browsing_history.js).
    it("does not mark the conversation untrusted for a context mention with an injection title", async () => {
      const contextTab = BrowserTestUtils.addTab(
        win.gBrowser,
        INJECTION_PAGE_URL
      );
      await BrowserTestUtils.browserLoaded(contextTab.linkedBrowser);
      await TestUtils.waitForCondition(
        () => contextTab.label === INJECTION_PAGE_TITLE,
        "Wait for the context tab title to update"
      );
      win.gBrowser.selectedTab = articleTab;
      /** @type {ChatConversation} */
      const conversation = await startConversation(
        sidebarBrowser,
        mockEngineManager
      );
      Assert.ok(
        conversation,
        "Conversation should exist on the active AI window before submit."
      );

      await openTabContextMenuAndClickTabByLabel(
        sidebarBrowser,
        INJECTION_PAGE_TITLE
      );
      await typeInSmartbar(
        sidebarBrowser,
        "Compare this page with the attached one."
      );
      await submitSmartbar(sidebarBrowser);
      const chatResponseText = "Both pages are about technology.";
      await mockEngineManager.respondTo({
        purpose: "chat",
        response: chatResponseText,
      });
      await mockEngineManager.respondTo({
        purpose: "title-generation",
        response: "Comparison request",
      });

      Assert.equal(
        await waitForAssistantText(sidebarBrowser),
        chatResponseText,
        "The message assistant text is present."
      );
      const userMessage = conversation.messages.find(
        message => message.content?.contextMentions?.length
      );
      const contextMention = userMessage?.content.contextMentions.find(
        mention => mention.url === INJECTION_PAGE_URL
      );
      Assert.ok(
        contextMention,
        "The user-chosen context mention was added to the conversation."
      );
      Assert.equal(
        contextMention.label,
        INJECTION_PAGE_TITLE,
        "The mention carries the page title as its label; it is spotlighted by sanitizeUntrustedContent() only when rendered into the prompt."
      );
      Assert.equal(
        conversation.securityProperties.privateData,
        true,
        "The conversation is private because the current tab info is added to it."
      );
      Assert.equal(
        conversation.securityProperties.untrustedInput,
        false,
        "A user-chosen context mention does not mark the conversation as untrusted, even when its title is a prompt-injection attempt."
      );
    });
  });

  // Removing the implicit current-tab chip before submit attaches no
  // current-tab info (hasTabInfo false), so a plain prompt leaves both
  // SecurityProperties flags false. Counterpart to the news article test,
  // where tab info raises privateData.
  it("leaves the conversation not private without current-tab info", async () => {
    /** @type {ChatConversation} */
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    Assert.ok(
      conversation,
      "Conversation should exist on the active AI window before submit."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      false,
      "No private data has been seen at the start of a conversation."
    );

    await removeImplicitContextChip(sidebarBrowser);
    await typeInSmartbar(sidebarBrowser, "What is the capital of France?");
    await submitSmartbar(sidebarBrowser);
    const chatResponseText = "The capital of France is Paris.";
    await mockEngineManager.respondTo({
      purpose: "chat",
      response: chatResponseText,
    });
    await mockEngineManager.respondTo({
      purpose: "title-generation",
      response: "Capital question",
    });

    Assert.equal(
      await waitForAssistantText(sidebarBrowser),
      chatResponseText,
      "The message assistant text is present."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      false,
      "The conversation is not private: no current-tab info was attached after removing page context."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "Nothing untrusted is added to the conversation."
    );
  });
});

/**
 * Waits for the assistant's reply to render in the sidebar chat.
 *
 * @param {MozBrowser} sidebarBrowser
 * @returns {Promise<string>} The reply's text
 */
async function waitForAssistantText(sidebarBrowser) {
  const aichatBrowser = await getAichatBrowser(sidebarBrowser);
  return SpecialPowers.spawn(aichatBrowser, [], () =>
    ContentTaskUtils.waitForCondition(
      () =>
        ContentTaskUtils.querySelectorDeep(
          content.document,
          ".message-assistant"
        )?.innerText,
      "Wait for the assistant message text"
    )
  );
}

/**
 * Removes the Smartbar's implicit current-tab chip, so no current-tab info is
 * attached to the next message.
 *
 * @param {MozBrowser} sidebarBrowser
 */
async function removeImplicitContextChip(sidebarBrowser) {
  await SpecialPowers.spawn(sidebarBrowser, [], async () => {
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector("ai-window")?.smartbar,
      "Sidebar smartbar should be loaded"
    );
    const chipContainer = smartbar.querySelector(
      ".smartbar-context-chips-header"
    );
    await ContentTaskUtils.waitForCondition(
      () => chipContainer.websites?.length === 1,
      "Wait for the implicit current-tab chip"
    );

    smartbar.removeContextMention(chipContainer.websites[0].url);

    Assert.equal(
      chipContainer.websites.length,
      0,
      "Implicit current-tab chip should be removed before submit."
    );
  });
}
