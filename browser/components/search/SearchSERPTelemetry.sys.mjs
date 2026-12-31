/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  BrowserSearchTelemetry:
    "moz-src:///browser/components/search/BrowserSearchTelemetry.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  Region: "resource://gre/modules/Region.sys.mjs",
  RemoteSettings: "resource://services-settings/remote-settings.sys.mjs",
  SearchUtils: "moz-src:///toolkit/components/search/SearchUtils.sys.mjs",
  SERPCategorization:
    "moz-src:///browser/components/search/SERPCategorization.sys.mjs",
  SERPCategorizationRecorder:
    "moz-src:///browser/components/search/SERPCategorization.sys.mjs",
  SERPCategorizationEventScheduler:
    "moz-src:///browser/components/search/SERPCategorization.sys.mjs",
  logConsole: () => {
    return console.createInstance({
      logModule: "SearchTelemetry",
      maxLogLevel: lazy.SearchUtils.loggingEnabled ? "Debug" : "Warn",
    });
  },
});

/**
 * @typedef {typeof lazy.BrowserSearchTelemetry.KNOWN_SEARCH_SOURCES} KNOWN_SEARCH_SOURCES
 */

// Exported for tests.
export const ADLINK_CHECK_TIMEOUT_MS = 1000;
// Unlike the standard adlink check, the timeout for single page apps is not
// based on a content event within the page, like DOMContentLoaded or load.
// Thus, we aim for a longer timeout to account for when the server might be
// slow to update the content on the page.
export const SPA_ADLINK_CHECK_TIMEOUT_MS = 2500;
export const TELEMETRY_SETTINGS_KEY = "search-telemetry-v2";

export const SEARCH_TELEMETRY_SHARED = {
  PROVIDER_INFO: "SearchTelemetry:ProviderInfo",
  LOAD_TIMEOUT: "SearchTelemetry:LoadTimeout",
  SPA_LOAD_TIMEOUT: "SearchTelemetry:SPALoadTimeout",
};

const impressionIdsWithoutEngagementsSet = new Set();

export const SearchSERPTelemetryUtils = {
  ACTIONS: {
    CLICKED: "clicked",
    // specific to cookie banner
    CLICKED_ACCEPT: "clicked_accept",
    CLICKED_REJECT: "clicked_reject",
    CLICKED_MORE_OPTIONS: "clicked_more_options",
    EXPANDED: "expanded",
    SUBMITTED: "submitted",
  },
  COMPONENTS: {
    AD_AI_SUMMARY: "ad_ai_summary",
    AD_AI_SUMMARY_CAROUSEL: "ad_ai_summary_carousel",
    AD_BRAND_ZONE: "ad_brand_zone",
    AD_CAROUSEL: "ad_carousel",
    AD_IMAGE_ROW: "ad_image_row",
    AD_LINK: "ad_link",
    AD_SIDEBAR: "ad_sidebar",
    AD_SITELINK: "ad_sitelink",
    AD_UNCATEGORIZED: "ad_uncategorized",
    AI_SUMMARY: "ai_summary",
    COOKIE_BANNER: "cookie_banner",
    INCONTENT_SEARCHBOX: "incontent_searchbox",
    NON_ADS_LINK: "non_ads_link",
    REFINED_SEARCH_BUTTONS: "refined_search_buttons",
    SHOPPING_TAB: "shopping_tab",
  },
  ABANDONMENTS: {
    NAVIGATION: "navigation",
    TAB_CLOSE: "tab_close",
    WINDOW_CLOSE: "window_close",
  },
  INCONTENT_SOURCES: {
    OPENED_IN_NEW_TAB: "opened_in_new_tab",
    REFINE_ON_SERP: "follow_on_from_refine_on_SERP",
    SEARCHBOX: "follow_on_from_refine_on_incontent_search",
  },
};

/**
 * The possible outcomes of the phase that checks a SERP for the presence of
 * ads before it is categorized.
 */
const PRESCAN = {
  FOUND: "found",
  NONE_FOUND: "none_found",
  NOT_RUN: "not_run",
};

/**
 * The possible outcomes of the phase that categorizes the components of a
 * SERP.
 */
const SCAN = {
  COMPLETE: "complete",
  ERROR: "error",
  NOT_RUN: "not_run",
};

const AD_COMPONENTS = [
  SearchSERPTelemetryUtils.COMPONENTS.AD_AI_SUMMARY,
  SearchSERPTelemetryUtils.COMPONENTS.AD_AI_SUMMARY_CAROUSEL,
  SearchSERPTelemetryUtils.COMPONENTS.AD_BRAND_ZONE,
  SearchSERPTelemetryUtils.COMPONENTS.AD_CAROUSEL,
  SearchSERPTelemetryUtils.COMPONENTS.AD_IMAGE_ROW,
  SearchSERPTelemetryUtils.COMPONENTS.AD_LINK,
  SearchSERPTelemetryUtils.COMPONENTS.AD_SIDEBAR,
  SearchSERPTelemetryUtils.COMPONENTS.AD_SITELINK,
  SearchSERPTelemetryUtils.COMPONENTS.AD_UNCATEGORIZED,
];

/**
 * @typedef {object} FollowOnCookies
 *
 * @property {string} codeParamName
 *   The parameter name within the cookie.
 * @property {string} extraCodeParamName
 *   The query parameter name in the URL that indicates this might be a
 *   follow-on search.
 * @property {string[]} extraCodePrefixes
 *   Possible values for the query parameter in the URL that indicates this
 *   might be a follow-on search.
 * @property {string} host
 *   The hostname on which the cookie is stored.
 * @property {string} name
 *   The name of the cookie to check.
 */

/**
 * @typedef {object} SignedInCookies
 *
 * @property {string} host
 *   The host associated with a given cookie.
 * @property {string} name
 *   The name associated with a given cookie.
 */

/**
 * @typedef {object} ShoppingTab
 *
 * @property {boolean} inspectRegexpInSERP
 *   Whether the regexp should be used against hrefs the selector matches
 *   against.
 * @property {RegExp} regexp
 *   The regular expression to match against a possible shopping tab. Must be
 *   provided if using this feature.
 * @property {string} selector
 *   The elements on the page to inspect for the shopping tab. Should be anchor
 *   elements.
 */

/**
 * @typedef {object} PageTypeConfig
 *
 * @property {string} name
 *   The name of the page type.
 * @property {string[]} values
 *   The possible page types (ex: 'web', 'shopping' or 'images').
 * @property {string} target
 *   The target to be recorded in telemetry.
 * @property {boolean} enabled
 *   Whether we should track this page type.
 * @property {boolean} [isDefault=false]
 *   Whether this page type represents a default SERP. We fall back to this
 *   property in case, upon a page load, there is a delay in adding the page
 *   type param to the URL.
 */

/**
 * @typedef {object} PageTypeParam
 *
 * @property {boolean} enableSPAHandling
 *   If true, process the SERP using the logic for single page apps.
 * @property {string[]} keys
 *   A list of possible keys that may indicate the page type.
 * @property {PageTypeConfig[]} pageTypes
 *   An array of potential page type configurations to match against.
 */

/**
 * @typedef {object} ProviderInfo
 *
 * @property {{parent: boolean, child: boolean}} alwaysMatchSERP
 *   If set, any URL matching searchPageRegexp is treated as a SERP without
 *   requiring a query param in the specified process(es). Used for providers
 *   where the search query is in the POST body rather than the URL.
 * @property {string} codeParamName
 *   The name of the query parameter for the partner code.
 * @property {object[]} components
 *   An array of components that could be on the SERP.
 * @property {{key: string, value: string}} defaultPageQueryParam
 *   Default page query parameter. This was deprecated in Fx 142 and should no
 *   longer be used.
 * @property {string[]} expectedOrganicCodes
 *   An array of partner codes to match against the parameters in the url.
 *   Matching these codes will report the SERP as organic:none which means the
 *   user has done a search through the search engine's website rather than
 *   through a SAP.
 * @property {RegExp[]} extraAdServersRegexps
 *   An array of regular expressions that match URLs of potential ad servers.
 * @property {FollowOnCookies[]} followOnCookies
 *   An array of cookie details that are used to identify follow-on searches.
 * @property {string[]} followOnParamNames
 *   An array of query parameter names that are used when a follow-on search
 *   occurs.
 * @property {string[]} ignoredQueryParamNames
 *   An array of query parameter names to ignore when matching a clicked URL
 *   against the URLs of components found on the SERP.
 * @property {ImpressionAttribute[]} impressionAttributes
 *  An array of conditions to check and report to the impression.
 * @property {boolean} isSPA
 *   Whether the provider is a single page app. This was deprecated in Fx 142
 *   and should no longer be used.
 * @property {string[]} organicCodes
 *   An array of partner codes to match against the parameters in the url.
 *   Matching these codes will report the SERP as organic:<partner code>, which
 *   means the search was performed organically rather than through a SAP.
 * @property {PageTypeParam} pageTypeParam
 *   The configuration for possible page type parameters.
 * @property {string[]} queryParamNames
 *   An array of query parameters that may be used for the user's search string.
 * @property {boolean} [requireDocumentLoadForAdClick=false]
 *   If true, only document loads (top-level or subframe) to an ad server are
 *   counted as ad clicks. Use this when the provider sends non-document
 *   requests, such as tracking pixels on hover, to the same endpoint used for
 *   ad click navigations.
 * @property {boolean} [requireTopLevelImpressionOrigin=false]
 *   If true, a same-document navigation is only allowed to start tracking a
 *   browser if the document that browser actually loaded over the network was
 *   itself a SERP for this provider. Since same-document navigations don't
 *   change the loaded document, this remains true across intermediate
 *   same-document navigations to untracked page types (e.g. an
 *   "All" -> "Maps" -> "All" trip stays trackable), but never allows a
 *   same-document URL change to originate tracking on a browser that never
 *   loaded a SERP to begin with. Use this when a same-document URL change can
 *   be an artifact of a redirect (e.g. an ad click or an organic outbound
 *   link) rather than a genuine in-app navigation to a new SERP.
 * @property {SignedInCookies[]} signedInCookies
 *   An array of cookie details that are used to determine whether a client is
 *   signed in to a provider's account.
 * @property {string} searchMode
 *  The mode which the search page is in. If it is in the normal search mode,
 *  then no value is reported. Possible values are: `image_search`.
 * @property {RegExp} searchPageRegexp
 *   A regular expression which matches the search page of the provider.
 * @property {{inspectRegexpInParent: boolean, inspectRegexpInSERP: boolean, regexp: RegExp}[]} subframes
 *   An array of objects describing sponsored subframes to look for.
 * @property {ShoppingTab} shoppingTab
 *   Shopping page parameter. Deprecated but still in use for older versions.
 * @property {string[]} taggedCodes
 *   An array of partner codes to match against the parameters in the url.
 *   Matching one of these codes will report the SERP as tagged.
 * @property {string} telemetryId
 *   The telemetry identifier for the provider.
 */

