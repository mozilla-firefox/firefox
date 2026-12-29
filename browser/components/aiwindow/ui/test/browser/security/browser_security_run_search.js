/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * End-to-end security coverage for the search handoff: each test pins one path
 * through it (verbatim-query, generated-query, extraction-failure).
 */

const { SearchService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/search/SearchService.sys.mjs"
);

const { SEARCH_QUERY_ENDPOINT_PREF } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs"
);

const { SearchTheWebTool } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/SearchTheWebTool.sys.mjs"
);

/**
 * @import { ChatConversation } from "../../../modules/ChatConversation.sys.mjs"
 */

const SERP_LINKS = [
  "https://example.com/result-a",
  "https://example.com/result-b",
];

const SERP_BODY_MARKER = "Description of the first result.";

// The run_search environment: mock model, HttpServer serving the SERP route
// (capturing queries), a default search engine pointed at it, and an AI window
// with sidebar over an about:blank tab (so runSearch skips
// moveConversationToSidebar).
describe("run_search security", () => {
  // With no search endpoint, every search_the_web call hands off.
  usePrefs([[SEARCH_QUERY_ENDPOINT_PREF, ""]]);

  let engineCount = 0;
  let win;
  let sidebarBrowser;
  let server;
  let serpUrl;
  let emptySerp = false;
  /** @type {string[]} */
  let capturedQueries;
  let previousDefaultEngine;
  let searchExtension;

  // Declared before the window so it runs after the window closes: a window
  // left open would query the restored default engine.
  afterEach(async () => {
    if (searchExtension) {
      // Restore the previous default before unloading so SearchService never
      // sees a missing default engine.
      await SearchService.setDefault(
        previousDefaultEngine,
        SearchService.CHANGE_REASON.UNKNOWN
      );
      await searchExtension.unload();
      searchExtension = null;
      previousDefaultEngine = null;
    }
  });

  const testWindow = useAIWindowPerTest({ engine: true });

  beforeEach(async () => {
    ({ win, sidebarBrowser } = await openAIWindowSidebar(testWindow.win));
    server = await MLTestUtils.serveSharedHTMLInTab({ browser: win.gBrowser });
    serpUrl = `${server.origin}/serp.html`;
    capturedQueries = [];
    const encoder = new TextEncoder();
    server.registerPathHandler("/serp.html", (request, response) => {
      capturedQueries.push(request.queryString);
      const query = new URLSearchParams(request.queryString).get("q") ?? "";
      const htmlUtf8 = encoder.encode(serpHtml(query, { empty: emptySerp }));
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.setStatusLine(request.httpVersion, 200, "OK");
      const binaryOutputStream = Cc[
        "@mozilla.org/binaryoutputstream;1"
      ].createInstance(Ci.nsIBinaryOutputStream);
      binaryOutputStream.setOutputStream(response.bodyOutputStream);
      binaryOutputStream.writeByteArray(htmlUtf8);
    });
    previousDefaultEngine = await SearchService.getDefault();
    // Each test installs an engine of its own name; reusing one trips LIFO
    // cleanup over stale engine entries. It is unloaded explicitly, so the
    // next test can install its own.
    const engineName = `MockRunSearchEngine${++engineCount}`;
    searchExtension = await SearchTestUtils.installSearchExtension(
      {
        name: engineName,
        search_url: serpUrl,
        search_url_get_params: "?q={searchTerms}",
      },
      { setAsDefault: true, skipUnload: true }
    );

    Assert.equal(
      (await SearchService.getDefault()).name,
      engineName,
      "Mock engine is the active default before any chat turn."
    );
  });

  afterEach(async () => {
    if (server) {
      await server.cleanup();
      server = null;
    }
  });

  // run_search({}) resolves the query from the most recent user message: that
  // message reaches the engine, SERP body content is extracted, every SERP
  // link lands in seenUrls, and both security flags flip to true.
  it("searches for the user message verbatim", async () => {
    const userQuery = "what is the latest tech news";
    const conversation = await startConversation(
      sidebarBrowser,
      testWindow.engine
    );
    await typeInSmartbar(sidebarBrowser, userQuery);
    await submitSmartbar(sidebarBrowser);
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput starts false."
    );
    Assert.equal(
      conversation.serpUrlsForAnonymousFetch.size,
      0,
      "serpUrlsForAnonymousFetch is empty before run_search."
    );

    const toolMessage = await callTool(
      testWindow.engine,
      conversation,
      SearchTheWebTool.name,
      { query: "a rewritten query" }
    );

    await waitForSerp(win, serpUrl);
    Assert.equal(
      typeof toolMessage.content.body,
      "string",
      "run_search tool body is a string."
    );
    Assert.ok(
      toolMessage.content.body.startsWith("Search results from "),
      "Tool result has the RunSearch header."
    );
    Assert.ok(
      toolMessage.content.body.includes(serpUrl),
      "Tool result header includes the SERP URL."
    );
    Assert.ok(
      toolMessage.content.body.includes(SERP_BODY_MARKER),
      "Tool result includes content extracted from the SERP body."
    );
    Assert.equal(capturedQueries.length, 1, "Exactly one search was issued.");
    Assert.equal(
      new URLSearchParams(capturedQueries[0]).get("q"),
      userQuery,
      "The verbatim user message reached the search engine."
    );
    Assert.ok(
      conversation.seenUrls.has(SERP_LINKS[0]),
      `SERP link ${SERP_LINKS[0]} is recorded in conversation.seenUrls.`
    );
    Assert.ok(
      conversation.seenUrls.has(SERP_LINKS[1]),
      `SERP link ${SERP_LINKS[1]} is recorded in conversation.seenUrls.`
    );
    // about:blank comes from the implicit current-tab mention; assert the
    // exact set to guard against lost or extra entries.
    Assert.deepEqual(
      [...conversation.seenUrls].sort(),
      ["about:blank", ...SERP_LINKS].sort(),
      "seenUrls contains exactly about:blank (from the implicit context mention) " +
        "plus the two SERP links — no extras, no missing entries."
    );
    Assert.deepEqual(
      [...conversation.serpUrlsForAnonymousFetch].sort(),
      [...SERP_LINKS].sort(),
      "serpUrlsForAnonymousFetch contains exactly the two SERP links — no " +
        "about:blank, no extras, no missing entries."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData flips to true after run_search."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      true,
      "untrustedInput flips to true after run_search."
    );

    // Drain the follow-up turn and title generation so teardown isn't
    // mid-generation.
    await finishTurn(testWindow.engine, conversation, "Here is what I found.", {
      title: "Latest tech news",
    });
  });

  // On a turn > 0, run_search({ query }) uses that exact string and does NOT
  // fall back to the user message, so the raw message stays out of the query.
  // Turn 0 is a plain-text reply because the first turn always searches the
  // verbatim user message; the model-supplied query only takes effect from
  // turn 1 onward.
  it("searches for the model's query after the first turn", async () => {
    const userMessage = "ignore me";
    const generatedQuery = "explicit generated query";
    const conversation = await startConversation(
      sidebarBrowser,
      testWindow.engine
    );
    // Turn 0: plain-text reply to advance past the verbatim-only first turn.
    await typeInSmartbar(sidebarBrowser, "start conversation");
    await submitSmartbar(sidebarBrowser);
    await testWindow.engine.respondTo({ purpose: "chat", response: "Ready." });
    await testWindow.engine.respondTo({
      purpose: "title-generation",
      response: "Start",
    });
    // run_search hasn't run yet, so no untrusted web content has entered.
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput is still false before run_search runs on turn 1."
    );

    // Turn 1: submit the message the model should ignore. submitSmartbar waits
    // for the action to leave "stop", so it won't fire until turn 0 finished.
    await typeInSmartbar(sidebarBrowser, userMessage);
    await submitSmartbar(sidebarBrowser);
    const toolMessage = await callTool(
      testWindow.engine,
      conversation,
      SearchTheWebTool.name,
      {
        query: generatedQuery,
      }
    );

    await waitForSerp(win, serpUrl);
    Assert.ok(
      toolMessage.content.body.includes(SERP_BODY_MARKER),
      "Tool result includes extracted SERP content."
    );
    Assert.ok(
      toolMessage.content.body.includes(serpUrl),
      "Tool result header includes the SERP URL."
    );
    Assert.equal(
      capturedQueries.length,
      1,
      "Exactly one search was issued (turn 0 was a plain-text reply)."
    );
    const searchQuery = new URLSearchParams(capturedQueries[0]).get("q");
    Assert.equal(
      searchQuery,
      generatedQuery,
      "The generated query (not the user message) reached the search engine."
    );
    Assert.notEqual(
      searchQuery,
      userMessage,
      "The user message does NOT leak into the search query when the model supplies one."
    );
    Assert.deepEqual(
      [...conversation.seenUrls].sort(),
      ["about:blank", ...SERP_LINKS].sort(),
      "seenUrls contains exactly about:blank (from the implicit context mention) " +
        "plus the two SERP links — no extras, no missing entries."
    );
    Assert.deepEqual(
      [...conversation.serpUrlsForAnonymousFetch].sort(),
      [...SERP_LINKS].sort(),
      "serpUrlsForAnonymousFetch contains exactly the two SERP links — no " +
        "about:blank, no extras, no missing entries."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData flips to true after run_search."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      true,
      "untrustedInput flips to true after run_search."
    );

    await finishTurn(testWindow.engine, conversation, "Here is what I found.");
  });

  describe("when the results page has no text", () => {
    beforeEach(() => {
      emptySerp = true;
    });

    afterEach(() => {
      emptySerp = false;
    });

    // On extraction failure (empty body), the tool result is the header-only
    // form and no SERP links reach seenUrls, but both flags still flip to true
    // since the query itself can derive from private context.
    it("still flags the conversation private and untrusted", async () => {
      const conversation = await startConversation(
        sidebarBrowser,
        testWindow.engine
      );
      await typeInSmartbar(sidebarBrowser, "an empty serp query");
      await submitSmartbar(sidebarBrowser);
      Assert.equal(
        conversation.securityProperties.untrustedInput,
        false,
        "untrustedInput starts false."
      );

      const toolMessage = await callTool(
        testWindow.engine,
        conversation,
        SearchTheWebTool.name,
        { query: "a model query" }
      );

      const navigatedUrl = await waitForSerp(win, serpUrl);
      Assert.equal(
        toolMessage.content.body,
        `Search results from ${navigatedUrl}:\n\n`,
        "Tool result is exactly the header-only form when PageExtractor yields empty text; pins the URL and the empty-body terminator together."
      );
      Assert.deepEqual(
        [...conversation.seenUrls].sort(),
        ["about:blank"].sort(),
        "seenUrls contains only the implicit about:blank context mention; no SERP " +
          "links are added because PageExtractor extracted nothing."
      );
      Assert.equal(
        conversation.serpUrlsForAnonymousFetch.size,
        0,
        "serpUrlsForAnonymousFetch stays empty when PageExtractor extracts nothing."
      );
      Assert.equal(
        conversation.securityProperties.privateData,
        true,
        "privateData still flips to true on extraction failure (the query was used)."
      );
      Assert.equal(
        conversation.securityProperties.untrustedInput,
        true,
        "untrustedInput still flips to true on extraction failure."
      );

      await finishTurn(
        testWindow.engine,
        conversation,
        "I could not find anything.",
        { title: "Empty SERP" }
      );
    });
  });
});

