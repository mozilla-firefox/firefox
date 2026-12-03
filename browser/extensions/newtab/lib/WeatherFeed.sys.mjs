/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** @import {Store} from "resource://newtab/lib/Store.sys.mjs" */

import { WEATHER_OPTIN_REGIONS } from "./ActivityStream.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  GeolocationUtils:
    "moz-src:///browser/components/urlbar/private/GeolocationUtils.sys.mjs",
  MerinoClient: "moz-src:///browser/components/urlbar/MerinoClient.sys.mjs",
  PersistentCache: "resource://newtab/lib/PersistentCache.sys.mjs",
  merinoClientResult:
    "resource://newtab/lib/Widgets/WidgetsMerinoResult.sys.mjs",
  recordWidgetsMerinoResult:
    "resource://newtab/lib/Widgets/WidgetsMerinoResult.sys.mjs",
  Region: "resource://gre/modules/Region.sys.mjs",
});

import {
  actionTypes as at,
  actionCreators as ac,
} from "resource://newtab/common/Actions.mjs";

const CACHE_KEY = "weather_feed";
const WEATHER_UPDATE_TIME = 10 * 60 * 1000; // 10 minutes
const MERINO_PROVIDER = ["accuweather"];
const RETRY_DELAY_MS = 60 * 1000; // 1 minute in ms.
const MERINO_CLIENT_KEY = "HNT_WEATHER_FEED";
// A MerinoClient aborts its in-flight request when it starts another, so the
// location requests get their own clients and can't abort a weather report.
const MERINO_LOCATION_SEARCH_CLIENT_KEY = "HNT_WEATHER_LOCATION_SEARCH";
const MERINO_LOCATION_DETECT_CLIENT_KEY = "HNT_WEATHER_LOCATION_DETECT";

const PREF_WEATHER_QUERY = "weather.query";
const PREF_SHOW_WEATHER = "showWeather";
const PREF_SYSTEM_SHOW_WEATHER = "system.showWeather";
const PREF_NOVA_ENABLED = "nova.enabled";
const PREF_WIDGETS_WEATHER_ENABLED = "widgets.weather.enabled";

/**
 * Gets the geolocation and how its Merino request ended.
 *
 * @returns {Promise<{geolocation: ?object, status?: ?string, httpStatus?: ?number}>}
 */
async function geolocationWithStatus() {
  /**
   * @backward-compat { version 164 }
   * GeolocationUtils has no geolocationWithStatus() before 164, and nothing is
   * counted there.
   */
  if (!lazy.GeolocationUtils.geolocationWithStatus) {
    return { geolocation: await lazy.GeolocationUtils.geolocation() };
  }
  return lazy.GeolocationUtils.geolocationWithStatus();
}

/**
 * A feature that periodically fetches weather suggestions from Merino for HNT.
 */
export class WeatherFeed {
  /** @type {Store} */
  store = null;

  constructor() {
    this.loaded = false;
    this.merino = null;
    this.merinoLocationSearch = null;
    this.merinoLocationDetect = null;
    this.merinoTimeoutMs = 7000;
    this.suggestions = [];
    this.hourlyForecasts = [];
    this.lastUpdated = null;
    this.locationData = {};
    this.fetchTimer = null;
    this.retryTimer = null;
    this.fetchIntervalMs = 30 * 60 * 1000; // 30 minutes
    this.timeoutMS = 5000;
    this.lastFetchTimeMs = 0;
    this.fetchDelayAfterComingOnlineMs = 3000; // 3s
    this.cache = this.PersistentCache(CACHE_KEY, true);
  }

  async resetCache() {
    if (this.cache) {
      await this.cache.set("weather", {});
    }
  }

  async resetWeather() {
    await this.resetCache();
    this.suggestions = [];
    this.hourlyForecasts = [];
    this.lastUpdated = null;
    this.loaded = false;
  }

