/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BreachAlertStorage: "resource://gre/modules/BreachAlertStore.sys.mjs",
  BreachAlertsData:
    "moz-src:///toolkit/components/passwordmgr/BreachAlertsData.sys.mjs",
  FX_MONITOR_OAUTH_CLIENT_ID: "resource://gre/modules/FxAccountsCommon.sys.mjs",
  ONLOGIN_NOTIFICATION: "resource://gre/modules/FxAccountsCommon.sys.mjs",
  ONVERIFIED_NOTIFICATION: "resource://gre/modules/FxAccountsCommon.sys.mjs",
  ONLOGOUT_NOTIFICATION: "resource://gre/modules/FxAccountsCommon.sys.mjs",
  ON_PRELOGOUT_NOTIFICATION: "resource://gre/modules/FxAccountsCommon.sys.mjs",
  ON_ACCOUNT_STATE_CHANGE_NOTIFICATION:
    "resource://gre/modules/FxAccountsCommon.sys.mjs",
  ON_PROFILE_CHANGE_NOTIFICATION:
    "resource://gre/modules/FxAccountsCommon.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "log", () => {
  return console.createInstance({
    maxLogLevel: "Warn",
    logModule: "BreachedStatus",
  });
});

ChromeUtils.defineLazyGetter(lazy, "fxAccounts", () => {
  return ChromeUtils.importESModule(
    "resource://gre/modules/FxAccounts.sys.mjs"
  ).getFxAccountsSingleton();
});

const BREACH_ALERTS_PREF = "browser.urlbar.trustPanel.breachAlerts";
const MONITOR_ALERTS_FEATURE_GATE_PREF =
  "browser.urlbar.trustPanel.monitorAlerts.featureGate";
/** Can be used e.g. to test against the Monitor staging environment */
const MONITOR_API_BASE_PREF = "browser.urlbar.trustPanel.monitorAlerts.apiBase";

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "breachAlertsEnabled",
  BREACH_ALERTS_PREF,
  false
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "monitorAlertsEnabled",
  MONITOR_ALERTS_FEATURE_GATE_PREF,
  false
);

/**
 * Time until the user's fetched breaches are considered stale
 */
const USER_BREACHES_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * @type {BreachedStatus | null}
 */
let gBreachedStatus = null;

/**
 * Get the BreachedStatus Singleton
 *
 * @returns {BreachedStatus}
 */
export function getBreachedStatus() {
  return (gBreachedStatus ??= new BreachedStatus());
}

/**
 * `browser-idle-startup` entry point, which can't call functions directly — they must be methods on objects
 */
export const BreachedStatusStartup = {
  init() {
    getBreachedStatus().init();
  },
};

/**
 * Keep track of whether the user is affected by breaches
 *
 * This is a Singleton so that we only fetch the data once,
 * rather than once per window. Use [[getBreachedStatus]] to
 * get an instance.
 */
class BreachedStatus {
  #breachAlertsData = new lazy.BreachAlertsData();

  /**
   * All the data we need to determine the user's breached status for any given
   * site.
   *
   * @type {{
   *   monitorDataUnavailable: boolean,
   *   userBreaches: Map<string, Array<{ email: string, resolvedDataClasses: string[] }>> | null,
   *   userBreachesFetchedAt: number | null,
   * }}
   */
  #data = this.#getEmptyData();

