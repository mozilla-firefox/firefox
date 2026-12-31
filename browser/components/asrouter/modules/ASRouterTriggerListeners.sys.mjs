/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// eslint-disable-next-line mozilla/use-static-import
const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);

const lazy = XPCOMUtils.declareLazy({
  AboutReaderParent: "resource:///actors/AboutReaderParent.sys.mjs",
  ASRouterTargeting: "resource:///modules/asrouter/ASRouterTargeting.sys.mjs",
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  EveryWindow: "resource:///modules/EveryWindow.sys.mjs",
  FeatureCalloutBroker:
    "resource:///modules/asrouter/FeatureCalloutBroker.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  SearchSERPTelemetryUtils:
    "moz-src:///browser/components/search/SearchSERPTelemetry.sys.mjs",
  StructuredMetadataReader:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs",
  UrlbarShared: "chrome://browser/content/urlbar/UrlbarShared.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  schemaOrgName:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",

  log: () => {
    const { Logger } = ChromeUtils.importESModule(
      "resource://messaging-system/lib/Logger.sys.mjs"
    );
    return new Logger("ASRouterTriggerListeners");
  },

  newtabPageEnabled: {
    pref: "browser.newtabpage.enabled",
    default: true,
  },

  // These defaults are only used as a fallback if the corresponding pref
  // isn't declared at all; the real defaults live in firefox.js, which is
  // what lets SpecialPowers.pushPrefEnv/popPrefEnv restore them cleanly in
  // tests.
  splitViewTriggerDelay: {
    pref: "browser.tabs.splitview.trigger.delay_ms",
    default: 15000,
  },

  splitViewCreateCount: {
    pref: "browser.tabs.splitview.trigger.createCount",
    default: 0,
  },
});

const FEW_MINUTES = 15 * 60 * 1000; // 15 mins

// How long after a "urlbar-user-start-navigation" notification matching
// onLocationChange is still considered to be the result of that address bar
// interaction. Location changes normally follow within milliseconds; this is
// generous to allow for slow loads and redirect chains.
const RECENT_URLBAR_NAVIGATION_MAX_AGE_MS = 10000;

function isPrivateWindow(win) {
  return (
    !(win instanceof Ci.nsIDOMWindow) ||
    win.closed ||
    lazy.PrivateBrowsingUtils.isWindowPrivate(win)
  );
}

/**
 * Check current location against the list of allowed hosts
 * Additionally verify for redirects and check original request URL against
 * the list.
 *
 * @returns {object} - {host, url} pair that matched the list of allowed hosts
 */
function checkURLMatch(
  aLocationURI,
  { hosts, matchPatternSet, regexPatterns },
  aRequest
) {
  // If checks pass we return a match
  let match;
  try {
    match = { host: aLocationURI.host, url: aLocationURI.spec };
  } catch (e) {
    // nsIURI.host can throw for non-nsStandardURL nsIURIs
    return false;
  }

  // Check current location against allowed hosts
  if (hosts.has(match.host)) {
    return match;
  }

  if (matchPatternSet) {
    if (matchPatternSet.matches(match.url)) {
      return match;
    }
  }

  // Check against regex patterns
  if (regexPatterns) {
    for (const regex of regexPatterns) {
      if (regex.test(match.url)) {
        return match;
      }
    }
  }

  // Nothing else to check, return early
  if (!aRequest) {
    return false;
  }

  // The original URL at the start of the request
  const originalLocation = aRequest.QueryInterface(Ci.nsIChannel).originalURI;
  // We have been redirected
  if (originalLocation.spec !== aLocationURI.spec) {
    let originalHost;
    try {
      originalHost = originalLocation.host;
    } catch (e) {
      // nsIURI.host can throw for non-nsStandardURL nsIURIs
      return false;
    }

    if (hosts.has(originalHost)) {
      return {
        host: originalHost,
        url: originalLocation.spec,
      };
    }

    if (regexPatterns) {
      for (const regex of regexPatterns) {
        if (regex.test(originalLocation.spec)) {
          return {
            host: originalHost,
            url: originalLocation.spec,
          };
        }
      }
    }
  }

  return false;
}

/**
 * Classifies a urlbar result picked from "urlbar-user-start-navigation" as a
 * direct navigation to a URL destination (typed, pasted, autofilled, or
 * picked from the dropdown as a bookmark/history/top-site match), as opposed
 * to a search query, a sponsored/Suggest result, or a synced-device (remote
 * tab) result.
 *
 * @returns {boolean}
 */
function isDirectNavigationUrlbarResult(result) {
  if (!result) {
    // The heuristic default match was accepted verbatim, e.g. by pressing
    // Enter without picking anything from the results list.
    return true;
  }
  return (
    result.type === lazy.UrlbarShared.RESULT_TYPE.URL &&
    [
      lazy.UrlbarShared.RESULT_SOURCE.HISTORY,
      lazy.UrlbarShared.RESULT_SOURCE.BOOKMARKS,
      lazy.UrlbarShared.RESULT_SOURCE.OTHER_LOCAL,
    ].includes(result.source)
  );
}

function createMatchPatternSet(patterns, flags) {
  try {
    return new MatchPatternSet(new Set(patterns), flags);
  } catch (e) {
    console.error(e);
  }
  return new MatchPatternSet([]);
}

/**
 * A Map from trigger IDs to singleton trigger listeners. Each listener must
 * have idempotent `init` and `uninit` methods.
 */
