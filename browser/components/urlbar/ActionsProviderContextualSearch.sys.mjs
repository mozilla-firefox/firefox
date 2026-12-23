/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

import { ActionsProvider } from "moz-src:///browser/components/urlbar/ActionsProvider.sys.mjs";

/**
 * @import {ActionsResult} from "moz-src:///browser/components/urlbar/ActionsProvider.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  OpenSearchEngine:
    "moz-src:///toolkit/components/search/OpenSearchEngine.sys.mjs",
  OpenSearchManager:
    "moz-src:///browser/components/search/OpenSearchManager.sys.mjs",
  loadAndParseOpenSearchEngine:
    "moz-src:///toolkit/components/search/OpenSearchLoader.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  Sanitizer: "resource:///modules/Sanitizer.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  SearchUIUtils: "moz-src:///browser/components/search/SearchUIUtils.sys.mjs",
  UrlbarPrefs: "moz-src:///browser/components/urlbar/UrlbarPrefs.sys.mjs",
  UrlbarSearchUtils:
    "moz-src:///browser/components/urlbar/UrlbarSearchUtils.sys.mjs",
  UrlbarShared: "chrome://browser/content/urlbar/UrlbarShared.mjs",
});

const ENABLED_PREF = "contextualSearch.enabled";

const INSTALLED_ENGINE = "installed-engine";
const OPEN_SEARCH_ENGINE = "opensearch-engine";
const CONTEXTUAL_SEARCH_ENGINE = "contextual-search-engine";

const DEFAULT_ICON = "chrome://browser/skin/search-engine-placeholder@2x.png";

/**
 * @import {SearchEngine} from "moz-src:///toolkit/components/search/SearchEngine.sys.mjs"
 * @import {BrowserSearchTelemetry} from "moz-src:///browser/components/search/BrowserSearchTelemetry.sys.mjs"
 */

/**
 * A provider that returns an option for using the search engine provided
 * by the active view if it utilizes OpenSearch.
 */
class ProviderContextualSearch extends ActionsProvider {
  // Cache the results of engines looked up by host, these can be
  // expensive lookups and we don't want to redo the query every time
  // the user types when the result will not change.
  #hostEngines = new Map();
  // Cache the result of the query that checks whether an engines domain
  // has been visited recently. We only want to show engines the user
  // is using.
  #visitedEngineDomains = new Map();

  // Store the engine returned to the user in case they select it.
  #resultEngine = null;

  #placesObserver = null;

  constructor() {
    super();

    this.#placesObserver = new PlacesWeakCallbackWrapper(
      this.handlePlacesEvents.bind(this)
    );

    PlacesObservers.addListener(["history-cleared"], this.#placesObserver);
  }

  get name() {
    return "ActionsProviderContextualSearch";
  }

  /**
   * @param {UrlbarQueryContext} queryContext
   * @param {UrlbarParentController} _controller
   * @returns {boolean}
   */
  isActive(queryContext, _controller) {
    return (
      queryContext.trimmedSearchString &&
      lazy.UrlbarPrefs.getScotchBonnetPref(ENABLED_PREF) &&
      !queryContext.restrictInSearchMode() &&
      lazy.UrlbarPrefs.get("suggest.engines")
    );
  }

  /**
   * @param {UrlbarQueryContext} queryContext
   * @param {UrlbarParentController} controller
   * @returns {Promise<ActionsResult[]>}
   */
  async queryActions(queryContext, controller) {
    this.#resultEngine = await this.matchEngine(queryContext, controller);
    if (this.#resultEngine) {
      return [await this.#createActionResult(this.#resultEngine)];
    }
    return null;
  }

  onSearchSessionEnd(_queryContext, _controller, _details) {
    // We cache the results for a host while the user is typing, clear
    // when the search session ends as the results for the host may
    // change by the next search session.
    this.#hostEngines.clear();
  }

  async #createActionResult({ type, engine, key = "contextual-search" }) {
    let icon = engine?.icon || (await engine?.getIconURL?.()) || DEFAULT_ICON;
    return /** @type {ActionsResult} */ ({
      providerName: this.name,
      key,
      l10nId: "urlbar-result-search-with",
      l10nArgs: { engine: engine.name || engine.title },
      icon,
      ...(type == INSTALLED_ENGINE && {
        engine: engine.name,
        dataset: {
          providesSearchMode: true,
          ...(key != "matched-contextual-search" && { immediateSearch: true }),
        },
      }),
    });
  }

