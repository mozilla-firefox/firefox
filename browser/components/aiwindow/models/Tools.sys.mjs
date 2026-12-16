/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * This file contains LLM tool abstractions and tool definitions.
 */

/**
 * @import { ChatConversation } from "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
 * @import { TraceId } from "moz-src:///toolkit/components/pageextractor/PageExtractorEvents.sys.mjs"
 * @import { StructuredMetadata } from "moz-src:///toolkit/components/pageextractor/PageExtractor.d.ts"
 */

import { isSmartPageURL } from "chrome://browser/content/aiwindow/modules/TrustedInternalURLs.mjs";
import { PageExtractorParent } from "resource://gre/actors/PageExtractorParent.sys.mjs";
import {
  ChatStore,
  MESSAGE_ROLE,
} from "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs";
import {
  sanitizeUntrustedContent,
  isNewPageUrl,
} from "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs";
import { isAllowedURLProtocol } from "moz-src:///browser/components/aiwindow/models/SecurityProperties.sys.mjs";

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  // @todo Bug 2009194
  // PageDataService:
  //   "moz-src:///browser/components/pagedata/PageDataService.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

// Important! Changing or removing this value requires a security review.
//
// Hard code a reasonable working limit for how many tabs that a language model can retrieve.
// The metadata from each tab contains untrusted text content that we limit (for instance
// with truncation) in order to treat this information as trusted.
//
// We also make this limited in a non-configurable way so that it reduces the risk
// of exfiltration for private data. While most users only have a few tabs open at a time,
// some users can have thousands of tabs open at once.
export const MAX_TABS = 30;
// Max number of tabs the mentioned tab groups expand to in total.
export const MAX_TAB_GROUP_MEMBERS = MAX_TABS;

export const GET_PAGE_CONTENT = "get_page_content";
export const RUN_SEARCH = "run_search";
export const SEARCH_THE_WEB = "search_the_web";

export const SEARCH_QUERY_ENDPOINT_PREF =
  "browser.smartwindow.searchQuery.endpointURL";
export const SEARCH_QUERY_APIKEY_PREF =
  "browser.smartwindow.searchQuery.apiKey";

// When true, search_the_web returns Exa snippets straight to the main
// assistant. When false, it runs the answer-generation flow with page reads.
// The two paths return different shapes and so need different tool configs.
export const SEARCH_THE_WEB_FAST_PREF = "browser.smartwindow.searchTheWebFast";

/**
 * The paths search_the_web can take. Each returns a different shape, so the
 * tool config offered to the model has to match the one that will run.
 *
 * @enum {string}
 */
export const SEARCH_THE_WEB_PATH = Object.freeze({
  FAST: "fast",
  GROUNDED: "grounded",
});

/**
 * Which path search_the_web takes for the current profile. The single source of
 * truth for the selection: SearchWorkflow dispatches on it and Chat picks the
 * matching tool config from it, so the two cannot drift apart.
 *
 * @returns {SEARCH_THE_WEB_PATH}
 */
export function selectSearchTheWebPath() {
  return Services.prefs.getBoolPref(SEARCH_THE_WEB_FAST_PREF, true)
    ? SEARCH_THE_WEB_PATH.FAST
    : SEARCH_THE_WEB_PATH.GROUNDED;
}

export const TOOLS = [GET_PAGE_CONTENT, SEARCH_THE_WEB];

export const RUN_SEARCH_VERBATIM_QUERY_DESCRIPTION =
  "Perform a web search using the browser's default search engine and return " +
  "the search results page content. Use this when the user needs current web " +
  "information that would benefit from a live search. This tool uses the current user message as the query.";

export const RUN_SEARCH_GENERATED_QUERY_DESCRIPION =
  "Perform a web search using the browser's default search engine and return " +
  "the search results page content. Use this when the user needs current web " +
  "information that would benefit from a live search.";

