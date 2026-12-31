/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  RemoteSettings: "resource://services-settings/remote-settings.sys.mjs",
  RemoteSettingsClient:
    "resource://services-settings/RemoteSettingsClient.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "log", () => {
  return console.createInstance({
    logModule: "BreachAlertsData",
    maxLogLevelPref: "signon.loglevel",
  });
});

/**
 * Retrieve breach data from Firefox Monitor via RemoteSettings.
 */
export class BreachAlertsData {
  /**
   * @type RemoteSettingsClient
   * @memberof BreachAlertsData
   */
  #breachClient = null;

  /**
   * For the exact data structure, see https://github.com/mozilla/blurts-server/blob/6e248770134b0763f60dbac8a17f57803f6760be/src/scripts/cronjobs/updateBreachesInRemoteSettings/updateBreachesInRemoteSettings.ts#L16-L19
   *
   * @type object[]
   * @memberof BreachAlertsData
   */
  #breachData = [];

  /**
   * @type {Promise<void> | null}
   */
  #initPromise = null;

  /**
   * @type string
   * @memberof BreachAlertsData
   */
  static REMOTE_SETTINGS_COLLECTION = "fxmonitor-breaches";

  /**
   * Handles the Remote Settings sync event
   *
   * @param {object} aEvent
   * @param {Array} aEvent.current Records that are currently in the collection after the sync event
   * @param {Array} aEvent.created Records that were created
   * @param {Array} aEvent.updated Records that were updated
   * @param {Array} aEvent.deleted Records that were deleted
   * @memberof BreachAlertsData
   */
  onRemoteSettingsSync(aEvent) {
    let {
      data: { current },
    } = aEvent;
    this.#breachData = current;
    lazy.log.debug("Breach data synced from Remote Settings");
  }

  /**
   * Initialize the breach data client and load initial data
   *
   * @returns {Promise<object[]>} The breach data array. For the exact data structure, see https://github.com/mozilla/blurts-server/blob/6e248770134b0763f60dbac8a17f57803f6760be/src/scripts/cronjobs/updateBreachesInRemoteSettings/updateBreachesInRemoteSettings.ts#L16-L19
   * @memberof BreachAlertsData
   */
  async getAllBreaches() {
    if (!this.#breachClient) {
      try {
        this.#breachClient = lazy.RemoteSettings(
          BreachAlertsData.REMOTE_SETTINGS_COLLECTION
        );
        this.#breachClient.on("sync", event =>
          this.onRemoteSettingsSync(event)
        );
      } catch (ex) {
        this.#logLoadError(ex);
        return [];
      }
    }
    this.#initPromise ??= this.#breachClient.get().then(records => {
      this.#breachData = records;
      lazy.log.debug(`Loaded ${records.length} breach records`);
    });
    try {
      await this.#initPromise;
    } catch (ex) {
      this.#initPromise = null;
      this.#logLoadError(ex);
      return [];
    }
    return this.#breachData;
  }

  /**
   * @param {Error} ex
   */
  #logLoadError(ex) {
    if (ex instanceof lazy.RemoteSettingsClient.UnknownCollectionError) {
      lazy.log.warn(
        "Could not get Remote Settings collection.",
        BreachAlertsData.REMOTE_SETTINGS_COLLECTION,
        ex
      );
    } else {
      lazy.log.error("Error loading breach data from Remote Settings:", ex);
    }
  }

  /**
   * Register a callback to be invoked with the current breach records
   * whenever the underlying Remote Settings collection syncs.
   *
   * @param {Function} callback Invoked with the array of current breach records.
   * @returns {Promise<Function>} Resolves with a function that unregisters the
   *   callback.
   * @memberof BreachAlertsData
   */
  async subscribe(callback) {
    await this.getAllBreaches();
    const listener = event => callback(event.data.current);
    this.#breachClient.on("sync", listener);
    return () => this.#breachClient.off("sync", listener);
  }

  /**
   * Find a breach that affects the given site/host
   *
   * @param {string} site The hostname to check for breaches
   * @returns {Promise<object|null>} The breach object if found, null otherwise
   * @memberof BreachAlertsData
   */
  async getBreachForSite(site) {
    if (!site) {
      return null;
    }

    const breaches = await this.getAllBreaches();
    if (breaches.length === 0) {
      return null;
    }

    return breaches.find(breach => {
      return breach.Domain && Services.eTLD.hasRootDomain(site, breach.Domain);
    });
  }
}
