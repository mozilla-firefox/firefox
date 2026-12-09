/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * This module exports a provider that provides a heuristic result. The result
 * either vists a URL or does a search with the current engine. This result is
 * always the ultimate fallback for any query, so this provider is always active.
 */

import {
  UrlbarProvider,
  UrlbarUtils,
} from "moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  UrlbarResult: "chrome://browser/content/urlbar/UrlbarResult.mjs",
  UrlbarSearchUtils:
    "moz-src:///browser/components/urlbar/UrlbarSearchUtils.sys.mjs",
  UrlbarShared: "chrome://browser/content/urlbar/UrlbarShared.mjs",
  UrlUtils: "resource://gre/modules/UrlUtils.sys.mjs",
});

/**
 * Class used to create the provider.
 */
export class UrlbarProviderHeuristicFallback extends UrlbarProvider {
  constructor() {
    super();
  }

  /**
   * @returns {Values<typeof lazy.UrlbarShared.PROVIDER_TYPE>}
   */
  get type() {
    return lazy.UrlbarShared.PROVIDER_TYPE.HEURISTIC;
  }

  /**
   * Whether this provider should be invoked for the given context.
   * If this method returns false, the providers manager won't start a query
   * with this provider, to save on resources.
   *
   * @param {UrlbarQueryContext} queryContext
   */
  async isActive(queryContext) {
    return !!queryContext.searchString.length;
  }

  /**
   * Gets the provider's priority.
   *
   * @returns {number} The provider's priority for the given query.
   */
  getPriority() {
    return 0;
  }

  /**
   * Starts querying.
   *
   * @param {UrlbarQueryContext} queryContext
   * @param {(provider: UrlbarProvider, result: UrlbarResult) => void} addCallback
   *   Callback invoked by the provider to add a new result.
   */
  async startQuery(queryContext, addCallback) {
    let instance = this.queryInstance;

    if (queryContext.navigationEnabled) {
      let result =
        UrlbarProviderHeuristicFallback.matchUnknownUrl(queryContext);
      if (result) {
        addCallback(this, result);
        // Since we can't tell if this is a real URL and whether the user wants
        // to visit or search for it, we provide an alternative searchengine
        // match if the string looks like an alphanumeric origin or an e-mail,
        // or always when in search mode.
        let str = queryContext.searchString;
        let inSearchMode = !!queryContext.searchMode;
        if (
          inSearchMode ||
          (!URL.canParse(str) &&
            queryContext.keywordEnabled &&
            (lazy.UrlUtils.looksLikeOrigin(str, {
              noIp: true,
              noPort: true,
            }) ||
              lazy.UrlbarShared.REGEXP_COMMON_EMAIL.test(str)))
        ) {
          let searchResult = await this._engineSearchResult({
            queryContext,
            suggestedIndex: inSearchMode ? 1 : undefined,
          });
          if (instance != this.queryInstance) {
            return;
          }
          addCallback(this, searchResult);
        }
        return;
      }
    }

    let result = await this._searchModeKeywordResult(queryContext);
    if (instance != this.queryInstance) {
      return;
    }
    if (result) {
      addCallback(this, result);
      return;
    }

    if (
      queryContext.keywordEnabled ||
      queryContext.restrictSource == lazy.UrlbarShared.RESULT_SOURCE.SEARCH ||
      queryContext.searchMode
    ) {
      result = await this._engineSearchResult({
        queryContext,
        heuristic: true,
      });
      if (instance != this.queryInstance) {
        return;
      }
      if (result) {
        addCallback(this, result);
      }
    }
  }