  isEnabled() {
    const { values } = this.store.getState().Prefs;
    // @nova-cleanup(remove-conditional): Remove PREF_NOVA_ENABLED conditional; replace userValue with values[PREF_WIDGETS_WEATHER_ENABLED] directly
    const userValue = values[PREF_NOVA_ENABLED]
      ? values[PREF_WIDGETS_WEATHER_ENABLED]
      : values[PREF_SHOW_WEATHER];
    const systemValue = values[PREF_SYSTEM_SHOW_WEATHER];
    const experimentValue =
      values.trainhopConfig?.widgetWeather?.visible ||
      values.trainhopConfig?.weather?.enabled ||
      false;
    return userValue && (systemValue || experimentValue);
  }

  async init() {
    await this.loadWeather();
  }

  stopFetching() {
    if (!this.merino) {
      return;
    }

    this.clearTimeout(this.fetchTimer);
    this.clearTimeout(this.retryTimer);
    this.merino = null;
    this.merinoLocationSearch = null;
    this.merinoLocationDetect = null;
    this.suggestions = null;
    this.hourlyForecasts = null;
    this.fetchTimer = 0;
    this.retryTimer = 0;
  }

  async fetch() {
    // Keep a handle on the `MerinoClient` instance that exists at the start of
    // this fetch. If fetching stops or this `Weather` instance is uninitialized
    // during the fetch, `#merino` will be nulled, and the fetch should stop. We
    // can compare `merino` to `this.merino` to tell when this occurs.
    if (!this.merino) {
      this.merino = await this.MerinoClient(MERINO_CLIENT_KEY);
    }

    const { suggestions, hourlyForecasts } = await this._fetchHelper();
    this.suggestions = suggestions;
    this.hourlyForecasts = hourlyForecasts;

    if (this.suggestions.length || this.hourlyForecasts.length) {
      const hasLocationData =
        !this.store.getState().Prefs.values[PREF_WEATHER_QUERY];
      this.lastUpdated = this.Date().now();
      await this.cache.set("weather", {
        suggestions: this.suggestions,
        hourlyForecasts: this.hourlyForecasts,
        lastUpdated: this.lastUpdated,
      });

      // only calls to merino without the query parameter would return the location data (and only city name)
      if (hasLocationData && this.suggestions.length) {
        const [data] = this.suggestions;
        this.locationData = {
          city: data.city_name,
          adminArea: "",
          country: "",
        };
        await this.cache.set("locationData", this.locationData);
      }
    }
    this.update();
  }

  async loadWeather() {
    const cachedData = (await this.cache.get()) || {};
    const { weather, locationData } = cachedData;

    // if we have locationData in the cache set it to this.locationData so it is added to the redux store
    if (locationData?.city) {
      this.locationData = locationData;
    }
    // If we have nothing in cache, or cache has expired, we can make a fresh fetch.
    if (
      !weather?.lastUpdated ||
      !(this.Date().now() - weather.lastUpdated < WEATHER_UPDATE_TIME)
    ) {
      await this.fetch();
    } else if (!this.lastUpdated) {
      this.suggestions = weather.suggestions;
      this.hourlyForecasts = weather.hourlyForecasts || [];
      this.lastUpdated = weather.lastUpdated;
      this.update();
    }
    this.loaded = true;
  }

  update() {
    this.store.dispatch(
      ac.BroadcastToContent({
        type: at.WEATHER_UPDATE,
        data: {
          suggestions: this.suggestions,
          hourlyForecasts: this.hourlyForecasts,
          lastUpdated: this.lastUpdated,
          locationData: this.locationData,
        },
      })
    );
  }

  restartFetchTimer(ms = this.fetchIntervalMs) {
    this.clearTimeout(this.fetchTimer);
    this.clearTimeout(this.retryTimer);
    this.fetchTimer = this.setTimeout(() => {
      this.fetch();
    }, ms);
    this.retryTimer = null; // tidy
  }

