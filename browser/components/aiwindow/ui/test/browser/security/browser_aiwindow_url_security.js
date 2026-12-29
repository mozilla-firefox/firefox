/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Browser tests for AI Window URL security validation.
 *
 * Tests the seen-URL-based link unfurling flow where:
 * 1. seenUrls is pushed to ai-chat-message via the seenUrls property
 * 2. ai-chat-message renders markdown and unfurls unseen links
 * 3. Links present in seenUrls render normally; others are disclosed
 *
 * These tests verify the security invariants at the component boundary:
 * - Fail-closed: unseen links are unfurled by default
 * - Seen links render normally when URL is in seenUrls
 * - Unseen links remain disclosed
 *
 * Note: Uses wrappedJSObject to bypass Xray wrappers that can prevent
 * Lit property setters from firing in mochitest environment.
 */

const SEEN_URL = "https://trusted.example.com/page";
const UNSEEN_URL = "https://untrusted.example.com/page";

describe("Link unfurling in an ai-chat-message", () => {
  const tabs = useTabs();
  let tab;

  beforeEach(async () => {
    tab = await tabs.open("about:aichatcontent");
  });

  it("discloses every link when no URL has been seen", async () => {
    await renderAssistantMessage(tab.linkedBrowser, {
      messageId: "test-fail-closed",
      message:
        "Check out [Example](https://example.com) and [Test](https://test.com).",
    });

    const { anchors } = await waitForRenderedLinks(
      tab.linkedBrowser,
      "test-fail-closed",
      { anchors: 2, labels: 2 }
    );
    Assert.equal(anchors.length, 2, "Should have 2 disclosure anchors");
    Assert.deepEqual(
      anchors.map(anchor => anchor.text),
      anchors.map(anchor => anchor.href),
      "Disclosure anchor text should match its href"
    );
  });

  it("renders seen links and discloses unseen ones", async () => {
    // Set seenUrls before the message so it's used for the first render.
    await renderAssistantMessage(tab.linkedBrowser, {
      messageId: "test-trusted-untrusted",
      message: `Visit [Trusted](${SEEN_URL}) or [Untrusted](${UNSEEN_URL}).`,
      seenUrls: [SEEN_URL],
    });

    const { anchors, labels } = await waitForRenderedLinks(
      tab.linkedBrowser,
      "test-trusted-untrusted",
      { anchors: 2, labels: 1 }
    );
    Assert.deepEqual(
      anchors,
      [
        { href: SEEN_URL, text: "Trusted" },
        { href: UNSEEN_URL, text: UNSEEN_URL },
      ],
      "The seen anchor keeps its text and the disclosure anchor shows the unseen URL"
    );
    Assert.deepEqual(
      labels,
      ["Untrusted"],
      "Untrusted label should have original text"
    );
  });

  it("stops disclosing a link once its URL is seen", async () => {
    const url = "https://example.com/article";
    await renderAssistantMessage(tab.linkedBrowser, {
      messageId: "test-trust-update",
      message: `Read this [Article](${url}).`,
    });
    const before = await waitForRenderedLinks(
      tab.linkedBrowser,
      "test-trust-update",
      { anchors: 1, labels: 1 }
    );
    Assert.deepEqual(
      before.labels,
      ["Article"],
      "Link should show unseen label initially (fail-closed)"
    );

    await SpecialPowers.spawn(tab.linkedBrowser, [url], seen => {
      const el = content.document.querySelector(
        'ai-chat-message[data-message-id="test-trust-update"]'
      );
      el.wrappedJSObject.seenUrls = Cu.cloneInto(new Set([seen]), content);
    });

    const after = await waitForRenderedLinks(
      tab.linkedBrowser,
      "test-trust-update",
      { anchors: 1, labels: 0 }
    );
    Assert.deepEqual(
      after.anchors,
      [{ href: url, text: "Article" }],
      "Seen link should be enabled with its href and original text"
    );
  });
});

