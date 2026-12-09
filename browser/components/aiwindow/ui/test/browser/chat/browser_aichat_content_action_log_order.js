/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The tool message of a turn, with the action log that the parent dispatch in
// ai-window attaches.
const OPEN_TABS_TOOL_MESSAGE = {
  role: "tool",
  convId: "conv1",
  ordinal: 3,
  content: { tool_call_id: "t1", name: "get_open_tabs", body: [] },
  actionLog: OPEN_TABS_ACTION_LOG,
};

// The action log of a tool that runs after the assistant's preamble.
const PREAMBLE_TOOL_MESSAGE = {
  role: "tool",
  convId: "conv1",
  ordinal: 4,
  content: { tool_call_id: "tc_1", name: "get_open_tabs" },
  actionLog: {
    uiType: "action-log",
    pendingLabel: { l10nId: "action-log-getting-open-tabs" },
    row: {
      labelL10nId: "action-log-got-open-tabs",
      labelL10nArgs: null,
      items: [],
    },
  },
};

describe("action log in the chat content", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openChatContentTab();
    browser = tab.linkedBrowser;
  });

  afterEach(() => {
    BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
    tab = null;
  });

  it("renders above the assistant bubble of its turn", async () => {
    await dispatchToChatContent(browser, [
      [
        "message",
        {
          role: "user",
          convId: "conv1",
          ordinal: 1,
          content: { body: "What tabs are open?" },
        },
      ],
      // The empty assistant placeholder lands at ordinal 2
      [
        "message",
        {
          role: "assistant",
          convId: "conv1",
          ordinal: 2,
          id: "msg-assist-1",
          content: { body: "You have two tabs open." },
          memoriesApplied: [],
          followUpSuggestions: [],
        },
      ],
      // The tool message arrives at ordinal 3, higher than the assistant
      // placeholder's
      [
        "message",
        {
          ...OPEN_TABS_TOOL_MESSAGE,
          content: {
            tool_call_id: "tc_open_tabs",
            name: "get_open_tabs",
            body: [
              { url: "https://example.com/", title: "Example" },
              { url: "https://firefox.com/", title: "Firefox" },
            ],
          },
        },
      ],
    ]);

    await SpecialPowers.spawn(browser, [], () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      const inner = chatContent.shadowRoot.querySelector(".chat-inner-wrapper");
      const children = Array.from(inner.children);
      const userBubble = children.find(c =>
        c.classList?.contains("chat-bubble-user")
      );
      const assistantBubble = children.find(c =>
        c.classList?.contains("chat-bubble-assistant")
      );
      const actionCard = children.find(
        c => c.tagName?.toLowerCase() === "ai-action-result"
      );

      Assert.greaterOrEqual(
        children.length,
        3,
        "User bubble, action log card, and assistant bubble are rendered"
      );
      Assert.ok(userBubble, "User bubble rendered");
      Assert.ok(assistantBubble, "Assistant bubble rendered");
      Assert.ok(actionCard, "Action log <ai-action-result> rendered");
      // The action log card precedes the assistant bubble in DOM order even
      // though the assistant has a lower ordinal.
      Assert.less(
        children.indexOf(actionCard),
        children.indexOf(assistantBubble),
        "Action log card appears above the assistant bubble"
      );
      Assert.less(
        children.indexOf(userBubble),
        children.indexOf(actionCard),
        "User bubble appears above the action log card"
      );
    });
  });

  it("is not rendered for a tool message without one", async () => {
    await dispatchToChatContent(browser, [
      [
        "message",
        {
          role: "tool",
          convId: "conv1",
          ordinal: 1,
          content: { tool_call_id: "tc_x", name: "get_open_tabs", body: [] },
        },
      ],
    ]);

    await SpecialPowers.spawn(browser, [], () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      Assert.equal(
        chatContent.shadowRoot.querySelector("ai-action-result"),
        null,
        "No action log card rendered when actionLog payload is missing"
      );
    });
  });

  it("stays rendered for a past turn after the next prompt", async () => {
    await dispatchToChatContent(browser, [
      [
        "message",
        { role: "user", convId: "conv1", ordinal: 1, content: { body: "Q1" } },
      ],
      [
        "message",
        {
          role: "assistant",
          convId: "conv1",
          ordinal: 2,
          id: "msg-a1",
          content: { body: "A1" },
          memoriesApplied: [],
        },
      ],
      ["message", OPEN_TABS_TOOL_MESSAGE],
      [
        "message",
        { role: "user", convId: "conv1", ordinal: 4, content: { body: "Q2" } },
      ],
    ]);

    await SpecialPowers.spawn(browser, [], () => {
      const root = content.document.querySelector("ai-chat-content").shadowRoot;
      Assert.equal(
        root.querySelectorAll("ai-action-result").length,
        1,
        "Past turn's action log card is still rendered"
      );
      Assert.equal(
        root.querySelectorAll(".chat-bubble-user").length,
        2,
        "Both user bubbles rendered"
      );
    });
  });

  it("lets the page chip show only on prompts from a new page", async () => {
    const PAGE_A = "https://example.com/pageA";
    const PAGE_B = "https://example.com/pageB";
    const userWithPageChip = (ordinal, pageUrl, body) => [
      "message",
      {
        role: "user",
        convId: "conv1",
        ordinal,
        content: {
          body,
          contextPageUrl: pageUrl,
          contextMentions: [{ url: pageUrl, label: "Page chip" }],
        },
      },
    ];

    await dispatchToChatContent(browser, [
      userWithPageChip(1, PAGE_A, "Q1"),
      [
        "message",
        {
          role: "assistant",
          convId: "conv1",
          ordinal: 2,
          id: "msg-a1",
          content: { body: "A1" },
          memoriesApplied: [],
        },
      ],
      ["message", OPEN_TABS_TOOL_MESSAGE],
      userWithPageChip(4, PAGE_A, "Q2"),
      userWithPageChip(5, PAGE_B, "Q3"),
    ]);

    await SpecialPowers.spawn(browser, [], () => {
      const userBubbles = content.document
        .querySelector("ai-chat-content")
        .shadowRoot.querySelectorAll(".chat-bubble-user");
      const hasChipContainer = bubble =>
        !!bubble.querySelector("website-chip-container");

      Assert.equal(
        userBubbles.length,
        3,
        "Three user message bubbles rendered"
      );
      Assert.ok(
        hasChipContainer(userBubbles[0]),
        "user message1 - chip is visible on the first turn"
      );
      Assert.ok(
        !hasChipContainer(userBubbles[1]),
        "user message2 - page chip suppressed because same page as user1"
      );
      Assert.ok(
        hasChipContainer(userBubbles[2]),
        "user message3 - chip visible again because page changed to pageB"
      );
    });
  });

  describe("for a tool that runs after the assistant's preamble", () => {
    const PROMPT = {
      role: "user",
      convId: "conv1",
      ordinal: 1,
      content: { body: "What tabs?" },
    };
    const PREAMBLE = assistantMessage(2, "msg-preamble", "Let me look.");
    const REPLY = assistantMessage(5, "msg-reply", "You have no tabs open.");

    describe("while the reply is generating", () => {
      beforeEach(async () => {
        await dispatchToChatContent(browser, [
          ["set-generating", { isGenerating: true }],
          ["message", PROMPT],
          ["message", PREAMBLE],
          ["message", PREAMBLE_TOOL_MESSAGE],
        ]);
      });

      it("keeps loading while its tool runs", async () => {
        Assert.ok(
          await isActionLogLoading(browser),
          "The action log keeps loading while its tool runs after the preamble"
        );
      });

      it("completes once the reply streams after its tools", async () => {
        await dispatchToChatContent(browser, [["message", REPLY]]);

        Assert.ok(
          !(await isActionLogLoading(browser)),
          "The action log completes once the reply streams after its tools"
        );
      });
    });

    describe("with the preamble shown", () => {
      beforeEach(async () => {
        await dispatchToChatContent(browser, [
          ["message", PROMPT],
          ["message", PREAMBLE],
        ]);
        // Marks the bubble so the tests can tell it was kept, not rebuilt.
        await SpecialPowers.spawn(browser, [], () => {
          content.document
            .querySelector("ai-chat-content")
            .shadowRoot.querySelector(
              ".chat-bubble-assistant"
            ).wrappedJSObject.isPreambleBubble = true;
        });
      });

      it("keeps the preamble's bubble when it appears above it", async () => {
        await dispatchToChatContent(browser, [
          ["message", PREAMBLE_TOOL_MESSAGE],
        ]);

        await SpecialPowers.spawn(browser, [], () => {
          const root =
            content.document.querySelector("ai-chat-content").shadowRoot;
          Assert.ok(
            root.querySelector(".chat-bubble-assistant").wrappedJSObject
              .isPreambleBubble,
            "The bubble is kept when the action log appears above it"
          );
        });
      });

      describe("once the reply completes", () => {
        beforeEach(async () => {
          await dispatchToChatContent(browser, [
            ["message", PREAMBLE_TOOL_MESSAGE],
          ]);
          await dispatchToChatContent(browser, [
            ["message", REPLY],
            [
              "message",
              {
                role: "assistant-message-complete",
                convId: "conv1",
                content: { id: "msg-reply" },
              },
            ],
          ]);
        });

        it("shows the preamble and the reply in one bubble with one footer", async () => {
          await SpecialPowers.spawn(browser, [], () => {
            const root =
              content.document.querySelector("ai-chat-content").shadowRoot;
            const count = selector => root.querySelectorAll(selector).length;

            Assert.equal(
              count(".chat-bubble-assistant"),
              1,
              "One assistant bubble"
            );
            Assert.ok(
              root.querySelector(".chat-bubble-assistant").wrappedJSObject
                .isPreambleBubble,
              "The bubble is kept when the reply starts after the preamble"
            );
            Assert.equal(
              root.querySelector(".chat-bubble-assistant ai-chat-message")
                .wrappedJSObject.message,
              "Let me look.\n\nYou have no tabs open.",
              "The bubble shows the preamble and the reply"
            );
            Assert.equal(count("assistant-message-footer"), 1, "One footer");
          });
        });

        it("copies the preamble and the reply together", async () => {
          await SpecialPowers.spawn(browser, [], async () => {
            const chatContent =
              content.document.querySelector("ai-chat-content");
            const copied = new Promise(resolve =>
              chatContent.addEventListener(
                "AIChatContent:DispatchAction",
                event => resolve(event.detail),
                { once: true }
              )
            );

            chatContent.dispatchEvent(
              new content.CustomEvent("copy-message", {
                detail: Cu.cloneInto({ messageId: "msg-reply" }, content),
                bubbles: true,
              })
            );

            Assert.equal(
              (await copied).text,
              "Let me look.\n\nYou have no tabs open.",
              "Copy copies the whole turn"
            );
          });
        });

        it("removes the turn but keeps the prompt when the reply is truncated", async () => {
          await dispatchToChatContent(browser, [
            ["truncate", { messageId: "msg-reply" }],
          ]);

          await SpecialPowers.spawn(browser, [], () => {
            const root =
              content.document.querySelector("ai-chat-content").shadowRoot;
            const count = selector => root.querySelectorAll(selector).length;
            Assert.deepEqual(
              [
                count(".chat-bubble-user"),
                count("ai-action-result"),
                count(".chat-bubble-assistant"),
              ],
              [1, 0, 0],
              "Truncating the reply removes the turn but keeps the user message"
            );
          });
        });
      });
    });
  });

  it("leaves a localized assistant message after a reply in its own bubble", async () => {
    const previousMessage = detail => [
      "message",
      { convId: "conv1", isPreviousMessage: true, ...detail },
    ];

    await dispatchToChatContent(browser, [
      previousMessage({ role: "user", ordinal: 1, content: { body: "Hello" } }),
      previousMessage({
        role: "assistant",
        ordinal: 2,
        id: "msg-reply",
        content: { body: "Hi!" },
      }),
      previousMessage({
        role: "assistant",
        ordinal: 3,
        id: "msg-l10n",
        content: {
          body: "",
          l10nId: "smartwindow-agent-monitor-limit-reached",
          l10nArgs: { count: 3 },
        },
      }),
    ]);

    await SpecialPowers.spawn(browser, [], () => {
      Assert.equal(
        content.document
          .querySelector("ai-chat-content")
          .shadowRoot.querySelectorAll(".chat-bubble-assistant").length,
        2,
        "A localized assistant message keeps its own bubble"
      );
    });
  });
});

/**
 * Builds an assistant message of the "conv1" conversation.
 *
 * @param {number} ordinal
 * @param {string} id
 * @param {string} body
 * @returns {object}
 */
function assistantMessage(ordinal, id, body) {
  return {
    role: "assistant",
    convId: "conv1",
    ordinal,
    id,
    content: { body },
    memoriesApplied: [],
    followUpSuggestions: [],
  };
}

/**
 * @param {MozBrowser} browser - Browser showing about:aichatcontent
 * @returns {Promise<boolean>} Whether the first action log is loading
 */
async function isActionLogLoading(browser) {
  return SpecialPowers.spawn(
    browser,
    [],
    () =>
      content.document
        .querySelector("ai-chat-content")
        .shadowRoot.querySelector("ai-action-result").wrappedJSObject.isLoading
  );
}