  /**
   * Searches for engines that we want to present to the user based on their
   * current host and the search query they have entered.
   *
   * @param {UrlbarQueryContext} queryContext
   * @param {UrlbarParentController} controller
   */
  async matchEngine(queryContext, controller) {
    // First find currently installed engines that match the current query
    // if the user has DuckDuckGo installed and types "duck", offer that.
    let engine = await this.#matchTabToSearchEngine(queryContext);
    if (engine) {
      return engine;
    }

    // Don't match the default engine for non-query-matches.
    let defaultEngine = queryContext.isPrivate
      ? lazy.SearchService.defaultPrivateEngine
      : lazy.SearchService.defaultEngine;

    let browser = controller.browserWindow.gBrowser.selectedBrowser;

    let host;
    try {
      host = lazy.UrlbarShared.stripPrefixAndTrim(browser.currentURI.host, {
        stripWww: true,
      })[0];
    } catch (e) {
      // about: pages will throw when access currentURI.host, ignore.
    }

    // Find engines based on the current host.
    if (host && !this.#hostEngines.has(host)) {
      // Find currently installed engines that match the current host. If
      // the user is on wikipedia.com, offer that.
      let hostEngine = await this.#matchInstalledEngine(host);

      if (!hostEngine) {
        // Find engines in the search configuration but not installed that match
        // the current host. If the user is on ecosia.com and starts searching
        // offer ecosia's search.
        let contextualEngineConfig =
          await lazy.SearchService.findContextualSearchEngineByHost(host);
        if (contextualEngineConfig) {
          hostEngine = {
            type: CONTEXTUAL_SEARCH_ENGINE,
            engine: contextualEngineConfig,
          };
        }
      }
      // Cache the result against this host so we do not need to rerun
      // the same query every keystroke.
      this.#hostEngines.set(host, hostEngine);
      if (hostEngine && hostEngine.engine.name != defaultEngine.name) {
        return hostEngine;
      }
    } else if (host) {
      let cachedEngine = this.#hostEngines.get(host);
      if (cachedEngine && cachedEngine.engine.name != defaultEngine.name) {
        return cachedEngine;
      }
    }

    // Lastly match any openSearch
    let openSearchEngines = lazy.OpenSearchManager.getEngines(browser);
    // We don't need to check if the engine has the same name as the
    // default engine because OpenSearchManager already handles that.
    if (openSearchEngines.length) {
      return { type: OPEN_SEARCH_ENGINE, engine: openSearchEngines[0] };
    }

    return null;
  }

  /**
   * Called from `onLocationChange` in browser.js. It is used to update
   * the cache for `visitedEngineDomains` so we can avoid expensive places
   * queries.
   *
   * @param {BrowserWindow} window
   *  The browser window where the location change happened.
   * @param {nsIURI} uri
   *  The URI being navigated to.
   * @param {nsIWebProgress} _webProgress
   *   The progress object, which can have event listeners added to it.
   * @param {number} _flags
   *   Load flags. See nsIWebProgressListener.idl for possible values.
   */
  async onLocationChange(window, uri, _webProgress, _flags) {
    if (
      !uri.scheme.startsWith("http") ||
      lazy.PrivateBrowsingUtils.isWindowPrivate(window)
    ) {
      return;
    }
    try {
      if (this.#visitedEngineDomains.has(uri.host)) {
        this.#visitedEngineDomains.set(uri.host, true);
      }
    } catch (e) {}
  }