  /**
   * @type {{ userBreachesWithMetadata: object[] | null }}
   */
  #derivedData = {
    /**
     * Data derived from `#data` plus `#breachAlertsData`, so it has to be dropped
     * whenever either of those changes.
     */
    userBreachesWithMetadata: null,
  };

  /**
   * @type {Promise<void> | null}
   */
  #refreshPromise = null;

  /**
   * @type {Set<Function>}
   */
  #refreshListeners = new Set();

  /**
   * Counter to prevent older refresh calls from overwriting the data from later
   * calls if they take longer to resolve.
   *
   * @type {number}
   */
  #dataGeneration = 0;

  /**
   * `fxAccounts`' caches the attached OAuth clients, so if we want to know
   * whether the user has used Monitor, we'll have to bypass that cache
   * after the user's Mozilla Account changes.
   *
   * @type {boolean}
   */
  #invalidateOauthClientCache = false;

  /**
   * @type {AbortController | null}
   */
  #monitorRequestController = null;

  #breachAlertStoragePromise = null;
  #initialized = false;

  #topics = [
    lazy.ONLOGIN_NOTIFICATION,
    lazy.ONVERIFIED_NOTIFICATION,
    lazy.ONLOGOUT_NOTIFICATION,
    lazy.ON_PRELOGOUT_NOTIFICATION,
    lazy.ON_ACCOUNT_STATE_CHANGE_NOTIFICATION,
    lazy.ON_PROFILE_CHANGE_NOTIFICATION,
  ];

  init() {
    if (this.#initialized) {
      return;
    }
    this.#initialized = true;

    for (const topic of this.#topics) {
      Services.obs.addObserver(this, topic);
    }
    Services.prefs.addObserver(BREACH_ALERTS_PREF, this);
    Services.prefs.addObserver(MONITOR_ALERTS_FEATURE_GATE_PREF, this);
    this.#breachAlertsData
      .subscribe(() => {
        this.#derivedData.userBreachesWithMetadata = null;
        this.refresh();
      })
      .catch(ex => {
        lazy.log.error("Failed to subscribe to breach data updates:", ex);
      });

    this.refresh();
  }

  /**
   * Forgets everything loaded so far, e.g. between tests that replace the data
   * source.
   */
  resetForTests() {
    this.#monitorRequestController?.abort();
    this.#dataGeneration++;
    this.#invalidateOauthClientCache = false;
    this.#refreshPromise = null;
    this.#data = this.#getEmptyData();
    this.#derivedData.userBreachesWithMetadata = null;
  }

  invalidateUserBreachesForTests() {
    if (this.#data.userBreachesFetchedAt !== null) {
      this.#data.userBreachesFetchedAt =
        Date.now() - USER_BREACHES_MAX_AGE_MS - 1;
    }
  }

  #isMonitorAlertsEnabled() {
    return lazy.monitorAlertsEnabled;
  }

  #getEmptyData() {
    return {
      monitorDataUnavailable: false,
      userBreaches: null,
      userBreachesFetchedAt: null,
    };
  }

  /**
   * Called by `Services.obs` thanks to the `addObserver` calls in this.init.
   *
   * @param {nsISupports} subject
   * @param {string} topic
   * @param {string} [data]
   */
  observe(subject, topic, data) {
    switch (topic) {
      case "nsPref:changed":
        if (
          data === MONITOR_ALERTS_FEATURE_GATE_PREF ||
          data === BREACH_ALERTS_PREF
        ) {
          this.refresh();
        }
        return;
      case lazy.ON_PRELOGOUT_NOTIFICATION:
      case lazy.ONLOGOUT_NOTIFICATION:
        this.#invalidateOauthClientCache = true;
        this.#monitorRequestController?.abort();
        this.#clear();
        return;
      case lazy.ONLOGIN_NOTIFICATION:
      case lazy.ONVERIFIED_NOTIFICATION:
        this.refresh();
        return;
      case lazy.ON_ACCOUNT_STATE_CHANGE_NOTIFICATION:
      case lazy.ON_PROFILE_CHANGE_NOTIFICATION:
        this.#monitorRequestController?.abort();
        this.#clear();
        this.#invalidateOauthClientCache = true;
        this.refresh();
        return;

      default:
        this.refresh();
    }
  }

  #clear() {
    this.#dataGeneration++;
    this.#data = this.#getEmptyData();
    this.#derivedData.userBreachesWithMetadata = null;
  }

  /**
   * Ensure we have the latest data to determine whether the user might have been involved in a data breach.
   *
   * @returns {Promise<void>}
   */
  async refresh() {
    const dataGeneration = this.#dataGeneration;
    const refreshPromise = this.#loadData(dataGeneration)
      .catch(ex => {
        if (dataGeneration !== this.#dataGeneration) {
          return;
        }
        lazy.log.error("Failed to refresh breach data:", ex);
        this.#data.monitorDataUnavailable = true;
      })
      .finally(() => {
        if (this.#refreshPromise !== refreshPromise) {
          return;
        }
        this.#refreshPromise = null;
        for (const listener of this.#refreshListeners) {
          try {
            listener();
          } catch (ex) {
            lazy.log.error("BreachedStatus subscriber callback failed:", ex);
          }
        }
      });
    this.#refreshPromise = refreshPromise;
    return refreshPromise;
  }

  /**
   * Add a callback that's called when the data to determine the user's breached status has been refreshed
   *
   * @param {Function} callback
   * @returns {Function} A function to unsubscribe the given callback
   */
  subscribe(callback) {
    this.#refreshListeners.add(callback);
    return () => this.#refreshListeners.delete(callback);
  }

  /**
   * @param {Map<string, Array<{ email: string, resolvedDataClasses: string[] }>> | null} userBreaches
   */
  #setUserBreaches(userBreaches) {
    this.#data.userBreaches = userBreaches;
    this.#data.userBreachesFetchedAt = userBreaches ? Date.now() : null;
    this.#derivedData.userBreachesWithMetadata = null;
  }

  #areUserBreachesStale() {
    return (
      this.#data.userBreachesFetchedAt !== null &&
      Date.now() - this.#data.userBreachesFetchedAt > USER_BREACHES_MAX_AGE_MS
    );
  }

  async #loadData(dataGeneration) {
    if (!lazy.breachAlertsEnabled) {
      return;
    }

    const hasMonitorAccount = await this.#fetchHasMonitorAccount();
    if (dataGeneration !== this.#dataGeneration) {
      return;
    }

    if (!this.#isMonitorAlertsEnabled() || !hasMonitorAccount) {
      this.#data.monitorDataUnavailable = false;
      this.#setUserBreaches(null);
      return;
    }

    if (this.#data.userBreaches && !this.#areUserBreachesStale()) {
      return;
    }

    let accessToken;
    try {
      accessToken = await lazy.fxAccounts.getOAuthToken({ service: "monitor" });
    } catch (ex) {
      if (dataGeneration !== this.#dataGeneration) {
        return;
      }
      lazy.log.warn(`Could not obtain an OAuth token for Mozilla Monitor.`);
      this.#data.monitorDataUnavailable = false;
      this.#setUserBreaches(null);
      return;
    }

    const controller = new AbortController();
    this.#monitorRequestController?.abort();
    this.#monitorRequestController = controller;
    try {
      const response = await fetch(
        `${Services.prefs.getStringPref(MONITOR_API_BASE_PREF)}/user/breaches`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          signal: controller.signal,
        }
      );
      if (!response.ok) {
        throw new Error(
          `[${response.status} ${response.statusText}] ${await response.text()}`
        );
      }
      const breachedAccounts = await response.json();
      if (dataGeneration !== this.#dataGeneration) {
        return;
      }
      this.#setUserBreaches(
        new Map(
          breachedAccounts.map(breachedAccount => [
            breachedAccount.id,
            breachedAccount.breachedAccounts,
          ])
        )
      );
      this.#data.monitorDataUnavailable = false;
    } catch (ex) {
      if (
        ex?.name === "AbortError" ||
        dataGeneration !== this.#dataGeneration
      ) {
        return;
      }
      lazy.log.warn("Failed to fetch the user's Monitor breaches:", ex);
      this.#data.monitorDataUnavailable = true;
    } finally {
      if (this.#monitorRequestController === controller) {
        this.#monitorRequestController = null;
      }
    }
  }

  /**
   * Find a breach that affects the given site/host
   *
   * @param {string} site The hostname to check for breaches
   * @returns {Promise<
   *   | { status: "disabled"; }
   *   | { status: "pending"; }
   *   | { status: "breached"; applicableBreaches: Array<{ Name: string; }>; }
   *   | { status: "affected"; applicableBreaches: Array<{ Name: string; }>; affectedEmails: string[]; }
   *   | { status: "resolved"; applicableBreaches: Array<{ Name: string; }>; }
   *   | { status: "unaffected"; }
   *   | { status: "not-breached"; }
   * >}
   */
  async getForSite(site) {
    if (!site) {
      return { status: "not-breached" };
    }

    if (!lazy.breachAlertsEnabled) {
      return { status: "disabled" };
    }

    // If we're currently refreshing the user's data (e.g. because they signed in/out),
    // don't show breach alerts to make sure we're not showing a previous user's data.
    // (Also don't block on loading the data, since that would delay the shield icon
    // in the address bar, or the Trust Panel contents.)
    if (this.#refreshPromise) {
      return { status: "pending" };
    }

    const dataGeneration = this.#dataGeneration;

    // When the cached user breach data is stale, revalidate it in the background
    // (but keep serving the stale data in the meantime):
    if (this.#areUserBreachesStale()) {
      this.refresh();
    }

    const hasMonitor = await this.#fetchHasMonitorAccount();
    if (dataGeneration !== this.#dataGeneration) {
      return this.getForSite(site);
    }

    if (hasMonitor && !this.#isMonitorAlertsEnabled()) {
      // When Monitor-specific UI isn't enabled yet, don't suggest Monitor to
      // users who already use it.
      return { status: "disabled" };
    }

    const breaches = await this.#breachAlertsData.getAllBreaches();
    if (breaches.length === 0) {
      return { status: "disabled" };
    }

    if (!hasMonitor) {
      const applicableBreaches = await this.#getApplicableBreaches(
        site,
        breaches
      );
      return applicableBreaches.length
        ? { status: "breached", applicableBreaches }
        : { status: "not-breached" };
    }

    if (dataGeneration !== this.#dataGeneration) {
      return this.getForSite(site);
    }

    const { userBreaches, monitorDataUnavailable } = this.#data;
    if (!userBreaches || monitorDataUnavailable) {
      return { status: "disabled" };
    }

    const userBreachesWithMetadata = this.#joinWithBreachMetadata(
      breaches,
      userBreaches
    );
    const applicableUserBreaches = await this.#getApplicableBreaches(
      site,
      userBreachesWithMetadata,
      { recentOnly: false }
    );
    const unresolvedUserBreaches = applicableUserBreaches.filter(
      breach => !isBreachResolved(breach)
    );
    if (unresolvedUserBreaches.length) {
      return {
        status: "affected",
        applicableBreaches: unresolvedUserBreaches,
        affectedEmails: [
          ...new Set(
            unresolvedUserBreaches.flatMap(breach =>
              breach.affectedAccounts.map(account => account.email)
            )
          ),
        ],
      };
    }

    if (applicableUserBreaches.length) {
      return {
        status: "resolved",
        applicableBreaches: applicableUserBreaches,
      };
    }

    const siteBreaches = await this.#getApplicableBreaches(site, breaches, {
      recentOnly: false,
    });
    return { status: siteBreaches.length ? "unaffected" : "not-breached" };
  }

  /**
   * @param {string[]} breachNames
   */
  async dismissBreachAlert(breachNames) {
    const timeDismissed = Date.now();
    const dismissals = breachNames.map(breachName => ({
      breachName,
      timeDismissed,
    }));
    const breachAlertStorage = await this.#getBreachAlertStorage();
    await breachAlertStorage.setBreachAlertDismissals(dismissals);
    this.#derivedData.userBreachesWithMetadata = null;
  }

  /**
   * @returns {Promise<boolean>}
   */
  async #fetchHasMonitorAccount() {
    try {
      const user = await lazy.fxAccounts.getSignedInUser();
      if (!user?.verified) {
        return false;
      }
      const attachedClients =
        (await lazy.fxAccounts.listAttachedOAuthClients(
          this.#invalidateOauthClientCache
        )) ?? [];
      this.#invalidateOauthClientCache = false;
      return attachedClients.some(
        client => client.id === lazy.FX_MONITOR_OAUTH_CLIENT_ID
      );
    } catch (error) {
      lazy.log.warn("Failed to fetch attached OAuth clients:", error);
      return false;
    }
  }

  /**
   * The given breaches, joined with the local breach metadata.
   *
   * @param {object[]} breaches The breaches from Remote Settings.
   * @param {Map<string, object[]>} userBreaches
   * @returns {object[]} The user's breaches, each with an `affectedAccounts`
   *   array attached.
   */
  #joinWithBreachMetadata(breaches, userBreaches) {
    if (this.#derivedData.userBreachesWithMetadata) {
      return this.#derivedData.userBreachesWithMetadata;
    }

    const breachByName = new Map(breaches.map(breach => [breach.Name, breach]));
    const result = [];
    for (const [breachName, affectedAccounts] of userBreaches) {
      const breach = breachByName.get(breachName);
      if (!breach?.Domain) {
        continue;
      }
      result.push({ ...breach, affectedAccounts });
    }

    this.#derivedData.userBreachesWithMetadata = result;
    return result;
  }

  /**
   * @param {string} site
   * @param {object[]} breaches
   * @param {Partial<{ recentOnly: boolean }>} options
   * @returns {Promise<object[]>} The undismissed breaches affecting `site`
   *   that exposed passwords.
   */
  async #getApplicableBreaches(site, breaches, options = {}) {
    if (!site) {
      return [];
    }

    // Get breaches that exposed passwords (because that it what we provide recommendations on)
    // and apply to the current site...
    const breachesForSite = breaches.filter(
      breach =>
        breach.Domain &&
        Services.eTLD.hasRootDomain(site, breach.Domain) &&
        breach.DataClasses?.includes("Passwords")
    );

    // ...filter them down to those that occurred in the last year...
    const recentBreaches =
      options.recentOnly !== false
        ? breachesForSite.filter(isRecentBreach)
        : breachesForSite;

    // ...and then drop those the user has dismissed.
    return this.#getUndismissedBreaches(recentBreaches);
  }

  /**
   * @param {object[]} breaches
   * @returns {Promise<object[]>} The breaches the user hasn't dismissed.
   */
  async #getUndismissedBreaches(breaches) {
    const breachAlertStorage = await this.#getBreachAlertStorage();
    const dismissedBreachNames = (
      await breachAlertStorage.getBreachAlertDismissals(
        breaches.map(breach => breach.Name)
      )
    ).map(breachDismissal => breachDismissal.breachName);
    return breaches.filter(
      breach => !dismissedBreachNames.includes(breach.Name)
    );
  }

  async #getBreachAlertStorage() {
    if (this.#breachAlertStoragePromise === null) {
      const initializeStorage = async () => {
        const breachAlertStorage = new lazy.BreachAlertStorage();
        await breachAlertStorage.initialize();
        return breachAlertStorage;
      };
      this.#breachAlertStoragePromise = initializeStorage();
    }
    return this.#breachAlertStoragePromise;
  }
}

/**
 * Whether the user has resolved the password exposure for `breach` on every
 * affected address.
 *
 * @param {{ affectedAccounts: Array<{ email: string, resolvedDataClasses: string[] }> }} breach
 * @returns {boolean}
 */
function isBreachResolved(breach) {
  return (
    !!breach.affectedAccounts.length &&
    breach.affectedAccounts.every(account =>
      account.resolvedDataClasses.includes("passwords")
    )
  );
}

/**
 * @param {{ Name: string, Domain: string, BreachDate: string, AddedDate: string }} breach
 * @returns boolean
 */
function isRecentBreach(breach) {
  const currentDate = Temporal.Now.plainDateISO();
  // Although `breach.AddedDate` is an ISO8601 string,
  // `breach.BreachDate` is just `YYYY-MM-DD`:
  const breachedDate = Temporal.PlainDate.from(breach.BreachDate);

  const oneYearAgo = currentDate.subtract({ years: 1 });
  // Return `true` if the breach happened at most a year ago
  return Temporal.PlainDate.compare(breachedDate, oneYearAgo) !== -1;
}