/**
 * @typedef {object} ImpressionAttributeUrlPattern
 *
 * @property {RegExp} regexp
 *   The regular expression to match against the URL.
 */

/**
 * @typedef {object} ImpressionAttributeElementPattern
 *
 * @property {string} selector
 *   The CSS selector to find the element.
 * @property {string} attribute
 *   The attribute of the element to check.
 * @property {RegExp} regexp
 *   The regular expression to match against the attribute's value.
 */

/**
 * @typedef {object} ImpressionAttributeComponent
 *
 * @property {string} type
 *   The type of component to report to telemetry.
 * @property {boolean} countImpressions
 *   Whether to count the number of impressions for this component.
 * @property {boolean} trackEngagement
 *   Whether to track engagements for this component.
 */

/**
 * @typedef {object} ImpressionAttribute
 *
 * @property {string} key
 *   The key used to store the result in telemetry. e.g. `is_shopping_`
 * @property {ImpressionAttributeUrlPattern} [url]
 *   The metadata to use to check against the URL in the parent process.
 * @property {ImpressionAttributeElementPattern} [element]
 *   The metadata to use to check against an element in the content process.
 * @property {string} [value]
 *   The value to use directly without any checking.
 */

/**
 * @typedef {object} ChannelClickMetadata
 *
 * @property {boolean} _adClickRecorded
 *   Whether an ad click has already been recorded for the channel.
 * @property {boolean} _recordedClick
 *   Whether any click has been recorded for the channel. This is distinct from
 *   _adClickRecorded as not all clicks are ad related.
 */

/**
 * @typedef {ChannelWrapper & ChannelClickMetadata} TrackedChannel
 */

const SERP_TELEMETRY_ACTOR = "SearchSERPTelemetry";

/**
 * Manages dynamic registration of the SearchSERPTelemetry window actor
 * based on computed match patterns from provider info.
 */
class SERPTelemetryActorHelper {
  /**
   * The match patterns the actor is currently registered with, or null if
   * the actor is not registered.
   *
   * @type {?string[]}
   */
  #matchPatterns = null;

  /**
   * The number of times the actor has been successfully registered. Only
   * intended for tests.
   */
  registrationCount = 0;

  /**
   * Registers the SearchSERPTelemetry window actor with match patterns derived
   * from the given provider infos, or re-registers it if the resulting patterns
   * have changed since the last registration. If the patterns are identical to
   * the currently registered ones, this is a no-op. If none of the provider
   * infos have `searchPageMatches`, falls back to matching all https URLs
   * (`https://*\/*`).
   *
   * Patterns may deliberately over-match, such as `https://*\/search*` for
   * providers served from many hosts, as the child checks `searchPageRegexp`
   * before doing any work.
   *
   * @param { { searchPageMatches: ?string[] }[]} providerInfos
   *   Raw provider info array from Remote Settings.
   */
  maybeRegisterOrReplaceActor(providerInfos) {
    let matchPatterns = [
      ...new Set(providerInfos.flatMap(p => p.searchPageMatches ?? [])),
    ];
    let patterns = matchPatterns.length ? matchPatterns : ["https://*/*"];

    if (
      this.#matchPatterns &&
      patterns.length == this.#matchPatterns.length &&
      patterns.every((p, i) => p === this.#matchPatterns[i])
    ) {
      return;
    }

    try {
      ChromeUtils.unregisterWindowActor(SERP_TELEMETRY_ACTOR);
    } catch (ex) {
      // Actor may not be registered yet.
    }

    this.#matchPatterns = null;
    try {
      ChromeUtils.registerWindowActor(SERP_TELEMETRY_ACTOR, {
        parent: {
          esModuleURI: "resource:///actors/SearchSERPTelemetryParent.sys.mjs",
        },
        child: {
          esModuleURI: "resource:///actors/SearchSERPTelemetryChild.sys.mjs",
          events: {
            DOMContentLoaded: {},
            pageshow: { mozSystemGroup: true },
            pagehide: { createActor: false },
            load: { mozSystemGroup: true, capture: true },
          },
        },
        matches: patterns,
        safeForUntrustedWebProcess: true,
      });
    } catch (ex) {
      lazy.logConsole.error(
        "Failed to register SearchSERPTelemetry actor.",
        ex
      );
      return;
    }
    this.#matchPatterns = patterns;
    this.registrationCount++;
  }

  uninit() {
    if (!this.#matchPatterns) {
      return;
    }
    try {
      ChromeUtils.unregisterWindowActor(SERP_TELEMETRY_ACTOR);
    } catch (ex) {
      lazy.logConsole.error(
        "Failed to unregister SearchSERPTelemetry actor.",
        ex
      );
    }
    this.#matchPatterns = null;
  }
}

/**
 * TelemetryHandler is the main class handling Search Engine Result Page (SERP)
 * telemetry. It primarily deals with tracking of what pages are loaded into tabs.
 *
 * It handles the *in-content:sap* keys of the SEARCH_COUNTS histogram.
 */
class TelemetryHandler {
  // Whether or not this class is initialised.
  _initialized = false;

  // An instance of ContentHandler.
  _contentHandler;

  // The original provider information, mainly used for tests.
  _originalProviderInfo = null;

  // The current search provider info.
  _searchProviderInfo = null;

  // An instance of remote settings that is used to access the provider info.
  _telemetrySettings;

  // Callback used when syncing telemetry settings.
  #telemetrySettingsSync;

  // The promise of the initialization in progress or completed.
  #initPromise = null;

  // Helper to manage dynamic registration of the window actor.
  #actorHelper = new SERPTelemetryActorHelper();

  // Incremented by uninit() so an in-progress #init() can tell that teardown
  // has happened since it started, and bail out.
  #initGeneration = 0;

  // _browserInfoByURL is a map of tracked search urls to objects containing:
  // * {object} info
  //   the search provider information associated with the url.
  // * {WeakMap} browserTelemetryStateMap
  //   a weak map of browsers that have the url loaded, their ad report state,
  //   and their impression id.
  // * {integer} count
  //   a manual count of browsers logged.
  // We keep a weak map of browsers, in case we miss something on our counts
  // and cause a memory leak - worst case our map is slightly bigger than it
  // needs to be.
  // The manual count is because WeakMap doesn't give us size/length
  // information, but we want to know when we can clean up our associated
  // entry.
  _browserInfoByURL = new Map();

  // Browser objects mapped to the info in _browserInfoByURL.
  #browserToItemMap = new WeakMap();

  /**
   * @type {WeakMap<MozBrowser, keyof KNOWN_SEARCH_SOURCES>}
   *   A map of the latest search source for a particular browser.
   */
  _browserSourceMap = new WeakMap();

  /**
   * A WeakMap whose key is a browser with value of a source type found in
   * INCONTENT_SOURCES. Kept separate to avoid overlapping with legacy
   * search sources. These sources are specific to the content of a search
   * provider page rather than something from within the browser itself.
   */
  #browserContentSourceMap = new WeakMap();

  /**
   * Sets the source of a SERP visit from something that occured in content
   * rather than from the browser.
   *
   * @param {MozBrowser} browser
   *   The browser object associated with the page that should be a SERP.
   * @param {string} source
   *   The source that started the load. One of
   *   SearchSERPTelemetryUtils.COMPONENTS.INCONTENT_SEARCHBOX,
   *   SearchSERPTelemetryUtils.INCONTENT_SOURCES.OPENED_IN_NEW_TAB or
   *   SearchSERPTelemetryUtils.INCONTENT_SOURCES.REFINE_ON_SERP.
   */
  setBrowserContentSource(browser, source) {
    this.#browserContentSourceMap.set(browser, source);
  }

  // _browserNewtabSessionMap is a map of the newtab session id for particular
  // browsers.
  _browserNewtabSessionMap = new WeakMap();

  constructor() {
    this._contentHandler = new ContentHandler({
      findItemForBrowser: this.findItemForBrowser.bind(this),
      hasTrackedBrowsers: () => this._browserInfoByURL.size > 0,
    });
  }

  /**
   * Initializes the TelemetryHandler and its ContentHandler. It will add
   * appropriate listeners to the window so that window opening and closing
   * can be tracked.
   *
   * @returns {Promise<void>}
   *   Resolves once initialization has completed.
   */
  init() {
    this.#initPromise ??= this.#init();
    return this.#initPromise;
  }

  async #init() {
    let generation = this.#initGeneration;

    this._telemetrySettings = lazy.RemoteSettings(TELEMETRY_SETTINGS_KEY);
    let rawProviderInfo = [];
    try {
      rawProviderInfo = await this._telemetrySettings.get();
    } catch (ex) {
      lazy.logConsole.error("Could not get settings:", ex);
    }

    if (generation != this.#initGeneration) {
      return;
    }

    this.#telemetrySettingsSync = event => this.#onSettingsSync(event);
    this._telemetrySettings.on("sync", this.#telemetrySettingsSync);

    // Send the provider info to the child handler.
    this._contentHandler.init(rawProviderInfo);
    this._originalProviderInfo = rawProviderInfo;

    // Now convert the regexps into RegExp objects
    this._setSearchProviderInfo(rawProviderInfo);

    this.#actorHelper.maybeRegisterOrReplaceActor(rawProviderInfo);

    for (let win of Services.wm.getEnumerator("navigator:browser")) {
      this._registerWindow(win);
    }
    Services.wm.addListener(this);

    this._initialized = true;
  }

  async #onSettingsSync(event) {
    let current = event.data?.current;
    if (current) {
      lazy.logConsole.debug(
        "Update provider info due to Remote Settings sync."
      );
      this._originalProviderInfo = current;
      this._setSearchProviderInfo(current);
      this.#actorHelper.maybeRegisterOrReplaceActor(current);
      Services.ppmm.sharedData.set(
        SEARCH_TELEMETRY_SHARED.PROVIDER_INFO,
        current
      );
      Services.ppmm.sharedData.flush();
    } else {
      lazy.logConsole.debug(
        "Ignoring Remote Settings sync data due to missing records."
      );
    }
    Services.obs.notifyObservers(null, "search-telemetry-v2-synced");
  }

