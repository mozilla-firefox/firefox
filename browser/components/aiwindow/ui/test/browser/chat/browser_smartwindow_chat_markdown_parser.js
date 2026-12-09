/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { parseMarkdown, parseMarkdownBlocks } = ChromeUtils.importESModule(
  "chrome://browser/content/aiwindow/modules/ChatMarkdownParser.mjs"
);

const { createParserState, consumeStreamChunk, flushTokenRemainder } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/TokenStreamParser.sys.mjs"
  );

describe("parseMarkdown", () => {
  it("wraps plain text in a paragraph", () => {
    const result = parseMarkdown("Hello world");

    Assert.ok(result.includes("Hello world"), "Should contain the text");
    assertHasTag(result, "p");
  });

  it("renders bold text", () => {
    const result = parseMarkdown("**bold text**");

    assertHasTag(result, "strong");
    Assert.ok(result.includes("bold text"), "Should contain the text");
  });

  it("renders italic text", () => {
    const result = parseMarkdown("*italic text*");

    assertHasTag(result, "em");
  });

  it("renders inline code", () => {
    const result = parseMarkdown("`inline code`");

    assertHasTag(result, "code");
  });

  it("renders a code block", () => {
    const result = parseMarkdown("```\ncode block\n```");

    assertHasTag(result, "pre");
    assertHasTag(result, "code");
  });

  it("renders a link with its href", () => {
    const result = parseMarkdown("[link text](https://example.com)");

    Assert.ok(result.includes("<a "), "Should contain opening <a>");
    Assert.ok(result.includes("</a>"), "Should contain closing </a>");
    Assert.ok(
      result.includes('href="https://example.com"'),
      "Should have href"
    );
  });

  it("renders an unordered list", () => {
    const result = parseMarkdown("- item 1\n- item 2");

    assertHasTag(result, "ul");
    assertHasTag(result, "li");
  });

  it("renders an ordered list", () => {
    const result = parseMarkdown("1. first\n2. second");

    assertHasTag(result, "ol");
  });

  it("returns an empty string for empty input", () => {
    const result = parseMarkdown("");

    Assert.equal(result, "", "Empty input should return empty string");
  });

  it("returns nothing for whitespace-only input", () => {
    const result = parseMarkdown("    ");

    Assert.equal(
      result.trim(),
      "",
      "Whitespace input should return empty string"
    );
  });

  it("does not render HTML", () => {
    const result = parseMarkdown("<script>alert('xss')</script>");

    Assert.ok(!result.includes("<script>"), "Should not contain script tag");
  });

  it("wraps a table in ai-chat-table", () => {
    const tableMarkdown = `| Header 1 | Header 2 |
|----------|----------|
| Cell 1   | Cell 2   |`;

    const result = parseMarkdown(tableMarkdown);

    assertTagsNestedOrder(result, ["ai-chat-table", "table", "thead", "th"]);
    assertTagsNestedOrder(result, ["ai-chat-table", "table", "tbody", "td"]);
    Assert.ok(result.includes("Header 1"), "Should contain Header 1");
    Assert.ok(result.includes("Cell 1"), "Should contain Cell 1");
  });

  it("wraps each of several tables", () => {
    const markdown = `First table:

| A1 | B1 |
|----|----|
| 1  | 2  |

Second table:

| A2 | B2 |
|----|----|
| 3  | 4  |`;

    const result = parseMarkdown(markdown);

    const wrapperCount = result.split("<ai-chat-table").length - 1;
    Assert.equal(wrapperCount, 2, "Should have two table wrappers");
  });

  it("renders a heading, bold text and a table together", () => {
    const markdown = `# Heading

Some **bold** text

| Col1 | Col2 |
|------|------|
| A    | B    |

Text after the table`;

    const result = parseMarkdown(markdown);

    assertHasTag(result, "h1");
    assertHasTag(result, "strong");
    assertHasTag(result, "ai-chat-table");
    Assert.ok(
      result.includes("Text after the table"),
      "Should contain trailing text"
    );
  });

  // Bug 2017972 - some real URLs contain characters (spaces, stray parens)
  // that markdown reads as "end of URL", which broke the surrounding
  // [text](url) syntax and leaked brackets into the page. Wrapping the URL
  // in <...> tells markdown to take it as-is. These tests lock in that
  // behavior.
  describe("with a URL that markdown reads as ending early", () => {
    it("ends a plain link's URL at an unbalanced paren", () => {
      const result = parseMarkdown("[Amazon](https://example.com/foo)bar)");

      Assert.equal(getAnchorHref(result), "https://example.com/foo");
      Assert.ok(
        result.includes("bar)"),
        `Trailing chars after the truncated URL render as literal text; got: ${result}`
      );
    });

    it("keeps a streamed URL token with an unbalanced paren in one link", () => {
      const tokenToUrl = new Map([
        ["URL_AMAZON_1", "https://www.amazon.com/dp/B01)abc"],
      ]);
      const body = streamThroughTokenParser(
        ["[Buy on Amazon](§url_token:", "URL_AMAZON_1§)"],
        tokenToUrl
      );

      Assert.ok(
        body.includes("https://www.amazon.com/dp/B01%29abc"),
        `Unbalanced ')' in URL should be percent-encoded; got: ${body}`
      );
      Assert.ok(
        !body.includes("<https://"),
        `URL inside a link destination should not be wrapped in <...>; got: ${body}`
      );

      const result = parseMarkdown(body);

      Assert.equal(
        countAnchors(result),
        1,
        `Expected exactly one anchor in: ${result}`
      );
      Assert.equal(getAnchorText(result), "Buy on Amazon");
      Assert.ok(
        getAnchorHref(result)?.includes("abc"),
        `Anchor href should preserve the trailing portion of the URL; got: ${result}`
      );
      Assert.ok(
        !/\)\s*<\/p>/.test(result),
        `No stray ")" should appear after the anchor; got: ${result}`
      );
    });

    it("keeps text appended to a streamed URL token inside the link", () => {
      // The model sometimes appends extra path/query characters after the
      // URL token, e.g. [click](§url§/extra). The expansion must not break
      // the surrounding link syntax.
      const tokenToUrl = new Map([["URL_X_1", "https://example.com"]]);
      const body = streamThroughTokenParser(
        ["[click](§url_token:URL_X_1§/extra?q=1)"],
        tokenToUrl
      );

      const result = parseMarkdown(body);

      Assert.equal(
        countAnchors(result),
        1,
        `Trailing characters after a URL token should still parse as one link; got: ${result}`
      );
      Assert.equal(getAnchorText(result), "click");
      Assert.equal(getAnchorHref(result), "https://example.com/extra?q=1");
    });

    it("links a bare streamed URL token containing whitespace", () => {
      // A bare URL token whose value contains whitespace must still render
      // as a clickable link. Autolink syntax forbids whitespace, so the
      // expansion percent-encodes spaces inside the <...> wrapper.
      const tokenToUrl = new Map([
        ["URL_X_1", "https://example.com/path with space"],
      ]);
      const body = streamThroughTokenParser(
        ["See §url_token:URL_X_1§ for details."],
        tokenToUrl
      );

      Assert.ok(
        body.includes("<https://example.com/path%20with%20space>"),
        `Whitespace in a bare-token URL should be percent-encoded; got: ${body}`
      );

      const result = parseMarkdown(body);

      Assert.equal(
        countAnchors(result),
        1,
        `Bare URL token with whitespace should still render as one anchor; got: ${result}`
      );
    });

    it("links a streamed URL token containing whitespace", () => {
      const tokenToUrl = new Map([
        ["URL_X_1", "https://example.com/path with space"],
      ]);
      const body = streamThroughTokenParser(
        ["[Click here](§url_token:URL_X_1§)"],
        tokenToUrl
      );

      const result = parseMarkdown(body);

      Assert.equal(
        countAnchors(result),
        1,
        `Whitespace in URL should not prevent anchor formation; got: ${result}`
      );
      Assert.equal(getAnchorText(result), "Click here");
    });

    it("keeps balanced parens in a streamed URL token", () => {
      const tokenToUrl = new Map([
        ["URL_WIKI_1", "https://en.wikipedia.org/wiki/Amazon_(company)"],
      ]);
      const body = streamThroughTokenParser(
        ["[Amazon](§url_token:URL_WIKI_1§)"],
        tokenToUrl
      );

      const result = parseMarkdown(body);

      Assert.equal(
        getAnchorHref(result),
        "https://en.wikipedia.org/wiki/Amazon_(company)",
        `Balanced-paren URL should be preserved; got: ${result}`
      );
    });

    it("percent-encodes angle brackets in a streamed URL token", () => {
      // Literal `<` or `>` would terminate the autolink wrapper, so the
      // expansion percent-encodes them.
      const tokenToUrl = new Map([
        ["URL_X_1", "https://example.com/foo<bar>baz"],
      ]);
      const body = streamThroughTokenParser(
        ["[Click](§url_token:URL_X_1§)"],
        tokenToUrl
      );

      Assert.ok(
        body.includes("%3C") && body.includes("%3E"),
        `Angle brackets should be percent-encoded in the wrapped URL; got: ${body}`
      );

      const result = parseMarkdown(body);

      Assert.equal(countAnchors(result), 1);
      Assert.equal(getAnchorText(result), "Click");
    });

    it("expands a bare streamed URL token to an autolink", () => {
      const tokenToUrl = new Map([["URL_X_1", "https://example.com/page"]]);
      const body = streamThroughTokenParser(
        ["See §url_token:URL_X_1§ for details."],
        tokenToUrl
      );

      Assert.equal(
        body,
        "See <https://example.com/page> for details.",
        `Bare URL token should expand to an autolink; got: ${body}`
      );
      const result = parseMarkdown(body);

      Assert.equal(countAnchors(result), 1);
      Assert.equal(getAnchorHref(result), "https://example.com/page");
    });
  });

  // A URL token the model invented is stripped from the message, which leaves
  // the link that held it with an empty destination. Markdown reads `[label]()`
  // as a link to nowhere and would render a clickable anchor whose empty href
  // resolves to the chat document itself, so the anchor is dropped and the
  // label kept as text.
  describe("with an empty link destination", () => {
    it("renders the label as text", () => {
      const result = parseMarkdown("Here is [link]() in a sentence.");

      Assert.equal(
        countAnchors(result),
        0,
        `A link with no destination should not render an anchor; got: ${result}`
      );
      Assert.ok(
        !result.includes("</a>"),
        `Dropping the anchor should not leave a stray closing tag; got: ${result}`
      );
      Assert.ok(
        result.includes("Here is link in a sentence."),
        `The label should remain as plain text; got: ${result}`
      );
    });

    it("treats a whitespace-only destination as empty", () => {
      const result = parseMarkdown("[link](   )");

      Assert.equal(
        countAnchors(result),
        0,
        `A whitespace-only destination should not render an anchor; got: ${result}`
      );
      Assert.ok(
        result.includes("link"),
        `The label should remain; got: ${result}`
      );
    });

    it("keeps the label's formatting", () => {
      const result = parseMarkdown("[**bold label**]()");

      Assert.equal(
        countAnchors(result),
        0,
        `Expected no anchor; got: ${result}`
      );
      assertHasTag(result, "strong");
      Assert.ok(
        result.includes("bold label"),
        `Formatting inside the label should survive; got: ${result}`
      );
    });

    it("still renders a real link beside it", () => {
      // Guards the pairing between the link_open and link_close rules: dropping
      // one link's tags must not disturb another link in the same paragraph.
      const result = parseMarkdown("[a](https://real.example.com) and [b]()");

      Assert.equal(
        countAnchors(result),
        1,
        `Only the link with a destination should render; got: ${result}`
      );
      Assert.equal(getAnchorHref(result), "https://real.example.com");
      Assert.equal(getAnchorText(result), "a");
      Assert.ok(
        result.includes("and b"),
        `The dropped link's label should remain as text; got: ${result}`
      );
    });

    it("still links a fragment destination", () => {
      // The check is "is the destination empty", not "is it a usable URL", so a
      // destination that isn't a full URL must still render as a link.
      const result = parseMarkdown("[x](#section)");

      Assert.equal(
        countAnchors(result),
        1,
        `A fragment destination should still render an anchor; got: ${result}`
      );
      Assert.equal(getAnchorHref(result), "#section");
      Assert.equal(getAnchorText(result), "x");
    });

    it("renders an unresolved streamed URL token's link as text", () => {
      // End to end: the stream parser drops a token it cannot resolve, and what it
      // leaves behind must not reach the user as a link.
      const tokenToUrl = new Map([["URL_X_1", "https://example.com"]]);
      const body = streamThroughTokenParser(
        ["[real](§url_token: URL_X_1§) and [fake](§url_token: MADE_UP_1§)"],
        tokenToUrl
      );

      Assert.equal(
        body,
        "[real](https://example.com) and [fake]()",
        `An unresolved token should leave an empty destination; got: ${body}`
      );

      const result = parseMarkdown(body);

      Assert.equal(
        countAnchors(result),
        1,
        `Only the resolved token should render as a link; got: ${result}`
      );
      Assert.equal(getAnchorText(result), "real");
      Assert.ok(
        result.includes("and fake"),
        `The invented link should read as plain text; got: ${result}`
      );
    });
  });
});

