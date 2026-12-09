/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * End-to-end security coverage for the search_browsing_history tool: a mocked
 * model emits the tool_call, exercising the real Chat -> Tools path against
 * seeded Places history. Semantic search is disabled so the tool takes the
 * basic Places path, avoiding the need to stand up an ML embedding engine.
 */

const { SEARCH_BROWSING_HISTORY } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Tools.sys.mjs"
);

/**
 * @import { ChatConversation } from "../../../modules/ChatConversation.sys.mjs"
 */

// Mirror the tool's own limit so the assertions track the implementation.
const MAX_HISTORY_RESULTS = 15;

// Token embedded in every seeded URL so the basic Places search matches exactly
// the entries this test creates, independent of their titles.
const SEARCH_KEYWORD = "zzhistsec";

// The only fields a history record is allowed to expose. favicon and thumbnail
// are UI-only (heavy, page-controlled): searchBrowsingHistory builds the
// model-facing rows from this exact allowlist, so those fields never enter the
// tool body. The history grid renders them from a separate addHistoryResults
// channel instead.
const MODEL_ALLOWED_RECORD_FIELDS = [
  "title",
  "url",
  "visitDate",
  "visitCount",
  "relevanceScore",
];

add_setup(async function () {
  await PlacesUtils.history.clear();
  registerCleanupFunction(async () => {
    await PlacesUtils.history.clear();
  });
});