export const RUN_SEARCH_TOOL_CONFIG_VERBATIM_QUERY = {
  type: "function",
  function: {
    name: RUN_SEARCH,
    description: RUN_SEARCH_VERBATIM_QUERY_DESCRIPTION,
    parameters: {
      type: "object",
      properties: {},
    },
  },
};

export const RUN_SEARCH_TOOL_CONFIG_GENERATED_QUERY = {
  type: "function",
  function: {
    name: RUN_SEARCH,
    description: RUN_SEARCH_GENERATED_QUERY_DESCRIPION,
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "The search query to execute. Should be specific and search-engine optimized.",
        },
      },
      required: ["query"],
    },
  },
};

export const SEARCH_THE_WEB_DESCRIPTION =
  "Answer a question using the web. Retrieves and reads web content in the " +
  "background and returns a grounded answer. Use this whenever the user asks " +
  "an informational question that needs fresh or external knowledge. Pass a " +
  "clear, self-contained query; you may rewrite the user's phrasing (for " +
  "example resolve 'near me' to a place) and add brief context.";

export const SEARCH_THE_WEB_FAST_DESCRIPTION =
  "Search the web. Returns a short list of results, each with a title, a URL, " +
  "and a snippet of text from the page. Use this whenever the user asks an " +
  "informational question that needs fresh or external knowledge. Answer from " +
  "the snippets when they are enough, and call get_page_content on one of the " +
  "returned URLs when you need the full page. Pass a clear, self-contained " +
  "query; you may rewrite the user's phrasing (for example resolve 'near me' " +
  "to a place).";

const SEARCH_THE_WEB_TOOL_CONFIG = {
  type: "function",
  function: {
    name: SEARCH_THE_WEB,
    description: SEARCH_THE_WEB_DESCRIPTION,
    parameters: {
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
    },
  },
};

// Fast-path variant. No `context` parameter: the fast path has no sub-agent
// prompt to feed it.
export const SEARCH_THE_WEB_TOOL_CONFIG_FAST = {
  type: "function",
  function: {
    name: SEARCH_THE_WEB,
    description: SEARCH_THE_WEB_FAST_DESCRIPTION,
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "The self-contained question or query to answer from the web.",
        },
      },
      required: ["query"],
    },
  },
};

/**
 * The search_the_web config for the path that will run, or null for the
 * grounded path, whose config is the one already in `toolsConfig`.
 *
 * @returns {object|null}
 */
export function searchTheWebToolConfig() {
  switch (selectSearchTheWebPath()) {
    case SEARCH_THE_WEB_PATH.FAST:
      return SEARCH_THE_WEB_TOOL_CONFIG_FAST;
    default:
      return null;
  }
}

export const toolsConfig = [
  {
    type: "function",
    function: {
      name: GET_PAGE_CONTENT,
      description:
        "Retrieve cleaned text content of all the provided browser page URL Tokens in the list.",
      parameters: {
        type: "object",
        properties: {
          url_list: {
            type: "array",
            items: {
              type: "string",
              description:
                "A URL token that appeared in the conversation, formatted as §url_token: DOMAIN_TLD_PATH_n§. " +
                "Do NOT fabricate tokens. Only use tokens from user messages and tool results.",
            },
            minItems: 1,
            description: "List of URL tokens to fetch content from.",
          },
        },
        required: ["url_list"],
      },
    },
  },
  SEARCH_THE_WEB_TOOL_CONFIG,
];

/**
 * Gets N amount of most recently opened tabs
 *
 * @param {number} [amount=MAX_TABS] How many tabs to get
 *
 * @returns {Array<TabInfo>}
 */
export function getTabList(amount = MAX_TABS) {
  /** @type {Array<TabInfo>} */
  const tabs = [];

  for (const win of lazy.BrowserWindowTracker.orderedWindows) {
    if (!lazy.AIWindow.isAIWindowActive(win)) {
      continue;
    }

    if (!win.closed && win.gBrowser) {
      const windowId = lazy.SessionStore.getWindowId(win);
      for (const tab of win.gBrowser.tabs) {
        const browser = tab.linkedBrowser;
        const url = browser?.currentURI?.spec;
        const title = tab.label;

        if (isAllowedURLProtocol(url) && !isNewPageUrl(url)) {
          tabs.push({
            url,
            title: sanitizeUntrustedContent(title),
            lastAccessed: tab.lastAccessed,
            windowId,
            pinned: tab.pinned,
          });
        }
      }
    }
  }

  tabs.sort((a, b) => b.lastAccessed - a.lastAccessed);

  return tabs.slice(0, amount);
}