describe("parseMarkdownBlocks", () => {
  describe("renders blocks that join up to the whole render", () => {
    it("for two paragraphs", () => {
      assertBlocksMatchWhole(
        "First paragraph.\n\nSecond paragraph.",
        "two paragraphs"
      );
    });

    it("for heading then paragraph", () => {
      assertBlocksMatchWhole("# Title\n\nBody text.", "heading then paragraph");
    });

    it("for a table", () => {
      assertBlocksMatchWhole("| A | B |\n|---|---|\n| 1 | 2 |", "a table");
    });

    it("for paragraph, table, paragraph", () => {
      assertBlocksMatchWhole(
        "Before.\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nAfter.",
        "paragraph, table, paragraph"
      );
    });

    it("for two adjacent tables", () => {
      assertBlocksMatchWhole(
        "| A | B |\n|---|---|\n| 1 | 2 |\n\n| C | D |\n|---|---|\n| 3 | 4 |",
        "two adjacent tables"
      );
    });

    it("for tight list", () => {
      assertBlocksMatchWhole("- one\n- two\n- three", "tight list");
    });

    it("for loose list", () => {
      assertBlocksMatchWhole("- one\n\n- two\n\n- three", "loose list");
    });

    it("for ordered list", () => {
      assertBlocksMatchWhole("1. first\n2. second", "ordered list");
    });

    it("for nested list", () => {
      assertBlocksMatchWhole(
        "- outer\n  - inner\n  - inner two",
        "nested list"
      );
    });

    it("for blockquote", () => {
      assertBlocksMatchWhole("> quoted line\n> second line", "blockquote");
    });

    it("for nested blockquote", () => {
      assertBlocksMatchWhole("> outer\n> > inner", "nested blockquote");
    });

    it("for table inside blockquote", () => {
      assertBlocksMatchWhole(
        "> | A | B |\n> |---|---|\n> | 1 | 2 |",
        "table inside blockquote"
      );
    });

    it("for closed code fence", () => {
      assertBlocksMatchWhole("```js\nconst x = 1;\n```", "closed code fence");
    });

    it("for unclosed code fence", () => {
      assertBlocksMatchWhole("```js\nconst x = 1;", "unclosed code fence");
    });

    it("for indented code", () => {
      assertBlocksMatchWhole("    indented code line", "indented code");
    });

    it("for horizontal rule", () => {
      assertBlocksMatchWhole("above\n\n---\n\nbelow", "horizontal rule");
    });

    it("for setext heading", () => {
      assertBlocksMatchWhole("My Title\n========\n\nBody.", "setext heading");
    });

    it("for html is escaped", () => {
      assertBlocksMatchWhole("<script>alert('x')</script>", "html is escaped");
    });

    it("for forward reference link", () => {
      assertBlocksMatchWhole(
        "See [docs][1].\n\n[1]: https://example.com",
        "forward reference link"
      );
    });

    it("for backward reference link", () => {
      assertBlocksMatchWhole(
        "[1]: https://example.com\n\nSee [docs][1].",
        "backward reference link"
      );
    });

    it("for lone reference definition", () => {
      assertBlocksMatchWhole(
        "[1]: https://example.com",
        "lone reference definition"
      );
    });

    it("for list then fence", () => {
      assertBlocksMatchWhole("- item\n\n```\ncode\n```", "list then fence");
    });
  });

  it("matches the whole render for every streaming prefix of a message", () => {
    const message = [
      "# Weekly update",
      "",
      "Here is what shipped, with a [reference][ref] and a table:",
      "",
      "| Feature | Status |",
      "|---------|--------|",
      "| Search  | Done   |",
      "| Import  | WIP    |",
      "",
      "```js",
      "const done = true;",
      "```",
      "",
      "- follow up one",
      "- follow up two",
      "",
      "[ref]: https://example.com",
    ].join("\n");

    for (let i = 1; i <= message.length; i++) {
      assertBlocksMatchWhole(message.slice(0, i), `prefix length ${i}`);
    }
  });
});