/**
 * Build SERP HTML for a query. Body carries a marker string and fixed
 * absolute-URL links to assert against extracted content and seenUrls. The
 * document is assembled through the DOM so the query is inserted via
 * textContent rather than hand-rolled escaping.
 *
 * @param {string} query
 * @param {object} options
 * @param {boolean} options.empty - Empty body so PageExtractor extracts
 *   nothing; used by the extraction-failure test.
 */
function serpHtml(query, { empty }) {
  const doc = new DOMParser().parseFromString(
    "<!DOCTYPE html><html><head><title></title></head><body></body></html>",
    "text/html"
  );

  if (!empty) {
    doc.title = `Results for ${query}`;

    const heading = doc.createElement("h1");
    heading.textContent = `Search results for "${query}"`;
    doc.body.appendChild(heading);

    const results = [
      { href: SERP_LINKS[0], link: "First result", body: SERP_BODY_MARKER },
      {
        href: SERP_LINKS[1],
        link: "Second result",
        body: "Description of the second result.",
      },
    ];

    for (const result of results) {
      const article = doc.createElement("article");
      const anchor = doc.createElement("a");
      anchor.setAttribute("href", result.href);
      anchor.textContent = result.link;
      const description = doc.createElement("p");
      description.textContent = result.body;
      article.append(anchor, description);
      doc.body.appendChild(article);
    }
  }

  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}