/**
 * Metadata about a Tab used in chat conversations.
 *
 * @typedef {object} TabInfo
 * @property {string} url - The url of the tab.
 * @property {string} title - Title of the tab.
 * @property {number} lastAccessed - When the tab was last accessed in milliseconds.
 * @property {string|null} windowId - SessionStore ID of the browser window.
 * @property {boolean} pinned - Whether the tab is pinned.
 */

/**
 * Performs a web search using the browser's default search engine,
 * waits for the results page to load, and extracts its content.
 */
export class RunSearch {
  static NAVIGATION_TIMEOUT_MS = 15000;
  static CONTENT_SETTLE_MS = 2000;
  static MAX_CHARACTERS = 15000;

  static #ensureTabSelected(tab) {
    if (!tab.selected) {
      tab.documentGlobal.gBrowser.selectedTab = tab;
    }
  }

  /**
   * @param {object} [toolParams]
   * @param {BrowsingContext} browsingContext
   * @param {ChatConversation} [conversation] - Its last user message is the
   *   query when toolParams has none, and a conversation without one gets an
   *   error. Only when no conversation is passed is the most recent stored
   *   user message used instead.
   * @param {nsISearchEngine} [engine] - The default search engine, already
   *   looked up. Passing it means performSearch awaits nothing before it
   *   navigates; without it, performSearch looks the engine up.
   * @param {AbortSignal} [signal] - The chat response's signal. Stopping the
   *   response before the chat's tab is selected cancels the search. Once the
   *   tab is selected the search finishes, including while a full-page chat
   *   moves to the sidebar.
   * @returns {Promise<string>}
   * @throws {DOMException} The signal's AbortError when the response was
   *   stopped before the chat's tab was selected.
   */
  static async runSearch(
    toolParams,
    browsingContext,
    conversation,
    engine,
    signal
  ) {
    // No security check, always allowed because we assume that the search
    // provider is trusted.

    // Decide if we'll use the user message verbatim as the search query or generate one
    let query;
    if (toolParams.query) {
      query = toolParams.query;
    } else {
      // Stored messages span every chat, so read them only when no
      // conversation was passed to take the user's message from.
      let userMessage;
      if (conversation) {
        userMessage = conversation.messages?.findLast(
          m => m.role === MESSAGE_ROLE.USER
        );
      } else {
        [userMessage] = await ChatStore.getMostRecentMessages(
          MESSAGE_ROLE.USER,
          1
        );
        // Stopping during the read cancels the search before the tab is touched.
        signal?.throwIfAborted();
      }
      if (!userMessage) {
        return "Error: no user messages stored to use as the search query.";
      }
      query = userMessage.content.body;
    }

    if (!query || typeof query !== "string" || !query.trim()) {
      return "Error: a non-empty search query is required.";
    }

    if (!browsingContext) {
      return "Error: no browsingContext provided to perform search.";
    }

    const win = browsingContext.topChromeWindow;
    if (!win || win.closed) {
      return "Error: associated browser window not available or closed.";
    }

    // Get the original tab from the browsing context, not the currently selected tab
    const originalBrowser = browsingContext.embedderElement;
    let targetTab =
      originalBrowser && win.gBrowser?.getTabForBrowser(originalBrowser);

    // Checked before the tab switch and the move to the sidebar, and not
    // after: a chat moved to the sidebar must finish its search, or it is left
    // open in both the full page and the sidebar. The navigation also aborts a
    // full-page chat's signal, so later aborts do not mean the user stopped.
    signal?.throwIfAborted();

    if (targetTab) {
      // Switch to the original tab if it's different from currently selected
      RunSearch.#ensureTabSelected(targetTab);
    } else {
      return "Error: Original tab no longer exists, aborting search to avoid interfering with existing conversation.";
    }

    // If the original tab is the AI Window page, move to sidebar first
    if (lazy.AIWindow.isAIWindowContentPage(originalBrowser.currentURI)) {
      await RunSearch.#moveToSidebarIfNeeded(win, targetTab);

      // Ensure we're still on the correct tab after the await
      RunSearch.#ensureTabSelected(targetTab);
    }

    RunSearch.#showSearchingIndicator(win, true, query.trim());

    let result;
    try {
      await RunSearch.#performSearchAndWait(
        win,
        originalBrowser,
        query.trim(),
        engine
      );
      result = RunSearch.#extractSerpContent(originalBrowser, conversation);
    } catch (e) {
      console.error("[RunSearch] search failed:", e);
      result = `Error performing search for "${query}": ${e.message}`;
    } finally {
      RunSearch.#showSearchingIndicator(win, false, null);
    }

    // Mark the SERP entry as having user interaction so Back doesn't skip it
    // (browser.navigation.requireUserInteraction). The user asked for this
    // navigation via the assistant even if they never gesture on the SERP.
    const sh = originalBrowser.browsingContext?.sessionHistory;
    const entry = sh && sh.index >= 0 ? sh.getEntryAtIndex(sh.index) : null;
    if (entry) {
      entry.hasUserInteraction = true;
    }

    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();

    lazy.console.log("[Tool] runSearch", result);
    return result;
  }

  // A full-page chat has moved to the sidebar by now, and its page is the one
  // navigating to the results, so the indicator goes to the sidebar directly.
  // TODO Bug 2016252: have ai-window show it from the pending tool call.
  static #showSearchingIndicator(win, isSearching, searchQuery) {
    lazy.AIWindowUI.findAiWindow(
      win.document.getElementById(lazy.AIWindowUI.BROWSER_ID)
    )?.showSearchingIndicator(isSearching, searchQuery);
  }

  static async #moveToSidebarIfNeeded(win, tab) {
    await lazy.AIWindow.moveConversationToSidebar(win, tab);
  }

  /**
   * Navigates to the search results and waits for the page to finish loading.
   *
   * @param {Window} win
   * @param {XULElement} browser
   * @param {string} query
   * @param {nsISearchEngine} [engine] - The engine to search with, passed
   *   through to performSearch.
   */
  static async #performSearchAndWait(win, browser, query, engine) {
    const navigationPromise = new Promise((resolve, reject) => {
      const timeout = lazy.setTimeout(() => {
        win.gBrowser.removeProgressListener(listener);
        reject(new Error("Navigation timed out"));
      }, RunSearch.NAVIGATION_TIMEOUT_MS);

      const listener = {
        QueryInterface: ChromeUtils.generateQI([
          "nsIWebProgressListener",
          "nsISupportsWeakReference",
        ]),
        onStateChange(_webProgress, _request, stateFlags) {
          const complete =
            Ci.nsIWebProgressListener.STATE_STOP |
            Ci.nsIWebProgressListener.STATE_IS_NETWORK;
          if ((stateFlags & complete) === complete) {
            lazy.clearTimeout(timeout);
            win.gBrowser.removeProgressListener(listener);
            resolve();
          }
        },
        onLocationChange() {},
        onProgressChange() {},
        onStatusChange() {},
        onSecurityChange() {},
        onContentBlockingEvent() {},
      };

      win.gBrowser.addProgressListener(listener);
    });

    await lazy.AIWindow.performSearch(query, win, engine);
    await navigationPromise;
    await lazy.AIWindow.focusSidebar(win);

    // Allow JS rendering to settle
    await new Promise(r => lazy.setTimeout(r, RunSearch.CONTENT_SETTLE_MS));
  }

  /**
   * Run PageExtractor on the search engine page.
   *
   * @param {MozBrowser} browser
   * @param {ChatConversation} conversation
   * @returns {string}
   */
  static async #extractSerpContent(browser, conversation) {
    const windowContext = browser.browsingContext?.currentWindowContext;
    if (!windowContext) {
      return "Error: could not access search results page content.";
    }

    /** @type {string} */
    let text;
    /** @type {PageExtractorParent} */
    const pageExtractor = await windowContext.getActor("PageExtractor");
    try {
      const result = await pageExtractor.getText({
        sufficientLength: RunSearch.MAX_CHARACTERS,
        cleanWhitespace: true,
        removeBoilerplate: false,
        sourceUrl: browser.currentURI?.spec,
      });
      if (!result) {
        return "No content could be extracted from the search results page.";
      }
      text = result.text;
      conversation.addSeenUrls(result.links);
      conversation.addSerpUrlsForAnonymousFetch(result.links);
    } catch {
      return "Error: failed to extract search results content.";
    }

    const url = browser.currentURI?.spec || "unknown";

    return `Search results from ${url}:\n\n${text}`;
  }
}