/**
 * Streams chunks through the token parser, as a model reply would arrive.
 *
 * @param {string[]} chunks
 * @param {Map<string, string>} [tokenToUrl] - URL for each URL token
 * @returns {string} The message body with URL tokens expanded
 */
function streamThroughTokenParser(chunks, tokenToUrl = new Map()) {
  const state = createParserState();
  let body = "";
  for (const chunk of chunks) {
    body += consumeStreamChunk(chunk, state, tokenToUrl).plainText;
  }
  body += flushTokenRemainder(state);
  return body;
}

/**
 * @param {string} html
 * @returns {number}
 */
function countAnchors(html) {
  return (html.match(/<a\b/g) || []).length;
}

/**
 * @param {string} html
 * @returns {?string} The first anchor's href
 */
function getAnchorHref(html) {
  return html.match(/<a [^>]*href="([^"]*)"/)?.[1] ?? null;
}

/**
 * @param {string} html
 * @returns {?string} The first anchor's text
 */
function getAnchorText(html) {
  return html.match(/<a [^>]*>([^<]*)<\/a>/)?.[1] ?? null;
}

/**
 * @param {string} result - Rendered HTML
 * @param {string} tag
 * @returns {number} Where the tag first opens, or -1
 */
function getOpenTagIndex(result, tag) {
  let index = result.indexOf(`<${tag}>`);
  // The tag can have attributes, fallback to checking the start of the
  // opening tag only.
  if (index === -1) {
    index = result.indexOf(`<${tag} `);
  }
  return index;
}

