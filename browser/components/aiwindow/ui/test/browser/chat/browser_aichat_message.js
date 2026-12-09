/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let chatTab;

add_setup(async function () {
  chatTab = await useTabs().open("about:aichatcontent");
});

describe("ai-chat-message", () => {
  let browser;

  beforeEach(async () => {
    browser = chatTab.linkedBrowser;
    await SpecialPowers.spawn(browser, [], async () => {
      await content.customElements.whenDefined("ai-chat-message");
      await content.customElements.whenDefined("smartwindow-chip");
      await content.customElements.whenDefined("ai-chat-table");
    });
  });

  afterEach(async () => {
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("ai-chat-message")?.remove();
    });
  });

  it("renders a user message's text", async () => {
    await setChatMessage(browser, "user", "Test user message");

    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () => {
        const div = el.shadowRoot?.querySelector(".message-user");
        return div?.textContent.includes("Test user message") && div;
      };
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true, characterData: true },
        find
      );
      const userDiv = find();

      Assert.ok(userDiv, "User message div should exist");
      Assert.ok(
        userDiv.textContent.includes("Test user message"),
        `User message content should be present (got: "${userDiv.textContent}")`
      );
    });
  });

  it("renders an assistant message's text", async () => {
    await setChatMessage(browser, "assistant", "Test AI response");

    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () => {
        const div = el.shadowRoot?.querySelector(".message-assistant");
        return div?.textContent.includes("Test AI response") && div;
      };
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true, characterData: true },
        find
      );
      const assistantDiv = find();

      Assert.ok(assistantDiv, "Assistant message div should exist");
      Assert.ok(
        assistantDiv.textContent.includes("Test AI response"),
        `Assistant message content should be present (got: "${assistantDiv.textContent}")`
      );
    });
  });

  it("renders markdown emphasis as markup", async () => {
    await setChatMessage(browser, "assistant", "**Bold** and *italic* text");

    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () => {
        const div = el.shadowRoot?.querySelector(".message-assistant");
        return div?.querySelector("strong") && div.querySelector("em") && div;
      };
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true },
        find
      );
      const assistantDiv = find();

      Assert.ok(
        assistantDiv.querySelector("strong"),
        `Expected <strong> in: ${assistantDiv.innerHTML}`
      );
      Assert.ok(
        assistantDiv.querySelector("em"),
        `Expected <em> in: ${assistantDiv.innerHTML}`
      );
    });
  });

  it("renders raw HTML as text", async () => {
    await setChatMessage(browser, "assistant", "<b>not bolded</b>");

    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () => {
        const div = el.shadowRoot?.querySelector(".message-assistant");
        return div?.textContent.includes("not bolded") && div;
      };
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true, characterData: true },
        find
      );
      const assistantDiv = find();

      Assert.ok(
        !assistantDiv.querySelector("b"),
        `Should not contain real <b>: ${assistantDiv.innerHTML}`
      );
      Assert.ok(
        assistantDiv.textContent.includes("not bolded"),
        `Raw HTML content should still be visible as text (got: "${assistantDiv.textContent}")`
      );
    });
  });

  it("renders a website mention as a chip", async () => {
    await setChatMessage(
      browser,
      "user",
      "Check [Google](mention:?href=https://www.google.com) for info"
    );

    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () => {
        const message = el.shadowRoot?.querySelector(".message-user");
        return (
          (message?.querySelector("smartwindow-chip") ||
            message?.querySelector('a[href^="mention:"]')) &&
          message
        );
      };
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true, attributes: true },
        find
      );
      const msg = find();
      info("message-user HTML: " + msg.innerHTML);
      const chip = msg.querySelector("smartwindow-chip");
      const mentionAnchor = msg.querySelector('a[href^="mention:"]');

      // If we still have the mention anchor, replacement didn't happen
      Assert.ok(
        !mentionAnchor,
        `mention anchor should be replaced (got: ${mentionAnchor?.outerHTML})`
      );
      Assert.ok(chip, "smartwindow-chip should be rendered");

      // Validate via rendered DOM (stable, avoids Xray property visibility)
      await ContentTaskUtils.waitForCondition(
        () => !!chip.shadowRoot,
        "chip should have a shadowRoot"
      );
      const link = chip.shadowRoot.querySelector("a.chip");
      Assert.ok(link, "chip should render <a class='chip'>");
      Assert.ok(
        link.href.startsWith("https://www.google.com"),
        `chip link href should be google.com (got: ${link.href})`
      );
      const img = chip.shadowRoot.querySelector("img.chip-icon");
      Assert.ok(img, "chip should render <img class='chip-icon'>");
      const imgSrc = img.getAttribute("src");
      Assert.ok(
        imgSrc.startsWith("page-icon:https://www.google.com") ||
          imgSrc.endsWith("defaultFavicon.svg"),
        `chip img src should use page-icon or fallback favicon (got: ${imgSrc})`
      );
      const label = chip.shadowRoot.querySelector(".chip-label");
      Assert.ok(label, "chip should render .chip-label");
      Assert.equal(
        label.textContent.trim(),
        "Google",
        "chip label text should be Google"
      );
    });
  });

  describe("with a tab group mention", () => {
    beforeEach(async () => {
      await setChatMessage(
        browser,
        "user",
        "Summarize [Trip planning](mention:?href=group%3Agroup-1&color=blue)"
      );
      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.querySelector("ai-chat-message");
        await ContentTaskUtils.waitForCondition(
          () =>
            el.shadowRoot
              ?.querySelector(".message-user smartwindow-chip")
              ?.shadowRoot?.querySelector(".chip-label"),
          "the tab group mention should become a chip"
        );
      });
    });

    it("renders a chip with the group's icon and label", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const doc = content.document;
        const chip = doc
          .querySelector("ai-chat-message")
          .shadowRoot.querySelector(".message-user smartwindow-chip");
        const icon = chip.shadowRoot.querySelector("tab-group-icon");
        const probe = doc.createElement("div");
        probe.style.backgroundColor = "var(--tab-group-blue)";
        doc.body.appendChild(probe);
        const expectedColor = content.getComputedStyle(probe).backgroundColor;
        probe.remove();

        Assert.ok(icon, "a tab group mention renders a tab group icon");
        Assert.equal(
          icon.shadowRoot.textContent.trim(),
          "T",
          "the icon shows the group label's initial"
        );
        const iconColor = content.getComputedStyle(icon).backgroundColor;
        Assert.equal(
          iconColor,
          expectedColor,
          "the icon is tinted with the group color"
        );
        Assert.notEqual(
          iconColor,
          "rgba(0, 0, 0, 0)",
          "the group color resolves rather than falling back to transparent"
        );
        Assert.ok(
          !chip.shadowRoot.querySelector("img.chip-icon"),
          "and shows no favicon"
        );
        Assert.ok(
          !chip.shadowRoot.querySelector("a.chip"),
          "and is not a link, since a tab group has no URL"
        );
        Assert.equal(
          chip.shadowRoot.querySelector(".chip-label").textContent.trim(),
          "Trip planning",
          "the chip shows the group label"
        );
      });
    });

    it("requests the tab group when its chip is clicked", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const doc = content.document;
        const chip = doc
          .querySelector("ai-chat-message")
          .shadowRoot.querySelector(".message-user smartwindow-chip");
        const openTabGroupPromise = ContentTaskUtils.waitForEvent(
          doc,
          "AIChatContent:OpenTabGroup",
          false,
          null,
          true
        );

        chip.shadowRoot.querySelector("button.chip").click();

        const openTabGroupEvent = await openTabGroupPromise;
        Assert.equal(
          openTabGroupEvent.detail.groupId,
          "group-1",
          "clicking the chip requests its tab group"
        );
      });
    });
  });

  it("leaves a mention with an empty URL as a link", async () => {
    await setChatMessage(
      browser,
      "user",
      "Check [Empty](mention:?href=) for info"
    );

    const { hasChip, hasMentionAnchor } = await getRenderedMention(
      browser,
      "for info"
    );

    Assert.ok(!hasChip, "smartwindow-chip should not be created for empty URL");
    Assert.ok(hasMentionAnchor, "mention anchor should remain for empty URL");
  });

  it("leaves a mention with a URL longer than 2048 characters as a link", async () => {
    const longUrl = "https://example.com/" + "a".repeat(2030);
    await setChatMessage(
      browser,
      "user",
      `Check [TooLong](mention:?href=${longUrl}) for info`
    );

    const { hasChip, hasMentionAnchor } = await getRenderedMention(
      browser,
      "for info"
    );

    Assert.ok(
      !hasChip,
      "smartwindow-chip should not be created for URL longer than 2048 chars"
    );
    Assert.ok(
      hasMentionAnchor,
      "mention anchor should remain for URL longer than 2048 chars"
    );
  });

  it("replaces a mention with a valid URL with a chip", async () => {
    await setChatMessage(
      browser,
      "user",
      "Check [Valid](mention:?href=https://www.mozilla.org) for info"
    );

    const { hasChip, hasMentionAnchor } = await getRenderedMention(
      browser,
      "for info"
    );

    Assert.ok(hasChip, "smartwindow-chip should be created for valid URL");
    Assert.ok(
      !hasMentionAnchor,
      "mention anchor should be replaced for valid URL"
    );
  });

  // A markdown link with an empty destination (`[text]()`) is rendered by
  // markdown-it as `<a href="">text</a>`. It should be unwrapped to plain text
  // so it isn't shown as a dead, mislabeled link, while a real link stays
  // clickable.
  describe("with an empty link next to a real link", () => {
    const MARKDOWN = `An [empty link]() next to a [real link](https://example.com/).`;

    it("renders the empty link as plain text in an assistant message", async () => {
      await setChatMessage(browser, "assistant", MARKDOWN);

      await assertOnlyRealLinkRemains(browser, "assistant");
    });

    it("renders the empty link as plain text in a user message", async () => {
      await setChatMessage(browser, "user", MARKDOWN);

      await assertOnlyRealLinkRemains(browser, "user");
    });
  });

  // The core of the streaming optimization: as more text streams in after a
  // finished block, that block's DOM element must be reused, not rebuilt. This
  // is what keeps a long reply from getting janky - and what stops a finished
  // table (with its shadow DOM and ResizeObserver) from being torn down every
  // chunk.
  it("reuses finished blocks while more text streams in", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.createElement("ai-chat-message");
      el.setAttribute("data-message-role", "assistant");
      content.document.body.appendChild(el);
      const TABLE = "| A | B |\n|---|---|\n| 1 | 2 |";
      const base = `Intro paragraph.\n\n${TABLE}\n\n`;
      // Xray wrappers can block Lit setters, so set the property AND attribute.
      const stream = async (message, marker) => {
        el.wrappedJSObject.message = message;
        el.setAttribute("message", message);
        await ContentTaskUtils.waitForMutationCondition(
          el.shadowRoot,
          { childList: true, subtree: true, characterData: true },
          () =>
            el.shadowRoot
              .querySelector(".message-assistant")
              ?.textContent.includes(marker)
        );
      };
      await stream(`${base}Tail`, "Tail");
      const introParagraph = el.shadowRoot.querySelector(
        ".message-assistant > p"
      );
      const table = el.shadowRoot.querySelector(
        ".message-assistant ai-chat-table"
      );
      Assert.ok(introParagraph, "intro paragraph should render");
      Assert.ok(table, "table should render");

      // Keep appending text after the (now finished) table.
      await stream(`${base}Tail grows`, "Tail grows");
      await stream(`${base}Tail grows longer`, "Tail grows longer");

      Assert.strictEqual(
        introParagraph,
        el.shadowRoot.querySelector(".message-assistant > p"),
        "the finished intro paragraph node should be reused, not rebuilt"
      );
      Assert.strictEqual(
        table,
        el.shadowRoot.querySelector(".message-assistant ai-chat-table"),
        "the finished table node should be reused across chunks, not rebuilt"
      );
    });
  });

  // Mid-stream a block can change type as later characters arrive. Each
  // transition must reach the correct final DOM.
  it("turns a paragraph into a table once the separator row streams in", async () => {
    await setChatMessage(browser, "assistant", "| A | B |");
    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true },
        () => el.shadowRoot?.querySelector(".message-assistant p")
      );
    });

    await setChatMessage(
      browser,
      "assistant",
      "| A | B |\n|---|---|\n| 1 | 2 |"
    );

    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () =>
        el.shadowRoot?.querySelector(".message-assistant ai-chat-table") &&
        el.shadowRoot?.querySelector(".message-assistant");
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true },
        find
      );
      const msg = find();
      Assert.ok(
        !msg.querySelector(":scope > p"),
        "no stale paragraph left behind after becoming a table"
      );
    });
  });

  it("turns earlier text into a link once its reference definition streams in", async () => {
    await setChatMessage(browser, "assistant", "See [docs][1] now.");
    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () => {
        const message = el.shadowRoot?.querySelector(".message-assistant");
        return message?.textContent.includes("[docs][1]") && message;
      };
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true, characterData: true },
        find
      );
      const msg = find();
      Assert.equal(
        msg.querySelectorAll("a[href]").length,
        0,
        "no anchor before the reference is defined"
      );
    });

    await setChatMessage(
      browser,
      "assistant",
      "See [docs][1] now.\n\n[1]: https://example.com"
    );

    await SpecialPowers.spawn(browser, [], async () => {
      const el = content.document.querySelector("ai-chat-message");
      const find = () =>
        el.shadowRoot?.querySelector(".message-assistant a[href]");
      await ContentTaskUtils.waitForMutationCondition(
        el.shadowRoot,
        { childList: true, subtree: true, attributes: true },
        find
      );
      const link = find();
      Assert.ok(
        link.getAttribute("href").startsWith("https://example.com"),
        "the link points at the streamed-in definition"
      );
    });
  });
});