  async #matchInstalledEngine(query) {
    let engines = await lazy.UrlbarSearchUtils.enginesForDomainPrefix(query, {
      matchAllDomainLevels: true,
    });
    if (engines.length) {
      return { type: INSTALLED_ENGINE, engine: engines[0] };
    }
    return null;
  }

  /*
   * Matches a users search query to the name of an installed engine.
   */
  async #matchTabToSearchEngine(queryContext) {
    let searchStr = queryContext.trimmedSearchString.toLocaleLowerCase();
    let defaultEngine = lazy.SearchService.defaultEngine;
    let matchedEngine = null;

    for (let engine of await lazy.SearchService.getVisibleEngines()) {
      let engineName = engine.name.toLocaleLowerCase();
      let engineAliases = engine.aliases.map(a => a.toLocaleLowerCase());

      const matches = (search, name) =>
        search.length < 3 ? name.startsWith(search) : name.includes(search);

      if (
        (matches(searchStr, engineName) ||
          engineAliases.some(alias => matches(searchStr, alias))) &&
        ((await this.#shouldskipRecentVisitCheck(searchStr)) ||
          (await this.#engineDomainHasRecentVisits(engine.searchUrlDomain)))
      ) {
        if (engine.name == defaultEngine.name) {
          return {
            type: INSTALLED_ENGINE,
            engine,
            key: "matched-contextual-search",
          };
        }

        if (!matchedEngine) {
          matchedEngine = engine;
        }
      }
    }

    if (!matchedEngine) {
      return null;
    }

    return {
      type: INSTALLED_ENGINE,
      engine: matchedEngine,
      key: "matched-contextual-search",
    };
  }

  /*
   * Check that an engines domain has been visited within the last 30 days
   * before providing as a match to the users query.
   */
  async #engineDomainHasRecentVisits(host) {
    if (this.#visitedEngineDomains.has(host)) {
      return this.#visitedEngineDomains.get(host);
    }

    let db = await lazy.PlacesUtils.promiseLargeCacheDBConnection();
    let rows = await lazy.PlacesUtils.runInLargeCacheDBCriticalSection(() =>
      db.executeCached(
        `
        SELECT 1 FROM moz_places
          WHERE rev_host BETWEEN get_unreversed_host(:host || '.') || '.' AND get_unreversed_host(:host || '.') || '/'
          AND (foreign_count > 0
            OR last_visit_date > strftime('%s','now','localtime','start of day','-30 days','utc') * 1000000)
        LIMIT 1;`,
        { host }
      )
    );

    let visited = !!rows.length;
    this.#visitedEngineDomains.set(host, visited);
    return visited;
  }

  async #shouldskipRecentVisitCheck(query) {
    // If the user has entered enough characters they are very likely looking for
    // the engine, this avoids confusion for users searching for engines they have
    // not visited.
    if (query.length > 3) {
      return true;
    }
    // If we do not store history we cannot check whether an engine has been
    // visited, in that case we show the engines when matching.
    return (
      !Services.prefs.getBoolPref("places.history.enabled", true) ||
      lazy.PrivateBrowsingUtils.permanentPrivateBrowsing ||
      lazy.Sanitizer.willClearOnShutdown("browsingHistoryAndDownloads")
    );
  }

  /**
   * @param {UrlbarQueryContext} queryContext
   * @param {UrlbarParentController} controller
   * @param {ActionsResult} action
   * @param {object} details
   */
  onPick(queryContext, controller, action, details) {
    this.pickAction(queryContext, controller, details.searchSource).catch(
      console.error
    );
  }

  /**
   * Picks an action
   *
   * @param {UrlbarQueryContext} queryContext
   * @param {UrlbarParentController} controller
   * @param {keyof typeof BrowserSearchTelemetry.KNOWN_SEARCH_SOURCES} searchSource
   */
  async pickAction(queryContext, controller, searchSource) {
    let { type, engine } = this.#resultEngine;

    if (type == OPEN_SEARCH_ENGINE) {
      let browser = controller.browserWindow.gBrowser.selectedBrowser;
      let { privateBrowsingId, userContextId } =
        browser.contentPrincipal.originAttributes;
      let originAttributes = { privateBrowsingId, userContextId };
      try {
        originAttributes.firstPartyDomain = Services.eTLD.getSchemelessSite(
          browser.currentURI
        );
      } catch {}
      let openSearchEngineData = await lazy.loadAndParseOpenSearchEngine(
        Services.io.newURI(engine.uri),
        null,
        originAttributes
      );
      engine = new lazy.OpenSearchEngine({
        engineData: openSearchEngineData,
        originAttributes,
      });
    }

    this.#performSearch(
      engine,
      queryContext.searchString,
      controller,
      this.#resultEngine.key == "matched-contextual-search",
      searchSource
    );

    if (
      !queryContext.isPrivate &&
      type != INSTALLED_ENGINE &&
      Services.policies.isAllowed("installSearchEngine") &&
      (await lazy.SearchService.shouldShowInstallPrompt(engine))
    ) {
      this.#showInstallPrompt(controller, engine);
    }
  }

  handlePlacesEvents(_events) {
    this.#visitedEngineDomains.clear();
  }

  /**
   * Loads a search in the current tab.
   *
   * @param {SearchEngine} engine
   * @param {string} search
   * @param {UrlbarParentController} controller
   * @param {boolean} enterSearchMode
   * @param {keyof typeof BrowserSearchTelemetry.KNOWN_SEARCH_SOURCES} searchSource
   */
  async #performSearch(
    engine,
    search,
    controller,
    enterSearchMode,
    searchSource
  ) {
    if (enterSearchMode) {
      // Pass only the fields `search()` reads, as a plain object, so it stays
      // structured-cloneable when this runs parent-side on the actor message
      // path (the engine itself can't cross the boundary).
      controller.input.search(search, {
        // TODO, Bug 2043607: Pass an id rather than the details & remove the
        // comment above.
        // @ts-expect-error
        searchEngine: { name: engine.name, aliases: engine.aliases },
      });
    }

    lazy.SearchUIUtils.loadSearch({
      window: controller.browserWindow,
      searchText: search,
      engine,
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      sapSource: searchSource,
    });
  }

  #showInstallPrompt(controller, engineData) {
    let buttons = [
      {
        "l10n-id": "install-search-engine-add",
        callback() {
          lazy.SearchService.addSearchEngine(engineData);
        },
      },
      {
        "l10n-id": "install-search-engine-no",
        callback() {},
      },
    ];

    controller.browserWindow.gNotificationBox.appendNotification(
      "install-search-engine",
      {
        label: {
          "l10n-id": "install-search-engine",
          "l10n-args": { engineName: engineData.name },
        },
        image: "chrome://global/skin/icons/question-64.png",
        priority: controller.browserWindow.gNotificationBox.PRIORITY_INFO_LOW,
      },
      buttons
    );
  }

  QueryInterface = ChromeUtils.generateQI([Ci.nsISupportsWeakReference]);
}

export var ActionsProviderContextualSearch = new ProviderContextualSearch();
