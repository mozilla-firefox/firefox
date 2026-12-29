/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const UNCHECKED_TAB = {
  linkedPanel: "panel-1",
  url: "https://example.com",
  title: "Example",
  checked: false,
};

describe("tool UI in the Smart Window chat", () => {
  const page = useSharedAIWindow({ engine: true });
  let aichatBrowser;

  beforeEach(async () => {
    aichatBrowser = await getAichatBrowser(page.browser);
  });

  afterEach(async () => {
    aichatBrowser = null;
  });

  describe("website confirmation", () => {
    it("renders inside the assistant message bubble", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Close some tabs",
        assistantMessage: "Please confirm which tabs to close.",
        messageId: "msg-123",
        toolUIData: {
          toolCallId: "tool-123",
          uiType: "website-confirmation",
          properties: {
            tabs: [
              {
                linkedPanel: "panel-1",
                url: "https://example.com",
                title: "Example Site",
                iconSrc: "chrome://branding/content/icon16.png",
                checked: true,
              },
              {
                linkedPanel: "panel-2",
                url: "https://mozilla.org",
                title: "Mozilla",
                iconSrc: "chrome://branding/content/icon16.png",
                checked: false,
              },
            ],
          },
        },
      });

      const { inAssistantBubble } = await waitForToolUI(
        aichatBrowser,
        "ai-website-confirmation"
      );

      Assert.ok(
        inAssistantBubble,
        "ai-website-confirmation should be inside assistant message bubble"
      );
    });

    it("bubbles its submit event to ai-chat-content and the document", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Close tabs",
        assistantMessage: "Please confirm the tabs to close.",
        messageId: "msg-confirm",
        toolUIData: {
          toolCallId: "tool-confirm",
          uiType: "website-confirmation",
          properties: {
            tabs: [
              {
                linkedPanel: "panel-1",
                url: "https://example.com",
                title: "Example",
                checked: true,
              },
            ],
          },
        },
      });
      await waitForToolUI(aichatBrowser, "ai-website-confirmation");

      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const confirmation = chatContent.shadowRoot.querySelector(
          "ai-website-confirmation"
        );
        let eventBubbledToChatContent = false;
        let eventBubbledToDocument = false;
        let receivedDetail = null;
        const chatContentHandler = event => {
          eventBubbledToChatContent = true;
          receivedDetail = event.detail;
        };
        chatContent.addEventListener(
          "ai-website-confirmation:submit",
          chatContentHandler,
          { once: true }
        );
        const documentHandler = () => {
          eventBubbledToDocument = true;
        };
        content.document.addEventListener(
          "ai-website-confirmation:submit",
          documentHandler,
          { once: true }
        );

        confirmation.dispatchEvent(
          new content.CustomEvent("ai-website-confirmation:submit", {
            bubbles: true,
            composed: true,
            detail: {
              selectedTabs: [
                {
                  linkedPanel: "panel-1",
                  url: "https://example.com",
                  title: "Example",
                },
              ],
            },
          })
        );
        chatContent.removeEventListener(
          "ai-website-confirmation:submit",
          chatContentHandler
        );
        content.document.removeEventListener(
          "ai-website-confirmation:submit",
          documentHandler
        );

        Assert.ok(
          eventBubbledToChatContent,
          "Submit event should bubble to ai-chat-content"
        );
        Assert.ok(
          eventBubbledToDocument,
          "Submit event should bubble to document"
        );
        Assert.ok(
          receivedDetail && receivedDetail.selectedTabs,
          "Event detail should contain selectedTabs"
        );
        Assert.equal(
          receivedDetail.selectedTabs.length,
          1,
          "Should have one selected tab"
        );
        Assert.equal(
          receivedDetail.selectedTabs[0].url,
          "https://example.com",
          "Selected tab should have correct URL"
        );
      });
    });

    it("forwards select all and deselect all as tool UI updates", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Act on tabs",
        assistantMessage: "Please confirm the tabs.",
        messageId: "msg-toggle-website-confirmation",
        toolUIData: {
          toolCallId: "tool-toggle-website-confirmation",
          uiType: "website-confirmation",
          properties: { tabs: [UNCHECKED_TAB] },
        },
      });

      const updates = await toggleAllTwice(aichatBrowser);

      Assert.deepEqual(
        updates,
        toggleAllUpdates("tool-toggle-website-confirmation"),
        "website-confirmation: select all then deselect all are forwarded"
      );
    });
  });

  describe("tab group confirmation", () => {
    it("renders inside the assistant message bubble with a retry button", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Group these tabs",
        assistantMessage: "Please confirm which tabs to group.",
        messageId: "msg-group",
        toolUIData: {
          toolCallId: "tool-group",
          uiType: "tab-group-confirmation",
          properties: {
            tabs: [
              {
                linkedPanel: "panel-1",
                url: "https://example.com",
                title: "Example Site",
                iconSrc: "chrome://branding/content/icon16.png",
                checked: true,
              },
              {
                linkedPanel: "panel-2",
                url: "https://mozilla.org",
                title: "Mozilla",
                iconSrc: "chrome://branding/content/icon16.png",
                checked: true,
              },
            ],
            tabGroupLabel: "Research",
          },
        },
      });

      // ai-chat-content renders the website confirmation for tab groups too.
      const { inAssistantBubble } = await waitForToolUI(
        aichatBrowser,
        "ai-website-confirmation"
      );

      Assert.ok(
        inAssistantBubble,
        "Confirmation should be inside assistant message bubble"
      );
      Assert.ok(
        await hasRetryButton(aichatBrowser),
        "Retry button should still show for a non-resume-activity tab group confirmation"
      );
    });

    // Retrying a resume-activity conversation's generated response would lose
    // its bespoke system prompt and context.
    it("hides the retry button for a resume-activity response", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Pick up your research",
        assistantMessage: "Here's where you left off.",
        messageId: "msg-resume",
        toolUIData: {
          toolCallId: "resume-activity-memory-1",
          uiType: "tab-group-confirmation",
          isResumeActivity: true,
          properties: {
            actionType: "open_tabs",
            tabGroupLabel: "Your research",
            tabs: [
              {
                url: "https://example.com",
                title: "Example Site",
                iconSrc: "page-icon:https://example.com",
                checked: false,
              },
            ],
          },
        },
      });

      Assert.ok(
        !(await hasRetryButton(aichatBrowser)),
        "Retry button should be hidden for a resume-activity response"
      );
    });

    it("includes the tab group label in its submit event", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Group tabs",
        assistantMessage: "Please confirm tabs to group.",
        messageId: "msg-group-event",
        toolUIData: {
          toolCallId: "tool-group-event",
          uiType: "tab-group-confirmation",
          properties: {
            tabs: [
              {
                linkedPanel: "panel-1",
                url: "https://example.com",
                title: "Example",
                checked: true,
              },
            ],
            tabGroupLabel: "Work",
          },
        },
      });
      await waitForToolUI(aichatBrowser, "ai-website-confirmation");

      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        const confirmation = chatContent.shadowRoot.querySelector(
          "ai-website-confirmation"
        );
        let receivedDetail = null;
        const handler = event => {
          receivedDetail = event.detail;
        };
        chatContent.addEventListener(
          "ai-website-confirmation:submit",
          handler,
          {
            once: true,
          }
        );

        confirmation.dispatchEvent(
          new content.CustomEvent("ai-website-confirmation:submit", {
            bubbles: true,
            composed: true,
            detail: {
              selectedTabs: [
                {
                  linkedPanel: "panel-1",
                  url: "https://example.com",
                  title: "Example",
                },
              ],
              tabGroupLabel: "Work",
            },
          })
        );
        chatContent.removeEventListener(
          "ai-website-confirmation:submit",
          handler
        );

        Assert.ok(receivedDetail, "Should receive event detail");
        Assert.equal(
          receivedDetail.tabGroupLabel,
          "Work",
          "Event detail should include tabGroupLabel"
        );
        Assert.equal(
          receivedDetail.selectedTabs.length,
          1,
          "Should have selected tabs"
        );
      });
    });

    it("forwards select all and deselect all as tool UI updates", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Act on tabs",
        assistantMessage: "Please confirm the tabs.",
        messageId: "msg-toggle-tab-group-confirmation",
        toolUIData: {
          toolCallId: "tool-toggle-tab-group-confirmation",
          uiType: "tab-group-confirmation",
          properties: { actionType: "open_tabs", tabs: [UNCHECKED_TAB] },
        },
      });

      const updates = await toggleAllTwice(aichatBrowser);

      Assert.deepEqual(
        updates,
        toggleAllUpdates("tool-toggle-tab-group-confirmation"),
        "tab-group-confirmation: select all then deselect all are forwarded"
      );
    });
  });

  describe("action result", () => {
    it("renders inside the assistant message bubble for closed tabs", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Close the example and mozilla tabs",
        assistantMessage: "I've closed those tabs for you.",
        messageId: "msg-456",
        toolUIData: {
          toolCallId: "tool-456",
          uiType: "ai-action-result",
          properties: {
            confirmedData: {
              actionType: "close_tabs",
              selectedTabs: [
                {
                  linkedPanel: "panel-1",
                  url: "https://example.com",
                  title: "Example Site",
                },
                {
                  linkedPanel: "panel-2",
                  url: "https://mozilla.org",
                  title: "Mozilla",
                },
              ],
              operationId: "op-123",
              requestedCount: 2,
              failedTabs: [],
            },
          },
        },
      });

      const { inAssistantBubble } = await waitForToolUI(
        aichatBrowser,
        "ai-action-confirmation"
      );

      Assert.ok(
        inAssistantBubble,
        "ai-action-confirmation should be inside assistant message bubble"
      );
    });

    it("renders inside the assistant message bubble for restored tabs", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Undo close tabs",
        assistantMessage: "I've restored the tabs.",
        messageId: "msg-789",
        toolUIData: {
          toolCallId: "tool-789",
          uiType: "ai-action-result",
          properties: {
            confirmedData: {
              actionType: "close_tabs",
              wasRestored: true,
              restoredCount: 2,
              originalClosedTabs: [
                {
                  linkedPanel: "panel-1",
                  url: "https://example.com",
                  title: "Example Site",
                },
                {
                  linkedPanel: "panel-2",
                  url: "https://mozilla.org",
                  title: "Mozilla",
                },
              ],
            },
          },
        },
      });

      const { inAssistantBubble } = await waitForToolUI(
        aichatBrowser,
        "ai-action-confirmation"
      );

      Assert.ok(
        inAssistantBubble,
        "ai-action-confirmation should be inside assistant message bubble"
      );
    });

    it("renders for grouped tabs", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Group the research tabs",
        assistantMessage: "I've grouped those tabs for you.",
        messageId: "msg-grouped",
        toolUIData: {
          toolCallId: "tool-grouped",
          uiType: "ai-action-result",
          properties: {
            confirmedData: {
              actionType: "group_tabs",
              selectedTabs: [
                { url: "https://example.com", title: "Example Site" },
                { url: "https://mozilla.org", title: "Mozilla" },
              ],
              group: {
                id: "group-123",
                label: "Research",
                color: "blue",
                tabCount: 2,
              },
              operationId: "group-123",
            },
          },
        },
      });

      await waitForToolUI(aichatBrowser, "ai-action-confirmation");
    });

    it("renders for ungrouped tabs", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Undo tab group",
        assistantMessage: "I've ungrouped those tabs.",
        messageId: "msg-ungrouped",
        toolUIData: {
          toolCallId: "tool-ungrouped",
          uiType: "ai-action-result",
          properties: {
            confirmedData: {
              actionType: "group_tabs",
              wasRestored: true,
              originalGroupedTabs: [
                { url: "https://example.com", title: "Example Site" },
                { url: "https://mozilla.org", title: "Mozilla" },
              ],
            },
          },
        },
      });

      await waitForToolUI(aichatBrowser, "ai-action-confirmation");
    });
  });
});