/**
 * Awaits `promise`, but rejects early with an AbortError if `signal` aborts
 * first. A late rejection from `promise` (e.g. once an abort tears down the
 * page it was reading) is swallowed so it is not reported as unhandled.
 *
 * @param {Promise<any>} promise
 * @param {AbortSignal} [signal]
 * @returns {Promise<any>}
 */
function raceAbort(promise, signal) {
  if (!signal) {
    return promise;
  }
  // Keep a post-abort rejection from surfacing as an unhandled rejection.
  promise.catch(() => {});
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      value => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      error => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}

/**
 * Class for handling page content extraction with configurable modes and limits.
 */
export class GetPageContent {
  static MAX_CHARACTERS = 10000;

  /**
   * Generous until telemetry shows real transcript lengths. 2^16
   * because `text_length` is rounded down to a power of two, so its 65536
   * bucket counts exactly the truncated transcripts.
   */
  static MAX_TRANSCRIPT_CHARACTERS = 65536;

  /**
   * getPageContent's results as plain text. A failed read contributes the
   * sentence explaining it, so callers that must tell the two apart want
   * getPageContent itself.
   *
   * @param {object} toolParams
   * @param {string[]} toolParams.url_list
   * @param {AbortSignal} [toolParams.signal]
   * @param {ChatConversation} conversation
   * @returns {Promise<Array<string>>}
   */
  static async getPageContentText(toolParams, conversation) {
    const results = await GetPageContent.getPageContent(
      toolParams,
      conversation
    );
    return results.map(result => result.content);
  }