/**
 * Sets the role and markdown of the test's ai-chat-message, adding it to the
 * page first if needed. An assistant message keeps the class its first render
 * gave its container, so the role is set before the element connects.
 *
 * @param {MozBrowser} browser - Browser showing about:aichatcontent
 * @param {string} role - "user" or "assistant"
 * @param {string} message - Markdown to render
 */
async function setChatMessage(browser, role, message) {
  await SpecialPowers.spawn(
    browser,
    [role, message],
    (messageRole, markdown) => {
      const el =
        content.document.querySelector("ai-chat-message") ??
        content.document.createElement("ai-chat-message");
      // `role` reflects to `data-message-role` (the `role` attribute is the
      // native ARIA role), so drive it via that attribute.
      el.setAttribute("data-message-role", messageRole);
      // Xray wrappers can block Lit setters, so set the property AND attribute.
      el.wrappedJSObject.message = markdown;
      el.setAttribute("message", markdown);
      if (!el.isConnected) {
        content.document.body.appendChild(el);
      }
    }
  );
}

/**
 * Waits for the test's user message to render `text`, then reports whether
 * its mention became a chip or stayed an anchor.
 *
 * @param {MozBrowser} browser - Browser showing about:aichatcontent
 * @param {string} text - Text after the mention, rendered with it
 * @returns {Promise<{hasChip: boolean, hasMentionAnchor: boolean}>}
 */
