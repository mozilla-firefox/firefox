/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { isSmartPageURL } from "chrome://browser/content/aiwindow/modules/TrustedInternalURLs.mjs";

const lazy = XPCOMUtils.declareLazy({
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  searchBrowsingHistory:
    "moz-src:///browser/components/aiwindow/models/SearchBrowsingHistory.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

const NAME = "search_browsing_history";

// Important! Changing or removing this value requires a security review.
//
// Hard code a reasonable working limit for how many history results that a language model
// can retrieve. The metadata from each of these history items contains untrusted text
// content that we limit (for instance with truncation) in order to treat this information
// as trusted.
//
// We also make this limited in a non-configurable way so that it reduces the risk
// of exfiltration for private data. A language model that can make arbitrary requests
// through prompt injection could leak the contents of a user's entire history.
const MAX_HISTORY_RESULTS = 15;

/**
 * Searches the user's browsing history by topic and/or time range.
 */
class SearchBrowsingHistoryToolImpl extends Tool {
  name = NAME;

  description =
    "Retrieve pages from the user's past browsing history, optionally " +
    "filtered by topic and/or time range.";

  parameters = {
    type: "object",
    properties: {
      searchTerm: {
        type: "string",
        description:
          "A concise phrase describing what the user is trying to find in " +
          "their browsing history (topic, site, or purpose).",
      },
      startTs: {
        type: "string",
        description:
          "Inclusive start of the time range as a local ISO 8601 datetime " +
          "('YYYY-MM-DDTHH:mm:ss', no timezone).",
      },
      endTs: {
        type: "string",
        description:
          "Inclusive end of the time range as a local ISO 8601 datetime " +
          "('YYYY-MM-DDTHH:mm:ss', no timezone).",
      },
    },
  };

  /**
   * Detailed behavior and implementation are in SearchBrowsingHistory.sys.mjs.
   *
   * @param {object} params
   * @param {string} [params.searchTerm] - If empty, semantic search is
   *   skipped and results are filtered by time range and sorted by
   *   last_visit_date and frecency.
   * @param {string|null} [params.startTs] - Local ISO-8601 start
   *   timestamp (e.g. "2025-11-07T09:00:00").
   * @param {string|null} [params.endTs] - Local ISO-8601 end timestamp.
   * @param {ToolInvocation} invocation
   * @returns {Promise<{ result: object }>} The search term and history
   *   results. Includes `count` when matches exist, a `message` when none are
   *   found, or an `error` string on failure.
   */
  async run(
    { searchTerm = "", startTs = null, endTs = null },
    { conversation }
  ) {
    // No security check, always allowed because it makes no external requests.

    const result = await lazy.searchBrowsingHistory({
      searchTerm,
      startTs,
      endTs,
      historyLimit: MAX_HISTORY_RESULTS,
    });

    conversation.addSeenUrls(result.results.map(({ url }) => url));
    // A non-http URL in a tool result gets no URL token on its own, and a model
    // that sees a bare smart page URL can make up a token for it, which leaves
    // the link in its reply empty. Register the token, as createAITab does, so
    // the model gets a token it can echo.
    for (const { url } of result.results) {
      if (isSmartPageURL(URL.parse(url))) {
        conversation.convertUrlToToken(url);
      }
    }
    // Set history result on convsersation so it can be
    // sent to the content page.
    conversation.addHistoryResults(
      result.results.map(
        ({ url, title, favicon, thumbnail, visitDate, visitCount }) => ({
          url,
          title,
          favicon,
          thumbnail,
          visitDate,
          visitCount,
        })
      )
    );

    // The model only needs link metadata. thumbnail is a heavy, page-controlled
    // field the UI renders from the history grid above, so keep it out of the
    // model-facing payload.
    result.results = result.results.map(
      ({ url, title, visitDate, visitCount, relevanceScore }) => ({
        url,
        title: lazy.sanitizeUntrustedContent(title),
        visitDate,
        visitCount,
        relevanceScore,
      })
    );

    conversation.securityProperties.setPrivateData();
    lazy.console.log("[Tool] searchBrowsingHistory", result);
    return { result };
  }

  actionLog = {
    label: { l10nId: "action-log-searched-history" },
    pendingLabel: { l10nId: "action-log-searching-history" },
    chips: body =>
      (body?.results ?? []).map(result => ({
        url: result.url,
        label: result.title,
      })),
  };
}

export const SearchBrowsingHistoryTool = new SearchBrowsingHistoryToolImpl();