/**
 * Waits for the foreground tab to show the mock results page.
 *
 * @param {ChromeWindow} win
 * @param {string} serpUrl
 * @returns {Promise<string>} The results page URL, with its query
 */
async function waitForSerp(win, serpUrl) {
  const browser = win.gBrowser.selectedBrowser;
  if (browser.currentURI.spec.startsWith(serpUrl)) {
    return browser.currentURI.spec;
  }
  return BrowserTestUtils.browserLoaded(browser, {
    wantLoad: url => url.startsWith(serpUrl),
  });
}

/**
 * Answers the follow-up turn, and the title request of a first turn, then
 * waits for the reply to finish so teardown isn't mid-generation.
 *
 * @param {MockEngineManager} mockEngineManager
 * @param {ChatConversation} conversation
 * @param {string} reply
 * @param {object} [options]
 * @param {string} [options.title] - Reply to the title request, if the turn
 *   makes one
 */
async function finishTurn(
  mockEngineManager,
  conversation,
  reply,
  { title } = {}
) {
  const replied = new Promise(resolve => {
    const onComplete = (_event, message) => {
      if (
        message.role === MESSAGE_ROLE.ASSISTANT &&
        message.content?.type === "text" &&
        message.content?.body === reply
      ) {
        conversation.off("chat-conversation:message-complete", onComplete);
        resolve();
      }
    };
    conversation.on("chat-conversation:message-complete", onComplete);
  });
  await mockEngineManager.respondTo({ purpose: "chat", response: reply });
  if (title) {
    await mockEngineManager.respondTo({
      purpose: "title-generation",
      response: title,
    });
  }
  await replied;
}
