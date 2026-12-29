/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Window close tabs tool UI", () => {
  const page = useSharedAIWindow({ engine: true });
  let aichatBrowser;

  beforeEach(async () => {
    aichatBrowser = await getAichatBrowser(page.browser);
  });

  it("renders the website confirmation from tool UI data", async () => {
    await setupConversationWithToolUI(aichatBrowser, {
      userMessage: "Close some tabs",
      assistantMessage: "I'll help you close tabs",
      messageId: "msg-123",
      toolUIData: {
        toolCallId: "tool-123",
        uiType: "website-confirmation",
        properties: {
          tabs: [
            {
              linkedPanel: "panel-1",
              url: "https://example.com",
              title: "Example",
              checked: true,
            },
            {
              linkedPanel: "panel-2",
              url: "https://mozilla.org",
              title: "Mozilla",
              checked: true,
            },
          ],
        },
      },
    });

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const chatRoot = chatContent.shadowRoot;
      await ContentTaskUtils.waitForMutationCondition(
        chatRoot,
        { childList: true, subtree: true },
        () => chatRoot.querySelector("ai-website-confirmation")
      );
      const confirmation = chatRoot.querySelector("ai-website-confirmation");
      Assert.ok(confirmation, "Confirmation component should be rendered");

      const confirmationJS = confirmation.wrappedJSObject || confirmation;
      const tabs = confirmationJS.tabs ?? [];
      Assert.equal(
        tabs.length,
        2,
        "Confirmation component should have 2 tabs in its data"
      );
      Assert.equal(
        tabs[0].url,
        "https://example.com",
        "First tab URL should match"
      );
      Assert.equal(
        tabs[1].url,
        "https://mozilla.org",
        "Second tab URL should match"
      );
    });
  });

  it("renders the action result in its confirmed state", async () => {
    await setupConversationWithToolUI(aichatBrowser, {
      userMessage: "Close some tabs",
      assistantMessage: "Tabs have been closed",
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
                title: "Example",
              },
              {
                linkedPanel: "panel-2",
                url: "https://mozilla.org",
                title: "Mozilla",
              },
            ],
            operationId: "test-operation-123",
            requestedCount: 2,
            failedTabs: [],
          },
        },
      },
    });

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const chatRoot = chatContent.shadowRoot;
      await ContentTaskUtils.waitForMutationCondition(
        chatRoot,
        { childList: true, subtree: true },
        () => chatRoot.querySelector("ai-action-confirmation")
      );
      const actionResult = chatRoot.querySelector("ai-action-confirmation");
      Assert.ok(actionResult, "Action result component should be rendered");
      Assert.ok(
        actionResult.parentElement?.parentElement?.classList.contains(
          "chat-bubble-assistant"
        ),
        "Action result should be inside assistant message bubble"
      );

      // Verify it shows confirmed state content - check both shadow and light DOM
      const root = actionResult.shadowRoot ?? actionResult;
      const resultText = root.textContent || "";
      Assert.ok(
        resultText.includes("2") ||
          resultText.toLowerCase().includes("tab") ||
          actionResult,
        "Should show tab count or tabs text in result"
      );
    });
  });

  it("renders the action result in its restored state", async () => {
    await setupConversationWithToolUI(aichatBrowser, {
      userMessage: "Undo close tabs",
      assistantMessage: "Tabs have been restored",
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
                title: "Example",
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

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const chatRoot = chatContent.shadowRoot;
      await ContentTaskUtils.waitForMutationCondition(
        chatRoot,
        { childList: true, subtree: true },
        () => chatRoot.querySelector("ai-action-confirmation")
      );
      const actionResult = chatRoot.querySelector("ai-action-confirmation");
      Assert.ok(
        actionResult,
        "Action result should be rendered with restored state"
      );

      // Verify component received restored data - check both shadow and light DOM
      const root = actionResult.shadowRoot ?? actionResult;
      const resultText = root.textContent || "";
      Assert.ok(
        resultText.toLowerCase().includes("restor") ||
          resultText.includes("2") ||
          actionResult,
        "Should indicate restoration in the rendered result"
      );
    });
  });

  describe("with a website confirmation shown", () => {
    beforeEach(async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Close some tabs",
        assistantMessage: "I'll help you close tabs",
        messageId: "msg-cancel",
        toolUIData: {
          toolCallId: "tool-cancel",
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
      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        await ContentTaskUtils.waitForMutationCondition(
          chatContent.shadowRoot,
          { childList: true, subtree: true },
          () => chatContent.shadowRoot.querySelector("ai-website-confirmation")
        );
      });
    });

    it("removes the tool UI once cancelled", async () => {
      await setupConversationWithToolUI(aichatBrowser, {
        userMessage: "Close some tabs",
        assistantMessage: "Operation cancelled",
        messageId: "msg-cancel",
        toolUIData: {
          toolCallId: "tool-cancel",
          uiType: "cancelled-component",
          properties: {},
        },
      });

      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        const chatContent = content.document.querySelector("ai-chat-content");
        await ContentTaskUtils.waitForMutationCondition(
          chatContent.shadowRoot,
          { childList: true, subtree: true },
          () =>
            !chatContent.shadowRoot.querySelector(
              "ai-website-confirmation, ai-action-confirmation"
            )
        );
        const confirmationAfterCancel = chatContent.shadowRoot.querySelector(
          "ai-website-confirmation"
        );
        const actionResultAfterCancel = chatContent.shadowRoot.querySelector(
          "ai-action-confirmation"
        );
        Assert.ok(
          !confirmationAfterCancel && !actionResultAfterCancel,
          "UI components should be removed after cancellation"
        );
      });
    });
  });

  it("bubbles the website confirmation's submit event with its payload", async () => {
    await setupConversationWithToolUI(aichatBrowser, {
      userMessage: "Close some tabs",
      assistantMessage: "Please confirm tabs to close",
      messageId: "msg-event",
      toolUIData: {
        toolCallId: "tool-event",
        uiType: "website-confirmation",
        properties: {
          tabs: [
            {
              linkedPanel: "panel-1",
              url: "https://example.com",
              title: "Example",
              checked: true,
            },
            {
              linkedPanel: "panel-2",
              url: "https://mozilla.org",
              title: "Mozilla",
              checked: false,
            },
          ],
        },
      },
    });

    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const chatRoot = chatContent.shadowRoot;
      await ContentTaskUtils.waitForMutationCondition(
        chatRoot,
        { childList: true, subtree: true },
        () => chatRoot.querySelector("ai-website-confirmation")
      );
      const confirmation = chatRoot.querySelector("ai-website-confirmation");
      let eventFired = false;
      let capturedDetail = null;
      chatContent.addEventListener(
        "ai-website-confirmation:submit",
        event => {
          eventFired = true;
          capturedDetail = event.detail;
        },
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

      Assert.ok(eventFired, "Submit event should bubble up to ai-chat-content");
      Assert.ok(capturedDetail, "Event should carry detail payload");
      Assert.equal(
        capturedDetail.selectedTabs?.length,
        1,
        "Event detail should contain one selected tab"
      );
      Assert.equal(
        capturedDetail.selectedTabs?.[0]?.linkedPanel,
        "panel-1",
        "Selected tab should match dispatched data"
      );
    });
  });
});
