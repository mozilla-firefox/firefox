/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const { l10n } = require("resource://devtools/client/memory/l10n.js");
const { assert } = require("resource://devtools/shared/DevToolsUtils.js");
const CUSTOM_CENSUS_DISPLAY_PREF = "devtools.memory.custom-census-displays";
const CUSTOM_LABEL_DISPLAY_PREF = "devtools.memory.custom-label-displays";
const CUSTOM_TREE_MAP_DISPLAY_PREF = "devtools.memory.custom-tree-map-displays";
const KIBIBYTE = 1024;
const MEBIBYTE = 1024 ** 2;
const GIBIBYTE = 1024 ** 3;
const DevToolsUtils = require("resource://devtools/shared/DevToolsUtils.js");
const {
  snapshotState: states,
  diffingState,
  censusState,
  treeMapState,
  dominatorTreeState,
  individualsState,
} = require("resource://devtools/client/memory/constants.js");

function lazyFormat(IntlFormat, options) {
  let format;
  return () => {
    format ??= new IntlFormat(Services.locale.appLocalesAsBCP47, options);
    return format;
  };
}

const getIntegerFormat = lazyFormat(Intl.NumberFormat, {
  maximumFractionDigits: 0,
  signDisplay: "negative",
});
const getSignedIntegerFormat = lazyFormat(Intl.NumberFormat, {
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
});
const getPercentFormat = lazyFormat(Intl.NumberFormat, {
  style: "percent",
  maximumFractionDigits: 0,
  signDisplay: "negative",
});
const getSignedPercentFormat = lazyFormat(Intl.NumberFormat, {
  style: "percent",
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
});
const getMegabytesFormat = lazyFormat(Intl.NumberFormat, {
  style: "unit",
  unit: "megabyte",
  maximumFractionDigits: 2,
});

/**
 * Returns the snapshot's localized timestamp or imported filename, if ready.
 *
 * @param {Snapshot} snapshot
 * @return {string|null}
 */
exports.getSnapshotTitle = function (snapshot) {
  if (!snapshot.creationTime) {
    return null;
  }

  if (snapshot.imported) {
    // Strip out the extension if it's the expected ".fxsnapshot"
    return PathUtils.filename(snapshot.path.replace(/\.fxsnapshot$/, ""));
  }

  return new Date(snapshot.creationTime / 1000).toLocaleTimeString(undefined, {
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
    hour12: false,
  });
};

function getCustomDisplaysHelper(pref) {
  let customDisplays = Object.create(null);
  try {
    customDisplays =
      JSON.parse(Services.prefs.getStringPref(pref)) || Object.create(null);
  } catch (e) {
    DevToolsUtils.reportException(
      `String stored in "${pref}" pref cannot be parsed by \`JSON.parse()\`.`
    );
  }
  return Object.freeze(customDisplays);
}

/**
 * Returns custom displays defined in `devtools.memory.custom-census-displays`
 * pref.
 *
 * @return {object}
 */
exports.getCustomCensusDisplays = function () {
  return getCustomDisplaysHelper(CUSTOM_CENSUS_DISPLAY_PREF);
};

/**
 * Returns custom displays defined in
 * `devtools.memory.custom-label-displays` pref.
 *
 * @return {object}
 */
exports.getCustomLabelDisplays = function () {
  return getCustomDisplaysHelper(CUSTOM_LABEL_DISPLAY_PREF);
};

/**
 * Returns custom displays defined in
 * `devtools.memory.custom-tree-map-displays` pref.
 *
 * @return {object}
 */
exports.getCustomTreeMapDisplays = function () {
  return getCustomDisplaysHelper(CUSTOM_TREE_MAP_DISPLAY_PREF);
};

/**
 * Returns a string representing a readable form of the snapshot's state. More
 * concise than `getStatusTextFull`.
 *
 * @param {snapshotState | diffingState} state
 * @return {string}
 */