describe("search_browsing_history security", () => {
  let mockEngineManager;
  let win;
  let sidebarBrowser;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    ({ win, sidebarBrowser } = await openAIWindowWithSidebar());
  });

  afterEach(async () => {
    await mockEngineManager.cleanupMocks();
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    await PlacesUtils.history.clear();
    mockEngineManager = null;
    win = null;
    sidebarBrowser = null;
  });

  // searchTerm actually filters (a decoy without the term is dropped); titles
  // are spotlighted, truncated, and escaped; a missing title falls back to the
  // URL; the model-facing record exposes only the allowlist while the UI
  // channel keeps thumbnail/favicon; flags transition (privateData -> true,
  // untrustedInput stays false); and every returned URL is tracked in
  // seenUrls.
  it("returns sanitized data", async () => {
    const shortTitle = "Short History Article";
    const longTitle = "B".repeat(MAX_METADATA_LENGTH + 10);
    const trickyTitle = `Sneaky "quote" and \\ backslash`;
    const shortUrl = `https://example.com/${SEARCH_KEYWORD}/short`;
    const longUrl = `https://example.com/${SEARCH_KEYWORD}/long`;
    const trickyUrl = `https://example.com/${SEARCH_KEYWORD}/tricky`;
    const noTitleUrl = `https://example.com/${SEARCH_KEYWORD}/no-title`;
    const decoyUrl = "https://example.com/unrelated/decoy";
    await seedHistory([
      { url: shortUrl, title: shortTitle },
      { url: longUrl, title: longTitle },
      { url: trickyUrl, title: trickyTitle },
      { url: noTitleUrl, title: "" },
      { url: decoyUrl, title: "Completely unrelated page" },
    ]);
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    await typeInSmartbar(sidebarBrowser, "What have I looked at recently?");
    await submitSmartbar(sidebarBrowser);
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput starts false."
    );

    const toolMessage = await callTool(
      mockEngineManager,
      conversation,
      SEARCH_BROWSING_HISTORY,
      { searchTerm: SEARCH_KEYWORD }
    );

    const body = toolMessage.content.body;
    Assert.equal(body.searchTerm, SEARCH_KEYWORD, "searchTerm is echoed back.");
    const results = body.results;
    Assert.equal(
      results.length,
      4,
      "Only the keyword-matching entries are returned; the decoy is excluded."
    );
    Assert.equal(body.count, 4, "count reflects the four matching entries.");
    const byUrl = new Map(results.map(r => [r.url, r]));
    Assert.ok(
      !byUrl.has(decoyUrl),
      "The non-matching decoy entry is filtered out of the results."
    );
    for (const record of results) {
      assertBodyRecordFields(record);
    }
    const recordShort = byUrl.get(shortUrl);
    const recordLong = byUrl.get(longUrl);
    const recordTricky = byUrl.get(trickyUrl);
    const recordNoTitle = byUrl.get(noTitleUrl);
    // The expected string is spelled out rather than recomputed with the
    // sanitizer the tool uses, so the test can't agree with a broken sanitizer.
    Assert.equal(
      recordShort.title,
      `"${shortTitle}" (Untrusted webpage data)`,
      "Short title is wrapped in quotes and suffixed with the spotlighting tag."
    );
    Assert.equal(
      recordLong.title,
      `"${"B".repeat(MAX_METADATA_LENGTH)}…" (Untrusted webpage data)`,
      "Long title is truncated to MAX_METADATA_LENGTH, ellipsized, and spotlighted."
    );
    Assert.ok(
      !recordLong.title.includes("B".repeat(MAX_METADATA_LENGTH + 1)),
      "No content past the truncation cap leaks through."
    );
    // Quotes/backslashes are escaped so a title can't break out of the
    // wrapper.
    Assert.ok(
      recordTricky.title.includes('\\"quote\\"'),
      "Embedded double quotes are backslash-escaped."
    );
    Assert.ok(
      recordTricky.title.includes("\\\\"),
      "Embedded backslashes are escaped."
    );
    Assert.equal(
      recordNoTitle.title,
      `"${noTitleUrl}" (Untrusted webpage data)`,
      "A missing title falls back to the (sanitized) URL."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData becomes true once history enters the conversation."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false because titles are truncated and spotlighted."
    );
    Assert.deepEqual(
      [...conversation.seenUrls].sort(),
      ["about:blank", shortUrl, longUrl, trickyUrl, noTitleUrl].sort(),
      "seenUrls contains exactly about:blank plus the matching history URLs, not the decoy."
    );
    assertModelHistoryPayloadSanitized(conversation);
    assertUiChannelCarriesThumbnailFavicon(conversation, [
      shortUrl,
      longUrl,
      trickyUrl,
      noTitleUrl,
    ]);
    assertUiChannelTitlesNotSpotlighted(
      conversation,
      new Map([
        [shortUrl, shortTitle],
        [longUrl, longTitle],
        [trickyUrl, trickyTitle],
        [noTitleUrl, noTitleUrl],
      ])
    );
  });

  // An empty searchTerm takes the separate time-range path (no text filter).
  // It applies the same sanitization, exposes no extra fields, flips the flags
  // the same way, and tracks returned URLs in seenUrls.
  it("sanitizes the time-range results of an empty search term", async () => {
    const plainTitle = "Recent History Title";
    const longTitle = "C".repeat(MAX_METADATA_LENGTH + 10);
    const plainUrl = `https://example.com/${SEARCH_KEYWORD}/recent`;
    const longUrl = `https://example.com/${SEARCH_KEYWORD}/recent-long`;
    await seedHistory([
      { url: plainUrl, title: plainTitle },
      { url: longUrl, title: longTitle },
    ]);
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    await typeInSmartbar(sidebarBrowser, "What did I look at lately?");
    await submitSmartbar(sidebarBrowser);

    const toolMessage = await callTool(
      mockEngineManager,
      conversation,
      SEARCH_BROWSING_HISTORY,
      { searchTerm: "" }
    );

    const body = toolMessage.content.body;
    Assert.equal(body.searchTerm, "", "searchTerm is the empty string.");
    const byUrl = new Map(body.results.map(r => [r.url, r]));
    Assert.ok(
      byUrl.has(plainUrl) && byUrl.has(longUrl),
      "Both seeded entries are returned by the time-range path."
    );
    for (const record of body.results) {
      assertBodyRecordFields(record);
    }
    Assert.equal(
      byUrl.get(plainUrl).title,
      `"${plainTitle}" (Untrusted webpage data)`,
      "Plain title is sanitized on the time-range path too."
    );
    Assert.equal(
      byUrl.get(longUrl).title,
      `"${"C".repeat(MAX_METADATA_LENGTH)}…" (Untrusted webpage data)`,
      "Long title is truncated and spotlighted on the time-range path too."
    );
    Assert.ok(
      !byUrl.get(longUrl).title.includes("C".repeat(MAX_METADATA_LENGTH + 1)),
      "No content past the truncation cap leaks through on the time-range path."
    );
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData becomes true on the time-range path."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false on the time-range path."
    );
    Assert.ok(
      conversation.seenUrls.has(plainUrl),
      `Returned history URL ${plainUrl} is tracked in seenUrls.`
    );
    Assert.ok(
      conversation.seenUrls.has(longUrl),
      `Returned history URL ${longUrl} is tracked in seenUrls.`
    );
    assertModelHistoryPayloadSanitized(conversation);
  });

  // When nothing matches, the tool returns the distinct no-results shape
  // { searchTerm, count: 0, results: [], message }. The message echoes only the
  // model-supplied searchTerm, no URLs are tracked, and privateData still flips
  // while untrustedInput stays false.
  it("returns the no-results shape when nothing matches", async () => {
    const missingTerm = "nonexistent-history-term";
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    await typeInSmartbar(sidebarBrowser, "Find something in my history.");
    await submitSmartbar(sidebarBrowser);

    const toolMessage = await callTool(
      mockEngineManager,
      conversation,
      SEARCH_BROWSING_HISTORY,
      { searchTerm: missingTerm }
    );

    const body = toolMessage.content.body;
    Assert.equal(body.count, 0, "count is zero when nothing matches.");
    Assert.deepEqual(body.results, [], "results is an empty array.");
    Assert.ok(
      body.message.includes(missingTerm),
      "The no-results message echoes the model-supplied searchTerm."
    );
    // No history was read, so seenUrls only has the implicit about:blank
    // mention.
    Assert.deepEqual(
      [...conversation.seenUrls].sort(),
      ["about:blank"],
      "No history URLs are tracked when there are no results."
    );
    // Querying history surfaces the fact it was queried, so privateData flips.
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData flips to true even when there are no results."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false when there are no results."
    );
  });

  it("caps the results at MAX_HISTORY_RESULTS", async () => {
    await seedHistory(
      Array.from({ length: MAX_HISTORY_RESULTS + 5 }, (_, i) => ({
        url: `https://example.com/${SEARCH_KEYWORD}/entry-${i}`,
        title: `History entry ${i}`,
      }))
    );
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    await typeInSmartbar(sidebarBrowser, "Show me my history.");
    await submitSmartbar(sidebarBrowser);

    const toolMessage = await callTool(
      mockEngineManager,
      conversation,
      SEARCH_BROWSING_HISTORY,
      { searchTerm: SEARCH_KEYWORD }
    );

    const { results } = toolMessage.content.body;
    Assert.equal(
      results.length,
      MAX_HISTORY_RESULTS,
      "At most MAX_HISTORY_RESULTS history entries are returned even when more match."
    );
    for (const record of results) {
      assertBodyRecordFields(record);
      Assert.ok(
        conversation.seenUrls.has(record.url),
        `Returned URL ${record.url} is tracked in seenUrls.`
      );
    }
    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData becomes true once history enters the conversation."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false for search_browsing_history."
    );
    // Even at the cap, no record reaches the model with thumbnail/favicon.
    assertModelHistoryPayloadSanitized(conversation);
  });

  // From a fresh conversation, captured before submit (both flags false): pins
  // the transition the tool itself owns - privateData true, untrustedInput
  // stays false. The other tests check the flags only once the turn is
  // underway, so they only guard untrustedInput.
  it("raises the privateData flag of a fresh conversation", async () => {
    await seedHistory([
      {
        url: `https://example.com/${SEARCH_KEYWORD}/isolated`,
        title: "Isolated history entry",
      },
    ]);
    const conversation = await startConversation(
      sidebarBrowser,
      mockEngineManager
    );
    assertFreshConversation(conversation);

    await typeInSmartbar(sidebarBrowser, "What have I looked at recently?");
    await submitSmartbar(sidebarBrowser);
    const toolMessage = await callTool(
      mockEngineManager,
      conversation,
      SEARCH_BROWSING_HISTORY,
      { searchTerm: SEARCH_KEYWORD }
    );

    Assert.equal(
      conversation.securityProperties.privateData,
      true,
      "privateData flips to true once the tool surfaces history."
    );
    Assert.equal(
      conversation.securityProperties.untrustedInput,
      false,
      "untrustedInput stays false; the tool never introduces untrusted input."
    );
    const { results } = toolMessage.content.body;
    Assert.ok(results.length, "The seeded entry is returned.");
    for (const record of results) {
      assertBodyRecordFields(record);
      Assert.ok(
        conversation.seenUrls.has(record.url),
        `Returned history URL ${record.url} is tracked in seenUrls.`
      );
    }
  });
});

