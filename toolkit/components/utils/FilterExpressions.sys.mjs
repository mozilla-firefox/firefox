/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  mozjexl: "resource://gre/modules/components-utils/mozjexl.sys.mjs",
  Sampling: "resource://gre/modules/components-utils/Sampling.sys.mjs",
});

function getPrefValue(prefKey, defaultValue) {
  switch (Services.prefs.getPrefType(prefKey)) {
    case Ci.nsIPrefBranch.PREF_STRING:
      return Services.prefs.getStringPref(prefKey);

    case Ci.nsIPrefBranch.PREF_INT:
      return Services.prefs.getIntPref(prefKey);

    case Ci.nsIPrefBranch.PREF_BOOL:
      return Services.prefs.getBoolPref(prefKey);

    case Ci.nsIPrefBranch.PREF_INVALID:
      return defaultValue;

    default:
      throw new Error(`Error getting pref ${prefKey}.`);
  }
}

ChromeUtils.defineLazyGetter(lazy, "jexl", () => {
  const jexl = new lazy.mozjexl.Jexl();
  jexl.addTransforms({
    date: toDate,
    stableSample: lazy.Sampling.stableSample,
    bucketSample: lazy.Sampling.bucketSample,
    preferenceValue: getPrefValue,
    preferenceIsUserSet: prefKey => Services.prefs.prefHasUserValue(prefKey),
    preferenceExists: prefKey =>
      Services.prefs.getPrefType(prefKey) != Ci.nsIPrefBranch.PREF_INVALID,
    preferenceIsLocked: prefKey => Services.prefs.prefIsLocked(prefKey),
    keys,
    values,
    length,
    mapToProperty,
    regExpMatch,
    versionCompare,
  });
  jexl.addBinaryOp("intersect", 40, operatorIntersect);
  return jexl;
});

export var FilterExpressions = {
  getAvailableTransforms() {
    return Object.keys(lazy.jexl._transforms);
  },

  eval(expr, context = {}) {
    const onelineExpr = expr.replace(/[\t\n\r]/g, " ");
    return lazy.jexl.eval(onelineExpr, context);
  },
};

/**
 * Converts a primitive value or an existing Date into a new Date.
 *
 * @param {string|number|Date} value The value to convert. Accepts a date string
 *   or timestamp integer, but it also accepts Date objects because targeting
 *   authors may sometimes pass a variable that is already a Date.
 * @example
 *   '2026-12-01'|date
 *   'Tue Dec 01 2026 00:00:00'|date
 *   1796112000000|date
 *   currentDate|date // currentDate is already a date, but this still works.
 * @returns {Date} A new Date, which may be invalid if the input cannot
 *   represent a valid date.
 * @throws {TypeError} If value is not a valid string, number, or Date object.
 */
function toDate(value) {
  if (typeof value === "function") {
    throw new TypeError("value must be a string, number, or Date");
  }
  if (value !== null && typeof value === "object") {
    // Date.prototype.getTime throws for anything that isn't a Date, and unlike
    // converting the object to a primitive, it doesn't call any of the
    // object's own methods.
    value = Date.prototype.getTime.call(value);
  }

  return new Date(value);
}

/**
 * Return an array of the given object's own keys (specifically, its enumerable
 * properties), or undefined if the argument isn't an object.
 *
 * @param {object} obj
 * @return {Array[String]|undefined}
 */
function keys(obj) {
  if (typeof obj !== "object" || obj === null) {
    return undefined;
  }

  return Object.keys(obj);
}

/**
 * Return an array of the given object's values (specifically, its own
 * enumerable string-keyed property values), or undefined if the argument isn't
 * an object.
 *
 * @param {object} obj
 * @return {Array|undefined}
 */
function values(obj) {
  if (typeof obj !== "object" || obj === null) {
    return undefined;
  }

  return Object.values(obj);
}

/**
 * Return the length of an array
 *
 * @param {unknown[]} arr
 * @return {number|undefined}
 */
function length(arr) {
  return Array.isArray(arr) ? arr.length : undefined;
}

/**
 * Given an input array and property name, return an array with each element of
 * the original array replaced with the given property of that element.
 *
 * @param {unknown[]} arr
 * @param {string} prop
 * @return {unknown[]|undefined}
 */
function mapToProperty(arr, prop) {
  return Array.isArray(arr)
    ? Array.prototype.map.call(arr, elem => elem[prop])
    : undefined;
}

/**
 * Find all the values that are present in both lists. Returns undefined if
 * the arguments are not both Arrays.
 *
 * @param {unknown[]} listA
 * @param {unknown[]} listB
 * @return {unknown[]|undefined}
 */
function operatorIntersect(listA, listB) {
  if (!Array.isArray(listA) || !Array.isArray(listB)) {
    return undefined;
  }

  return Array.prototype.filter.call(listA, item =>
    Array.prototype.includes.call(listB, item)
  );
}

/**
 * Matches a string against a regular expression.
 *
 * @param {string} str The string to search.
 * @param {string} pattern The regular expression pattern.
 * @param {string} [flags] The regular expression flags.
 * @returns {Array<string>|null} The matches, or null if there are no matches.
 *   Without the global flag, includes capture groups, which may be undefined if
 *   they did not participate.
 * @throws {TypeError} If str or pattern is not a primitive string, or flags is
 *   neither a primitive string nor undefined.
 * @throws {SyntaxError} If pattern is invalid or flags contains invalid or
 *   duplicate flags.
 */
function regExpMatch(str, pattern, flags) {
  if (typeof str !== "string") {
    throw new TypeError("str must be a primitive string");
  }
  if (typeof pattern !== "string") {
    throw new TypeError("pattern must be a primitive string");
  }
  if (flags !== undefined && typeof flags !== "string") {
    throw new TypeError("flags must be a primitive string or undefined");
  }

  const re = new RegExp(pattern, flags);
  return String.prototype.match.call(str, re);
}

/**
 * Compares v1 to v2 and returns 0 if they are equal, a negative number if
 * v1 < v2 or a positive number if v1 > v2.
 *
 * @param {string} v1
 * @param {string} v2
 * @return {number}
 */
function versionCompare(v1, v2) {
  return Services.vc.compare(v1, v2);
}