  /**
   * Uninitializes the TelemetryHandler and its ContentHandler.
   */
  uninit() {
    this.#initGeneration++;
    this.#initPromise = null;

    if (!this._initialized) {
      return;
    }

    this._contentHandler.uninit();
    this.#actorHelper.uninit();

    for (let win of Services.wm.getEnumerator("navigator:browser")) {
      this._unregisterWindow(win);
    }
    Services.wm.removeListener(this);

    try {
      this._telemetrySettings.off("sync", this.#telemetrySettingsSync);
    } catch (ex) {
      lazy.logConsole.error(
        "Failed to shutdown SearchSERPTelemetry Remote Settings.",
        ex
      );
    }
    this._telemetrySettings = null;
    this.#telemetrySettingsSync = null;

    this._initialized = false;
  }

  /**
   * Records the search source for particular browsers, in case it needs
   * to be associated with a SERP.
   *
   * @param {MozBrowser} browser
   *   The browser where the search originated.
   * @param {keyof KNOWN_SEARCH_SOURCES} source
   *    Where the search originated from.
   */
  recordBrowserSource(browser, source) {
    this._browserSourceMap.set(browser, source);
  }

  /**
   * Records the newtab source for particular browsers, in case it needs
   * to be associated with a SERP.
   *
   * @param {MozBrowser} browser
   *   The browser where the search originated.
   * @param {string} newtabSessionId
   *    The sessionId of the newtab session the search originated from.
   */
  recordBrowserNewtabSession(browser, newtabSessionId) {
    this._browserNewtabSessionMap.set(browser, newtabSessionId);
  }

  /**
   * Helper function for recording the reason for a Glean abandonment event.
   *
   * @param {string} impressionId
   *    The impression id for the abandonment event about to be recorded.
   * @param {string} reason
   *    The reason the SERP is deemed abandoned.
   *    One of SearchSERPTelemetryUtils.ABANDONMENTS.
   */
  recordAbandonmentTelemetry(impressionId, reason) {
    impressionIdsWithoutEngagementsSet.delete(impressionId);

    lazy.logConsole.debug(
      `Recording an abandonment event for impression id ${impressionId} with reason: ${reason}`
    );

    Glean.serp.abandonment.record({
      impression_id: impressionId,
      reason,
    });
  }

  /**
   * Handles the TabClose event received from the listeners.
   *
   * @param {object} event
   *   The event object provided by the listener.
   */
  handleEvent(event) {
    if (event.type != "TabClose") {
      console.error("Received unexpected event type", event.type);
      return;
    }

    this._browserNewtabSessionMap.delete(event.target.linkedBrowser);
    this.stopTrackingBrowser(
      event.target.linkedBrowser,
      SearchSERPTelemetryUtils.ABANDONMENTS.TAB_CLOSE
    );
  }

  /**
   * Test-only function, used to override the provider information, so that
   * unit tests can set it to easy to test values.
   *
   * @param {Array} providerInfo
   *   See {@link https://searchfox.org/mozilla-central/search?q=search-telemetry-v2-schema.json}
   *   for type information.
   */
  overrideSearchTelemetryForTests(providerInfo) {
    let info = providerInfo ? providerInfo : this._originalProviderInfo;
    this._contentHandler.overrideSearchTelemetryForTests(info);
    this._setSearchProviderInfo(info);
    this.#actorHelper.maybeRegisterOrReplaceActor(info);
  }

  /**
   * Test-only getter for the number of times the window actor has been
   * registered.
   *
   * @returns {number}
   */
  get actorRegistrationCountForTests() {
    return this.#actorHelper.registrationCount;
  }

  /**
   * Used to set the local version of the search provider information.
   * This automatically maps the regexps to RegExp objects so that
   * we don't have to create a new instance each time.
   *
   * @param {Array} providerInfo
   *   A raw array of provider information to set.
   */
  _setSearchProviderInfo(providerInfo) {
    this._searchProviderInfo = providerInfo.map(provider => {
      let newProvider = {
        ...provider,
        searchPageRegexp: new RegExp(provider.searchPageRegexp),
      };
      if (provider.extraAdServersRegexps) {
        newProvider.extraAdServersRegexps = provider.extraAdServersRegexps.map(
          r => new RegExp(r)
        );
      }

      newProvider.ignoreLinkRegexps = provider.ignoreLinkRegexps?.length
        ? provider.ignoreLinkRegexps.map(r => new RegExp(r))
        : [];

      newProvider.nonAdsLinkRegexps = provider.nonAdsLinkRegexps?.length
        ? provider.nonAdsLinkRegexps.map(r => new RegExp(r))
        : [];
      if (provider.shoppingTab?.regexp) {
        newProvider.shoppingTab = {
          selector: provider.shoppingTab.selector,
          regexp: new RegExp(provider.shoppingTab.regexp),
        };
      }

      newProvider.nonAdsLinkQueryParamNames =
        provider.nonAdsLinkQueryParamNames ?? [];

      newProvider.ignoredQueryParamNames =
        provider.ignoredQueryParamNames ?? [];

      newProvider.subframes =
        provider.subframes
          ?.filter(obj => obj.inspectRegexpInParent)
          .map(obj => {
            let regexp = new RegExp(obj.regexp);
            return { ...obj, regexp };
          }) ?? [];

      if (provider.impressionAttributes?.length) {
        newProvider.impressionAttributes = provider.impressionAttributes.map(
          attribute => {
            if (attribute.url?.regexp) {
              let newAttribute = structuredClone(attribute);
              newAttribute.url.regexp = new RegExp(attribute.url.regexp);
              return newAttribute;
            }
            return attribute;
          }
        );
      }

      return newProvider;
    });
    this._contentHandler._searchProviderInfo = this._searchProviderInfo;
  }

  reportPageAction(info, browser) {
    this._contentHandler._reportPageAction(info, browser);
  }

  reportPageWithAds(info, browser) {
    this._contentHandler._reportPageWithAds(info, browser);
  }

  reportPageWithAdImpressions(info, browser) {
    this._contentHandler._reportPageWithAdImpressions(info, browser);
  }

  async reportPageDomains(info, browser) {
    await this._contentHandler._reportPageDomains(info, browser);
  }

  reportPageImpression(info, browser) {
    this._contentHandler._reportPageImpression(info, browser);
  }

  reportDOMContentLoadedCategorization(info, browser) {
    this._contentHandler._reportDOMContentLoadedCategorization(info, browser);
  }

  /**
   * This may start tracking a tab based on the URL. If the URL matches a search
   * partner, and it has a code, then we'll start tracking it. This will aid
   * determining if it is a page we should be tracking for adverts.
   *
   * @param {object} browser
   *   The browser associated with the page.
   * @param {nsIURI} uri
   *   The uri that was loaded in the browser.
   * @param {nsIWebProgress} [webProgress]
   *   The web progress associated with the page load.
   */
  updateTrackingStatus(browser, uri, webProgress = null) {
    if (
      !lazy.BrowserSearchTelemetry.shouldRecordSearchCount(
        browser.getTabBrowser()
      )
    ) {
      return;
    }
    let url = uri.spec;
    let postParams = this._extractPostParams(webProgress, uri);
    if (postParams) {
      let augmentedUrl = URL.fromURI(uri);
      for (let [key, value] of postParams.entries()) {
        if (!augmentedUrl.searchParams.has(key)) {
          augmentedUrl.searchParams.set(key, value);
        }
      }
      url = augmentedUrl.href;
    }
    let info = this._checkURLForSerpMatch(url);
    if (!info) {
      this._browserNewtabSessionMap.delete(browser);
      this.stopTrackingBrowser(browser);
      return;
    }

    let loadType = webProgress?.loadType ?? 0;
    let source = "unknown";
    if (loadType & Ci.nsIDocShell.LOAD_CMD_RELOAD) {
      source = "reload";
    } else if (loadType & Ci.nsIDocShell.LOAD_CMD_HISTORY) {
      source = "tabhistory";
    } else if (this._browserSourceMap.has(browser)) {
      source = this._browserSourceMap.get(browser);
      this._browserSourceMap.delete(browser);
    }

    let newtabSessionId;
    if (this._browserNewtabSessionMap.has(browser)) {
      newtabSessionId = this._browserNewtabSessionMap.get(browser);
      // We leave the newtabSessionId in the map for this browser
      // until we stop loading SERP pages or the tab is closed.
    }

    // Generate metadata for the SERP impression.
    let { impressionId, impressionInfo } = this._generateImpressionInfo(
      browser,
      url,
      info,
      source
    );

    this._reportSerpPage(info, source, url);

    // For single page apps, we store the page by its original URI so the
    // network observers can recover the browser in a context when they only
    // have access to the originURL.
    let urlKey =
      info.isSPA && browser.originalURI?.spec ? browser.originalURI.spec : url;
    let item = this._browserInfoByURL.get(urlKey);

    if (item) {
      item.browserTelemetryStateMap.set(browser, {
        adsReported: false,
        adImpressionsReported: false,
        prescan: PRESCAN.NOT_RUN,
        impressionId,
        urlToComponentMap: null,
        impressionInfo,
        impressionRecorded: false,
        dclCategorizationRecorded: false,
        searchBoxSubmitted: false,
        categorizationInfo: null,
        adsClicked: 0,
        adsHidden: 0,
        adsLoaded: 0,
        adsVisible: 0,
        searchQuery: info.searchQuery,
        currentPageType: info.pageType,
      });
      item.count++;
      item.source = source;
      item.newtabSessionId = newtabSessionId;
    } else {
      item = {
        browserTelemetryStateMap: new WeakMap().set(browser, {
          adsReported: false,
          adImpressionsReported: false,
          prescan: PRESCAN.NOT_RUN,
          impressionId,
          urlToComponentMap: null,
          impressionInfo,
          impressionRecorded: false,
          dclCategorizationRecorded: false,
          searchBoxSubmitted: false,
          categorizationInfo: null,
          adsClicked: 0,
          adsHidden: 0,
          adsLoaded: 0,
          adsVisible: 0,
          searchQuery: info.searchQuery,
          currentPageType: info.pageType,
        }),
        info,
        count: 1,
        source,
        newtabSessionId,
        majorVersion: parseInt(Services.appinfo.version),
        channel: lazy.SearchUtils.MODIFIED_APP_CHANNEL,
        region: lazy.Region.home,
        isSPA: info.isSPA,
      };
      // For single page apps, we store the page by its original URI so that
      // network observers can recover the browser in a context when they only
      // have the originURL to work with.
      this._browserInfoByURL.set(urlKey, item);
    }
    this.#browserToItemMap.set(browser, item);
  }

  /**
   * Determines whether or not a browser should be untracked or tracked for
   * SERPs who have single page app behaviour.
   *
   * The over-arching logic:
   * 1. Only inspect the browser if the url matches a SERP that is a SPA.
   * 2. Recording an engagement if we're tracking the browser and we're going
   *    to another page.
   * 3. Untrack the browser if we're tracking it and switching pages.
   * 4. Track the browser if we're now on a default search page.
   *
   * @param {MozBrowser} browser
   *   The browser element related to the request.
   * @param {string} url
   *   The url of the request.
   * @param {nsIWebProgress} webProgress
   *   The web progress associated with the request.
   */
  async updateTrackingSinglePageApp(browser, url, webProgress) {
    let providerInfo = this._getProviderInfoForURL(url);
    if (!providerInfo?.pageTypeParam?.enableSPAHandling) {
      return;
    }

    let item = this.findItemForBrowser(browser);
    let telemetryState = item?.browserTelemetryStateMap.get(browser);

    let previousSearchTerm = telemetryState?.searchQuery ?? "";
    let searchTerm = this.urlSearchTerms(url, providerInfo);
    let searchTermChanged = previousSearchTerm !== searchTerm;

    // Get the current and previous page types.
    let pageType = this._getPageTypeFromUrl(url, providerInfo);
    let previousPageType = telemetryState?.currentPageType ?? "";
    // If both previous and current page types are empty, they are untracked
    // and we should do nothing.
    if (previousPageType === "" && pageType === "") {
      return;
    }
    let pageTypeChanged = previousPageType != pageType;

    let browserIsTracked = !!telemetryState;
    let isTabHistory = webProgress.loadType & Ci.nsIDocShell.LOAD_CMD_HISTORY;

    // Step 1: Maybe record engagement.
    if (
      browserIsTracked &&
      !isTabHistory &&
      (pageTypeChanged || searchTermChanged)
    ) {
      let shouldRecordEngagement = false;
      if (pageTypeChanged) {
        shouldRecordEngagement = true;
      } else if (searchTermChanged) {
        // User did a new search or navigated away from the SERP. Check if it
        // was a submission event.
        let actor = browser.browsingContext.currentWindowGlobal.getActor(
          "SearchSERPTelemetry"
        );
        // If we've changed to another SERP, it could have been caused by a
        // submission event inside the content process. The event is sent to
        // the parent and stored as `telemetryState.searchBoxSubmitted`, but if
        // we check now, it may be too early. Instead we check with the content
        // process directly to see if it recorded a submission event.
        let didSubmit = await actor.sendQuery("SearchSERPTelemetry:DidSubmit");
        if (!telemetryState.searchBoxSubmitted && !didSubmit) {
          shouldRecordEngagement = true;
        }
      }

      if (shouldRecordEngagement) {
        impressionIdsWithoutEngagementsSet.delete(telemetryState.impressionId);
        let target =
          providerInfo.pageTypeParam.pageTypes.find(p => p.name == pageType)
            ?.target ?? SearchSERPTelemetryUtils.COMPONENTS.NON_ADS_LINK;

        Glean.serp.engagement.record({
          impression_id: telemetryState.impressionId,
          action: SearchSERPTelemetryUtils.ACTIONS.CLICKED,
          target,
        });
        lazy.logConsole.debug("Counting click:", {
          impressionId: telemetryState.impressionId,
          type: SearchSERPTelemetryUtils.COMPONENTS.NON_ADS_LINK,
          URL: url,
        });
      }
    }

    // Step 2: Maybe untrack the browser.
    let shouldUntrack = false;
    let abandonmentReason = "";

    if (browserIsTracked) {
      // If we have to untrack it, it might be due to the user using the
      // back/forward button.
      if (isTabHistory) {
        shouldUntrack = true;
        abandonmentReason = SearchSERPTelemetryUtils.ABANDONMENTS.NAVIGATION;
      } else if (searchTermChanged || pageTypeChanged) {
        shouldUntrack = true;
      }
    }

    if (shouldUntrack) {
      let actor = browser.browsingContext.currentWindowGlobal.getActor(
        "SearchSERPTelemetry"
      );
      actor.sendAsyncMessage("SearchSERPTelemetry:StopTrackingDocument");
      this.stopTrackingBrowser(browser, abandonmentReason);
      browserIsTracked = false;
    }

    // Step 3: Maybe track the browser.
    if (
      this._isTrackablePageType(pageType, providerInfo) &&
      !browserIsTracked &&
      (!providerInfo.requireTopLevelImpressionOrigin ||
        !!this._checkURLForSerpMatch(browser.originalURI?.spec))
    ) {
      this.updateTrackingStatus(browser, Services.io.newURI(url), webProgress);
      let actor = browser.browsingContext.currentWindowGlobal.getActor(
        "SearchSERPTelemetry"
      );
      actor.sendAsyncMessage("SearchSERPTelemetry:WaitForSPAPageLoad");
    }
  }

  /**
   * Determines the page type (ex: 'web', 'shopping' or 'images') by extracting
   * a param from the url.
   *
   * @param {string} url
   *   The url for the request.
   * @param {object} providerInfo
   *  The providerInfo associated with the url.
   * @returns {string}
   *   The page type or if none is found, an empty string.
   */
  _getPageTypeFromUrl(url, providerInfo) {
    let pageTypeParam = providerInfo?.pageTypeParam;
    if (!pageTypeParam) {
      return "";
    }

    let parsedUrl = new URL(url);
    let paramValue;
    for (let key of pageTypeParam.keys) {
      paramValue = parsedUrl.searchParams.get(key);
      if (paramValue) {
        for (let pageType of pageTypeParam.pageTypes) {
          if (pageType.values.includes(paramValue)) {
            return pageType.name;
          }
        }
      }
    }

    let defaultConfig = pageTypeParam.pageTypes.find(
      pageType => pageType.isDefault
    );
    if (defaultConfig) {
      return defaultConfig.name;
    }

    return "";
  }

  /**
   * Determines whether we need to track a given page type.
   *
   * @param {string} pageType
   *   The page type associated with a url (ex: 'web', 'shopping' or 'images').
   * @param {object} providerInfo
   *   The providerInfo associated with the url.
   * @returns {boolean}
   *   Whether we should track the given page type.
   */
  _isTrackablePageType(pageType, providerInfo) {
    if (!providerInfo?.pageTypeParam || !pageType) {
      return false;
    }

    let config = providerInfo.pageTypeParam.pageTypes.find(
      pageTypeConfig => pageTypeConfig.name == pageType
    );
    return config?.enabled ?? false;
  }

  /**
   * Stops tracking of a tab, for example the tab has loaded a different URL.
   * Also records a Glean abandonment event if appropriate.
   *
   * @param {object} browser The browser associated with the tab to stop being
   *   tracked.
   * @param {string} [abandonmentReason]
   *   An optional parameter that specifies why the browser is deemed abandoned.
   *   The reason will be recorded as part of Glean abandonment telemetry.
   *   One of SearchSERPTelemetryUtils.ABANDONMENTS.
   */
  stopTrackingBrowser(browser, abandonmentReason) {
    for (let [url, item] of this._browserInfoByURL) {
      if (item.browserTelemetryStateMap.has(browser)) {
        let telemetryState = item.browserTelemetryStateMap.get(browser);
        let impressionId = telemetryState.impressionId;

        if (
          telemetryState.impressionInfo &&
          !telemetryState.impressionRecorded
        ) {
          this._contentHandler._recordFallbackPageImpression(telemetryState);
        }

        if (impressionIdsWithoutEngagementsSet.has(impressionId)) {
          this.recordAbandonmentTelemetry(impressionId, abandonmentReason);
        }

        if (
          lazy.SERPCategorization.enabled &&
          telemetryState.categorizationInfo
        ) {
          lazy.SERPCategorizationEventScheduler.sendCallback(browser);
        }

        item.browserTelemetryStateMap.delete(browser);
        item.count--;
      }

      if (!item.count) {
        this._browserInfoByURL.delete(url);
      }
    }
    this.#browserToItemMap.delete(browser);
  }

  /**
   * Calculate how close two urls are in equality.
   *
   * The scoring system:
   * - If the URLs look exactly the same, including the ordering of query
   *   parameters, the score is Infinity.
   * - If the origin is the same, the score is increased by 1. Otherwise the
   *   score is 0.
   * - If the path is the same, the score is increased by 1.
   * - For each query parameter, if the key exists the score is increased by 1.
   *   Likewise if the query parameter values match. Query parameters listed
   *   in matchOptions.ignoredQueryParamNames are skipped.
   * - If the hash is the same, the score is increased by 1. This includes if
   *   the hash is missing in both URLs.
   *
   * @param {URL} url1
   *   Url to compare.
   * @param {URL} url2
   *   Other url to compare. Ordering shouldn't matter.
   * @param {object} [matchOptions]
   *   Options for checking equality.
   * @param {boolean} [matchOptions.path]
   *   Whether the path must match. Default to false.
   * @param {boolean} [matchOptions.paramValues]
   *   Whether the values of the query parameters must match if the query
   *   parameter key exists in the other. Defaults to false.
   * @param {string[]} [matchOptions.ignoredQueryParamNames]
   *   Names of query parameters to skip when comparing.
   * @returns {number}
   *   A score of how closely the two URLs match. Returns 0 if there is no
   *   match or the equality check failed for an enabled match option.
   */
  compareUrls(url1, url2, matchOptions = {}) {
    // In case of an exact match, well, that's an obvious winner.
    if (url1.href == url2.href) {
      return Infinity;
    }

    // Each step we get closer to the two URLs being the same, we increase the
    // score. The consumer of this method will use these scores to see which
    // of the URLs is the best match.
    let score = 0;
    if (url1.origin == url2.origin) {
      ++score;
      if (url1.pathname == url2.pathname) {
        ++score;
        for (let [key1, value1] of url1.searchParams) {
          if (matchOptions.ignoredQueryParamNames?.includes(key1)) {
            continue;
          }
          // Let's not fuss about the ordering of search params, since the
          // score effect will solve that.
          if (url2.searchParams.has(key1)) {
            ++score;
            if (url2.searchParams.get(key1) == value1) {
              ++score;
            } else if (matchOptions.paramValues) {
              return 0;
            }
          }
        }
        if (url1.hash == url2.hash) {
          ++score;
        }
      } else if (matchOptions.path) {
        return 0;
      }
    }
    return score;
  }

  /**
   * Extracts the search terms from the URL based on the provider info.
   *
   * @param {string} url
   *  The URL to inspect.
   * @param {object} providerInfo
   *  The providerInfo associated with the URL.
   * @returns {string}
   *   The search term or if none is found, a blank string.
   */
  urlSearchTerms(url, providerInfo) {
    if (providerInfo?.queryParamNames?.length) {
      let { searchParams } = new URL(url);
      for (let queryParamName of providerInfo.queryParamNames) {
        let value = searchParams.get(queryParamName);
        if (value) {
          return value;
        }
      }
    }
    return "";
  }

  /**
   * Finds any SERP data associated with the given browser.
   *
   * @param {object} browser
   * @returns {object}
   */
  findItemForBrowser(browser) {
    return this.#browserToItemMap.get(browser);
  }

  // nsIWindowMediatorListener

  /**
   * This is called when a new window is opened, and handles registration of
   * that window if it is a browser window.
   *
   * @param {nsIAppWindow} appWin The xul window that was opened.
   */
  onOpenWindow(appWin) {
    // Bug 1954851 - domWindow returns a proxy interface that references the
    // outer window and doesn't currently expose the real API surface in
    // Typescript.
    let win = /** @type {ChromeWindow} */ (appWin.docShell.domWindow);
    win.addEventListener(
      "load",
      () => {
        if (
          win.document.documentElement.getAttribute("windowtype") !=
          "navigator:browser"
        ) {
          return;
        }

        this._registerWindow(win);
      },
      { once: true }
    );
  }

  /**
   * Listener that is called when a window is closed, and handles deregistration of
   * that window if it is a browser window.
   *
   * @param {nsIAppWindow} appWin The xul window that was closed.
   */
  onCloseWindow(appWin) {
    // Bug 1954851 - domWindow returns a proxy interface that references the
    // outer window and doesn't currently expose the real API surface in
    // Typescript.
    let win = /** @type {ChromeWindow} */ (appWin.docShell.domWindow);

    if (
      win.document.documentElement.getAttribute("windowtype") !=
      "navigator:browser"
    ) {
      return;
    }

    this._unregisterWindow(win);
  }

  /**
   * Adds event listeners for the window and registers it with the content handler.
   *
   * @param {object} win The window to register.
   */
  _registerWindow(win) {
    win.gBrowser.tabContainer.addEventListener("TabClose", this);
  }

  /**
   * Removes event listeners for the window and unregisters it with the content
   * handler.
   *
   * @param {object} win The window to unregister.
   */
  _unregisterWindow(win) {
    for (let tab of win.gBrowser.tabs) {
      this.stopTrackingBrowser(
        tab.linkedBrowser,
        SearchSERPTelemetryUtils.ABANDONMENTS.WINDOW_CLOSE
      );
    }

    win.gBrowser.tabContainer.removeEventListener("TabClose", this);
  }

  /**
   * Searches for provider information for a given url.
   *
   * @param {string} url
   *   The url to match for a provider.
   * @returns {?ProviderInfo}
   *   Returns a provider or undefined if no provider was found for the url.
   */
  _getProviderInfoForURL(url) {
    // Provider info is populated asynchronously from Remote Settings during
    // init, so it may not be available yet for early page loads.
    return this._searchProviderInfo?.find(info =>
      info.searchPageRegexp.test(url)
    );
  }

  /**
   * Attempts to read POST body parameters for the current page from session
   * history.
   *
   * @param {?nsIWebProgress} webProgress
   *   The web progress associated with the page load.
   * @param {nsIURI} uri
   *   The uri of the page.
   * @returns {?URLSearchParams}
   *   Parsed POST body parameters, or null if unavailable.
   */
  _extractPostParams(webProgress, uri) {
    if (!webProgress || !this._getProviderInfoForURL(uri.spec)) {
      return null;
    }

    try {
      // @ts-expect-error
      let history = webProgress.browsingContext.sessionHistory;
      if (!history) {
        return null;
      }
      let body = history.getEntryAtIndex(history.index)?.postData?.data?.data;
      return body ? new URLSearchParams(body) : null;
    } catch (ex) {
      lazy.logConsole.debug("Failed to read POST data:", ex);
      return null;
    }
  }

  /**
   * Checks to see if a url is a search partner location, and determines the
   * provider and codes used.
   *
   * @param {string} url The url to match.
   * @returns {null|object} Returns null if there is no match found. Otherwise,
   *   returns an object of strings for provider, code, type, search query used,
   *   whether it's a single page app, page type and search mode.
   */
  _checkURLForSerpMatch(url) {
    let searchProviderInfo = this._getProviderInfoForURL(url);
    if (!searchProviderInfo) {
      return null;
    }

    let queries = new URL(url).searchParams;
    queries.forEach((v, k) => {
      queries.set(k.toLowerCase(), v);
    });

    let isSPA = !!searchProviderInfo.pageTypeParam?.enableSPAHandling;
    let pageType;
    if (isSPA) {
      pageType = this._getPageTypeFromUrl(url, searchProviderInfo);
      let isValidPageType = this._isTrackablePageType(
        pageType,
        searchProviderInfo
      );

      if (!isValidPageType) {
        return null;
      }
    }

    // Some URLs can match provider info but also be the provider's homepage
    // instead of a SERP.
    // e.g. https://example.com/ vs. https://example.com/?foo=bar
    // Look for the presence of the query parameter that contains a search term.
    let hasQuery = false;
    let searchQuery = "";
    for (let queryParamName of searchProviderInfo.queryParamNames) {
      searchQuery = queries.get(queryParamName);
      if (searchQuery) {
        hasQuery = true;
        break;
      }
    }
    if (!hasQuery && !searchProviderInfo.alwaysMatchSERP?.parent) {
      return null;
    }
    // Default to organic to simplify things.
    // We override type in the sap cases.
    let type = "organic";
    let code;
    if (searchProviderInfo.codeParamName) {
      code = queries.get(searchProviderInfo.codeParamName.toLowerCase());
      if (code) {
        // The code is only included if it matches one of the specific ones.
        if (searchProviderInfo.taggedCodes.includes(code)) {
          type = "tagged";
          if (
            searchProviderInfo.followOnParamNames &&
            searchProviderInfo.followOnParamNames.some(p => queries.has(p))
          ) {
            type += "-follow-on";
          }
        } else if (searchProviderInfo.organicCodes.includes(code)) {
          type = "organic";
        } else if (searchProviderInfo.expectedOrganicCodes?.includes(code)) {
          code = "none";
        } else {
          code = "other";
        }
      } else if (searchProviderInfo.followOnCookies) {
        // Especially Bing requires lots of extra work related to cookies.
        for (let followOnCookie of searchProviderInfo.followOnCookies) {
          if (followOnCookie.extraCodeParamName) {
            let eCode = queries.get(
              followOnCookie.extraCodeParamName.toLowerCase()
            );
            if (
              !eCode ||
              !followOnCookie.extraCodePrefixes.some(p => eCode.startsWith(p))
            ) {
              continue;
            }
          }

          // If this cookie is present, it's probably an SAP follow-on.
          // This might be an organic follow-on in the same session, but there
          // is no way to tell the difference.
          for (let cookie of Services.cookies.getCookiesFromHost(
            followOnCookie.host,
            {}
          )) {
            if (cookie.name != followOnCookie.name) {
              continue;
            }

            // Cookie values may take the form of "foo=bar&baz=1".
            let cookieItems = cookie.value
              ?.split("&")
              .map(p => p.split("="))
              .filter(p => p[0] == followOnCookie.codeParamName);
            if (cookieItems.length == 1) {
              let cookieValue = cookieItems[0][1];
              if (searchProviderInfo.taggedCodes.includes(cookieValue)) {
                type = "tagged-follow-on";
                code = cookieValue;
                break;
              }
            }
          }
        }
      }
    }

    /** @type {?string} */
    let searchMode;
    if (searchProviderInfo.searchMode) {
      for (let [param, paramMode] of Object.entries(
        searchProviderInfo.searchMode
      )) {
        if (queries.has(param)) {
          searchMode = paramMode;
        }
      }
    }

    return {
      provider: searchProviderInfo.telemetryId,
      type,
      code,
      searchQuery,
      isSPA,
      pageType,
      searchMode,
    };
  }

  /**
   * Logs telemetry for a search provider visit.
   *
   * @param {object} info The search provider information.
   * @param {string} info.provider The name of the provider.
   * @param {string} info.type The type of search.
   * @param {string} [info.code] The code for the provider.
   * @param {string} source Where the search originated from.
   * @param {string} url The url that was matched (for debug logging only).
   */
  _reportSerpPage(info, source, url) {
    let payload = `${info.provider}:${info.type}:${info.code || "none"}`;
    let name = source.replace(/_([a-z])/g, (m, p) => p.toUpperCase());
    // This probe is recorded to both legacy and Glean telemetry, however
    // we are not adding new sources to legacy telemetry. Hence fallback to
    // the "unknown" source for the newer sources.
    if (name in Glean.browserSearchContent) {
      Glean.browserSearchContent[name][payload].add(1);
    } else {
      Glean.browserSearchContent.unknown[payload].add(1);
    }
    lazy.logConsole.debug("Impression:", payload, url);
  }

  /**
   * @typedef {object} ImpressionInfo
   * @property {string} provider The name of the provider for the impression.
   * @property {boolean} tagged Whether the search has partner tags.
   * @property {string} source The search access point.
   * @property {boolean} isShoppingPage Whether the page is shopping.
   * @property {boolean} isPrivate Whether the SERP is in a private tab.
   * @property {boolean} isSignedIn Whether the user is signed on to the SERP.
   */

  /**
   * @typedef {object} ImpressionInfoResult
   * @property {string | null} impressionId The unique id of the impression.
   * @property {ImpressionInfo | null} impressionInfo General impresison info.
   */

  /**
   * If applicable for a tracked SERP provider, generates a unique id and
   * caches information that shouldn't be changed during the lifetime of the
   * impression.
   *
   * @param {MozBrowser} browser
   *   The browser associated with the SERP.
   * @param {string} url
   *   The URL of the SERP.
   * @param {object} info
   *   General information about the tracked SERP.
   * @param {string} source
   *   The originator of the SERP load.
   * @returns {ImpressionInfoResult} The result when attempting to generate
   *   impression info.
   */
  _generateImpressionInfo(browser, url, info, source) {
    let searchProviderInfo = this._getProviderInfoForURL(url);
    let data = {
      impressionId: null,
      impressionInfo: null,
    };

    if (!searchProviderInfo?.components?.length) {
      return data;
    }

    // The UUID generated by Services.uuid contains leading and trailing braces.
    // Need to trim them first.
    data.impressionId = Services.uuid.generateUUID().toString().slice(1, -1);
    impressionIdsWithoutEngagementsSet.add(data.impressionId);

    // If it's a SERP but doesn't have a browser source, the source might be
    // from something that happened in content.
    if (this.#browserContentSourceMap.has(browser)) {
      source = this.#browserContentSourceMap.get(browser);
      this.#browserContentSourceMap.delete(browser);
    }

    let partnerCode = "";
    if (info.code != "none" && info.code != null) {
      partnerCode = info.code;
    }

    let urlBasedAttributes = {};
    if (searchProviderInfo.impressionAttributes?.length) {
      for (let attribute of searchProviderInfo.impressionAttributes) {
        // If the provider has a value, we always set it.
        if (attribute.value) {
          urlBasedAttributes[attribute.key] = attribute.value;
        }

        if (attribute.url?.regexp) {
          urlBasedAttributes[attribute.key] = attribute.url.regexp.test(url);
        }
      }
    }

    let isPrivate =
      browser.contentPrincipal.originAttributes.privateBrowsingId > 0;

    let isSignedIn = false;
    // Signed-in status should not be recorded when the client is in a private
    // window.
    if (!isPrivate && searchProviderInfo.signedInCookies) {
      isSignedIn = searchProviderInfo.signedInCookies.some(cookieObj => {
        return Services.cookies
          .getCookiesFromHost(
            cookieObj.host,
            browser.contentPrincipal.originAttributes
          )
          .some(c => c.name == cookieObj.name);
      });
    }

    data.impressionInfo = {
      provider: info.provider,
      tagged: info.type.startsWith("tagged"),
      partnerCode,
      source,
      searchMode: info.searchMode,
      isPrivate,
      isSignedIn,
      urlBasedAttributes,
    };

    return data;
  }
}

/**
 * ContentHandler deals with handling telemetry of the content within a tab -
 * when ads detected and when they are selected.
 */
class ContentHandler {
  /** @type {ProviderInfo[]} */
  _searchProviderInfo = null;