/**
 * @param {string} result - Rendered HTML
 * @param {string} tag - A tag that must open and close in it
 */
function assertHasTag(result, tag) {
  Assert.notStrictEqual(
    getOpenTagIndex(result, tag),
    -1,
    `Should contain opening <${tag}>`
  );
  Assert.ok(result.includes(`</${tag}>`), `Should contain closing </${tag}>`);
}

/**
 * @param {string} result - Rendered HTML
 * @param {string[]} tags - Tags that must each nest inside the one before
 */
function assertTagsNestedOrder(result, tags) {
  let lastOpenIndex = -1;
  let lastCloseIndex = result.length;
  for (const tag of tags) {
    assertHasTag(result, tag);

    const openIndex = getOpenTagIndex(result, tag);
    const closeIndex = result.indexOf(`</${tag}>`);
    Assert.greater(
      openIndex,
      lastOpenIndex,
      `<${tag}> should be nested inside outer tag`
    );
    Assert.less(
      closeIndex,
      lastCloseIndex,
      `</${tag}> should close before outer tag`
    );

    lastOpenIndex = openIndex;
    lastCloseIndex = closeIndex;
  }
}

/**
 * Asserts that rendering markdown block by block gives the whole render.
 *
 * @param {string} markdown
 * @param {string} label - Names the input in the assertion message
 */
function assertBlocksMatchWhole(markdown, label) {
  const whole = parseMarkdown(markdown);
  const joined = parseMarkdownBlocks(markdown)
    .map(block => block.html)
    .join("");
  Assert.equal(
    joined,
    whole,
    `Block-by-block render should match whole render: ${label}`
  );
}