// eslint-disable-next-line complexity
exports.getStatusText = function (state) {
  assert(state, "Must have a state");

  switch (state) {
    case diffingState.ERROR:
      return l10n.getString("memory-diffing-state-error");

    case states.ERROR:
      return l10n.getString("memory-snapshot-state-error");

    case states.SAVING:
      return l10n.getString("memory-snapshot-state-saving");

    case states.IMPORTING:
      return l10n.getString("memory-snapshot-state-importing");

    case states.SAVED:
    case states.READING:
      return l10n.getString("memory-snapshot-state-reading");

    case censusState.SAVING:
      return l10n.getString("memory-snapshot-state-saving-census");

    case treeMapState.SAVING:
      return l10n.getString("memory-snapshot-state-saving-tree-map");

    case diffingState.TAKING_DIFF:
      return l10n.getString("memory-diffing-state-taking-diff");

    case diffingState.SELECTING:
      return l10n.getString("memory-diffing-state-selecting");

    case dominatorTreeState.COMPUTING:
    case individualsState.COMPUTING_DOMINATOR_TREE:
      return l10n.getString("memory-dominator-tree-state-computing");

    case dominatorTreeState.COMPUTED:
    case dominatorTreeState.FETCHING:
      return l10n.getString("memory-dominator-tree-state-fetching");

    case dominatorTreeState.INCREMENTAL_FETCHING:
      return l10n.getString("memory-dominator-tree-state-incremental-fetching");

    case dominatorTreeState.ERROR:
      return l10n.getString("memory-dominator-tree-state-error");

    case individualsState.ERROR:
      return l10n.getString("memory-individuals-state-error");

    case individualsState.FETCHING:
      return l10n.getString("memory-individuals-state-fetching");

    // These states do not have any message to show as other content will be
    // displayed.
    case dominatorTreeState.LOADED:
    case diffingState.TOOK_DIFF:
    case states.READ:
    case censusState.SAVED:
    case treeMapState.SAVED:
    case individualsState.FETCHED:
      return "";

    default:
      assert(false, `Unexpected state: ${state}`);
      return "";
  }
};

/**
 * Returns a string representing a readable form of the snapshot's state;
 * more verbose than `getStatusText`.
 *
 * @param {snapshotState | diffingState} state
 * @return {string}
 */
// eslint-disable-next-line complexity
exports.getStatusTextFull = function (state) {
  assert(!!state, "Must have a state");

  switch (state) {
    case diffingState.ERROR:
      return l10n.getString("memory-diffing-state-error-full");

    case states.ERROR:
      return l10n.getString("memory-snapshot-state-error-full");

    case states.SAVING:
      return l10n.getString("memory-snapshot-state-saving-full");

    case states.IMPORTING:
      return l10n.getString("memory-snapshot-state-importing");

    case states.SAVED:
    case states.READING:
      return l10n.getString("memory-snapshot-state-reading-full");

    case censusState.SAVING:
      return l10n.getString("memory-snapshot-state-saving-census-full");

    case treeMapState.SAVING:
      return l10n.getString("memory-snapshot-state-saving-tree-map-full");

    case diffingState.TAKING_DIFF:
      return l10n.getString("memory-diffing-state-taking-diff-full");

    case diffingState.SELECTING:
      return l10n.getString("memory-diffing-state-selecting-full");

    case dominatorTreeState.COMPUTING:
    case individualsState.COMPUTING_DOMINATOR_TREE:
      return l10n.getString("memory-dominator-tree-state-computing-full");

    case dominatorTreeState.COMPUTED:
    case dominatorTreeState.FETCHING:
      return l10n.getString("memory-dominator-tree-state-fetching-full");

    case dominatorTreeState.INCREMENTAL_FETCHING:
      return l10n.getString(
        "memory-dominator-tree-state-incremental-fetching-full"
      );

    case dominatorTreeState.ERROR:
      return l10n.getString("memory-dominator-tree-state-error-full");

    case individualsState.ERROR:
      return l10n.getString("memory-individuals-state-error-full");

    case individualsState.FETCHING:
      return l10n.getString("memory-individuals-state-fetching-full");

    // These states do not have any full message to show as other content will
    // be displayed.
    case dominatorTreeState.LOADED:
    case diffingState.TOOK_DIFF:
    case states.READ:
    case censusState.SAVED:
    case treeMapState.SAVED:
    case individualsState.FETCHED:
      return "";

    default:
      assert(false, `Unexpected state: ${state}`);
      return "";
  }
};

/**
 * Return true if the snapshot is in a diffable state, false otherwise.
 *
 * @param {snapshotModel} snapshot
 * @returns {boolean}
 */