  async fetchLocationAutocomplete() {
    if (!this.merinoLocationSearch) {
      this.merinoLocationSearch = await this.MerinoClient(
        MERINO_LOCATION_SEARCH_CLIENT_KEY
      );
    }

    const query = this.store.getState().Weather.locationSearchString;
    let data;

    const client = this.merinoLocationSearch;
    data = await client.autoCompleteWeatherLocation({
      query,
      source: "newtab",
      timeoutMs: this.merinoTimeoutMs,
    });
    lazy.recordWidgetsMerinoResult(
      "weather_location_search",
      lazy.merinoClientResult(client),
      !!data?.locations?.length
    );

    // Send an empty list when nothing matches so the previous query's
    // suggestions don't stay visible.
    this.store.dispatch(
      ac.BroadcastToContent({
        type: at.WEATHER_LOCATION_SUGGESTIONS_UPDATE,
        data: data?.locations ?? [],
      })
    );
  }

  async onPrefChangedAction(action) {
    switch (action.data.name) {
      case PREF_WEATHER_QUERY:
        await this.fetch();
        break;
      // @nova-cleanup(remove-conditional): Remove case PREF_SHOW_WEATHER; keep only PREF_WIDGETS_WEATHER_ENABLED
      case PREF_SHOW_WEATHER:
      case PREF_WIDGETS_WEATHER_ENABLED:
      case PREF_SYSTEM_SHOW_WEATHER:
      case "trainhopConfig": {
        const enabled = this.isEnabled();
        if (enabled && !this.loaded) {
          await this.loadWeather();
        } else if (!enabled && this.loaded) {
          await this.resetWeather();
        }
        break;
      }
      case "weather.display":
      case "widgets.system.weatherForecast.enabled":
      case "widgets.system.weather.enabled":
      case "widgets.weather.size": {
        if (!this.hourlyForecasts?.length) {
          await this.fetch();
        }
        break;
      }
    }
  }

  async checkOptInRegion() {
    const currentRegion = await lazy.Region.home;
    const optIn =
      this.isEnabled() && WEATHER_OPTIN_REGIONS.includes(currentRegion);
    this.store.dispatch(ac.SetPref("system.showWeatherOptIn", optIn));
    return optIn;
  }

  async onAction(action) {
    switch (action.type) {
      case at.INIT:
        await this.checkOptInRegion();
        if (this.isEnabled() && !this.loaded) {
          await this.init();
        }
        break;
      case at.UNINIT:
        await this.resetWeather();
        break;
      case at.DISCOVERY_STREAM_DEV_SYSTEM_TICK:
      case at.SYSTEM_TICK:
        if (this.isEnabled()) {
          await this.loadWeather();
        }
        break;
      case at.PREF_CHANGED:
        if (action.data.name === "system.showWeather") {
          await this.checkOptInRegion();
        }
        await this.onPrefChangedAction(action);
        break;
      case at.WEATHER_LOCATION_SEARCH_UPDATE:
        await this.fetchLocationAutocomplete();
        break;
      case at.WEATHER_LOCATION_DATA_UPDATE: {
        // check that data is formatted correctly before adding to cache
        if (action.data.city) {
          this.locationData = action.data;
          await this.cache.set("locationData", {
            city: action.data.city,
            adminName: action.data.adminName,
            country: action.data.country,
          });
        }

        // Remove static weather data once location has been set
        this.store.dispatch(ac.SetPref("weather.staticData.enabled", false));
        break;
      }
      case at.WEATHER_USER_OPT_IN_LOCATION: {
        this.store.dispatch(ac.SetPref("weather.optInAccepted", true));
        this.store.dispatch(ac.SetPref("weather.optInDisplayed", false));

        const detectedLocation = await this._fetchNormalizedLocation();

        if (detectedLocation) {
          // Build the payload exactly like manual search does
          this.store.dispatch(
            ac.BroadcastToContent({
              type: at.WEATHER_LOCATION_DATA_UPDATE,
              data: {
                city: detectedLocation.localized_name,
                adminName: detectedLocation.administrative_area,
                country: detectedLocation.country,
              },
            })
          );

          // Use the AccuWeather key (canonical ID)
          if (detectedLocation.key) {
            this.store.dispatch(
              ac.SetPref("weather.query", detectedLocation.key)
            );
          }
        }
        break;
      }
    }
  }