  /**
   * Constructor.
   *
   * @param {object} options
   *   The options for the handler.
   * @param {(browser: object) => object} options.findItemForBrowser
   *   The function for finding an item for the browser.
   * @param {() => boolean} options.hasTrackedBrowsers
   *   The function for checking whether any SERP is being tracked.
   */
  constructor(options) {
    this._findItemForBrowser = options.findItemForBrowser;
    this._hasTrackedBrowsers = options.hasTrackedBrowsers;
  }

  /**
   * Initializes the content handler. This will also set up the shared data that is
   * shared with the SearchTelemetryChild actor.
   *
   * @param {Array} providerInfo
   *  The provider information for the search telemetry to record.
   */
  init(providerInfo) {
    Services.ppmm.sharedData.set(
      SEARCH_TELEMETRY_SHARED.PROVIDER_INFO,
      providerInfo
    );
    Services.ppmm.sharedData.set(
      SEARCH_TELEMETRY_SHARED.LOAD_TIMEOUT,
      ADLINK_CHECK_TIMEOUT_MS
    );
    Services.ppmm.sharedData.set(
      SEARCH_TELEMETRY_SHARED.SPA_LOAD_TIMEOUT,
      SPA_ADLINK_CHECK_TIMEOUT_MS
    );

    Services.obs.addObserver(this, "http-on-examine-response");
    Services.obs.addObserver(this, "http-on-examine-cached-response");
  }

