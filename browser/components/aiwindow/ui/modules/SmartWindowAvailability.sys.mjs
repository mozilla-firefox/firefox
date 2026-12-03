/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** @import { RegionLocaleMap } from "moz-src:///toolkit/modules/RegionLocaleMap.sys.mjs" */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Region: "resource://gre/modules/Region.sys.mjs",
  RegionLocaleMap: "moz-src:///toolkit/modules/RegionLocaleMap.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "console", () =>
  console.createInstance({ prefix: "SmartWindowAvailability" })
);

const REGION_UPDATED_TOPIC = "browser-region-updated";
const LOCALES_CHANGED_TOPIC = "intl:app-locales-changed";

/**
 * @typedef {object} FeatureDefinition
 * @property {string} regionsPref
 *   String pref holding the RegionLocaleMap JSON of the markets the feature
 *   ships in. The gate reads nothing but its prefs, so a Nimbus variable can
 *   drive a feature by declaring a `setPref` of one in FeatureManifest.yaml,
 *   without any change here.
 * @property {string} [enabledPref]
 *   Bool pref that turns the feature off everywhere when false.
 */

/**
 * Smart Window sub-features gated on the (home region, app locale) pair. The
 * keys are the names consumers query.
 *
 * @type {Readonly<Record<string, FeatureDefinition>>}
 */
export const SMART_WINDOW_FEATURES = Object.freeze({
  agent: {
    enabledPref: "browser.smartwindow.agent.enabled",
    regionsPref: "browser.smartwindow.agent.supportedRegions",
  },
  aitab: {
    enabledPref: "browser.smartwindow.aitab.enabled",
    regionsPref: "browser.smartwindow.aitab.supportedRegions",
  },
  autoTabGrouping: {
    enabledPref: "browser.smartwindow.autoTabGrouping.enabled",
    regionsPref: "browser.smartwindow.autoTabGrouping.supportedRegions",
  },
  smartformfill: {
    enabledPref: "browser.smartwindow.smartformfill.enabled",
    regionsPref: "browser.smartwindow.smartformfill.supportedRegions",
  },
});

/**
 * Answers whether a feature is on in the current home region and app locale,
 * and tells listeners when that answer changes because of a pref, region or
 * locale change.
 *
 * Observers are only attached on first use.
 */
export class RegionLocaleAvailability {
  /** @type {Map<string, FeatureDefinition>} */
  #features;

  /** @type {Map<string, RegionLocaleMap>} */
  #maps = new Map();

  /** @type {Map<string, Set<(isAvailable: boolean) => void>>} */
  #listeners = new Map();

  /** @type {Map<string, boolean>} */
  #lastNotified = new Map();

  #observing = false;

  QueryInterface = ChromeUtils.generateQI([
    "nsIObserver",
    "nsISupportsWeakReference",
  ]);

  /**
   * @param {Record<string, FeatureDefinition>} features
   */
  constructor(features) {
    this.#features = new Map(Object.entries(features));
  }

  /**
   * Whether the feature is enabled and ships in the current home region and
   * app locale. The home region is null until Region has initialized, so
   * callers that must not answer early should await `Region.init()` first.
   *
   * @param {string} key
   * @returns {boolean}
   */
  isAvailable(key) {
    const { enabledPref } = this.#getFeature(key);
    return (
      (!enabledPref || Services.prefs.getBoolPref(enabledPref, false)) &&
      this.isRegionSupported(key)
    );
  }

  /**
   * Whether the feature ships in the current home region and app locale,
   * whether or not it is enabled. Only for callers that explain to the user
   * why a feature is unavailable; others should use `isAvailable`.
   *
   * @param {string} key
   * @returns {boolean}
   */
  isRegionSupported(key) {
    return this.#getMap(key).matches(
      lazy.Region.home,
      Services.locale.appLocaleAsBCP47
    );
  }

  /**
   * Calls `listener` with the new availability of the feature whenever it
   * changes.
   *
   * @param {string} key
   * @param {(isAvailable: boolean) => void} listener
   */
  addListener(key, listener) {
    let listeners = this.#listeners.get(key);
    if (!listeners) {
      listeners = new Set();
      this.#listeners.set(key, listeners);
      this.#lastNotified.set(key, this.isAvailable(key));
    }
    listeners.add(listener);
  }

  /**
   * @param {string} key
   * @param {(isAvailable: boolean) => void} listener
   */
  removeListener(key, listener) {
    const listeners = this.#listeners.get(key);
    listeners?.delete(listener);
    if (listeners?.size === 0) {
      this.#listeners.delete(key);
      this.#lastNotified.delete(key);
    }
  }

  observe(_subject, topic, data) {
    if (topic == "nsPref:changed") {
      for (const [key, feature] of this.#features) {
        if (feature.regionsPref == data) {
          this.#maps.delete(key);
          this.#notify(key);
        } else if (feature.enabledPref == data) {
          this.#notify(key);
        }
      }
      return;
    }
    for (const key of this.#listeners.keys()) {
      this.#notify(key);
    }
  }

  /**
   * @param {string} key
   */
  #notify(key) {
    const listeners = this.#listeners.get(key);
    if (!listeners) {
      return;
    }
    const isAvailable = this.isAvailable(key);
    if (this.#lastNotified.get(key) === isAvailable) {
      return;
    }
    this.#lastNotified.set(key, isAvailable);
    for (const listener of [...listeners]) {
      try {
        listener(isAvailable);
      } catch (error) {
        lazy.console.error(error);
      }
    }
  }

  /**
   * @param {string} key
   * @returns {FeatureDefinition}
   */
  #getFeature(key) {
    const feature = this.#features.get(key);
    if (!feature) {
      throw new Error(`Unknown feature "${key}"`);
    }
    this.#ensureObserving();
    return feature;
  }

  /**
   * @param {string} key
   * @returns {RegionLocaleMap}
   */
  #getMap(key) {
    let map = this.#maps.get(key);
    if (!map) {
      map = this.#readMap(this.#getFeature(key).regionsPref);
      this.#maps.set(key, map);
    }
    return map;
  }

  /**
   * Builds the map held by `pref`, falling back to the shipped default when
   * the value cannot be parsed.
   *
   * @param {string} pref
   * @returns {RegionLocaleMap}
   */
  #readMap(pref) {
    let isInvalid = false;
    const map = lazy.RegionLocaleMap.fromJSON(
      Services.prefs.getCharPref(pref, ""),
      {
        onInvalid: value => {
          isInvalid = true;
          lazy.console.error(`Invalid value for ${pref}: ${value}`);
        },
      }
    );
    if (!isInvalid) {
      return map;
    }
    return lazy.RegionLocaleMap.fromJSON(
      Services.prefs.getDefaultBranch("").getCharPref(pref, "")
    );
  }

  #ensureObserving() {
    if (this.#observing) {
      return;
    }
    this.#observing = true;
    for (const { regionsPref, enabledPref } of this.#features.values()) {
      Services.prefs.addObserver(regionsPref, this, true);
      if (enabledPref) {
        Services.prefs.addObserver(enabledPref, this, true);
      }
    }
    Services.obs.addObserver(this, REGION_UPDATED_TOPIC, true);
    Services.obs.addObserver(this, LOCALES_CHANGED_TOPIC, true);
  }
}

export const SmartWindowAvailability = new RegionLocaleAvailability(
  SMART_WINDOW_FEATURES
);