  /**
   * This thin wrapper around the fetch call makes it easier for us to write
   * automated tests that simulate responses.
   */
  async _fetchHelper(maxRetries = 1, queryOverride = null) {
    this.restartFetchTimer();

    const weatherQuery = this.store.getState().Prefs.values[PREF_WEATHER_QUERY];
    const locationName = queryOverride ?? weatherQuery;
    const attempt = async (retry = 0) => {
      try {
        // Because this can happen after a timeout,
        // we want to ensure if it was called later after a teardown,
        // we don't throw. If we throw, we end up in another retry.
        if (!this.merino) {
          return { suggestions: [], hourlyForecasts: [] };
        }

        // Resolve geolocation once before the parallel fetch so both
        // fetchWeatherReport() and fetchHourlyForecasts() share the same
        // result, avoiding concurrent Merino requests that can result in a race condition.
        let city;
        let country;
        let region;
        if (!locationName) {
          const { values: prefValues } = this.store.getState().Prefs;
          const optInRequired =
            prefValues["system.showWeatherOptIn"] ||
            (prefValues.trainhopConfig?.widgetWeather?.weatherOptInEnabled ??
              prefValues.trainhopConfig?.weather?.weatherOptInEnabled);
          // @nova-cleanup(remove-conditional): Remove the PREF_NOVA_ENABLED guard
          // once the legacy widget is gone; the opt-in fetch gate should then apply
          // unconditionally. The guard exists because the legacy widget renders its
          // opt-in dialog only over a fetched suggestion, so gating its fetch would
          // suppress the dialog.
          if (
            prefValues[PREF_NOVA_ENABLED] &&
            optInRequired &&
            !prefValues["weather.optInAccepted"]
          ) {
            return { suggestions: [], hourlyForecasts: [] };
          }
          const { geolocation, ...geolocationResult } =
            await geolocationWithStatus();
          if (!geolocation) {
            lazy.recordWidgetsMerinoResult(
              "weather_geolocation",
              geolocationResult,
              false
            );
            return { suggestions: [], hourlyForecasts: [] };
          }
          country = geolocation.country_code;
          region =
            geolocation.region_code || geolocation.region || geolocation.city;
          city = geolocation.city || geolocation.region;
          lazy.recordWidgetsMerinoResult(
            "weather_geolocation",
            geolocationResult,
            !!(country && region && city)
          );
          if (!country || !region || !city) {
            return { suggestions: [], hourlyForecasts: [] };
          }
        }

        const { values } = this.store.getState().Prefs;

        // Hourly forecasts are only needed for medium/large widget sizes. The
        // condition checks all the ways the forecast widget can be enabled:
        //   - Nova path: weather.display is "detailed" AND the forecast feature
        //     is system-enabled (via pref or trainhopConfig)
        //   - Pre-Nova / trainhop path: the basic weather widget is enabled
        //     directly via system pref or trainhopConfig
        // The size guard short-circuits for "small" (sidebar) regardless of the
        // other flags, since that variant never shows hourly data.
        const weatherForecastWidgetEnabled =
          values["widgets.weather.size"] !== "small" &&
          ((values["weather.display"] === "detailed" &&
            (values["widgets.system.weatherForecast.enabled"] ||
              values.trainhopConfig?.widgets?.weatherForecastEnabled)) ||
            values["widgets.system.weather.enabled"] ||
            values.trainhopConfig?.widgets?.weatherEnabled ||
            values.trainhopConfig?.widgetWeather?.visible);

        const client = this.merino;
        const reportPromise = client.fetchWeatherReport({
          source: "newtab",
          locationName,
          city,
          region,
          country,
          timeoutMs: this.merinoTimeoutMs,
        });
        // Read the report's status as soon as it's done, before another fetch
        // on this client can reset it. The hourly forecast doesn't change it.
        reportPromise.then(
          () =>
            lazy.recordWidgetsMerinoResult(
              "weather_report",
              lazy.merinoClientResult(client)
            ),
          () => {}
        );
        const [reportResult, hourlyResult] = await Promise.all([
          reportPromise,
          weatherForecastWidgetEnabled
            ? // When locationName is set, city/region/country are unresolved
              // from geolocation and need to be populated in the fetch URL.
              // Fall back to this.locationData so the hourly endpoint can
              // resolve the selected location.
              client
                .fetchHourlyForecasts({
                  source: "newtab",
                  locationName,
                  city: city || this.locationData?.city,
                  region: region || this.locationData?.adminName?.id,
                  country: country || this.locationData?.country?.id,
                  timeoutMs: this.merinoTimeoutMs,
                })
                .catch(() => null)
            : Promise.resolve(null),
        ]);

        let hourlyForecasts = hourlyResult;
        /**
         * @backward-compat { version 164 }
         * Before 164 the forecasts come back as an array (or null), and nothing
         * is counted.
         */
        if (hourlyResult && !Array.isArray(hourlyResult)) {
          lazy.recordWidgetsMerinoResult("weather_forecast", hourlyResult);
          hourlyForecasts = hourlyResult.data;
        }

        return {
          suggestions: reportResult ? [reportResult] : [],
          hourlyForecasts: hourlyForecasts ?? [],
        };
      } catch (e) {
        // If we get an error, we try again in 1 minute,
        // and give up if we try more than maxRetries number of times.
        if (retry >= maxRetries) {
          return { suggestions: [], hourlyForecasts: [] };
        }
        await new Promise(res => {
          // store the timeout so it can be cancelled elsewhere
          this.retryTimer = this.setTimeout(() => {
            this.retryTimer = null; // cleanup once it fires
            res();
          }, RETRY_DELAY_MS);
        });
        return attempt(retry + 1);
      }
    };

    // results from the API or empty array
    return await attempt();
  }