export const ASRouterTriggerListeners = new Map([
  [
    "selectableProfilesUpdated",
    {
      id: "selectableProfilesUpdated",
      _initialized: false,
      _triggerHandler: null,
      // Preferences that manage the "Data Collection and Use" section in
      // about:preferences#privacy. Changes to these are shared across profiles
      // in a profile group and should show an infobar in other profiles.
      _trackedPrefs: [
        "datareporting.healthreport.uploadEnabled",
        "datareporting.usage.uploadEnabled",
        "datareporting.policy.dataSubmissionEnabled",
        "app.shield.optoutstudies.enabled",
        "browser.crashReports.unsubmittedCheck.autoSubmit2",
        "browser.discovery.enabled",
      ],
      _lastValues: null,

      init(triggerHandler) {
        if (!this._initialized) {
          Services.obs.addObserver(this, "sps-profiles-updated");
          this._initialized = true;
          this._lastValues = new Map();
          for (const pref of this._trackedPrefs) {
            const value = Services.prefs.getBoolPref(pref, false);
            this._lastValues.set(pref, value);
          }
        }
        this._triggerHandler = triggerHandler;
      },

      observe(_aSubject, aTopic, aData) {
        if (aTopic !== "sps-profiles-updated") {
          return;
        }
        // We only react to changes made by another running instance (other profiles open)
        if (aData !== "remote") {
          return;
        }
        // Diff the tracked prefs and if any changed, fire the trigger
        let anyChanged = false;
        for (const pref of this._trackedPrefs) {
          const current = Services.prefs.getBoolPref(pref, false);
          const previous = this._lastValues.get(pref);
          if (current !== previous) {
            anyChanged = true;
            this._lastValues.set(pref, current);
          }
        }
        if (!anyChanged) {
          return;
        }

        const browser =
          Services.wm.getMostRecentBrowserWindow()?.gBrowser?.selectedBrowser;
        if (browser) {
          this._triggerHandler(browser, {
            id: this.id,
            param: { type: aData },
          });
        }
      },

      uninit() {
        if (this._initialized) {
          Services.obs.removeObserver(this, "sps-profiles-updated");
          this._initialized = false;
          this._triggerHandler = null;
          this._lastValues = null;
        }
      },

      QueryInterface: ChromeUtils.generateQI([
        "nsIObserver",
        "nsISupportsWeakReference",
      ]),
    },
  ],
  [
    "openArticleURL",
    {
      id: "openArticleURL",
      _initialized: false,
      _triggerHandler: null,
      _hosts: new Set(),
      _matchPatternSet: null,
      readerModeEvent: "Reader:UpdateReaderButton",
      _regexPatterns: null,

      init(triggerHandler, hosts, patterns, regexPatterns) {
        if (!this._initialized) {
          this.receiveMessage = this.receiveMessage.bind(this);
          lazy.AboutReaderParent.addMessageListener(this.readerModeEvent, this);
          this._triggerHandler = triggerHandler;
          this._initialized = true;
        }
        if (patterns) {
          this._matchPatternSet = createMatchPatternSet([
            ...(this._matchPatternSet ? this._matchPatternSet.patterns : []),
            ...patterns,
          ]);
        }
        if (hosts) {
          hosts.forEach(h => this._hosts.add(h));
        }

        if (regexPatterns) {
          this._regexPatterns = [
            ...(this._regexPatterns || []),
            ...regexPatterns.map(pattern => new RegExp(pattern)),
          ];
        }
      },

      receiveMessage({ data, target }) {
        if (data && data.isArticle) {
          const match = checkURLMatch(target.currentURI, {
            hosts: this._hosts,
            matchPatternSet: this._matchPatternSet,
            regexPatterns: this._regexPatterns,
          });
          if (match) {
            this._triggerHandler(target, { id: this.id, param: match });
          }
        }
      },

      uninit() {
        if (this._initialized) {
          lazy.AboutReaderParent.removeMessageListener(
            this.readerModeEvent,
            this
          );
          this._initialized = false;
          this._triggerHandler = null;
          this._hosts = new Set();
          this._matchPatternSet = null;
          this._regexPatterns = null;
        }
      },
    },
  ],
  [
    "openBookmarkedURL",
    {
      id: "openBookmarkedURL",
      _initialized: false,
      _triggerHandler: null,
      _hosts: new Set(),
      bookmarkEvent: "bookmark-icon-updated",

      init(triggerHandler) {
        if (!this._initialized) {
          Services.obs.addObserver(this, this.bookmarkEvent);
          this._triggerHandler = triggerHandler;
          this._initialized = true;
        }
      },

      observe(subject, topic, data) {
        if (topic === this.bookmarkEvent && data === "starred") {
          const browser = Services.wm.getMostRecentBrowserWindow();
          if (browser) {
            this._triggerHandler(browser.gBrowser.selectedBrowser, {
              id: this.id,
            });
          }
        }
      },

      uninit() {
        if (this._initialized) {
          Services.obs.removeObserver(this, this.bookmarkEvent);
          this._initialized = false;
          this._triggerHandler = null;
          this._hosts = new Set();
        }
      },
    },
  ],

  /**
   * Notifies the trigger handler whenever the user adds a bookmark through any
   * UI path (URL bar star, menus, keyboard shortcut, "Bookmark Link", "Bookmark
   * All Tabs", or the Library). Bulk and non-interactive sources (import,
   * restore, sync) and tag operations are ignored. Fires at most once per
   * Places notification so a batch add results in a single trigger. Does not
   * fire in private windows.
   */
  [
    "bookmarkAdded",
    {
      id: "bookmarkAdded",
      _initialized: false,
      _triggerHandler: null,
      _sourcesToIgnore: null,

      init(triggerHandler) {
        if (!this._initialized) {
          this.handlePlacesEvents = this.handlePlacesEvents.bind(this);
          // Bulk and non-interactive sources to ignore
          this._sourcesToIgnore = [
            lazy.PlacesUtils.bookmarks.SOURCES.IMPORT,
            lazy.PlacesUtils.bookmarks.SOURCES.RESTORE,
            lazy.PlacesUtils.bookmarks.SOURCES.RESTORE_ON_STARTUP,
            lazy.PlacesUtils.bookmarks.SOURCES.SYNC,
            lazy.PlacesUtils.bookmarks.SOURCES
              .SYNC_REPARENT_REMOVED_FOLDER_CHILDREN,
          ];
          lazy.PlacesUtils.observers.addListener(
            ["bookmark-added"],
            this.handlePlacesEvents
          );
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          lazy.PlacesUtils.observers.removeListener(
            ["bookmark-added"],
            this.handlePlacesEvents
          );
          this._initialized = false;
          this._triggerHandler = null;
        }
      },

      handlePlacesEvents(aEvents) {
        const window = Services.wm.getMostRecentBrowserWindow();
        if (!window || isPrivateWindow(window)) {
          return;
        }
        const browser = window.gBrowser.selectedBrowser;

        for (let ev of aEvents) {
          if (
            ev.itemType === lazy.PlacesUtils.bookmarks.TYPE_BOOKMARK &&
            !ev.isTagging &&
            !this._sourcesToIgnore.includes(ev.source)
          ) {
            this._triggerHandler(browser, { id: this.id });

            // Don't fire more than once per Places notification.
            break;
          }
        }
      },
    },
  ],

  /**
   * Notifies the trigger handler whenever the user navigates a top-level
   * document to a URL that is already bookmarked. Does not fire in private
   * windows.
   */
  [
    "visitBookmarkedURL",
    {
      id: "visitBookmarkedURL",
      _initialized: false,
      _triggerHandler: null,

      init(triggerHandler) {
        if (!this._initialized) {
          this.onLocationChange = this.onLocationChange.bind(this);
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.addTabsProgressListener(this);
              }
            },
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.removeTabsProgressListener(this);
              }
            }
          );
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
        }
      },

      async onLocationChange(
        aBrowser,
        aWebProgress,
        aRequest,
        aLocationURI,
        aFlags
      ) {
        const isSameDocument = !!(
          aFlags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT
        );
        if (!aWebProgress.isTopLevel || isSameDocument) {
          return;
        }

        let isBookmarked = false;
        try {
          isBookmarked = !!(await lazy.PlacesUtils.bookmarks.fetch({
            url: aLocationURI,
          }));
        } catch (e) {
          // fetch throws for URLs it can't normalize
          return;
        }

        if (isBookmarked && this._triggerHandler) {
          this._triggerHandler(aBrowser, { id: this.id });
        }
      },
    },
  ],
  [
    "frequentVisits",
    {
      id: "frequentVisits",
      _initialized: false,
      _triggerHandler: null,
      _hosts: null,
      _matchPatternSet: null,
      _visits: null,
      regexPatterns: null,

      init(triggerHandler, hosts = [], patterns, regexPatterns) {
        if (!this._initialized) {
          this.onTabSwitch = this.onTabSwitch.bind(this);
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              if (!isPrivateWindow(win)) {
                win.addEventListener("TabSelect", this.onTabSwitch);
                win.gBrowser.addTabsProgressListener(this);
              }
            },
            win => {
              if (!isPrivateWindow(win)) {
                win.removeEventListener("TabSelect", this.onTabSwitch);
                win.gBrowser.removeTabsProgressListener(this);
              }
            }
          );
          this._visits = new Map();
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
        if (patterns) {
          this._matchPatternSet = createMatchPatternSet([
            ...(this._matchPatternSet ? this._matchPatternSet.patterns : []),
            ...patterns,
          ]);
        }
        if (this._hosts) {
          hosts.forEach(h => this._hosts.add(h));
        } else {
          this._hosts = new Set(hosts); // Clone the hosts to avoid unexpected behaviour
        }

        if (regexPatterns) {
          this._regexPatterns = [
            ...(this._regexPatterns || []),
            ...regexPatterns.map(pattern => new RegExp(pattern)),
          ];
        }
      },

      /**
       * _updateVisits - Record visit timestamps for websites that match `this._hosts` and only
       * if it's been more than FEW_MINUTES since the last visit.
       *
       * @param {string} host - Location host of current selected tab
       * @returns {boolean} - If the new visit has been recorded
       */
      _updateVisits(host) {
        const visits = this._visits.get(host);

        if (visits && Date.now() - visits[0] > FEW_MINUTES) {
          this._visits.set(host, [Date.now(), ...visits]);
          return true;
        }
        if (!visits) {
          this._visits.set(host, [Date.now()]);
          return true;
        }

        return false;
      },

      onTabSwitch(event) {
        if (!event.target.documentGlobal.gBrowser) {
          return;
        }

        const { gBrowser } = event.target.documentGlobal;
        const match = checkURLMatch(gBrowser.currentURI, {
          hosts: this._hosts,
          matchPatternSet: this._matchPatternSet,
          regexPatterns: this._regexPatterns,
        });
        if (match) {
          this.triggerHandler(gBrowser.selectedBrowser, match);
        }
      },

      triggerHandler(aBrowser, match) {
        const updated = this._updateVisits(match.host);

        // If the previous visit happend less than FEW_MINUTES ago
        // no updates were made, no need to trigger the handler
        if (!updated) {
          return;
        }

        this._triggerHandler(aBrowser, {
          id: this.id,
          param: match,
          context: {
            // Remapped to {host, timestamp} because JEXL operators can only
            // filter over collections (arrays of objects)
            recentVisits: this._visits
              .get(match.host)
              .map(timestamp => ({ host: match.host, timestamp })),
          },
        });
      },

      onLocationChange(aBrowser, aWebProgress, aRequest, aLocationURI, aFlags) {
        // Some websites trigger redirect events after they finish loading even
        // though the location remains the same. This results in onLocationChange
        // events to be fired twice.
        const isSameDocument = !!(
          aFlags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT
        );
        if (aWebProgress.isTopLevel && !isSameDocument) {
          const match = checkURLMatch(
            aLocationURI,
            {
              hosts: this._hosts,
              matchPatternSet: this._matchPatternSet,
              regexPatterns: this._regexPatterns,
            },
            aRequest
          );
          if (match) {
            this.triggerHandler(aBrowser, match);
          }
        }
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);

          this._initialized = false;
          this._triggerHandler = null;
          this._hosts = null;
          this._matchPatternSet = null;
          this._visits = null;
          this._regexPatterns = null;
        }
      },
    },
  ],

  /**
   * Attach listeners to every browser window to detect location changes, and
   * notify the trigger handler whenever we navigate to a URL with a hostname
   * we're looking for.
   */
  [
    "openURL",
    {
      id: "openURL",
      _initialized: false,
      _triggerHandler: null,
      _hosts: null,
      _matchPatternSet: null,
      _visits: null,
      // Running count of every matched visit this session, across all hosts
      // and patterns registered by any active openURL message.
      _totalVisits: 0,
      _regexPatterns: null,
      // WeakMap<browser, timestamp> of browsers whose most recent address
      // bar interaction was a direct navigation to a URL, per
      // `isDirectNavigationUrlbarResult`. Populated from
      // "urlbar-user-start-navigation" and consumed by the next
      // `onLocationChange` for that browser, so we can tell `openURL` matches
      // caused by that navigation apart from ones caused by a search
      // redirect, a link click, back/forward navigation, or another
      // programmatic load.
      _recentUrlbarNavigations: null,

      /*
       * If the listener is already initialised, `init` will replace the trigger
       * handler and add any new hosts to `this._hosts`.
       */
      init(triggerHandler, hosts = [], patterns, regexPatterns) {
        if (!this._initialized) {
          this.onLocationChange = this.onLocationChange.bind(this);
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.addTabsProgressListener(this);
              }
            },
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.removeTabsProgressListener(this);
              }
            }
          );
          Services.obs.addObserver(this, "urlbar-user-start-navigation");

          this._visits = new Map();
          this._totalVisits = 0;
          this._recentUrlbarNavigations = new WeakMap();
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
        if (patterns) {
          this._matchPatternSet = createMatchPatternSet([
            ...(this._matchPatternSet ? this._matchPatternSet.patterns : []),
            ...patterns,
          ]);
        }
        if (this._hosts) {
          hosts.forEach(h => this._hosts.add(h));
        } else {
          this._hosts = new Set(hosts); // Clone the hosts to avoid unexpected behaviour
        }

        if (regexPatterns) {
          this._regexPatterns = [
            ...(this._regexPatterns || []),
            ...regexPatterns.map(pattern => new RegExp(pattern)),
          ];
        }
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          Services.obs.removeObserver(this, "urlbar-user-start-navigation");

          this._initialized = false;
          this._triggerHandler = null;
          this._hosts = null;
          this._matchPatternSet = null;
          this._visits = null;
          this._totalVisits = 0;
          this._regexPatterns = null;
          this._recentUrlbarNavigations = null;
        }
      },

      observe(subject, topic) {
        if (topic !== "urlbar-user-start-navigation") {
          return;
        }
        if (!isDirectNavigationUrlbarResult(subject.wrappedJSObject.result)) {
          return;
        }
        const window = lazy.BrowserWindowTracker.getTopWindow();
        if (!window || isPrivateWindow(window)) {
          return;
        }
        const browser = window.gBrowser?.selectedBrowser;
        if (browser) {
          this._recentUrlbarNavigations.set(browser, Date.now());
        }
      },

      /**
       * Returns whether `browser`'s most recent address bar interaction was
       * a direct navigation to a URL, per `isDirectNavigationUrlbarResult`,
       * and consumes that record so it can't be attributed to a later,
       * unrelated navigation.
       */
      _isAddressBarUrlNavigation(browser) {
        const timestamp = this._recentUrlbarNavigations.get(browser);
        this._recentUrlbarNavigations.delete(browser);
        return (
          !!timestamp &&
          Date.now() - timestamp <= RECENT_URLBAR_NAVIGATION_MAX_AGE_MS
        );
      },

      onLocationChange(aBrowser, aWebProgress, aRequest, aLocationURI, aFlags) {
        // Some websites trigger redirect events after they finish loading even
        // though the location remains the same. This results in onLocationChange
        // events to be fired twice.
        const isSameDocument = !!(
          aFlags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT
        );
        if (aWebProgress.isTopLevel && !isSameDocument) {
          const isAddressBarUrlNavigation =
            this._isAddressBarUrlNavigation(aBrowser);
          const match = checkURLMatch(
            aLocationURI,
            {
              hosts: this._hosts,
              matchPatternSet: this._matchPatternSet,
              regexPatterns: this._regexPatterns,
            },
            aRequest
          );
          if (match) {
            let visitsCount = (this._visits.get(match.url) || 0) + 1;
            this._visits.set(match.url, visitsCount);
            this._totalVisits++;
            this._triggerHandler(aBrowser, {
              id: this.id,
              param: match,
              context: {
                visitsCount,
                totalVisitsCount: this._totalVisits,
                url: match.url,
                host: match.host,
                isAddressBarUrlNavigation,
              },
            });
          }
        }
      },
    },
  ],

  /**
   * Notifies the trigger handler once a page has loaded and declares that it's
   * about one item of a schema.org type that a message has in its params, in
   * any case since nothing else tells the message's author about a wrong one.
   * Reading that takes a query to the page, so this only runs while a message
   * uses it. Skips private windows.
   */
  [
    "pageKindRead",
    {
      id: "pageKindRead",
      _initialized: false,
      // The last page read in each browser. A load that never shows a page, like
      // a download, also stops with the page before still there.
      _pages: new WeakMap(),
      _triggerHandler: null,
      _types: new Set(),

      init(triggerHandler, types = []) {
        if (!this._initialized) {
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.addTabsProgressListener(this);
              }
            },
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.removeTabsProgressListener(this);
              }
            }
          );
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
        types.forEach(type => this._types.add(type));
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._pages = new WeakMap();
          this._triggerHandler = null;
          this._types = new Set();
        }
      },

      onStateChange(browser, webProgress, _request, flags) {
        const { currentURI } = browser;
        if (
          webProgress.isTopLevel &&
          flags & Ci.nsIWebProgressListener.STATE_STOP &&
          flags & Ci.nsIWebProgressListener.STATE_IS_NETWORK &&
          (currentURI.schemeIs("http") || currentURI.schemeIs("https"))
        ) {
          this._readKinds(browser).catch(console.error);
        }
      },

      async _readKinds(browser) {
        const page = browser.browsingContext?.currentWindowGlobal;
        if (!page || this._pages.get(browser) === page) {
          return;
        }
        this._pages.set(browser, page);
        let reader;
        try {
          reader = new lazy.StructuredMetadataReader(
            await page
              .getActor("PageExtractor")
              .getStructuredMetadata(undefined, { recordTelemetry: false })
          );
        } catch {
          // The page went away, or is an error page or a PDF.
          return;
        }
        for (const type of [...this._types]) {
          const items = reader.items.filter(
            item =>
              reader.depthOf(item) === 0 &&
              [item["@type"]]
                .flat()
                .some(
                  name =>
                    typeof name === "string" &&
                    lazy.schemaOrgName(name).toLowerCase() ===
                      type.toLowerCase()
                )
          );
          // A page can declare the same item more than once.
          if (new Set(items.map(item => item["@id"] ?? item)).size !== 1) {
            continue;
          }
          const pageFacts = items.reduce((facts, item) => ({
            ...item,
            ...facts,
          }));
          // Either can change during the read or an earlier type's message.
          if (
            !this._triggerHandler ||
            browser.browsingContext?.currentWindowGlobal !== page
          ) {
            return;
          }
          const result = await this._triggerHandler(browser, {
            context: { pageFacts, pageKind: type },
            id: this.id,
            param: { type },
          });
          if (result?.message?.id) {
            return;
          }
        }
      },
    },
  ],

  /**
   * Add a Places listener to notify the trigger handler whenever the user
   * either creates a bookmark folder or saves a bookmark in a user-created
   * folder. We don't need to differentiate between the two for targeting
   * purposes.
   *
   * Only fires once per Places notification. Does not fire if the active
   * browser window is a a private window (relevant if the user is managing
   * bookmarks in the Library window).
   */
  [
    "userBookmarkFolderActivity",
    {
      _initialized: false,
      _triggerHandler: null,

      init(triggerHandler) {
        if (!this._initialized) {
          this.handlePlacesEvents = this.handlePlacesEvents.bind(this);
          lazy.PlacesUtils.observers.addListener(
            ["bookmark-added"],
            this.handlePlacesEvents
          );
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          lazy.PlacesUtils.observers.removeListener(
            ["bookmark-added"],
            this.handlePlacesEvents
          );
          this._initialized = false;
          this._triggerHandler = null;
        }
      },

      handlePlacesEvents(aEvents) {
        const builtInFolders = [
          lazy.PlacesUtils.bookmarks.rootGuid,
          lazy.PlacesUtils.bookmarks.menuGuid,
          lazy.PlacesUtils.bookmarks.toolbarGuid,
          lazy.PlacesUtils.bookmarks.unfiledGuid,
          lazy.PlacesUtils.bookmarks.mobileGuid,
        ];

        // We only care about manually created bookmarks.
        const sourcesToIgnore = [
          lazy.PlacesUtils.bookmarks.SOURCES.IMPORT,
          lazy.PlacesUtils.bookmarks.SOURCES.RESTORE,
          lazy.PlacesUtils.bookmarks.SOURCES.RESTORE_ON_STARTUP,
          lazy.PlacesUtils.bookmarks.SOURCES.SYNC,
          lazy.PlacesUtils.bookmarks.SOURCES
            .SYNC_REPARENT_REMOVED_FOLDER_CHILDREN,
        ];

        const window = Services.wm.getMostRecentBrowserWindow();
        if (!window || isPrivateWindow(window)) {
          return;
        }
        const browser = window.gBrowser.selectedBrowser;

        for (let ev of aEvents) {
          if (ev.isTagging || sourcesToIgnore.includes(ev.source)) {
            continue;
          }

          if (
            ev.itemType === lazy.PlacesUtils.bookmarks.TYPE_FOLDER ||
            (ev.itemType === lazy.PlacesUtils.bookmarks.TYPE_BOOKMARK &&
              !builtInFolders.includes(ev.parentGuid))
          ) {
            this._triggerHandler(browser, {
              id: "userBookmarkFolderActivity",
            });

            // NB: Don't fire more than once per Places notification.
            break;
          }
        }
      },
    },
  ],

  /**
   * Add an observer notification to notify the trigger handler whenever the user
   * saves or updates a login via the login capture doorhanger.
   */
  [
    "newSavedLogin",
    {
      _initialized: false,
      _triggerHandler: null,

      /**
       * If the listener is already initialised, `init` will replace the trigger
       * handler.
       */
      init(triggerHandler) {
        if (!this._initialized) {
          Services.obs.addObserver(this, "LoginStats:NewSavedPassword");
          Services.obs.addObserver(this, "LoginStats:LoginUpdateSaved");
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          Services.obs.removeObserver(this, "LoginStats:NewSavedPassword");
          Services.obs.removeObserver(this, "LoginStats:LoginUpdateSaved");

          this._initialized = false;
          this._triggerHandler = null;
        }
      },

      observe(aSubject, aTopic) {
        if (aSubject.currentURI.asciiHost === "accounts.firefox.com") {
          // Don't notify about saved logins on the FxA login origin since this
          // trigger is used to promote login Sync and getting a recommendation
          // to enable Sync during the sign up process is a bad UX.
          return;
        }

        switch (aTopic) {
          case "LoginStats:NewSavedPassword": {
            this._triggerHandler(aSubject, {
              id: "newSavedLogin",
              context: { type: "save" },
            });
            break;
          }
          case "LoginStats:LoginUpdateSaved": {
            this._triggerHandler(aSubject, {
              id: "newSavedLogin",
              context: { type: "update" },
            });
            break;
          }
          default: {
            throw new Error(`Unexpected observer notification: ${aTopic}`);
          }
        }
      },
    },
  ],
  [
    "formAutofill",
    {
      id: "formAutofill",
      _initialized: false,
      _triggerHandler: null,
      _triggerDelay: 10000, // 10 second delay before triggering
      _topic: "formautofill-storage-changed",
      _events: ["add", "update", "notifyUsed"] /** @see AutofillRecords */,
      _collections: ["addresses", "creditCards"] /** @see AutofillRecords */,

      init(triggerHandler) {
        if (!this._initialized) {
          Services.obs.addObserver(this, this._topic);
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          Services.obs.removeObserver(this, this._topic);
          this._initialized = false;
          this._triggerHandler = null;
        }
      },

      observe(subject, topic, data) {
        const browser =
          Services.wm.getMostRecentBrowserWindow()?.gBrowser.selectedBrowser;
        if (
          !browser ||
          topic !== this._topic ||
          !subject.wrappedJSObject ||
          // Ignore changes caused by manual edits in the credit card/address
          // managers in about:preferences.
          browser.contentWindow?.gSubDialog?.dialogs.length
        ) {
          return;
        }
        let { sourceSync, collectionName } = subject.wrappedJSObject;
        // Ignore changes from sync and changes to untracked collections.
        if (sourceSync || !this._collections.includes(collectionName)) {
          return;
        }
        if (this._events.includes(data)) {
          let event = data;
          let type = collectionName;
          if (event === "notifyUsed") {
            event = "use";
          }
          if (type === "creditCards") {
            type = "card";
          }
          if (type === "addresses") {
            type = "address";
          }
          lazy.setTimeout(() => {
            if (
              this._initialized &&
              // Make sure the browser still exists and is still selected.
              browser.isConnectedAndReady &&
              browser ===
                Services.wm.getMostRecentBrowserWindow()?.gBrowser
                  .selectedBrowser
            ) {
              this._triggerHandler(browser, {
                id: this.id,
                context: { event, type },
              });
            }
          }, this._triggerDelay);
        }
      },
    },
  ],

  [
    "contentBlocking",
    {
      _initialized: false,
      _triggerHandler: null,
      _events: [],
      _sessionPageLoad: 0,
      onLocationChange: null,

      init(triggerHandler, params) {
        params.forEach(p => this._events.push(p));

        if (!this._initialized) {
          Services.obs.addObserver(this, "SiteProtection:ContentBlockingEvent");
          Services.obs.addObserver(
            this,
            "SiteProtection:ContentBlockingMilestone"
          );
          this.onLocationChange = this._onLocationChange.bind(this);
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.addTabsProgressListener(this);
              }
            },
            win => {
              if (!isPrivateWindow(win)) {
                win.gBrowser.removeTabsProgressListener(this);
              }
            }
          );

          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          Services.obs.removeObserver(
            this,
            "SiteProtection:ContentBlockingEvent"
          );
          Services.obs.removeObserver(
            this,
            "SiteProtection:ContentBlockingMilestone"
          );
          lazy.EveryWindow.unregisterCallback(this.id);
          this.onLocationChange = null;
          this._initialized = false;
        }
        this._triggerHandler = null;
        this._events = [];
        this._sessionPageLoad = 0;
      },

      observe(aSubject, aTopic) {
        switch (aTopic) {
          case "SiteProtection:ContentBlockingEvent": {
            const { browser, host, event } = aSubject.wrappedJSObject;
            if (this._events.filter(e => (e & event) === e).length) {
              this._triggerHandler(browser, {
                id: "contentBlocking",
                param: {
                  host,
                  type: event,
                },
                context: {
                  pageLoad: this._sessionPageLoad,
                },
              });
            }
            break;
          }
          case "SiteProtection:ContentBlockingMilestone":
            if (this._events.includes(aSubject.wrappedJSObject.event)) {
              this._triggerHandler(
                Services.wm.getMostRecentBrowserWindow().gBrowser
                  .selectedBrowser,
                {
                  id: "contentBlocking",
                  context: {
                    pageLoad: this._sessionPageLoad,
                  },
                  param: {
                    type: aSubject.wrappedJSObject.event,
                  },
                }
              );
            }
            break;
        }
      },

      _onLocationChange(
        aBrowser,
        aWebProgress,
        aRequest,
        aLocationURI,
        aFlags
      ) {
        // Some websites trigger redirect events after they finish loading even
        // though the location remains the same. This results in onLocationChange
        // events to be fired twice.
        const isSameDocument = !!(
          aFlags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT
        );
        if (
          ["http", "https"].includes(aLocationURI.scheme) &&
          aWebProgress.isTopLevel &&
          !isSameDocument
        ) {
          this._sessionPageLoad += 1;
        }
      },
    },
  ],

  [
    "captivePortalLogin",
    {
      id: "captivePortalLogin",
      _initialized: false,
      _triggerHandler: null,

      _shouldShowCaptivePortalVPNPromo() {
        return lazy.BrowserUtils.shouldShowVPNPromo();
      },

      init(triggerHandler) {
        if (!this._initialized) {
          Services.obs.addObserver(this, "captive-portal-login-success");
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      observe(aSubject, aTopic) {
        switch (aTopic) {
          case "captive-portal-login-success": {
            const browser = Services.wm.getMostRecentBrowserWindow();
            // The check is here rather than in init because some
            // folks leave their browsers running for a long time,
            // eg from before leaving on a plane trip to after landing
            // in the new destination, and the current region may have
            // changed since init time.
            if (browser && this._shouldShowCaptivePortalVPNPromo()) {
              this._triggerHandler(browser.gBrowser.selectedBrowser, {
                id: this.id,
              });
            }
            break;
          }
        }
      },

      uninit() {
        if (this._initialized) {
          this._triggerHandler = null;
          this._initialized = false;
          Services.obs.removeObserver(this, "captive-portal-login-success");
        }
      },
    },
  ],

  [
    "preferenceObserver",
    {
      id: "preferenceObserver",
      _initialized: false,
      _triggerHandler: null,
      _observedPrefs: [],

      init(triggerHandler, prefs) {
        if (!this._initialized) {
          this._triggerHandler = triggerHandler;
          this._initialized = true;
        }
        prefs.forEach(pref => {
          this._observedPrefs.push(pref);
          Services.prefs.addObserver(pref, this);
        });
      },

      observe(aSubject, aTopic, aData) {
        switch (aTopic) {
          case "nsPref:changed": {
            const browser = Services.wm.getMostRecentBrowserWindow();
            if (browser && this._observedPrefs.includes(aData)) {
              this._triggerHandler(browser.gBrowser.selectedBrowser, {
                id: this.id,
                param: {
                  type: aData,
                },
              });
            }
            break;
          }
        }
      },

      uninit() {
        if (this._initialized) {
          this._observedPrefs.forEach(pref =>
            Services.prefs.removeObserver(pref, this)
          );
          this._initialized = false;
          this._triggerHandler = null;
          this._observedPrefs = [];
        }
      },
    },
  ],
  [
    "nthTabClosed",
    {
      id: "nthTabClosed",
      _initialized: false,
      _triggerHandler: null,
      // Number of tabs the user closed this session
      _closedTabs: 0,

      init(triggerHandler) {
        this._triggerHandler = triggerHandler;
        if (!this._initialized) {
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              win.addEventListener("TabClose", this);
            },
            win => {
              win.removeEventListener("TabClose", this);
            }
          );
          this._initialized = true;
        }
      },
      handleEvent(event) {
        if (this._initialized) {
          if (!event.target.documentGlobal.gBrowser) {
            return;
          }
          const { gBrowser } = event.target.documentGlobal;
          // Programmatic tab closures (e.g., the 'close_current_tab'
          // Smart Window NL toolcall in Bug 2037624) may set
          // tab.smartWindowActionSource on the tab before removeTab()
          // to attribute the close. Callouts can target this via the
          // top-level 'actionSource' identifier in JEXL targeting.
          const tab = event.target;
          this._closedTabs++;
          this._triggerHandler(gBrowser.selectedBrowser, {
            id: this.id,
            context: {
              tabsClosedCount: this._closedTabs,
              currentTabsOpen: gBrowser.tabs.length,
              ...(tab.smartWindowActionSource && {
                actionSource: tab.smartWindowActionSource,
              }),
            },
          });
        }
      },
      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          this._closedTabs = 0;
        }
      },
    },
  ],
  [
    "nthTabOpened",
    {
      id: "nthTabOpened",
      _initialized: false,
      _triggerHandler: null,
      // Number of tabs the user opened this session
      _openTabs: 0,

      init(triggerHandler) {
        this._triggerHandler = triggerHandler;
        if (!this._initialized) {
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              win.addEventListener("TabOpen", this);
            },
            win => {
              win.removeEventListener("TabOpen", this);
            }
          );
          this._initialized = true;
        }
      },
      handleEvent(event) {
        if (this._initialized) {
          if (!event.target.documentGlobal.gBrowser) {
            return;
          }
          const { gBrowser } = event.target.documentGlobal;
          this._openTabs++;
          this._triggerHandler(gBrowser.selectedBrowser, {
            id: this.id,
            context: {
              tabsOpenedCount: this._openTabs,
              currentTabsOpen: gBrowser.tabs.length,
            },
          });
        }
      },
      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          this._openTabs = 0;
        }
      },
    },
  ],
  [
    "tabGroupCreated",
    {
      id: "tabGroupCreated",
      _initialized: false,
      _triggerHandler: null,
      // Number of tab groups the user created this session
      _tabGroupsCreated: 0,

      init(triggerHandler) {
        this._triggerHandler = triggerHandler;
        if (!this._initialized) {
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              win.addEventListener("TabGroupCreateDone", this);
            },
            win => {
              win.removeEventListener("TabGroupCreateDone", this);
            }
          );
          this._initialized = true;
        }
      },
      handleEvent(event) {
        if (this._initialized) {
          if (!event.target.documentGlobal.gBrowser) {
            return;
          }
          const { gBrowser } = event.target.documentGlobal;
          this._tabGroupsCreated++;
          this._triggerHandler(gBrowser.selectedBrowser, {
            id: this.id,
            context: {
              tabGroupsCreatedCount: this._tabGroupsCreated,
            },
          });
        }
      },
      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          this._tabGroupsCreated = 0;
        }
      },
    },
  ],
  [
    "tabGroupSaved",
    {
      id: "tabGroupSaved",
      _initialized: false,
      _triggerHandler: null,
      // Number of tab groups the user saved and closed this session
      _tabGroupsSaved: 0,

      init(triggerHandler) {
        this._triggerHandler = triggerHandler;
        if (!this._initialized) {
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              win.addEventListener("TabGroupSaved", this);
            },
            win => {
              win.removeEventListener("TabGroupSaved", this);
            }
          );
          this._initialized = true;
        }
      },
      handleEvent(event) {
        if (this._initialized) {
          if (!event.target.documentGlobal.gBrowser) {
            return;
          }
          const { gBrowser } = event.target.documentGlobal;
          this._tabGroupsSaved++;
          this._triggerHandler(gBrowser.selectedBrowser, {
            id: this.id,
            context: {
              tabGroupsSavedCount: this._tabGroupsSaved,
            },
          });
        }
      },
      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          this._tabGroupsSaved = 0;
        }
      },
    },
  ],
  [
    "tabGroupCollapsed",
    {
      id: "tabGroupCollapsed",
      _initialized: false,
      _triggerHandler: null,
      // Number of times the user collapsed a tab group this session
      _tabGroupsCollapsed: 0,

      init(triggerHandler) {
        this._triggerHandler = triggerHandler;
        if (!this._initialized) {
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              win.addEventListener("TabGroupCollapse", this);
            },
            win => {
              win.removeEventListener("TabGroupCollapse", this);
            }
          );
          this._initialized = true;
        }
      },
      handleEvent(event) {
        if (this._initialized) {
          if (!event.target.documentGlobal.gBrowser) {
            return;
          }
          const { gBrowser } = event.target.documentGlobal;
          this._tabGroupsCollapsed++;
          this._triggerHandler(gBrowser.selectedBrowser, {
            id: this.id,
            context: {
              tabGroupsCollapsedCount: this._tabGroupsCollapsed,
            },
          });
        }
      },
      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          this._tabGroupsCollapsed = 0;
        }
      },
    },
  ],
  [
    "activityAfterIdle",
    {
      id: "activityAfterIdle",
      _initialized: false,
      _triggerHandler: null,
      _idleService: null,
      // Optimization - only report idle state after one minute of idle time.
      // This represents a minimum idleForMilliseconds of 60000.
      _idleThreshold: 60,
      _idleSince: null,
      _quietSince: null,
      _awaitingVisibilityChange: false,
      // Fire the trigger 2 seconds after activity resumes to ensure user is
      // actively using the browser when it fires.
      _triggerDelay: 2000,
      _triggerTimeout: null,
      // We may get an idle notification immediately after waking from sleep.
      // The idle time in such a case will be the amount of time since the last
      // user interaction, which was before the computer went to sleep. We want
      // to ignore them in that case, so we ignore idle notifications that
      // happen within 1 second of the last wake notification.
      _wakeDelay: 1000,
      _lastWakeTime: null,
      _listenedEvents: ["visibilitychange", "TabClose", "TabAttrModified"],
      // When the OS goes to sleep or the process is suspended, we want to drop
      // the idle time, since the time between sleep and wake is expected to be
      // very long (e.g. overnight). Otherwise, this would trigger on the first
      // activity after waking/resuming, counting sleep as idle time. This
      // basically means each session starts with a fresh idle time.
      _observedTopics: [
        "sleep_notification",
        "suspend_process_notification",
        "wake_notification",
        "resume_process_notification",
        "mac_app_activate",
      ],

      get _isVisible() {
        return [...Services.wm.getEnumerator("navigator:browser")].some(
          win => !win.closed && !win.document?.hidden
        );
      },
      get _soundPlaying() {
        return [...Services.wm.getEnumerator("navigator:browser")].some(win =>
          win.gBrowser?.tabs.some(tab => !tab.closing && tab.soundPlaying)
        );
      },
      init(triggerHandler) {
        this._triggerHandler = triggerHandler;
        // Instantiate this here instead of with a lazy service getter so we can
        // stub it in tests (otherwise we'd have to wait up to 6 minutes for an
        // idle notification in certain test environments).
        if (!this._idleService) {
          this._idleService = Cc[
            "@mozilla.org/widget/useridleservice;1"
          ].getService(Ci.nsIUserIdleService);
        }
        if (
          !this._initialized &&
          !lazy.PrivateBrowsingUtils.permanentPrivateBrowsing
        ) {
          this._idleService.addIdleObserver(this, this._idleThreshold);
          for (let topic of this._observedTopics) {
            Services.obs.addObserver(this, topic);
          }
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              for (let ev of this._listenedEvents) {
                win.addEventListener(ev, this);
              }
            },
            win => {
              for (let ev of this._listenedEvents) {
                win.removeEventListener(ev, this);
              }
            }
          );
          if (!this._soundPlaying) {
            this._quietSince = Date.now();
          }
          this._initialized = true;
          this.log("Initialized: ", {
            idleTime: this._idleService.idleTime,
            quietSince: this._quietSince,
          });
        }
      },
      observe(subject, topic, data) {
        if (this._initialized) {
          this.log("Heard observer notification: ", {
            subject,
            topic,
            data,
            idleTime: this._idleService.idleTime,
            idleSince: this._idleSince,
            quietSince: this._quietSince,
            lastWakeTime: this._lastWakeTime,
          });
          switch (topic) {
            case "idle": {
              const now = Date.now();
              // Use the data (idle time in seconds) that nsUserIdleService is
              // supposed to give us (reading subject.idleTime may trigger a
              // new system call with different results).
              const idleTimeSec = parseInt(data, 10);
              if (isNaN(idleTimeSec)) {
                throw new Error(
                  `Idle observer notification received with invalid data: ${data}`
                );
              }
              // If the idle notification is within 1 second of the last wake
              // notification, ignore it. We do this to avoid counting time the
              // computer spent asleep as "idle time"
              const isImmediatelyAfterWake =
                this._lastWakeTime &&
                now - this._lastWakeTime < this._wakeDelay;
              if (!isImmediatelyAfterWake) {
                this._idleSince = now - idleTimeSec * 1000;
              }
              break;
            }
            case "active":
              // Trigger when user returns from being idle.
              if (this._isVisible) {
                this._onActive();
                this._idleSince = null;
                this._lastWakeTime = null;
              } else if (this._idleSince) {
                // If the window is not visible, we want to wait until it is
                // visible before triggering.
                this._awaitingVisibilityChange = true;
              }
              break;
            // OS/process notifications
            case "wake_notification":
            case "resume_process_notification":
            case "mac_app_activate":
              this._lastWakeTime = Date.now();
            // Fall through to reset idle time.
            default:
              this._idleSince = null;
          }
        }
      },
      handleEvent(event) {
        if (this._initialized) {
          switch (event.type) {
            case "visibilitychange":
              if (this._awaitingVisibilityChange && this._isVisible) {
                this._onActive();
                this._idleSince = null;
                this._lastWakeTime = null;
                this._awaitingVisibilityChange = false;
              }
              break;
            case "TabAttrModified":
              // Listen for DOMAudioPlayback* events.
              if (!event.detail?.changed?.includes("soundplaying")) {
                break;
              }
            // fall through
            case "TabClose":
              this.log("Tab sound changed: ", {
                event,
                idleTime: this._idleService.idleTime,
                idleSince: this._idleSince,
                quietSince: this._quietSince,
              });
              // Maybe update time if a tab closes with sound playing.
              if (this._soundPlaying) {
                this._quietSince = null;
              } else if (!this._quietSince) {
                this._quietSince = Date.now();
              }
          }
        }
      },
      _onActive() {
        this.log("User is active: ", {
          idleTime: this._idleService.idleTime,
          idleSince: this._idleSince,
          quietSince: this._quietSince,
          lastWakeTime: this._lastWakeTime,
        });
        if (this._idleSince && this._quietSince) {
          const win = Services.wm.getMostRecentBrowserWindow();
          if (win && !isPrivateWindow(win) && !this._triggerTimeout) {
            // Time since the most recent user interaction/audio playback,
            // reported as the number of milliseconds the user has been idle.
            const idleForMilliseconds =
              Date.now() - Math.max(this._idleSince, this._quietSince);
            this._triggerTimeout = lazy.setTimeout(() => {
              this._triggerHandler(win.gBrowser.selectedBrowser, {
                id: this.id,
                context: { idleForMilliseconds },
              });
              this._triggerTimeout = null;
            }, this._triggerDelay);
          }
        }
      },
      uninit() {
        if (this._initialized) {
          this._idleService.removeIdleObserver(this, this._idleThreshold);
          for (let topic of this._observedTopics) {
            Services.obs.removeObserver(this, topic);
          }
          lazy.EveryWindow.unregisterCallback(this.id);
          lazy.clearTimeout(this._triggerTimeout);
          this._triggerTimeout = null;
          this._initialized = false;
          this._triggerHandler = null;
          this._idleSince = null;
          this._quietSince = null;
          this._lastWakeTime = null;
          this._awaitingVisibilityChange = false;
          this.log("Uninitialized");
        }
      },
      log(...args) {
        lazy.log.debug("Idle trigger :>>", ...args);
      },

      QueryInterface: ChromeUtils.generateQI([
        "nsIObserver",
        "nsISupportsWeakReference",
      ]),
    },
  ],
  [
    "pdfJsFeatureCalloutCheck",
    {
      id: "pdfJsFeatureCalloutCheck",
      _initialized: false,
      _triggerHandler: null,
      _callouts: new WeakMap(),

      init(triggerHandler) {
        if (!this._initialized) {
          this.onLocationChange = this.onLocationChange.bind(this);
          this.onStateChange = this.onLocationChange;
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              this.onBrowserWindow(win);
              win.addEventListener("TabSelect", this);
              win.addEventListener("TabClose", this);
              win.addEventListener("SSTabRestored", this);
              win.gBrowser.addTabsProgressListener(this);
            },
            win => {
              win.removeEventListener("TabSelect", this);
              win.removeEventListener("TabClose", this);
              win.removeEventListener("SSTabRestored", this);
              win.gBrowser.removeTabsProgressListener(this);
            }
          );
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          for (let key of ChromeUtils.nondeterministicGetWeakMapKeys(
            this._callouts
          )) {
            const item = this._callouts.get(key);
            if (item) {
              item.callout.endTour(true);
              item.cleanup();
              this._callouts.delete(key);
            }
          }
        }
      },

      async showFeatureCalloutTour(win, browser, panelId, context) {
        const result = await this._triggerHandler(browser, {
          id: "pdfJsFeatureCalloutCheck",
          context,
        });
        if (lazy.ASRouterTargeting.getMessageTriggers(result.message).length) {
          const callout = lazy.FeatureCalloutBroker.showCustomFeatureCallout(
            {
              win,
              browser,
              pref: {
                name:
                  result.message.content?.tour_pref_name ??
                  "browser.pdfjs.feature-tour",
                defaultValue: result.message.content?.tour_pref_default_value,
              },
              location: "pdfjs",
              theme: { preset: "pdfjs", simulateContent: true },
              cleanup: () => {
                this._callouts.delete(win);
              },
            },
            result.message
          );
          if (callout) {
            callout.panelId = panelId;
            this._callouts.set(win, callout);
          }
        }
      },

      onLocationChange(browser) {
        const tabbrowser = browser.getTabBrowser();
        if (browser !== tabbrowser.selectedBrowser) {
          return;
        }
        const win = tabbrowser.documentGlobal;
        const tab = tabbrowser.selectedTab;
        const existingCallout = this._callouts.get(win);
        const isPDFJS =
          browser.contentPrincipal.originNoSuffix === "resource://pdf.js";
        if (
          existingCallout &&
          (existingCallout.panelId !== tab.linkedPanel || !isPDFJS)
        ) {
          existingCallout.callout.endTour(true);
          existingCallout.cleanup();
        }
        if (!this._callouts.has(win) && isPDFJS) {
          this.showFeatureCalloutTour(win, browser, tab.linkedPanel, {
            source: "open",
          });
        }
      },

      handleEvent(event) {
        const tab = event.target;
        const win = tab.documentGlobal;
        const { gBrowser } = win;
        if (!gBrowser) {
          return;
        }
        switch (event.type) {
          case "SSTabRestored":
            if (tab !== gBrowser.selectedTab) {
              return;
            }
          // fall through
          case "TabSelect": {
            const browser = gBrowser.getBrowserForTab(tab);
            const existingCallout = this._callouts.get(win);
            const isPDFJS =
              browser.contentPrincipal.originNoSuffix === "resource://pdf.js";
            if (
              existingCallout &&
              (existingCallout.panelId !== tab.linkedPanel || !isPDFJS)
            ) {
              existingCallout.callout.endTour(true);
              existingCallout.cleanup();
            }
            if (!this._callouts.has(win) && isPDFJS) {
              this.showFeatureCalloutTour(win, browser, tab.linkedPanel, {
                source: "open",
              });
            }
            break;
          }
          case "TabClose": {
            const existingCallout = this._callouts.get(win);
            if (
              existingCallout &&
              existingCallout.panelId === tab.linkedPanel
            ) {
              existingCallout.callout.endTour(true);
              existingCallout.cleanup();
            }
            break;
          }
        }
      },

      onBrowserWindow(win) {
        this.onLocationChange(win.gBrowser.selectedBrowser);
      },
    },
  ],
  [
    "newtabFeatureCalloutCheck",
    {
      id: "newtabFeatureCalloutCheck",
      _initialized: false,
      _triggerHandler: null,
      _callouts: new WeakMap(),

      init(triggerHandler) {
        if (!this._initialized) {
          this.onLocationChange = this.onLocationChange.bind(this);
          this.onStateChange = this.onLocationChange;
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              this.onBrowserWindow(win);
              win.addEventListener("TabSelect", this);
              win.addEventListener("TabClose", this);
              win.addEventListener("SSTabRestored", this);
              win.gBrowser.addTabsProgressListener(this);
            },
            win => {
              win.removeEventListener("TabSelect", this);
              win.removeEventListener("TabClose", this);
              win.removeEventListener("SSTabRestored", this);
              win.gBrowser.removeTabsProgressListener(this);
            }
          );
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          for (let key of ChromeUtils.nondeterministicGetWeakMapKeys(
            this._callouts
          )) {
            const item = this._callouts.get(key);
            if (item) {
              item.callout.endTour(true);
              item.cleanup();
              this._callouts.delete(key);
            }
          }
        }
      },

      async showFeatureCalloutTour(win, browser, panelId, context) {
        const result = await this._triggerHandler(browser, {
          id: "newtabFeatureCalloutCheck",
          context,
        });
        if (lazy.ASRouterTargeting.getMessageTriggers(result.message).length) {
          const callout = lazy.FeatureCalloutBroker.showCustomFeatureCallout(
            {
              win,
              browser,
              pref: {
                name:
                  result.message.content?.tour_pref_name ??
                  "browser.newtab.feature-tour",
                defaultValue: result.message.content?.tour_pref_default_value,
              },
              location: "newtab",
              theme: { preset: "newtab", simulateContent: true },
              cleanup: () => {
                this._callouts.delete(win);
              },
            },
            result.message
          );
          if (callout) {
            callout.panelId = panelId;
            this._callouts.set(win, callout);
          }
        }
      },

      onLocationChange(browser) {
        const tabbrowser = browser.getTabBrowser();
        if (browser !== tabbrowser.selectedBrowser) {
          return;
        }
        const win = tabbrowser.documentGlobal;
        const tab = tabbrowser.selectedTab;
        const existingCallout = this._callouts.get(win);
        const isNewtabOrHome =
          browser.currentURI.spec.startsWith("about:home") ||
          (browser.currentURI.spec.startsWith("about:newtab") &&
            lazy.newtabPageEnabled);
        if (
          existingCallout &&
          (existingCallout.panelId !== tab.linkedPanel || !isNewtabOrHome)
        ) {
          existingCallout.callout.endTour(true);
          existingCallout.cleanup();
        }
        if (!this._callouts.has(win) && isNewtabOrHome && tab.linkedPanel) {
          this.showFeatureCalloutTour(win, browser, tab.linkedPanel, {
            source: "open",
          });
        }
      },

      handleEvent(event) {
        const tab = event.target;
        const win = tab.documentGlobal;
        const { gBrowser } = win;
        if (!gBrowser) {
          return;
        }
        switch (event.type) {
          case "SSTabRestored":
            if (tab !== gBrowser.selectedTab) {
              return;
            }
          // fall through
          case "TabSelect": {
            const browser = gBrowser.getBrowserForTab(tab);
            const existingCallout = this._callouts.get(win);
            const isNewtabOrHome =
              browser.currentURI.spec.startsWith("about:home") ||
              (browser.currentURI.spec.startsWith("about:newtab") &&
                lazy.newtabPageEnabled);
            if (
              existingCallout &&
              (existingCallout.panelId !== tab.linkedPanel || !isNewtabOrHome)
            ) {
              existingCallout.callout.endTour(true);
              existingCallout.cleanup();
            }
            if (!this._callouts.has(win) && isNewtabOrHome) {
              this.showFeatureCalloutTour(win, browser, tab.linkedPanel, {
                source: "open",
              });
            }
            break;
          }
          case "TabClose": {
            const existingCallout = this._callouts.get(win);
            if (
              existingCallout &&
              existingCallout.panelId === tab.linkedPanel
            ) {
              existingCallout.callout.endTour(true);
              existingCallout.cleanup();
            }
            break;
          }
        }
      },

      onBrowserWindow(win) {
        this.onLocationChange(win.gBrowser.selectedBrowser);
      },
    },
  ],
  [
    "elementClicked",
    {
      id: "elementClicked",
      _initialized: false,
      _triggerHandler: null,
      _elementIds: [],

      init(triggerHandler, elementIds) {
        elementIds.forEach(elementId => this._elementIds.push(elementId));
        if (!this._initialized) {
          this._triggerHandler = triggerHandler;
          this._initialized = true;

          const eventTypes = ["click", "keypress"];

          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              eventTypes.forEach(eventType => {
                win.document.addEventListener(eventType, this, true);
              });
            },
            win => {
              eventTypes.forEach(eventType => {
                win.document.removeEventListener(eventType, this, true);
              });
            }
          );
        }
      },

      handleEvent(event) {
        if (event.type === "click" && event.button !== 0) {
          // exit early if this is a right click
          return;
        } else if (
          event.type === "keypress" &&
          event.key !== " " &&
          event.key !== "Enter"
        ) {
          // exit early if this is a keypress and the keypress is not with enter or space
          return;
        }

        const clickedElement = event.target;
        const win = event.target.documentGlobal;

        // only fire if the element ID is in the params of the trigger in one of our messages
        if (
          clickedElement?.id &&
          this._elementIds.includes(clickedElement.id)
        ) {
          // don't proceed if the event didn't happen in the active window
          const isCurrentWindow =
            win === Services.wm.getMostRecentBrowserWindow();
          if (isCurrentWindow) {
            this._triggerHandler(win.gBrowser.selectedBrowser, {
              id: this.id,
              context: {
                elementId: clickedElement.id,
              },
              param: {
                type: clickedElement.id,
              },
            });
          }
        }
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          this._initialized = false;
          this._triggerHandler = null;
          this._elementIds = [];
        }
      },
    },
  ],
  [
    "splitViewUsed",
    {
      id: "splitViewUsed",
      _initialized: false,
      _triggerHandler: null,
      _visits: new Map(),

      init(triggerHandler) {
        if (!this._initialized) {
          lazy.EveryWindow.registerCallback(
            this.id,
            win => {
              win.addEventListener("SplitViewCreated", this);
              win.addEventListener("TabSplitViewActivate", this);
              win.addEventListener("TabSplitViewDeactivate", this);
            },
            win => {
              win.removeEventListener("SplitViewCreated", this);
              win.removeEventListener("TabSplitViewActivate", this);
              win.removeEventListener("TabSplitViewDeactivate", this);
              this._clearVisit(win);
            }
          );
          this._initialized = true;
        }
        this._triggerHandler = triggerHandler;
      },

      uninit() {
        if (this._initialized) {
          lazy.EveryWindow.unregisterCallback(this.id);
          for (const visit of this._visits.values()) {
            if (visit.timerId !== undefined) {
              lazy.clearTimeout(visit.timerId);
            }
          }
          this._visits.clear();
          this._initialized = false;
          this._triggerHandler = null;
        }
      },

      _clearVisit(win) {
        const visit = this._visits.get(win);
        if (visit?.timerId !== undefined) {
          lazy.clearTimeout(visit.timerId);
        }
        this._visits.delete(win);
      },

      handleEvent(event) {
        const win = event.target.documentGlobal;
        if (!win || isPrivateWindow(win)) {
          return;
        }
        if (event.type === "SplitViewCreated") {
          // Tracks how many distinct Split Views the user has created, for
          // message targeting (e.g. to skip messaging the first time a split view is
          // used or created in a session).
          // Kept separate from the continuous-use timer below, so briefly
          // switching away from and back to an existing Split View doesn't
          // inflate this count.
          Services.prefs.setIntPref(
            "browser.tabs.splitview.trigger.createCount",
            lazy.splitViewCreateCount + 1
          );
        } else if (event.type === "TabSplitViewActivate") {
          // Don't restart the timer if one is already pending for this
          // window, e.g. when the user switches between tabs within the same
          // Split View, and don't fire again if we already fired during this
          // visit.
          const existing = this._visits.get(win);
          if (existing?.timerId !== undefined || existing?.fired) {
            return;
          }
          const visit = { timerId: undefined, fired: false };
          visit.timerId = lazy.setTimeout(() => {
            visit.timerId = undefined;

            const browser = win.gBrowser.selectedBrowser;
            if (
              !browser ||
              !this._triggerHandler ||
              win !== lazy.BrowserWindowTracker.getTopWindow()
            ) {
              return;
            }

            visit.fired = true;
            this._triggerHandler(browser, {
              id: this.id,
              context: { splitViewCreateCount: lazy.splitViewCreateCount },
            });
          }, lazy.splitViewTriggerDelay);
          this._visits.set(win, visit);
        } else if (event.type === "TabSplitViewDeactivate") {
          // Leaving Split View ends the current visit; a later return starts
          // a fresh visit with its own timer, but does not affect the create
          // count since no new Split View was created.
          this._clearVisit(win);
        }
      },
    },
  ],
  [
    "searchRefinement",
    {
      /**
       * Fires when the user refines an organic search from the search box on
       * a search engine results page, once the results have loaded and the
       * new search terms are shown in the address bar.
       */
      id: "searchRefinement",
      _initialized: false,
      _triggerHandler: null,
      // WeakMap<browser, string> of the search terms of the last results page
      // loaded in each browser.
      _lastSearchTerms: null,

      init(triggerHandler) {
        this._triggerHandler = triggerHandler;
        if (!this._initialized) {
          this._lastSearchTerms = new WeakMap();
          Services.obs.addObserver(this, "reported-page-with-impression");
          this._initialized = true;
        }
      },

      uninit() {
        if (this._initialized) {
          Services.obs.removeObserver(this, "reported-page-with-impression");
          this._initialized = false;
          this._triggerHandler = null;
          this._lastSearchTerms = null;
        }
      },

      observe(subject) {
        const data = subject?.wrappedJSObject;
        if (!data?.browser) {
          return;
        }
        const { browser, impressionInfo } = data;
        const win = browser.documentGlobal;
        const { persist } = win.gURLBar.getBrowserState(browser);
        const searchTerms = persist?.searchTerms;
        const previousSearchTerms = this._lastSearchTerms.get(browser);
        this._lastSearchTerms.set(browser, searchTerms);

        if (
          impressionInfo.source ===
            lazy.SearchSERPTelemetryUtils.INCONTENT_SOURCES.SEARCHBOX &&
          searchTerms &&
          searchTerms !== previousSearchTerms &&
          // If the user presses Enter in the search box but no new results page loads,
          // the search box source stays stored. A later reload or history navigation
          // could then be falsely reported as a search box refinement. Ignore those
          // loads so they don't fire the trigger.
          !(
            browser.webProgress.loadType &
            (Ci.nsIDocShell.LOAD_CMD_HISTORY | Ci.nsIDocShell.LOAD_CMD_RELOAD)
          ) &&
          !impressionInfo.searchMode &&
          !impressionInfo.tagged &&
          persist?.shouldPersist
        ) {
          this._triggerHandler(browser, {
            id: this.id,
            context: {
              provider: impressionInfo.provider,
            },
          });
        }
      },
    },
  ],
  [
    "messagesLoaded",
    {
      /**
       * This trigger does not actually listen for any events. It's triggered
       * imperatively by ASRouter when messages are loaded. It is mainly
       * intended to provide a baseline for reach experiments, since almost
       * everyone will trigger it very quickly. We track its state here, because
       * we don't want it to fire if there aren't any messages using it.
       */
      id: "messagesLoaded",
      initialized: false,
      init() {
        this.initialized = true;
      },
      uninit() {
        this.initialized = false;
      },
    },
  ],
  [
    "nimbusUpdate",
    {
      /**
       * This trigger does not actually listen for any events. It's triggered
       * imperatively by ASRouter from _onExperimentEnrollmentsUpdated() after
       * loading messages from the messaging-experiments provider. We track its
       * state here, because we don't want it to fire if there aren't any
       * messages using it.
       */
      id: "nimbusUpdate",
      initialized: false,
      init() {
        this.initialized = true;
      },
      uninit() {
        this.initialized = false;
      },
    },
  ],
]);
