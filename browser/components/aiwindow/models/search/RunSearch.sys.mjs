/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { ChatConversation } from "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
 * @import { PageExtractorParent } from "resource://gre/actors/PageExtractorParent.sys.mjs"
 */

import {
  ChatStore,
  MESSAGE_ROLE,
} from "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

export const RUN_SEARCH = "run_search";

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