/**
 * Waits for a tool UI element to render in the chat.
 *
 * @param {MozBrowser} aichatBrowser
 * @param {string} tagName - The tool UI element's tag name.
 * @returns {Promise<{inAssistantBubble: boolean}>} Whether the element sits in
 *   an assistant message bubble.
 */
function waitForToolUI(aichatBrowser, tagName) {
  return SpecialPowers.spawn(aichatBrowser, [tagName], async tag => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await chatContent.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () => chatContent.shadowRoot.querySelector(tag)
    );
    const element = chatContent.shadowRoot.querySelector(tag);
    Assert.ok(element, `${tag} component should be rendered`);
    return {
      inAssistantBubble:
        !!element.parentElement.parentElement?.classList.contains(
          "chat-bubble-assistant"
        ),
    };
  });
}

/**
 * @param {MozBrowser} aichatBrowser
 * @returns {Promise<boolean>} Whether the assistant message footer renders a
 *   retry button.
 */
function hasRetryButton(aichatBrowser) {
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await chatContent.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () => chatContent.shadowRoot.querySelector("assistant-message-footer")
    );
    const footer = chatContent.shadowRoot.querySelector(
      "assistant-message-footer"
    );
    await footer.updateComplete;
    return !!footer.shadowRoot.querySelector("moz-button.retry-button");
  });
}