exports.snapshotIsDiffable = function snapshotIsDiffable(snapshot) {
  return (
    (snapshot.census && snapshot.census.state === censusState.SAVED) ||
    (snapshot.census && snapshot.census.state === censusState.SAVING) ||
    snapshot.state === states.SAVED ||
    snapshot.state === states.READ
  );
};

/**
 * Takes an array of snapshots and a snapshot and returns
 * the snapshot instance in `snapshots` that matches
 * the snapshot passed in.
 *
 * @param {appModel} state
 * @param {snapshotId} id
 * @return {snapshotModel|null}
 */
exports.getSnapshot = function getSnapshot(state, id) {
  const found = state.snapshots.find(s => s.id === id);
  assert(found, `No matching snapshot found with id = ${id}`);
  return found;
};

/**
 * Get the ID of the selected snapshot, if one is selected, null otherwise.
 *
 * @returns {SnapshotId|null}
 */
exports.findSelectedSnapshot = function (state) {
  const found = state.snapshots.find(s => s.selected);
  return found ? found.id : null;
};

/**
 * Creates a new snapshot object.
 *
 * @param {appModel} state
 * @return {Snapshot}
 */
let ID_COUNTER = 0;
exports.createSnapshot = function createSnapshot(state) {
  let dominatorTree = null;
  if (state.view.state === dominatorTreeState.DOMINATOR_TREE) {
    dominatorTree = Object.freeze({
      dominatorTreeId: null,
      root: null,
      error: null,
      state: dominatorTreeState.COMPUTING,
    });
  }

  return Object.freeze({
    id: ++ID_COUNTER,
    state: states.SAVING,
    dominatorTree,
    census: null,
    treeMap: null,
    path: null,
    imported: false,
    selected: false,
    error: null,
  });
};

/**
 * Return true if the census is up to date with regards to the current filtering
 * and requested display, false otherwise.
 *
 * @param {string} filter
 * @param {censusDisplayModel} display
 * @param {censusModel} census
 *
 * @returns {boolean}
 */
exports.censusIsUpToDate = function (filter, display, census) {
  return (
    census &&
    // Filter could be null == undefined so use loose equality.
    filter == census.filter &&
    display === census.display
  );
};

/**
 * Check to see if the snapshot is in a state that it can take a census.
 *
 * @param {SnapshotModel} A snapshot to check.
 * @param {boolean} Assert that the snapshot must be in a ready state.
 * @returns {boolean}
 */
exports.canTakeCensus = function (snapshot) {
  return (
    snapshot.state === states.READ &&
    (!snapshot.census ||
      snapshot.census.state === censusState.SAVED ||
      !snapshot.treeMap ||
      snapshot.treeMap.state === treeMapState.SAVED)
  );
};

/**
 * Returns true if the given snapshot's dominator tree has been computed, false
 * otherwise.
 *
 * @param {SnapshotModel} snapshot
 * @returns {boolean}
 */
exports.dominatorTreeIsComputed = function (snapshot) {
  return (
    snapshot.dominatorTree &&
    (snapshot.dominatorTree.state === dominatorTreeState.COMPUTED ||
      snapshot.dominatorTree.state === dominatorTreeState.LOADED ||
      snapshot.dominatorTree.state === dominatorTreeState.INCREMENTAL_FETCHING)
  );
};

/**
 * Find the first SAVED census, either from the tree map or the normal
 * census.
 *
 * @param {SnapshotModel} snapshot
 * @returns {object | null} Either the census, or null if one hasn't completed
 */
exports.getSavedCensus = function (snapshot) {
  if (snapshot.treeMap && snapshot.treeMap.state === treeMapState.SAVED) {
    return snapshot.treeMap;
  }
  if (snapshot.census && snapshot.census.state === censusState.SAVED) {
    return snapshot.census;
  }
  return null;
};

/**
 * Takes a snapshot and returns the total bytes and total count that this
 * snapshot represents.
 *
 * @param {CensusModel} census
 * @return {object}
 */
exports.getSnapshotTotals = function (census) {
  let bytes = 0;
  let count = 0;

  const report = census.report;
  if (report) {
    bytes = report.totalBytes;
    count = report.totalCount;
  }

  return { bytes, count };
};