  /**
   * Uninitializes the content handler.
   */
  uninit() {
    Services.obs.removeObserver(this, "http-on-examine-response");
    Services.obs.removeObserver(this, "http-on-examine-cached-response");
  }

  /**
   * Test-only function to override the search provider information for use
   * with tests. Passes it to the SearchTelemetryChild actor.
   *
   * @param {object} providerInfo @see SEARCH_PROVIDER_INFO for type information.
   */
  overrideSearchTelemetryForTests(providerInfo) {
    Services.ppmm.sharedData.set("SearchTelemetry:ProviderInfo", providerInfo);
    Services.ppmm.sharedData.flush();
  }

  observe(aSubject, aTopic) {
    switch (aTopic) {
      case "http-on-examine-response":
      case "http-on-examine-cached-response":
        this.observeActivity(aSubject);
        break;
    }
  }

  /**
   * Gets the browser a channel is loading in. This avoids
   * ChannelWrapper.browserElement since it caches the browser on the wrapper,
   * which can outlive the browser.
   *
   * @param {nsIChannel} channel
   * @returns {MozBrowser}
   */
  _getChannelBrowser(channel) {
    return /** @type {MozBrowser} */ (
      channel.loadInfo.browsingContext?.top.embedderElement
    );
  }

  /**
   * Listener that observes network activity, so that we can determine if a link
   * from a search provider page was followed, and if then if that link was an
   * ad click or not.
   *
   * @param {nsIChannel} channel   The channel that generated the activity.
   */
  observeActivity(channel) {
    // Only responses following a tracked SERP can be ad clicks.
    if (!this._hasTrackedBrowsers() || !(channel instanceof Ci.nsIChannel)) {
      return;
    }

    // Resolve the browser now because a top level navigation can replace the
    // browsing context before the dispatch below runs, after which the channel
    // no longer leads to the browser.
    let channelBrowser = this._getChannelBrowser(channel);
    if (!channelBrowser) {
      return;
    }

    // We augment the channel wrapper with additional data specific to SERP
    // telemetry.
    /** @type {TrackedChannel} */
    let wrappedChannel = /** @type {any} */ (ChannelWrapper.get(channel));

    // The channel we're observing might be a redirect of a channel we've
    // observed before.
    if (wrappedChannel._adClickRecorded) {
      lazy.logConsole.debug("Ad click already recorded");
      return;
    }

    Services.tm.dispatchToMainThread(() => {
      // We suspect that No Content (204) responses are used to transfer or
      // update beacons. They used to lead to double-counting ad-clicks, so let's
      // ignore them.
      if (wrappedChannel.statusCode == 204) {
        lazy.logConsole.debug("Ignoring activity from ambiguous responses");
        return;
      }

      // The wrapper is consistent across redirects, so we can use it to track state.
      let originURL = wrappedChannel.originURI && wrappedChannel.originURI.spec;
      if (!originURL) {
        return;
      }

      // Find the browser that is linked to SERP tracking item for this request.
      // The request may come from the SERP tab itself, or from a new tab/window
      // opened by a link on the SERP.
      /** @type {MozBrowser} */
      let serpBrowser;
      // Check if the request comes directly from a tracked SERP tab.
      let item = this._findItemForBrowser(channelBrowser);
      if (item) {
        serpBrowser = channelBrowser;
      } else {
        // The request is from a different tab. Check if it was opened
        // by a SERP tab.
        let tab = channelBrowser
          .getTabBrowser()
          ?.getTabForBrowser(channelBrowser)?.openerTab;
        item = this._findItemForBrowser(tab?.linkedBrowser);
        if (item) {
          serpBrowser = tab.linkedBrowser;
        } else {
          // For new windows, there's no opener tab. Fallback to the
          // selected tab in the previous window.
          let win = lazy.BrowserWindowTracker.orderedWindows.at(1);
          let selectedBrowser = win?.gBrowser.selectedBrowser;
          if (selectedBrowser) {
            item = this._findItemForBrowser(selectedBrowser);
            if (item) {
              serpBrowser = selectedBrowser;
            }
          }
        }
      }

      if (!item) {
        return;
      }

      let url = wrappedChannel.finalURL;
      let info = this._searchProviderInfo?.find(provider => {
        return provider.telemetryId == item.info.provider;
      });

      // If the request is from a tab that isn't the SERP itself,
      // verify the origin is a SERP or a tracked subframe. Otherwise, this
      // could be a subsequent navigation within a tab that was opened by a
      // SERP/tracked subframe.
      if (serpBrowser != channelBrowser) {
        let isFromSERP = info?.searchPageRegexp?.test(originURL);
        let isFromSponsoredSubframe = info?.subframes?.some(sf =>
          sf.regexp.test(originURL)
        );
        if (!isFromSERP && !isFromSponsoredSubframe) {
          lazy.logConsole.debug(
            "Ignoring request from non-SERP origin in new tab"
          );
          return;
        }
      }

      let telemetryState = item.browserTelemetryStateMap.get(serpBrowser);
      if (telemetryState) {
        let isFromNewtab = !!telemetryState && serpBrowser != channelBrowser;
        // If an error occurs with Glean SERP telemetry logic, avoid
        // disrupting legacy telemetry.
        try {
          this.#maybeRecordSERPTelemetry(
            wrappedChannel,
            info,
            telemetryState,
            isFromNewtab,
            channelBrowser
          );
        } catch (ex) {
          lazy.logConsole.error(ex);
        }
      }

      if (!info?.extraAdServersRegexps?.some(regex => regex.test(url))) {
        return;
      }

      if (info.requireDocumentLoadForAdClick && !channel.isDocument) {
        lazy.logConsole.debug("Ignoring non-document request to ad server");
        return;
      }

      try {
        let name = item.source.replace(/_([a-z])/g, (m, p) => p.toUpperCase());
        // This probe is recorded to both legacy and Glean telemetry, however
        // we are not adding new sources to legacy telemetry. Hence fallback to
        // the "unknown" source for the newer sources.
        if (name in Glean.browserSearchAdclicks) {
          Glean.browserSearchAdclicks[name][
            `${info.telemetryId}:${item.info.type}`
          ].add(1);
        } else {
          Glean.browserSearchAdclicks.unknown[
            `${info.telemetryId}:${item.info.type}`
          ].add(1);
        }
        wrappedChannel._adClickRecorded = true;
        if (item.newtabSessionId) {
          Glean.newtabSearchAd.click.record({
            newtab_visit_id: item.newtabSessionId,
            search_access_point: item.source,
            is_follow_on: item.info.type.endsWith("follow-on"),
            is_tagged: item.info.type.startsWith("tagged"),
            telemetry_id: item.info.provider,
          });
        }

        lazy.logConsole.debug("Counting ad click in page for:", {
          source: item.source,
          originURL,
          URL: url,
        });
      } catch (e) {
        console.error(e);
      }
    });
  }