/**
 * Clicks the confirmation card's "Select all" / "Deselect all" button twice.
 *
 * @param {MozBrowser} aichatBrowser
 * @returns {Promise<Array<{toolCallId: string, updateType: string,
 *   allSelected: boolean}>>} The tool UI updates the clicks dispatched.
 */
function toggleAllTwice(aichatBrowser) {
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await chatContent.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () => chatContent.shadowRoot.querySelector("ai-website-confirmation")
    );
    const confirmation = chatContent.shadowRoot.querySelector(
      "ai-website-confirmation"
    );
    await confirmation.updateComplete;
    const updates = [];
    const listener = event => updates.push(event.detail);
    chatContent.addEventListener("AIChatContent:ToolUIUpdate", listener);

    const toggleButton =
      confirmation.shadowRoot.querySelectorAll("moz-button")[1];
    toggleButton.click();
    await confirmation.updateComplete;
    toggleButton.click();

    chatContent.removeEventListener("AIChatContent:ToolUIUpdate", listener);
    return updates.map(update => ({
      toolCallId: update.toolCallId,
      updateType: update.updateType,
      allSelected: update.updateData.allSelected,
    }));
  });
}

/**
 * @param {string} toolCallId
 * @returns {Array<object>} The updates that selecting then deselecting all
 *   tabs should forward.
 */
function toggleAllUpdates(toolCallId) {
  return [
    { toolCallId, updateType: "toggle-all-tab-selection", allSelected: true },
    { toolCallId, updateType: "toggle-all-tab-selection", allSelected: false },
  ];
}
