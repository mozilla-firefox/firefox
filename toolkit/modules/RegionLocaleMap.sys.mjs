/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Shared matching for features that ship market by market, gated on the pair
 * (home region, app locale).
 *
 * A list is a Map-like array of `[region, localePatterns]` entries, normally
 * held as JSON in a pref so that it can be adjusted through Nimbus, for example
 * `[["US",["en-*"]],["FR",["en-*","fr-*"]]]`. A locale pattern ending with "*"
 * matches any locale starting with its prefix, and the region "*" matches any
 * region, including one that has not been detected yet. Entries are OR-ed, so
 * `[["FR",["en-*"]],["*",["fr-*"]]]` reads as "France in English, or a French
 * locale anywhere".
 *
 * A region prefixed with "!" excludes the locales it lists, and an exclusion
 * wins over any inclusion, so `[["*",["*"]],["!FR",["*"]]]` reads as
 * "everywhere except France". "!*" excludes the listed locales in any region.
 */

/**
 * @typedef {[string, string[]][]} RegionLocaleEntries
 */

/**
 * An immutable region / locale list, normally built from a pref through
 * {@link RegionLocaleMap.fromJSON} and queried with
 * {@link RegionLocaleMap.matches}.
 */
export class RegionLocaleMap {
  /** @type {Map<string, string[]>} */
  #included = new Map();

  /** @type {Map<string, string[]>} */
  #excluded = new Map();

  /**
   * @param {RegionLocaleEntries} [entries]
   *   Region / locale pattern pairs. Regions and patterns are normalized, so
   *   the casing used here doesn't matter.
   */
  constructor(entries = []) {
    for (let [region, localePatterns] of entries) {
      let target = this.#included;
      if (region.startsWith("!")) {
        target = this.#excluded;
        region = region.slice(1);
      }
      region = region.toUpperCase();
      target.set(region, [
        ...(target.get(region) ?? []),
        ...localePatterns.map(pattern => pattern.toLowerCase()),
      ]);
    }
  }

  /**
   * Builds a map from the JSON string held by a pref.
   *
   * @param {string} json
   *   JSON encoding of {@link RegionLocaleEntries}.
   * @param {object} [options]
   * @param {RegionLocaleEntries} [options.fallback]
   *   Entries to use when `json` cannot be parsed. Note that an empty string is
   *   not a parse failure: users may empty a pref to disable a feature, without
   *   knowing it should hold a JSON string, so that yields an empty map.
   * @param {Function} [options.onInvalid]
   *   Invoked with the unparseable value, to let the caller log it.
   * @returns {RegionLocaleMap}
   */
  static fromJSON(json, { fallback = [], onInvalid } = {}) {
    if (json === "") {
      return new RegionLocaleMap();
    }
    try {
      return new RegionLocaleMap(JSON.parse(json));
    } catch (ex) {
      onInvalid?.(json);
      return new RegionLocaleMap(fallback);
    }
  }

  /**
   * Whether the given region and locale are covered by this map.
   *
   * @param {?string} region
   *   Region code, may be null before region detection has resolved. Only the
   *   "*" and "!*" entries can then apply.
   * @param {string} appLocale
   *   BCP 47 language tag.
   * @returns {boolean}
   */
  matches(region, appLocale) {
    // Per BCP-47 comparisons must be performed in a case-insensitive manner.
    appLocale = appLocale.toLowerCase();
    region = region?.toUpperCase();
    return (
      RegionLocaleMap.#matchesIn(this.#included, region, appLocale) &&
      !RegionLocaleMap.#matchesIn(this.#excluded, region, appLocale)
    );
  }

  /**
   * @param {Map<string, string[]>} patternsByRegion
   * @param {?string} region
   *   Upper-cased region code.
   * @param {string} appLocale
   *   Lower-cased BCP 47 language tag.
   * @returns {boolean}
   */
  static #matchesIn(patternsByRegion, region, appLocale) {
    const localePatterns = [
      ...(patternsByRegion.get(region) ?? []),
      ...(patternsByRegion.get("*") ?? []),
    ];
    return localePatterns.some(pattern =>
      pattern.endsWith("*")
        ? appLocale.startsWith(pattern.replace(/-?\*$/, ""))
        : pattern == appLocale
    );
  }
}