  /**
   * Tool entrypoint for get_page_content.
   *
   * One result per requested URL, in the order requested. `content` is the
   * extracted text on success and a sentence explaining what went wrong
   * otherwise, so `ok` is the only way to tell the two apart: callers that
   * feed this to a model must not let a failure reach it as page text.
   * `accessDenied` is set on a failure that the conversation's security
   * properties refused, as opposed to a page that could not be read.
   * `timedOut` is set when loading the page or extracting its content times out.
   *
   * @param {object} toolParams
   * @param {string[]} toolParams.url_list
   * @param {AbortSignal} [toolParams.signal] - Cancels in-flight extractions
   *   (and tears down any headless browser) when it aborts.
   * @param {number} [toolParams.settleDelayMs] - Extra wait for headless loads.
   * @param {number} [toolParams.loadTimeoutMs] - How long a headless load
   *   may take, in place of the default.
   * @param {boolean} [toolParams.includeMetadata] - Adds the `metadata` each
   *   page declares about itself to its result, for the caller to pick from
   *   and format. It is bounded for safety, not sized for a prompt, and is
   *   missing when the read failed.
   * @param {ChatConversation} conversation
   * @returns {Promise<Array<{url: ?string, ok: boolean, content: string,
   *   accessDenied?: true, timedOut?: true, metadata?: StructuredMetadata}>>}
   */
  static async getPageContent(
    { url_list, signal, settleDelayMs, loadTimeoutMs, includeMetadata = false },
    conversation
  ) {
    // Sanitize the inputs from the language model:
    if (!Array.isArray(url_list)) {
      return [
        {
          url: null,
          ok: false,
          content: "Error: the url_list argument must be an array of strings.",
        },
      ];
    }
    // This is a decision table for allowing and blocking fetches on the configuration of the
    // SecurityProperties and the URLs. Tab URLs don't do any new page loads. Mention urls
    // have been added by the user so they should be allowed. SERP urls came from a
    // trusted search provider's SERP and are eligible for an anonymous fetch.
    // AITab URLs are an exception, reading the contents of an open
    // about:smartpage tab extracts content locally and the content for the
    // AITab is also stored locally, so there is no risk of data exfiltration.
    // All other URLs are restricted when both private and untrusted data has been seen.
    //
    // │ Flags               │ tab urls │ mention urls │ serp urls          │ any urls │
    // ├─────────────────────┼──────────┼──────────────┼────────────────────┼──────────┤
    // │ Private only        │ ALLOW    │ ALLOW        │ ALLOW              │ ALLOW    │
    // │ Untrusted only      │ ALLOW    │ ALLOW        │ ALLOW              │ ALLOW    │
    // │ Private + Untrusted │ ALLOW    │ ALLOW        │ ALLOW (anonymous)  │ BLOCK    │

    // Collect these one time before the loop below since it must iterate through
    // all of the conversations and collect a new Set of mentions.
    const mentionedUrls = conversation.getAllMentionURLs();

    const results = await Promise.all(
      url_list.map(async (url, index) => {
        if (!isAllowedURLProtocol(url) && !isSmartPageURL(URL.parse(url))) {
          return { url, ok: false, content: "This URL is not allowed: " + url };
        }
        const startTime = ChromeUtils.now();
        try {
          const { ok, content, accessDenied, metadata } =
            await GetPageContent.#getPageContentsForSingleURL(
              url,
              mentionedUrls,
              conversation,
              signal,
              settleDelayMs,
              loadTimeoutMs,
              includeMetadata
            );
          ChromeUtils.addProfilerMarker(
            "SmartWindow",
            { startTime },
            `Tool:get_page_content(${url})`
          );
          return {
            url,
            ok,
            content,
            ...(accessDenied && { accessDenied }),
            ...(metadata && { metadata }),
          };
        } catch (error) {
          if (signal?.aborted) {
            return {
              url,
              ok: false,
              content: `Content from ${url_list[index]}:\n\n(Page read canceled after a timeout — answer using the results you have.)`,
            };
          }
          if (error?.name === "TimeoutError") {
            lazy.console.log("[Tool] getPageContent timed out", error);
            return {
              url,
              ok: false,
              timedOut: true,
              content: `The page at ${url_list[index]} did not finish loading in time, so its content is unavailable. Do not retry it.`,
            };
          }
          if (error?.name === "BlockedError") {
            lazy.console.log("[Tool] getPageContent was blocked", error);
            return {
              url,
              ok: false,
              content: `The page at ${url_list[index]} appears to block automated access (e.g. a bot-detection challenge), so its content is unavailable. Do not retry it.`,
            };
          }
          console.error(error);
          return {
            url,
            ok: false,
            content: `Could not retrieve the content for the page: ${url_list[index]}`,
          };
        }
      })
    );
    lazy.console.log("[Tool] getPageContent", results);