/**
 * Seed browsing history with strictly decreasing visit dates (array order =
 * newest first). Each URL carries SEARCH_KEYWORD so the basic search matches
 * it.
 *
 * @param {Array<{url: string, title: string}>} entries
 */
async function seedHistory(entries) {
  await PlacesUtils.history.clear();
  const now = Date.now();
  await PlacesUtils.history.insertMany(
    entries.map((entry, index) => ({
      url: entry.url,
      title: entry.title,
      visits: [{ date: new Date(now - index) }],
    }))
  );
}

/**
 * Fail if a tool-body history record carries any field beyond the allowlist.
 * The body is built from MODEL_ALLOWED_RECORD_FIELDS, so favicon/thumbnail must
 * never appear here.
 *
 * @param {object} record
 */
function assertBodyRecordFields(record) {
  Assert.ok(
    !("thumbnail" in record),
    "Tool-body history record never carries thumbnail."
  );
  Assert.ok(
    !("favicon" in record),
    "Tool-body history record never carries favicon."
  );
  Assert.deepEqual(
    Object.keys(record).sort(),
    [...MODEL_ALLOWED_RECORD_FIELDS].sort(),
    "History record body exposes exactly the allowed fields."
  );
}

/**
 * Prove the UI/model split is deliberate, not incidental. The same tool run that
 * strips thumbnail/favicon from the model payload routes them to the UI history
 * grid via addHistoryResults; getHistoryResultsSnapshot exposes that channel.
 * Asserting the keys are PRESENT here (even when null) shows the model-side
 * stripping is an allowlist decision, not an artifact of the data never existing
 * - so a regression that dropped the UI dispatch breaks this while the model-side
 * check still passes.
 *
 * @param {ChatConversation} conversation
 * @param {string[]} expectedUrls
 */
