/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { nextDailyBudgetReset } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/MLPAErrors.sys.mjs"
);

add_task(function test_nextDailyBudgetReset() {
  const cases = [
    ["2026-01-15T12:00:00Z", "2026-01-16T05:20:00Z", "the next day in winter"],
    [
      "2026-01-15T05:10:00Z",
      "2026-01-15T05:20:00Z",
      "the same day before 00:20",
    ],
    ["2026-01-15T05:20:00Z", "2026-01-16T05:20:00Z", "the next day at 00:20"],
    ["2026-07-15T12:00:00Z", "2026-07-16T04:20:00Z", "the next day in summer"],
    [
      "2026-03-08T06:00:00Z",
      "2026-03-09T04:20:00Z",
      "after 00:20 on the night clocks go forward",
    ],
    [
      "2026-11-01T05:00:00Z",
      "2026-11-02T05:20:00Z",
      "after 00:20 on the night clocks go back",
    ],
  ];
  for (const [now, expected, description] of cases) {
    Assert.equal(
      new Date(nextDailyBudgetReset(Date.parse(now))).toISOString(),
      new Date(expected).toISOString(),
      `Resets at 00:20 New York time ${description}`
    );
  }
});