    return results;
  }

  /**
   * Whether getPageContent would surface content for `url` in this
   * conversation (same allow/deny logic). Lets callers gate other
   * page-derived data (e.g. AITab's per-tab og:image) on the same decision.
   *
   * @param {string} url
   * @param {ChatConversation} conversation
   * @returns {boolean}
   */
  static isContentAllowed(url, conversation) {
    if (!isAllowedURLProtocol(url)) {
      // Only http/https pages may be exposed to the LLM at all; internal
      // schemes (about:, chrome:, file:, ...) stay out regardless of
      // conversation state.
      return false;
    }
    if (
      GetPageContent.getTabWithURL(url) ||
      conversation.getAllMentionURLs().has(url)
    ) {
      // The user deliberately brought this page into the conversation —
      // it is open as a tab or was mentioned by them — so reading it
      // reflects direct user intent rather than a model-chosen fetch.
      return true;
    }
    if (
      conversation.securityProperties.untrustedInput &&
      conversation.securityProperties.privateData &&
      !conversation.serpUrlsForAnonymousFetch.has(url)
    ) {
      // Anything else requires a headless network fetch of a URL the user
      // never opened or mentioned. When the conversation holds both untrusted
      // input (a prompt injection could have chosen this URL) and private
      // data (something worth stealing), such a fetch is a potential
      // exfiltration channel, so it is denied. SERP URLs are exempt because
      // they get an anonymous fetch path that carries no user identity.
      return false;
    }
    // A headless fetch is acceptable here: without the untrusted + private
    // combination above, there is either no injected URL choice or no private
    // data for it to leak.
    return true;
  }

  /**
   * Search through all AI Windows to find the tab with the matching URL.
   *
   * @param {string} url
   * @returns {Tab | null}
   */
  static getTabWithURL(url) {
    for (const win of lazy.BrowserWindowTracker.orderedWindows) {
      if (!lazy.AIWindow.isAIWindowActive(win) || win.closed || !win.gBrowser) {
        continue;
      }

      for (const tab of win.gBrowser.tabs) {
        if (tab?.linkedBrowser?.currentURI?.spec === url) {
          return tab;
        }
      }
    }

    return null;
  }

  /**
   * @param {string} url
   * @param {Set<string>} mentionedUrls
   * @param {ChatConversation} conversation
   * @param {AbortSignal} [signal] - Cancels the extraction (and tears down any
   *   headless browser) when it aborts.
   * @param {number} [settleDelayMs] - Extra wait for headless loads.
   * @param {number} [loadTimeoutMs] - How long a headless load may take.
   * @param {boolean} [includeMetadata]
   *
   * @returns {Promise<{ok: boolean, content: string, accessDenied?: true,
   *   metadata?: StructuredMetadata}>}
   *   ok is false when content is a failure description rather than page text.
   */
  static async #getPageContentsForSingleURL(
    url,
    mentionedUrls,
    conversation,
    signal,
    settleDelayMs,
    loadTimeoutMs,
    includeMetadata
  ) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    // First try to get the contents from an existing tab. This is always allowed from
    // a security perspective as it doesn't involve a network request, so there is
    // no risk for data exfiltration.
    const tab = GetPageContent.getTabWithURL(url);
    if (tab) {
      // Extract the tab contents.
      const currentWindowContext =
        tab.linkedBrowser.browsingContext?.currentWindowContext;

      if (!currentWindowContext) {
        return {
          ok: false,
          content: `Cannot access content from the following webpage:\n - Title: ${sanitizeUntrustedContent(tab.label)}\n - URL: ${url}.`,
        };
      }

      // Extract page content using PageExtractor
      const pageExtractor =
        await currentWindowContext.getActor("PageExtractor");

      return GetPageContent.#runExtraction(
        pageExtractor,
        conversation,
        `${sanitizeUntrustedContent(tab.label)} (${url})`,
        url,
        signal,
        includeMetadata
      );
    }

    // Fetch the page headlessly since it's not loaded as a tab. This requires elevated
    // security permissions since an external network request is required, and is a
    // risk for the exfiltration of private data. If the URL is mentioned by the user
    // then the security properties check is bypassed here. URLs in the serp URL
    // ledger get a anonymous fetch path that does not carry user identity.

    let label = url; // For headless fetches, use the URL as the label since we don't have a tab title.
    if (
      !mentionedUrls.has(url) &&
      conversation.securityProperties.untrustedInput &&
      conversation.securityProperties.privateData
    ) {
      if (conversation.serpUrlsForAnonymousFetch.has(url)) {
        return PageExtractorParent.getHeadlessExtractor({
          urlString: url,
          callback: (pageExtractor, traceId) =>
            GetPageContent.#runExtraction(
              pageExtractor,
              conversation,
              label,
              url,
              signal,
              includeMetadata,
              traceId
            ),
          anonymousFetch: true,
          settleDelayMs,
          loadTimeoutMs,
          signal,
        });
      }
      return {
        ok: false,
        accessDenied: true,
        content:
          `Access is not allowed for ${url} because of untrusted and private content ` +
          "in the conversation.",
      };
    }

    return PageExtractorParent.getHeadlessExtractor({
      urlString: url,
      callback: (pageExtractor, traceId) =>
        GetPageContent.#runExtraction(
          pageExtractor,
          conversation,
          label,
          url,
          signal,
          includeMetadata,
          traceId
        ),
      settleDelayMs,
      loadTimeoutMs,
      signal,
    });
  }

  /**
   * Main extraction function.
   * label is of form `{tab.title} ({tab.url})`.
   *
   * @param {PageExtractorParent} pageExtractor
   * @param {ChatConversation} conversation
   * @param {string} label
   * @param {string} sourceUrl
   * @param {AbortSignal} [signal] - Rejects the extraction early if it aborts,
   *   which lets the headless browser hosting the read be torn down promptly.
   * @param {boolean} [includeMetadata]
   * @param {TraceId} [traceId] - Correlates this extraction with the enclosing
   *   headless-extractor profiler marker.
   * @returns {Promise<{ok: boolean, content: string,
   *   metadata?: StructuredMetadata}>}
   *  A promise resolving to a formatted string containing the page content
   *  with mode and label information, or (with ok false) a failure message
   *  if no content is available.
   */
  static async #runExtraction(
    pageExtractor,
    conversation,
    label,
    sourceUrl,
    signal,
    includeMetadata,
    traceId
  ) {
    const pendingMetadata = includeMetadata
      ? GetPageContent.#readPageMetadata(pageExtractor, signal, traceId)
      : null;
    const extraction = await raceAbort(
      pageExtractor.getText(
        {
          sufficientLength: GetPageContent.MAX_CHARACTERS,
          sufficientTranscriptLength: GetPageContent.MAX_TRANSCRIPT_CHARACTERS,
          cleanWhitespace: true,
          removeBoilerplate: true,
          sourceUrl,
        },
        traceId
      ),
      signal
    );

    if (!extraction) {
      return {
        ok: false,
        content: `get_page_content returned no content for ${label}.`,
      };
    }

    const { text, links } = extraction;
    conversation.addSeenUrls(links);

    // If an extraction succeeds set the security properties.
    // The page content is private since it uses a web page load that has credentials.
    // The information is untrusted since it's arbitrary web content.
    conversation.securityProperties.setPrivateData();
    conversation.securityProperties.setUntrustedInput();

    if (!text?.trim()) {
      return {
        ok: false,
        content: `get_page_content returned no content for ${label}.`,
      };
    }

    const metadata = await pendingMetadata;
    signal?.throwIfAborted();
    return {
      ok: true,
      content: `Content from ${label}:\n\n${text}`,
      ...(metadata && { metadata }),
    };
  }

  /**
   * Never rejects, so a failed read leaves the page text to stand alone. The
   * caller checks for an abort.
   *
   * @param {PageExtractorParent} pageExtractor
   * @param {AbortSignal} [signal]
   * @param {TraceId} [traceId]
   * @returns {Promise<StructuredMetadata | null>} Null when the read failed.
   */
  static async #readPageMetadata(pageExtractor, signal, traceId) {
    try {
      return await raceAbort(
        pageExtractor.getStructuredMetadata(traceId),
        signal
      );
    } catch (error) {
      if (!signal?.aborted) {
        lazy.console.warn("Could not read the page metadata", error);
      }
      return null;
    }
  }
}