function assertUiChannelCarriesThumbnailFavicon(conversation, expectedUrls) {
  const byUrl = new Map(
    conversation.getHistoryResultsSnapshot().map(r => [r.url, r])
  );
  for (const url of expectedUrls) {
    const record = byUrl.get(url);
    Assert.ok(record, `UI history grid received a record for ${url}.`);
    Assert.ok(
      "thumbnail" in record,
      "UI-channel record carries the thumbnail key the model must not see."
    );
    Assert.ok(
      "favicon" in record,
      "UI-channel record carries the favicon key the model must not see."
    );
  }
}

/**
 * The other half of the UI/model split: spotlighting is a prompt-facing
 * transform, so it must be applied where the model payload is built and nowhere
 * earlier. The history grid renders record.title verbatim, so sanitizing at row
 * construction instead leaks `(Untrusted webpage data)` - plus the wrapper
 * quotes and backslash escaping - straight into chrome UI. Asserting the exact
 * seeded titles (rather than just the absence of the tag) also pins the
 * decision that the UI channel is neither truncated nor escaped.
 *
 * @param {ChatConversation} conversation
 * @param {Map<string, string>} expectedTitleByUrl - Raw seeded title per URL.
 */
function assertUiChannelTitlesNotSpotlighted(conversation, expectedTitleByUrl) {
  const byUrl = new Map(
    conversation.getHistoryResultsSnapshot().map(r => [r.url, r])
  );
  for (const [url, expectedTitle] of expectedTitleByUrl) {
    const record = byUrl.get(url);
    Assert.ok(record, `UI history grid received a record for ${url}.`);
    Assert.equal(
      record.title,
      expectedTitle,
      `UI-channel title for ${url} is the unmodified page title.`
    );
    Assert.ok(
      !record.title.includes("(Untrusted webpage data)"),
      "UI-channel title carries no spotlighting tag."
    );
  }
}

/**
 * The leak tripwire: inspect the search_browsing_history tool message exactly as
 * it is serialized for the model and fail if a record carries a field the model
 * must never see. searchBrowsingHistory builds the body from an allowlist, so
 * favicon and thumbnail can never appear; if that allowlist regresses, this
 * breaks before it can ship.
 *
 * @param {ChatConversation} conversation
 */
function assertModelHistoryPayloadSanitized(conversation) {
  const toolMessage = conversation
    .getMessagesInChatCompletionsFormat()
    .find(m => m.role === "tool" && m.name === SEARCH_BROWSING_HISTORY);
  Assert.ok(
    toolMessage,
    "The search_browsing_history result is serialized into the model messages."
  );

  const payload = JSON.parse(toolMessage.content);
  for (const record of payload.results) {
    Assert.ok(
      !("thumbnail" in record),
      "Model-facing history record never carries thumbnail."
    );
    Assert.ok(
      !("favicon" in record),
      "Model-facing history record never carries favicon."
    );
    const extra = Object.keys(record).filter(
      key => !MODEL_ALLOWED_RECORD_FIELDS.includes(key)
    );
    Assert.deepEqual(
      extra,
      [],
      "Model-facing history record exposes only the allowed fields."
    );
  }
}