  /**
   * Returns a heuristic result to visit the search string if it looks like a
   * URL.
   *
   * @param {UrlbarQueryContext} queryContext
   * @returns {?UrlbarResult}
   */
  static matchUnknownUrl(queryContext) {
    // We should never convert actual URLs into URL results when search mode is
    // active, unless navigation is enabled in a local search mode. In an engine
    // search mode the URL is searched for, and UrlbarProviderSearchModeUrl
    // offers to visit it.
    if (
      (queryContext.searchMode &&
        (!queryContext.navigationInSearchModeEnabled ||
          queryContext.searchMode.engineName)) ||
      (!queryContext.searchMode &&
        queryContext.restrictSource == lazy.UrlbarShared.RESULT_SOURCE.SEARCH)
    ) {
      return null;
    }
    return UrlbarUtils.typedUrlResult(queryContext);
  }

  async _searchModeKeywordResult(queryContext) {
    if (!queryContext.tokens.length || queryContext.sapName != "urlbar") {
      return null;
    }

    let firstToken = queryContext.tokens[0].value;
    if (!lazy.UrlbarShared.SEARCH_MODE_RESTRICT.has(firstToken)) {
      return null;
    }

    // At this point, the search string starts with a token that can be
    // converted into search mode.
    // Now we need to determine what to do based on the remainder of the search
    // string.  If the remainder starts with a space, then we should enter
    // search mode, so we should continue below and create the result.
    // Otherwise, we should not enter search mode, and in that case, the search
    // string will look like one of the following:
    //
    // * The search string ends with the restriction token (e.g., the user
    //   has typed only the token by itself, with no trailing spaces).
    // * More tokens exist, but there's no space between the restriction
    //   token and the following token.  This is possible because the tokenizer
    //   does not require spaces between a restriction token and the remainder
    //   of the search string.  In this case, we should not enter search mode.
    //
    // If we return null here and thereby do not enter search mode, then we'll
    // continue on to _engineSearchResult, and the heuristic will be a
    // default engine search result.
    let query = UrlbarUtils.substringAfter(
      queryContext.searchString,
      firstToken
    );
    if (!lazy.UrlUtils.REGEXP_SPACES_START.test(query)) {
      return null;
    }

    if (queryContext.restrictSource == lazy.UrlbarShared.RESULT_SOURCE.SEARCH) {
      return await this._engineSearchResult({
        queryContext,
        keyword: firstToken,
        heuristic: true,
      });
    }

    query = query.trimStart();
    return new lazy.UrlbarResult({
      type: lazy.UrlbarShared.RESULT_TYPE.SEARCH,
      source: lazy.UrlbarShared.RESULT_SOURCE.OTHER_LOCAL,
      heuristic: true,
      payload: {
        query,
        title: query,
        keyword: firstToken,
      },
    });
  }

  async _engineSearchResult({
    queryContext,
    keyword = null,
    heuristic = false,
    suggestedIndex = undefined,
  }) {
    let engine;
    if (queryContext.searchMode?.engineName) {
      engine = lazy.UrlbarSearchUtils.getEngineByName(
        queryContext.searchMode.engineName
      );
    } else {
      engine = lazy.UrlbarSearchUtils.getDefaultEngine(queryContext.isPrivate);
    }

    if (!engine) {
      return null;
    }

    // Strip a leading search restriction char, because we prepend it to text
    // when the search shortcut is used and it's not user typed. Don't strip
    // other restriction chars, so that it's possible to search for things
    // including one of those (e.g. "c#").
    let query = queryContext.searchString;
    if (
      queryContext.tokens[0] &&
      queryContext.tokens[0].value === lazy.UrlbarShared.RESTRICT_TOKENS.SEARCH
    ) {
      query = UrlbarUtils.substringAfter(
        query,
        queryContext.tokens[0].value
      ).trim();
    }

    return new lazy.UrlbarResult({
      type: lazy.UrlbarShared.RESULT_TYPE.SEARCH,
      source: lazy.UrlbarShared.RESULT_SOURCE.SEARCH,
      heuristic,
      suggestedIndex,
      payload: {
        engine: engine.name,
        icon: lazy.UrlbarShared.ICON.SEARCH_GLASS,
        query,
        title: query,
        keyword,
      },
    });
  }
}