async function getRenderedMention(browser, text) {
  return SpecialPowers.spawn(browser, [text], async renderedText => {
    const el = content.document.querySelector("ai-chat-message");
    // Mentions are replaced while the message renders, so they're settled
    // once its text shows.
    const find = () => {
      const message = el.shadowRoot?.querySelector(".message-user");
      return message?.textContent.includes(renderedText) && message;
    };
    await ContentTaskUtils.waitForMutationCondition(
      el.shadowRoot,
      { childList: true, subtree: true, characterData: true },
      find
    );
    const msg = find();
    info("message-user HTML: " + msg.innerHTML);
    return {
      hasChip: !!msg.querySelector("smartwindow-chip"),
      hasMentionAnchor: !!msg.querySelector('a[href^="mention:"]'),
    };
  });
}

/**
 * Asserts that the test's message kept only its real link as an anchor and
 * shows the empty link's text.
 *
 * @param {MozBrowser} browser - Browser showing about:aichatcontent
 * @param {string} role - The message's role
 */
async function assertOnlyRealLinkRemains(browser, role) {
  await SpecialPowers.spawn(browser, [role], async messageRole => {
    const el = content.document.querySelector("ai-chat-message");
    const find = () => el.shadowRoot?.querySelector(`.message-${messageRole}`);
    await ContentTaskUtils.waitForMutationCondition(
      el.shadowRoot,
      { childList: true, subtree: true },
      find
    );
    const msg = find();
    info(`message-${messageRole} HTML: ${msg.innerHTML}`);
    const anchors = Array.from(msg.querySelectorAll("a"));

    // The empty link is gone; only the real link remains as an anchor.
    Assert.equal(
      anchors.length,
      1,
      `${messageRole}: only the real link should remain an anchor`
    );
    Assert.equal(
      anchors[0]?.getAttribute("href"),
      "https://example.com/",
      `${messageRole}: the real link keeps its href`
    );
    Assert.ok(
      msg.textContent.includes("empty link"),
      `${messageRole}: empty link text should be preserved`
    );
  });
}