  async _fetchNormalizedLocation() {
    const { geolocation, ...geolocationResult } = await geolocationWithStatus();
    if (!geolocation) {
      lazy.recordWidgetsMerinoResult(
        "weather_geolocation",
        geolocationResult,
        false
      );
      return null;
    }

    // "region" might be able to be city if geolocation.city is null
    const city = geolocation.city || geolocation.region;
    lazy.recordWidgetsMerinoResult(
      "weather_geolocation",
      geolocationResult,
      !!city
    );
    if (!city) {
      return null;
    }

    if (!this.merinoLocationDetect) {
      this.merinoLocationDetect = await this.MerinoClient(
        MERINO_LOCATION_DETECT_CLIENT_KEY
      );
    }

    try {
      const client = this.merinoLocationDetect;
      // We use the given city name look up to get the normalized merino response
      const locationData = await client.fetch({
        query: city,
        providers: MERINO_PROVIDER,
        timeoutMs: this.merinoTimeoutMs,
        otherParams: {
          request_type: "location",
          source: "newtab",
        },
      });

      const response = locationData?.[0]?.locations?.[0];
      lazy.recordWidgetsMerinoResult(
        "weather_location_detect",
        lazy.merinoClientResult(client),
        !!response
      );
      return response;
    } catch (err) {
      console.error("WeatherFeed failed to get normalized location");
      return null;
    }
  }
}

/**
 * Creating a thin wrapper around external tools.
 * This makes it easier for us to write automated tests that simulate responses.
 */
WeatherFeed.prototype.MerinoClient = name => {
  return new lazy.MerinoClient(name, { allowOhttp: false });
};
WeatherFeed.prototype.PersistentCache = (...args) => {
  return new lazy.PersistentCache(...args);
};
WeatherFeed.prototype.Date = () => {
  return Date;
};
WeatherFeed.prototype.setTimeout = (...args) => {
  return lazy.setTimeout(...args);
};
WeatherFeed.prototype.clearTimeout = (...args) => {
  return lazy.clearTimeout(...args);
};