describe("Link unfurling in a Smart Window chat", () => {
  const page = useSharedAIWindow({ engine: true });
  let browser;

  beforeEach(() => {
    browser = page.browser;
  });

  /**
   * This test exercises the real push chain:
   * - dispatchSeenUrlsToChatContent sends seen URLs from parent to child
   * - Child dispatches event to ai-chat-content
   * - ai-chat-message unfurls links not in seenUrls
   */
  it("discloses links that aren't in the seen URLs the actor pushes", async () => {
    const testConversationId = "test-integration-conv-" + Date.now();
    const testMessageId = "test-integration-msg";
    const aichatBrowser = await getAichatBrowser(browser);
    const innerBC = aichatBrowser.browsingContext;
    Assert.equal(
      innerBC.currentURI.spec,
      "about:aichatcontent",
      "Inner browser should load chat content"
    );
    Assert.equal(
      innerBC.currentRemoteType,
      "privilegedabout",
      "Inner browser should have privilegedabout remote type."
    );
    await SpecialPowers.spawn(innerBC, [], async () => {
      const chatContent = content.document.querySelector("ai-chat-content");
      await chatContent.wrappedJSObject.updateComplete;
      Assert.ok(
        chatContent.shadowRoot.querySelector(".chat-content-wrapper"),
        "The ready chat content has rendered its wrapper"
      );
    });

    const seenUrlsPushed = BrowserTestUtils.waitForContentEvent(
      aichatBrowser,
      "aiChatContentActor:seen-urls",
      true,
      event => event.detail.conversationId.startsWith("test-integration-conv-"),
      true
    );
    innerBC.currentWindowGlobal
      .getActor("AIChatContent")
      .dispatchSeenUrlsToChatContent({
        conversationId: testConversationId,
        seenUrls: new Set([SEEN_URL]),
      });
    await seenUrlsPushed;
    await SpecialPowers.spawn(
      innerBC,
      [UNSEEN_URL, SEEN_URL, testConversationId, testMessageId],
      (unseen, seen, convId, messageId) => {
        const chatContent = content.document.querySelector("ai-chat-content");
        Assert.equal(
          chatContent.wrappedJSObject.conversationId,
          convId,
          "The actor updated seen URLs for this conversation"
        );
        Assert.ok(
          chatContent.wrappedJSObject.seenUrls.has(seen),
          "The seen URL was pushed through the actor chain"
        );
        const detail = Cu.cloneInto(
          {
            role: "assistant",
            ordinal: 0,
            id: messageId,
            content: {
              body: `Visit [Trusted](${seen}) or [Untrusted](${unseen}).`,
            },
            memoriesApplied: [],
            tokens: { search: [] },
            webSearchQueries: [],
            followUpSuggestions: [],
            convId,
          },
          content
        );
        chatContent.dispatchEvent(
          new content.CustomEvent("aiChatContentActor:message", {
            detail,
            bubbles: true,
          })
        );
      }
    );

    const { anchors, labels } = await waitForRenderedLinks(
      innerBC,
      testMessageId,
      { anchors: 2, labels: 1 }
    );
    Assert.deepEqual(
      anchors,
      [
        { href: SEEN_URL, text: "Trusted" },
        { href: UNSEEN_URL, text: UNSEEN_URL },
      ],
      "The seen anchor keeps its text and the disclosure anchor shows the unseen URL"
    );
    Assert.deepEqual(labels, ["Untrusted"], "Unseen label text should match");
  });

  /**
   * Regression test: A malformed URL that causes URL.parse() to return null
   * must not throw. Exercises the full flow from LLM response to rendered
   * message.
   */
  it("renders a reply with a malformed URL", async () => {
    await typeInSmartbar(browser, "hello");
    await submitSmartbar(browser);

    await page.engine.respondTo({
      purpose: "chat",
      response: "Oops: [click](http://[unclosed)",
    });

    // If #isSettingsURL throws on a null-parsed URL then getAssistantMessage()
    // never completes and no assistant message appears.
    await waitForAssistantReply(browser);
  });
});

/**
 * Adds an assistant ai-chat-message to the page.
 *
 * @param {MozBrowser} browser - A tab showing about:aichatcontent
 * @param {object} options
 * @param {string} options.messageId
 * @param {string} options.message - Markdown body of the message
 * @param {string[]} [options.seenUrls] - URLs the conversation has seen
 */
async function renderAssistantMessage(
  browser,
  { messageId, message, seenUrls }
) {
  await SpecialPowers.spawn(
    browser,
    [messageId, message, seenUrls],
    async (id, body, seen) => {
      if (content.document.readyState !== "complete") {
        await ContentTaskUtils.waitForEvent(content, "load");
      }
      await content.customElements.whenDefined("ai-chat-message");

      const el = content.document.createElement("ai-chat-message");
      content.document.body.appendChild(el);
      const elJS = el.wrappedJSObject;
      if (seen) {
        elJS.seenUrls = Cu.cloneInto(new Set(seen), content);
      }
      // `role` reflects to the `data-message-role` attribute: the bare `role`
      // attribute is the native ARIA role and collides with the reactive
      // property, so it's set via the data-* attribute instead.
      // TODO: rename the reactive property off `role` so callers can set it
      // directly (`elJS.role = "assistant"`).
      el.setAttribute("data-message-role", "assistant");
      elJS.messageId = id;
      el.setAttribute("data-message-id", id);
      elJS.message = body;
      el.setAttribute("message", body);
    }
  );
}

/**
 * Waits for an assistant message to render a number of links and disclosure
 * labels, then returns them.
 *
 * @param {MozBrowser|BrowsingContext} target - Hosts the message, in its page or
 *   in the page's ai-chat-content
 * @param {string} messageId
 * @param {object} expected
 * @param {number} expected.anchors - Number of links with an href
 * @param {number} expected.labels - Number of disclosure labels
 * @returns {Promise<{anchors: Array<{href: ?string, text: string}>, labels: string[]}>}
 */
function waitForRenderedLinks(target, messageId, expected) {
  return SpecialPowers.spawn(
    target,
    [messageId, expected],
    async (id, { anchors, labels }) => {
      const selector = `ai-chat-message[data-message-id="${id}"]`;
      const standaloneMessage = content.document.querySelector(selector);
      const root = standaloneMessage
        ? standaloneMessage.parentNode
        : content.document.querySelector("ai-chat-content").shadowRoot;
      const getMessage = () => root.querySelector(selector);
      await ContentTaskUtils.waitForMutationCondition(
        root,
        {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["data-message-id"],
        },
        getMessage
      );
      const message = getMessage();
      await (message.wrappedJSObject ?? message).updateComplete;
      const messageRoot = message.shadowRoot;
      const getAssistantDiv = () =>
        messageRoot.querySelector(".message-assistant");
      await ContentTaskUtils.waitForMutationCondition(
        messageRoot,
        {
          childList: true,
          subtree: true,
          attributes: true,
          characterData: true,
        },
        () => {
          const div = getAssistantDiv();
          return (
            div?.querySelectorAll("a[href]").length === anchors &&
            div.querySelectorAll(".untrusted-link-label").length === labels
          );
        }
      );
      const assistantDiv = getAssistantDiv();
      return {
        anchors: Array.from(assistantDiv.querySelectorAll("a"), a => ({
          href: a.getAttribute("href"),
          text: a.textContent,
        })),
        labels: Array.from(
          assistantDiv.querySelectorAll(".untrusted-link-label"),
          label => label.textContent
        ),
      };
    }
  );
}