  /**
   * Checks if a request should record an ad click if it can be traced to a
   * browser containing an observed SERP.
   *
   * @param {TrackedChannel} wrappedChannel
   *   The wrapped channel.
   * @param {object} info
   *   The search provider info associated with the item.
   * @param {object} telemetryState
   *   The telemetry state for the SERP browser that triggered the request.
   * @param {boolean} isFromNewtab
   *   Whether the request was triggered from a new tab.
   * @param {MozBrowser} browser
   *   The browser the channel is loading into.
   */
  #maybeRecordSERPTelemetry(
    wrappedChannel,
    info,
    telemetryState,
    isFromNewtab,
    browser
  ) {
    if (wrappedChannel._recordedClick) {
      lazy.logConsole.debug("Click already recorded.");
      return;
    }

    let originURL = wrappedChannel.originURI?.spec;
    let url = wrappedChannel.finalURL;

    if (info.ignoreLinkRegexps.some(r => r.test(url))) {
      lazy.logConsole.debug("Ignore url.");
      return;
    }

    // Some channels re-direct by loading pages that return 200. The result
    // is the channel will have an originURL that changes from the SERP to
    // either a nonAdsRegexp or an extraAdServersRegexps. This is typical
    // for loading a page in a new tab. The channel will have changed so any
    // properties attached to them to record state (e.g. _recordedClick)
    // won't be present.
    if (
      info.nonAdsLinkRegexps.some(r => r.test(originURL)) ||
      info.extraAdServersRegexps.some(r => r.test(originURL))
    ) {
      lazy.logConsole.debug("Expecting redirect.");
      return;
    }

    // A click event is recorded if a user loads a resource from an
    // originURL that is a SERP.
    //
    // Typically, we only want top level loads containing documents to avoid
    // recording any event on an in-page resource a SERP might load
    // (e.g. CSS files).
    //
    // The exception to this is if a subframe loads a resource that matches
    // a non ad link. Some SERPs encode non ad search results with a URL
    // that gets loaded into an iframe, which then tells the container of
    // the iframe to change the location of the page.
    if (
      wrappedChannel.channel.isDocument &&
      (wrappedChannel.channel.loadInfo.isTopLevelLoad ||
        info.nonAdsLinkRegexps.some(r => r.test(url)))
    ) {
      // If the load is from history, don't record an event.
      if (
        browser?.browsingContext.webProgress?.loadType &
        Ci.nsIDocShell.LOAD_CMD_HISTORY
      ) {
        lazy.logConsole.debug("Ignoring load from history");
        return;
      }

      let start = ChromeUtils.now();
      // Step 1: If we have telemetryState, the browser object must be
      // associated with another browser that is tracked. Try to find the
      // component type on the SERP responsible for the request.
      // Exceptions:
      // - If a searchbox was used to initiate the load, don't record another
      //   engagement because the event was logged elsewhere.
      // - If the SERP has no impression id, e.g. the provider has no
      //   components, the engagement couldn't be associated with an
      //   impression.
      //
      // If the ad impression hasn't been recorded yet, we can't know precisely
      // which component was selected, but we can still tell an ad from a
      // non-ad by the URL alone. Recording the engagement as uncategorized is
      // better than dropping it.
      let isSerp = false;
      if (telemetryState?.impressionId && !telemetryState.searchBoxSubmitted) {
        if (info.searchPageRegexp?.test(originURL)) {
          isSerp = true;
        }

        let startFindComponent = ChromeUtils.now();
        let parsedUrl = new URL(url);

        // Organic links may contain query param values mapped to links shown
        // on the SERP at page load. If a stored component depends on that
        // value, we need to be able to recover it or else we'll always consider
        // it a non_ads_link.
        if (
          info.nonAdsLinkQueryParamNames.length &&
          info.nonAdsLinkRegexps.some(r => r.test(url))
        ) {
          for (let key of info.nonAdsLinkQueryParamNames) {
            let paramValue = parsedUrl.searchParams.get(key);
            if (paramValue) {
              let newParsedUrl = /^https?:\/\//.test(paramValue)
                ? URL.parse(paramValue)
                : URL.parse(paramValue, parsedUrl.origin);
              if (newParsedUrl) {
                parsedUrl = newParsedUrl;
                break;
              }
            }
          }
        }

        // Determine the component type of the link. The map is null if the
        // page was never categorized for components, in which case the type
        // is resolved from the URL below.
        let type;
        for (let [
          storedUrl,
          componentType,
        ] of telemetryState.urlToComponentMap?.entries() ?? []) {
          // The URL we're navigating to may have more query parameters if
          // the provider adds query parameters when the user clicks on a link.
          // On the other hand, the URL we are navigating to may have have
          // fewer query parameters because of query param stripping.
          // Thus, if a query parameter is missing, a match can still be made
          // provided keys that exist in both URLs contain equal values.
          let score = SearchSERPTelemetry.compareUrls(storedUrl, parsedUrl, {
            paramValues: true,
            path: true,
            ignoredQueryParamNames: info.ignoredQueryParamNames,
          });
          if (score) {
            type = componentType;
            break;
          }
        }
        ChromeUtils.addProfilerMarker(
          "SearchSERPTelemetry._observeActivity",
          startFindComponent,
          "Find component for URL"
        );

        // If no component was found, either the link was added after
        // components were categorized, or the page was never categorized
        // because the user engaged before the content process finished
        // scanning it.
        if (!type) {
          let isAd = info.extraAdServersRegexps?.some(regex => regex.test(url));
          type = isAd
            ? SearchSERPTelemetryUtils.COMPONENTS.AD_UNCATEGORIZED
            : SearchSERPTelemetryUtils.COMPONENTS.NON_ADS_LINK;
        }

        if (
          type == SearchSERPTelemetryUtils.COMPONENTS.REFINED_SEARCH_BUTTONS
        ) {
          SearchSERPTelemetry.setBrowserContentSource(
            browser,
            SearchSERPTelemetryUtils.INCONTENT_SOURCES.REFINE_ON_SERP
          );
        } else if (isSerp && isFromNewtab) {
          SearchSERPTelemetry.setBrowserContentSource(
            browser,
            SearchSERPTelemetryUtils.INCONTENT_SOURCES.OPENED_IN_NEW_TAB
          );
        }

        // Step 3: Record the engagement.
        impressionIdsWithoutEngagementsSet.delete(telemetryState.impressionId);
        if (AD_COMPONENTS.includes(type)) {
          telemetryState.adsClicked += 1;
        }
        Glean.serp.engagement.record({
          impression_id: telemetryState.impressionId,
          action: SearchSERPTelemetryUtils.ACTIONS.CLICKED,
          target: type,
        });
        lazy.logConsole.debug("Counting click:", {
          impressionId: telemetryState.impressionId,
          type,
          URL: url,
        });
        // Prevent re-directed channels from being examined more than once.
        wrappedChannel._recordedClick = true;
      }
      ChromeUtils.addProfilerMarker(
        "SearchSERPTelemetry._observeActivity",
        start,
        "Maybe record user engagement."
      );
    }
  }

  /**
   * Records the outcome of the prescan for a page and, if the page has
   * adverts, logs telemetry for it, if it is one of the partner search
   * provider pages that we're tracking.
   *
   * @param {object} info
   *     The search provider information for the page.
   * @param {boolean} info.hasAds
   *     Whether or not the page has adverts.
   * @param {string} info.url
   *     The url of the page.
   * @param {object} browser
   *     The browser associated with the page.
   */
  _reportPageWithAds(info, browser) {
    let item = this._findItemForBrowser(browser);
    if (!item) {
      lazy.logConsole.warn(
        "Expected to report the prescan outcome for",
        info.url,
        "but couldn't find the information"
      );
      return;
    }

    let telemetryState = item.browserTelemetryStateMap.get(browser);
    if (!info.hasAds) {
      if (telemetryState.prescan == PRESCAN.NOT_RUN) {
        telemetryState.prescan = PRESCAN.NONE_FOUND;
      }
      return;
    }
    telemetryState.prescan = PRESCAN.FOUND;

    if (telemetryState.adsReported) {
      lazy.logConsole.debug(
        "Ad was previously reported for browser with URI",
        info.url
      );
      return;
    }

    lazy.logConsole.debug(
      "Counting ads in page for",
      item.info.provider,
      item.info.type,
      item.source,
      info.url
    );
    let name = item.source.replace(/_([a-z])/g, (m, p) => p.toUpperCase());
    // This probe is recorded to both legacy and Glean telemetry, however
    // we are not adding new sources to legacy telemetry. Hence fallback to
    // the "unknown" source for the newer sources.
    if (name in Glean.browserSearchWithads) {
      Glean.browserSearchWithads[name][
        `${item.info.provider}:${item.info.type}`
      ].add(1);
    } else {
      Glean.browserSearchWithads.unknown[
        `${item.info.provider}:${item.info.type}`
      ].add(1);
    }
    Services.obs.notifyObservers(null, "reported-page-with-ads");

    telemetryState.adsReported = true;

    if (item.newtabSessionId) {
      Glean.newtabSearchAd.impression.record({
        newtab_visit_id: item.newtabSessionId,
        search_access_point: item.source,
        is_follow_on: item.info.type.endsWith("follow-on"),
        is_tagged: item.info.type.startsWith("tagged"),
        telemetry_id: item.info.provider,
      });
    }
  }

  /**
   * Logs ad impression telemetry for a page with adverts, if it is
   * one of the partner search provider pages that we're tracking.
   *
   * @param {object} info
   *     The search provider information for the page.
   * @param {string} info.url
   *     The url of the page.
   * @param {Map<string, object>} info.adImpressions
   *     A map of ad impressions found for the page, where the key
   *     is the type of ad component and the value is an object
   *     containing the number of ads that were loaded, visible,
   *     and hidden.
   * @param {Map<string, string>} info.hrefToComponentMap
   *     A map of hrefs to their component type. Contains both ads
   *     and non-ads.
   * @param {object} browser
   *     The browser associated with the page.
   */
  _reportPageWithAdImpressions(info, browser) {
    let item = this._findItemForBrowser(browser);
    if (!item) {
      return;
    }
    let telemetryState = item.browserTelemetryStateMap.get(browser);
    if (
      info.adImpressions &&
      telemetryState &&
      !telemetryState.adImpressionsReported
    ) {
      for (let [componentType, data] of info.adImpressions.entries()) {
        // Not all ad impressions are sponsored.
        if (AD_COMPONENTS.includes(componentType)) {
          telemetryState.adsHidden += data.adsHidden;
          telemetryState.adsLoaded += data.adsLoaded;
          telemetryState.adsVisible += data.adsVisible;
        }

        lazy.logConsole.debug("Counting ad:", { type: componentType, ...data });
        Glean.serp.adImpression.record({
          impression_id: telemetryState.impressionId,
          component: componentType,
          ads_loaded: data.adsLoaded,
          ads_visible: data.adsVisible,
          ads_hidden: data.adsHidden,
        });
      }
      // Convert hrefToComponentMap to a urlToComponentMap in order to cache
      // the query parameters of the href.
      let urlToComponentMap = new Map();
      for (let [href, adType] of info.hrefToComponentMap) {
        urlToComponentMap.set(new URL(href), adType);
      }
      telemetryState.urlToComponentMap = urlToComponentMap;
      telemetryState.adImpressionsReported = true;
      Services.obs.notifyObservers(null, "reported-page-with-ad-impressions");
    }
  }

  /**
   * Records an ad impression for ads that were found in the prescan but could
   * not be categorized into an ad component.
   *
   * @param {object} telemetryState
   *   The telemetry state of the SERP the ads were found on.
   */
  _recordUncategorizedAdImpression(telemetryState) {
    lazy.logConsole.debug("Counting uncategorized ads");
    Glean.serp.adImpression.record({
      impression_id: telemetryState.impressionId,
      component: SearchSERPTelemetryUtils.COMPONENTS.AD_UNCATEGORIZED,
    });
    telemetryState.adImpressionsReported = true;
  }

  /**
   * Records a page action from a SERP page. Normally, actions are tracked in
   * parent process by observing network events but some actions are not
   * possible to detect outside of subscribing to the child process.
   *
   * @param {object} info
   *   The search provider infomation for the page.
   * @param {string} info.target
   *   The target component that was interacted with.
   * @param {string} info.action
   *   The action taken on the page.
   * @param {object} browser
   *   The browser associated with the page.
   */
  _reportPageAction(info, browser) {
    let item = this._findItemForBrowser(browser);
    if (!item) {
      return;
    }
    let telemetryState = item.browserTelemetryStateMap.get(browser);
    let impressionId = telemetryState?.impressionId;
    if (info.target && impressionId) {
      lazy.logConsole.debug(`Recorded page action:`, {
        impressionId: telemetryState.impressionId,
        target: info.target,
        action: info.action,
      });
      Glean.serp.engagement.record({
        impression_id: impressionId,
        action: info.action,
        target: info.target,
      });
      impressionIdsWithoutEngagementsSet.delete(impressionId);
      // In-content searches are not categorized with a type, so they will
      // not be picked up in the network processes.
      if (
        info.target ==
          SearchSERPTelemetryUtils.COMPONENTS.INCONTENT_SEARCHBOX &&
        info.action == SearchSERPTelemetryUtils.ACTIONS.SUBMITTED
      ) {
        telemetryState.searchBoxSubmitted = true;
        SearchSERPTelemetry.setBrowserContentSource(
          browser,
          SearchSERPTelemetryUtils.INCONTENT_SOURCES.SEARCHBOX
        );
      }
      Services.obs.notifyObservers(null, "reported-page-with-action");
    } else {
      lazy.logConsole.warn(
        "Expected to report a",
        info.action,
        "engagement but couldn't find an impression id."
      );
    }
  }

  _reportPageImpression(info, browser) {
    let item = this._findItemForBrowser(browser);
    let telemetryState = item?.browserTelemetryStateMap.get(browser);
    if (!telemetryState?.impressionInfo) {
      lazy.logConsole.debug(
        "Could not find telemetry state or impression info."
      );
      return;
    }
    let impressionId = telemetryState.impressionId;
    if (impressionId && !telemetryState.impressionRecorded) {
      let impressionInfo = telemetryState.impressionInfo;

      Glean.serp.impression.record({
        impression_id: impressionId,
        provider: impressionInfo.provider,
        tagged: impressionInfo.tagged,
        partner_code: impressionInfo.partnerCode,
        search_mode: impressionInfo.searchMode,
        source: impressionInfo.source,
        is_private: impressionInfo.isPrivate,
        is_signed_in: impressionInfo.isSignedIn,
        is_shopping_page:
          impressionInfo.urlBasedAttributes?.is_shopping_page ?? "false",
        shopping_tab_displayed:
          info.elementBasedAttributes?.shopping_tab_displayed ?? "false",
        has_ai_summary: info.elementBasedAttributes?.has_ai_summary ?? "false",
        prescan: telemetryState.prescan,
        scan: info.scan,
      });

      telemetryState.impressionRecorded = true;

      let { urlBasedAttributes, ...restImpressionInfo } = impressionInfo;

      lazy.logConsole.debug(`Reported Impression:`, {
        impressionId,
        ...restImpressionInfo,
        ...urlBasedAttributes,
        ...info.elementBasedAttributes,
        prescan: telemetryState.prescan,
        scan: info.scan,
      });

      if (
        info.scan == SCAN.ERROR &&
        telemetryState.prescan == PRESCAN.FOUND &&
        !telemetryState.adImpressionsReported
      ) {
        this._recordUncategorizedAdImpression(telemetryState);
      }
      // The searchRefinement messaging trigger depends on this notification
      // and on the impressionInfo's source, tagged and searchMode.
      Services.obs.notifyObservers(
        { wrappedJSObject: { browser, impressionInfo } },
        "reported-page-with-impression"
      );
    } else if (telemetryState.impressionRecorded) {
      lazy.logConsole.debug("Impression already recorded for browser.");
    } else {
      lazy.logConsole.debug("Could not find an impression id.");
    }
  }

  /**
   * Records the categorization done after DOMContentLoaded, which is only used
   * to compare against the impression and ad impressions recorded after load.
   * It doesn't modify the telemetry state used by other SERP events.
   *
   * @param {object} info
   * @param {object} info.elementBasedAttributes
   *   Attributes of the impression that depend on elements on the page.
   * @param {Map<string, object>} [info.adImpressions]
   *   A map of component type to ad counts. Missing if the scan failed.
   * @param {string} info.scan
   *   The outcome of the scan.
   * @param {string} info.readyState
   *   The document's readyState when the scan finished.
   * @param {number} info.categorizationMs
   *   How long the scan took.
   * @param {number} info.msSinceDOMContentLoaded
   *   Time between DOMContentLoaded and the end of the scan.
   * @param {MozBrowser} browser
   *   The browser associated with the page.
   */
  _reportDOMContentLoadedCategorization(info, browser) {
    let item = this._findItemForBrowser(browser);
    let telemetryState = item?.browserTelemetryStateMap.get(browser);
    let impressionId = telemetryState?.impressionId;
    if (!impressionId || telemetryState.dclCategorizationRecorded) {
      return;
    }

    Glean.serp.dclImpression.record({
      impression_id: impressionId,
      scan: info.scan,
      ready_state: info.readyState,
      shopping_tab_displayed:
        info.elementBasedAttributes?.shopping_tab_displayed ?? "false",
      has_ai_summary: info.elementBasedAttributes?.has_ai_summary ?? "false",
      categorization_ms: info.categorizationMs,
      ms_since_dcl: info.msSinceDOMContentLoaded,
    });

    for (let [componentType, data] of info.adImpressions?.entries() ?? []) {
      Glean.serp.dclAdImpression.record({
        impression_id: impressionId,
        component: componentType,
        ads_loaded: data.adsLoaded,
        ads_visible: data.adsVisible,
        ads_hidden: data.adsHidden,
      });
    }

    telemetryState.dclCategorizationRecorded = true;
    Services.obs.notifyObservers(null, "reported-page-with-dcl-categorization");
  }

  _recordFallbackPageImpression(telemetryState) {
    if (!telemetryState?.impressionInfo) {
      return;
    }
    let impressionInfo = telemetryState.impressionInfo;
    Glean.serp.impression.record({
      impression_id: telemetryState.impressionId,
      provider: impressionInfo.provider,
      tagged: impressionInfo.tagged,
      partner_code: impressionInfo.partnerCode,
      search_mode: impressionInfo.searchMode,
      source: impressionInfo.source,
      is_private: impressionInfo.isPrivate,
      is_signed_in: impressionInfo.isSignedIn,
      is_shopping_page:
        impressionInfo.urlBasedAttributes?.is_shopping_page ?? "false",
      shopping_tab_displayed: "unknown",
      has_ai_summary: "unknown",
      prescan: telemetryState.prescan,
      scan: SCAN.NOT_RUN,
    });

    telemetryState.impressionRecorded = true;

    let { urlBasedAttributes, ...restImpressionInfo } = impressionInfo;

    lazy.logConsole.debug(`Reported Impression:`, {
      impressionId: telemetryState.impressionId,
      ...restImpressionInfo,
      ...urlBasedAttributes,
      shopping_tab_displayed: "unknown",
      has_ai_summary: "unknown",
      prescan: telemetryState.prescan,
      scan: SCAN.NOT_RUN,
    });

    if (telemetryState.prescan == PRESCAN.FOUND) {
      this._recordUncategorizedAdImpression(telemetryState);
    }
    Services.obs.notifyObservers(null, "reported-page-with-impression");
  }

  /**
  * Initiates the categorization and reporting of domains extracted from
  * SERPs.
  *
  * @param {object} info
  *   The search provider infomation for the page.
  * @param {Set} info.nonAdDomains
      The non-ad domains extracted from the page.
  * @param {Set} info.adDomains
      The ad domains extracted from the page.
  * @param {object} browser
  *   The browser associated with the page.
  */
  async _reportPageDomains(info, browser) {
    let item = this._findItemForBrowser(browser);
    let telemetryState = item?.browserTelemetryStateMap.get(browser);
    if (lazy.SERPCategorization.enabled && telemetryState) {
      lazy.logConsole.debug("Ad domains:", Array.from(info.adDomains));
      lazy.logConsole.debug("Non ad domains:", Array.from(info.nonAdDomains));
      let result = await lazy.SERPCategorization.maybeCategorizeSERP(
        info.nonAdDomains,
        info.adDomains
      );
      if (result) {
        telemetryState.categorizationInfo = result;
        let callback = () => {
          let impressionInfo = telemetryState.impressionInfo;
          lazy.SERPCategorizationRecorder.recordCategorizationTelemetry({
            ...telemetryState.categorizationInfo,
            app_version: item.majorVersion,
            channel: item.channel,
            region: item.region,
            partner_code: impressionInfo.partnerCode,
            provider: impressionInfo.provider,
            tagged: impressionInfo.tagged,
            // Default to false. Page categorization should only use
            // specific parts of the impression info hence we explicitly
            // check for the attribute.
            is_shopping_page:
              impressionInfo.urlBasedAttributes?.is_shopping_page || false,
            num_ads_clicked: telemetryState.adsClicked,
            num_ads_hidden: telemetryState.adsHidden,
            num_ads_loaded: telemetryState.adsLoaded,
            num_ads_visible: telemetryState.adsVisible,
          });
        };
        lazy.SERPCategorizationEventScheduler.addCallback(browser, callback);
      }
    }
    Services.obs.notifyObservers(
      null,
      "reported-page-with-categorized-domains"
    );
  }
}

export var SearchSERPTelemetry = new TelemetryHandler();