/**
 * Takes some configurations and opens up a file picker and returns
 * a promise to the chosen file if successful.
 *
 * @param {string} .title
 *        The title displayed in the file picker window.
 * @param {Array<Array<string>>} .filters
 *        An array of filters to display in the file picker. Each filter in the array
 *        is a duple of two strings, one a name for the filter, and one the filter itself
 *        (like "*.json").
 * @param {string} .defaultName
 *        The default name chosen by the file picker window.
 * @param {string} .mode
 *        The mode that this filepicker should open in. Can be "open" or "save".
 * @return {Promise<?nsIFile>}
 *        The file selected by the user, or null, if cancelled.
 */
exports.openFilePicker = function ({ title, filters, defaultName, mode }) {
  let fpMode;
  if (mode === "save") {
    fpMode = Ci.nsIFilePicker.modeSave;
  } else if (mode === "open") {
    fpMode = Ci.nsIFilePicker.modeOpen;
  } else {
    throw new Error("No valid mode specified for nsIFilePicker.");
  }

  const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
  fp.init(window.browsingContext, title, fpMode);

  for (const filter of filters || []) {
    fp.appendFilter(filter[0], filter[1]);
  }
  fp.defaultString = defaultName;

  return new Promise(resolve => {
    fp.open({
      done: result => {
        if (result === Ci.nsIFilePicker.returnCancel) {
          resolve(null);
          return;
        }
        resolve(fp.file);
      },
    });
  });
};

// Groups digits with a narrow no-break space in every locale, so that large
// numbers stay readable and never wrap in the heap view columns.
function formatWithNarrowSpaces(format, number) {
  return format
    .formatToParts(number)
    .map(part => (part.type === "group" ? "\u202F" : part.value))
    .join("");
}

/**
 * Format the provided number as a localized integer, optionally prefixed by its
 * sign.
 *
 * @param {number} number
 * @param {boolean} showSign (defaults to false)
 */
exports.formatNumber = function (number, showSign = false) {
  const format = showSign ? getSignedIntegerFormat() : getIntegerFormat();
  return formatWithNarrowSpaces(format, number);
};

/**
 * Format the provided percentage, expressed in the 0-100 range, following the
 * same logic as formatNumber.
 *
 * @param {number} percent
 * @param {boolean} showSign (defaults to false)
 */
exports.formatPercent = function (percent, showSign = false) {
  const format = showSign ? getSignedPercentFormat() : getPercentFormat();
  return formatWithNarrowSpaces(format, Math.round(percent) / 100);
};

/**
 * Format the provided number of bytes as localized megabytes.
 *
 * @param {number} bytes
 */
exports.formatMegabytes = function (bytes) {
  return getMegabytesFormat().format(
    Number.isFinite(bytes) ? bytes / 1000000 : 0
  );
};

/**
 * Change an HSL color array with values ranged 0-1 to a properly formatted
 * ctx.fillStyle string.
 *
 * @param  {number} h
 *         hue values ranged between [0 - 1]
 * @param  {number} s
 *         hue values ranged between [0 - 1]
 * @param  {number} l
 *         hue values ranged between [0 - 1]
 * @return {type}
 */
exports.hslToStyle = function (h, s, l) {
  h = parseInt(h * 360, 10);
  s = parseInt(s * 100, 10);
  l = parseInt(l * 100, 10);

  return `hsl(${h},${s}%,${l}%)`;
};

/**
 * Linearly interpolate between 2 numbers.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} t
 *        A value of 0 returns a, and 1 returns b
 * @return {number}
 */
exports.lerp = function (a, b, t) {
  return a * (1 - t) + b * t;
};

/**
 * Format a number of bytes as human readable, e.g. 13434 => '13 KiB'.
 *
 * @param  {number} n
 *         Number of bytes
 * @return {string}
 */
exports.formatAbbreviatedBytes = function (n) {
  if (n < KIBIBYTE) {
    return l10n.getString("memory-tree-map-size-b", { size: n });
  } else if (n < MEBIBYTE) {
    return l10n.getString("memory-tree-map-size-kib", {
      size: Math.floor(n / KIBIBYTE),
    });
  } else if (n < GIBIBYTE) {
    return l10n.getString("memory-tree-map-size-mib", {
      size: Math.floor(n / MEBIBYTE),
    });
  }
  return l10n.getString("memory-tree-map-size-gib", {
    size: Math.floor(n / GIBIBYTE),
  });
};
