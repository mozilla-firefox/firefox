/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests the task creator `takeSnapshotAndCensus()` for the whole flow of
 * taking a snapshot, and its sub-actions. Tests the formatNumber,
 * formatPercent and formatMegabytes methods.
 */

const utils = require("resource://devtools/client/memory/utils.js");
const {
  snapshotState: states,
  viewState,
} = require("resource://devtools/client/memory/constants.js");

add_task(async function () {
  const s1 = utils.createSnapshot({ view: { state: viewState.CENSUS } });
  const s2 = utils.createSnapshot({ view: { state: viewState.CENSUS } });
  equal(
    s1.state,
    states.SAVING,
    "utils.createSnapshot() creates snapshot in saving state"
  );
  Assert.notStrictEqual(
    s1.id,
    s2.id,
    "utils.createSnapshot() creates snapshot with unique ids"
  );

  const custom = { by: "internalType", then: { by: "count", bytes: true } };
  Services.prefs.setStringPref(
    "devtools.memory.custom-census-displays",
    JSON.stringify({ "My Display": custom })
  );

  equal(
    utils.getCustomCensusDisplays()["My Display"].by,
    custom.by,
    "utils.getCustomCensusDisplays() returns custom displays"
  );

  ok(true, "test formatNumber util functions");
  equal(utils.formatNumber(12), "12", "formatNumber returns 12 for 12");

  equal(utils.formatNumber(0), "0", "formatNumber returns 0 for 0");
  equal(utils.formatNumber(-0), "0", "formatNumber returns 0 for -0");
  equal(utils.formatNumber(+0), "0", "formatNumber returns 0 for +0");

  equal(
    utils.formatNumber(1234567),
    "1\u202F234\u202F567",
    "formatNumber groups digits with narrow spaces"
  );
  equal(
    utils.formatNumber(12345678),
    "12\u202F345\u202F678",
    "formatNumber groups digits with narrow spaces"
  );
  equal(
    utils.formatNumber(123456789),
    "123\u202F456\u202F789",
    "formatNumber groups digits with narrow spaces"
  );

  equal(
    utils.formatNumber(12, true),
    "+12",
    "formatNumber can display number sign"
  );
  equal(
    utils.formatNumber(-12, true),
    "-12",
    "formatNumber can display number sign (negative)"
  );

  ok(true, "test formatPercent util functions");
  equal(utils.formatPercent(12), "12%", "formatPercent returns 12% for 12");
  equal(
    utils.formatPercent(12345),
    "12\u202F345%",
    "formatPercent groups digits"
  );
  equal(
    utils.formatPercent(12, true),
    "+12%",
    "formatPercent can display number sign"
  );
  equal(utils.formatPercent(0, true), "0%", "formatPercent shows 0% for 0");
  equal(
    utils.formatPercent(-0.5, true),
    "0%",
    "formatPercent rounds negative half-percent ties toward zero"
  );
  equal(
    utils.formatPercent(-1.5, true),
    "-1%",
    "formatPercent keeps the sign for a nonzero rounded result"
  );

  equal(
    utils.formatMegabytes(12345678),
    "12.35 MB",
    "formatMegabytes rounds to two decimals"
  );
  equal(utils.formatMegabytes(3000000), "3 MB", "formatMegabytes drops zeros");

  equal(utils.formatAbbreviatedBytes(12), "12 B", "Formats bytes");
  equal(
    utils.formatAbbreviatedBytes(1023),
    "1023 B",
    "Formats bytes without grouping digits"
  );
  equal(utils.formatAbbreviatedBytes(12345), "12 KiB", "Formats kilobytes");
  equal(utils.formatAbbreviatedBytes(12345678), "11 MiB", "Formats megabytes");
  equal(
    utils.formatAbbreviatedBytes(12345678912),
    "11 GiB",
    "Formats gigabytes"
  );

  equal(
    l10n.getString("memory-tree-map-item-count", { count: 1234 }),
    "1234 items",
    "Formats the tree map item count without grouping digits"
  );

  equal(
    utils.hslToStyle(0.5, 0.6, 0.7),
    "hsl(180,60%,70%)",
    "hslToStyle converts an array to a style string"
  );
  equal(
    utils.hslToStyle(0, 0, 0),
    "hsl(0,0%,0%)",
    "hslToStyle converts an array to a style string"
  );
  equal(
    utils.hslToStyle(1, 1, 1),
    "hsl(360,100%,100%)",
    "hslToStyle converts an array to a style string"
  );

  equal(utils.lerp(5, 7, 0), 5, "lerp return first number for 0");
  equal(utils.lerp(5, 7, 1), 7, "lerp return second number for 1");
  equal(utils.lerp(5, 7, 0.5), 6, "lerp interpolates the numbers for 0.5");
});
