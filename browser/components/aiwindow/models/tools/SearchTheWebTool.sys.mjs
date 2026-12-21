/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  hasReachedSearchLimit:
    "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs",
  RunSearch:
    "moz-src:///browser/components/aiwindow/models/search/RunSearch.sys.mjs",
  runSearchTheWeb:
    "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs",
  SEARCH_THE_WEB_PATH:
    "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  selectSearchTheWebPath:
    "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs",
});

const NAME = "search_the_web";

const DESCRIPTION =
  "Answer a question using the web. Retrieves and reads web content in the " +
  "background and returns a grounded answer. Use this whenever the user asks " +
  "an informational question that needs fresh or external knowledge. Pass a " +
  "clear, self-contained query; you may rewrite the user's phrasing (for " +
  "example resolve 'near me' to a place) and add brief context.";

const FAST_DESCRIPTION =
  "Search the web. Returns a short list of results, each with a title, a " +
  "URL, and a snippet of text from the page. Use this whenever the user asks " +
  "an informational question that needs fresh or external knowledge. Answer " +
  "from the snippets when they are enough, and call get_page_content on one " +
  "of the returned URLs when you need the full page. Pass a clear, " +
  "self-contained query; you may rewrite the user's phrasing (for example " +
  "resolve 'near me' to a place).";

const PARAMETERS = {
  type: "object",
  properties: {
    query: {
      type: "string",
      description:
        "The self-contained question or query to answer from the web.",
    },
    context: {
      type: "string",
      description:
        "Optional additional context that helps answer the query, such as " +
        "a location or a clarification the user gave earlier.",
    },
  },
  required: ["query"],
};

// Fast-path variant. No `context` parameter: the fast path has no sub-agent
// prompt to feed it.
const FAST_PARAMETERS = {
  type: "object",
  properties: {
    query: {
      type: "string",
      description:
        "The self-contained question or query to answer from the web.",
    },
  },
  required: ["query"],
};

/**
 * Runs the search in the chat's tab with the default search engine, after the
 * search provider failed. The chat moves to the sidebar, and the search results
 * page's text is the tool's result.
 *
 * @param {object} params - The parameters the model passed to search_the_web.
 * @param {ToolInvocation} invocation
 * @returns {Promise<ToolOutcome>}
 */
async function handOffSearch(
  params,
  { conversation, browsingContext, mode, signal }
) {
  const turn = conversation.currentTurnIndex();
  // Blocks a repeat search when openSidebarAndContinue re-enters this turn.
  conversation._searchExecutedTurn = turn;
  try {
    // Looked up before the search starts so a handoff never begins without an
    // engine, and reused for telemetry so nothing is looked up after the
    // navigation. Stopping during the lookup cancels the handoff before the
    // tab is touched.
    const engine = await lazy.SearchService.getDefault();
    signal?.throwIfAborted();
    if (!engine) {
      throw new Error("No default search engine to hand off to");
    }
    // The first turn searches the user's message verbatim.
    const result = await lazy.RunSearch.runSearch(
      turn === 0 ? {} : params,
      browsingContext,
      conversation,
      engine,
      signal
    );
    Glean.smartWindow.searchHandoff.record({
      location: mode,
      chat_id: conversation.id,
      message_seq: conversation.messageCount,
      provider: engine.name ?? "unknown",
      model: conversation.engine?.model,
      reason: "search_failed",
    });
    // Only a failed search hands off, and it is still a failed tool call.
    return { result, error: "execution_failed" };
  } catch (error) {
    // The handoff did not complete, so it must not block a retry of this turn.
    delete conversation._searchExecutedTurn;
    throw error;
  }
}

/**
 * Answers a question from the web. When the search provider fails, the search
 * is handed off to the user's default search engine.
 */
class SearchTheWebToolImpl extends Tool {
  name = NAME;

  // The paths return different shapes, so the definition the model sees has to
  // match the path that will run. Both this and runSearchTheWeb's dispatch read
  // the same selectSearchTheWebPath, so they cannot disagree about which one
  // that is.
  get description() {
    return this.#isFast() ? FAST_DESCRIPTION : DESCRIPTION;
  }

  get parameters() {
    return this.#isFast() ? FAST_PARAMETERS : PARAMETERS;
  }

  #isFast() {
    return lazy.selectSearchTheWebPath() === lazy.SEARCH_THE_WEB_PATH.FAST;
  }

  /**
   * @param {object} _params
   * @param {ToolInvocation} invocation
   * @returns {?ToolOutcome}
   */
  refusal(_params, { conversation }) {
    // A search handoff already ran this turn. Block a repeat search so
    // openSidebarAndContinue cannot re-trigger the handoff in a loop.
    if (conversation._searchExecutedTurn === conversation.currentTurnIndex()) {
      return {
        result:
          "ERROR: search_the_web tool call error: You have already searched " +
          "this turn. Respond to the user with what you found and ask if " +
          "they want you to search again.",
        refused: "duplicate_search",
      };
    }
    if (lazy.hasReachedSearchLimit(conversation)) {
      return {
        result:
          "Search limit reached: no more searches can run for this message. " +
          "Do not call search_the_web again. Answer the user now using the " +
          "results you already have, and say which parts you could not look " +
          "up.",
        refused: "search_limit_reached",
        mustAnswer: true,
      };
    }
    return null;
  }

  /**
   * @param {object} params
   * @param {string} params.query
   * @param {string} [params.context]
   * @param {ToolInvocation} invocation
   * @returns {Promise<ToolOutcome>}
   */
  async run(params, invocation) {
    const { conversation, signal, mode } = invocation;
    const result = await lazy.runSearchTheWeb(
      params,
      conversation,
      signal,
      mode
    );
    if (!signal?.aborted && result.requiresSearchHandoff) {
      return { handoff: () => handOffSearch(params, invocation) };
    }
    // A failed search returns an error-bearing result rather than throwing.
    // The precise category is on the search_the_web event.
    if (result?.error) {
      return { result, error: "execution_failed" };
    }
    return { result };
  }

  uiArgs(params) {
    return { query: params.query };
  }

  actionLog = {
    label: { l10nId: "action-log-searched-web-with-exa" },
    pendingLabel: { l10nId: "action-log-searching-web-with-exa" },
    link: {
      l10nName: "exa-link",
      supportPage:
        "smart-window?as=u&utm_source=inproduct#w_the-assistant-may-search-the-web",
    },
  };
}

export const SearchTheWebTool = new SearchTheWebToolImpl();
