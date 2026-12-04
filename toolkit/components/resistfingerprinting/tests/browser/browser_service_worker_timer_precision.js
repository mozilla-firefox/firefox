/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Timer precision reduction under resistFingerprinting is covered for windows
// and for dedicated and shared workers (browser_performanceAPIWorkers.js,
// browser_reduceTimePrecision_iframes.js) but not for ServiceWorkerGlobalScope,
// which has its own performance and Date. The window scope is measured
// alongside as a control.

"use strict";

// Above the RFP time atom (16.667ms), so the clamped values are unambiguous
// multiples.
const PRECISION_MS = 100;

// What unconditional reduction clamps to when left enabled
// (RFP_TIMER_UNCONDITIONAL_VALUE); a 100ms check cannot see it.
const UNCONDITIONAL_PRECISION_MS = 0.02;

// Stringified and evaluated in the target scope, so it must be self-contained.
async function collectTimerSamples() {
  const perf = [];
  const date = [];
  for (let i = 0; i < 5; i++) {
    // Busy-spinning cannot advance a clamped clock, it keeps returning the same
    // value until real time crosses the next boundary.
    const start = self.performance.now();
    do {
      await new Promise(resolve => self.setTimeout(resolve, 10));
    } while (self.performance.now() === start);
    perf.push(self.performance.now());
    date.push(Date.now());
  }
  return { perf, date };
}

// Stringified and evaluated in the target scope, so it must be self-contained.
// In the service worker, event is the ExtendableMessageEvent that delivered the
// function; in the window it is undefined.
async function collectTimestamps(event) {
  const perf = self.performance;
  perf.clearMarks();
  perf.clearMeasures();
  perf.clearResourceTimings();

  perf.mark("start");
  await new Promise(resolve => self.setTimeout(resolve, 20));
  perf.mark("end");
  perf.measure("measure", "start", "end");
  const userTiming = perf
    .getEntries()
    .filter(entry => ["mark", "measure"].includes(entry.entryType))
    .map(({ entryType, name, startTime, duration }) => ({
      entryType,
      name,
      startTime,
      duration,
    }));

  const url = new URL("empty.html?resource-timing", self.location.href).href;
  await (await self.fetch(url, { cache: "no-store" })).text();
  // The resource entry is queued after the response completes.
  let entry;
  for (let i = 0; i < 100 && !entry; i++) {
    [entry] = perf.getEntriesByName(url, "resource");
    if (!entry) {
      await new Promise(resolve => self.setTimeout(resolve, 50));
    }
  }
  const resource = entry
    ? Object.fromEntries(
        [
          "startTime",
          "fetchStart",
          "requestStart",
          "responseStart",
          "responseEnd",
          "duration",
        ].map(name => [name, entry[name]])
      )
    : null;

  return {
    timeOrigin: perf.timeOrigin,
    userTiming,
    resource,
    event: event
      ? {
          isExtendableMessageEvent:
            event instanceof self.ExtendableMessageEvent,
          timeStamp: event.timeStamp,
        }
      : null,
  };
}

// Checks each [name, value] pair is a multiple of PRECISION_MS.
function checkRounded(values, scope) {
  for (const [name, value] of values) {
    ok(
      isTimeValueRounded(value, PRECISION_MS),
      `${scope} ${name} ${value} should be a multiple of ${PRECISION_MS}ms`
    );
  }
}

function checkTimerSamplesClamped(samples, scope) {
  // The checks below run per sample, so an empty or partial set would pass them
  // all without testing anything.
  Assert.greater(samples.perf.length, 0, `${scope} collected timer samples`);
  Assert.equal(
    samples.date.length,
    samples.perf.length,
    `${scope} collected a Date.now() sample per performance.now() sample`
  );
  Assert.equal(
    new Set(samples.perf).size,
    samples.perf.length,
    `${scope} performance.now() advanced between samples`
  );

  checkRounded(
    [
      ...samples.perf.map(value => ["performance.now()", value]),
      ...samples.date.map(value => ["Date.now()", value]),
    ],
    scope
  );
}

// Flattens the timestamps of collectTimestamps into labelled values
// and checks the shape of the result, so that a missing entry cannot make the
// per-value checks pass vacuously.
function timestampValues(result, scope) {
  Assert.deepEqual(
    result.userTiming.map(e => `${e.entryType}:${e.name}`).sort(),
    ["mark:end", "mark:start", "measure:measure"],
    `${scope} performance.getEntries() returned the marks and the measure`
  );
  Assert.ok(result.resource, `${scope} recorded a PerformanceResourceTiming`);

  const values = [["performance.timeOrigin", result.timeOrigin]];
  for (const { entryType, name, startTime, duration } of result.userTiming) {
    values.push([`${entryType} ${name} startTime`, startTime]);
    values.push([`${entryType} ${name} duration`, duration]);
  }
  for (const [name, value] of Object.entries(result.resource ?? {})) {
    values.push([`PerformanceResourceTiming.${name}`, value]);
  }

  if (scope == "SW") {
    Assert.ok(
      result.event?.isExtendableMessageEvent,
      "the SW callback was delivered by an ExtendableMessageEvent"
    );
    Assert.greater(
      result.event?.timeStamp,
      0,
      "ExtendableMessageEvent.timeStamp is set"
    );
    values.push(["ExtendableMessageEvent.timeStamp", result.event?.timeStamp]);
  }
  return values;
}

// Starts the service worker ahead of runFunctionInServiceWorker, which reuses
// the registration, so that the message event is dispatched well past the
// worker's time origin and a clamped timeStamp cannot be 0.
async function startServiceWorkerEarly(browser) {
  await registerTesterServiceWorker(browser);
  await SpecialPowers.spawn(browser, [], async () => {
    // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
    await new content.Promise(resolve => content.setTimeout(resolve, 500));
  });
}

function checkTimestampsClamped(result, scope) {
  checkRounded(timestampValues(result, scope), scope);
}

add_task(async function test_sw_timer_precision_clamped() {
  await withServiceWorkerTab(
    [
      ["privacy.resistFingerprinting", true],
      [
        "privacy.resistFingerprinting.reduceTimerPrecision.microseconds",
        PRECISION_MS * 1000,
      ],
    ],
    TEST_EMPTY_PAGE,
    async browser => {
      checkTimerSamplesClamped(
        await runFunctionInWindow(browser, collectTimerSamples),
        "window"
      );
      checkTimerSamplesClamped(
        await runFunctionInServiceWorker(browser, collectTimerSamples),
        "SW"
      );
    }
  );
});

// runFunctionInServiceWorker unregisters its worker, so each collection in a
// service worker needs a fresh tab.
add_task(async function test_sw_performance_timestamps_clamped() {
  await withServiceWorkerTab(
    [
      ["privacy.resistFingerprinting", true],
      [
        "privacy.resistFingerprinting.reduceTimerPrecision.microseconds",
        PRECISION_MS * 1000,
      ],
    ],
    TEST_EMPTY_PAGE,
    async browser => {
      checkTimestampsClamped(
        await runFunctionInWindow(browser, collectTimestamps),
        "window"
      );
      await startServiceWorkerEarly(browser);
      checkTimestampsClamped(
        await runFunctionInServiceWorker(browser, collectTimestamps),
        "SW"
      );
    }
  );
});

// Proves the clamping above comes from the prefs and not from a coarse worker
// clock.
add_task(async function test_sw_timer_precision_disabled() {
  await withServiceWorkerTab(
    [
      ["privacy.resistFingerprinting", false],
      ["privacy.reduceTimerPrecision", false],
      ["privacy.reduceTimerPrecision.unconditional", false],
    ],
    TEST_EMPTY_PAGE,
    async browser => {
      const swSamples = await runFunctionInServiceWorker(
        browser,
        collectTimerSamples
      );

      ok(
        swSamples.perf.some(value => !isTimeValueRounded(value, PRECISION_MS)),
        "SW performance.now() should expose unclamped values when timer precision reduction is disabled"
      );
      ok(
        swSamples.perf.some(
          value => !isTimeValueRounded(value, UNCONDITIONAL_PRECISION_MS)
        ),
        "SW performance.now() should not be clamped by unconditional reduction either"
      );
      ok(
        swSamples.date.some(value => !isTimeValueRounded(value, PRECISION_MS)),
        "SW Date.now() should expose unclamped values when timer precision reduction is disabled"
      );
    }
  );
});

add_task(async function test_sw_performance_timestamps_disabled() {
  await withServiceWorkerTab(
    [
      ["privacy.resistFingerprinting", false],
      ["privacy.reduceTimerPrecision", false],
      ["privacy.reduceTimerPrecision.unconditional", false],
    ],
    TEST_EMPTY_PAGE,
    async browser => {
      await startServiceWorkerEarly(browser);
      const values = timestampValues(
        await runFunctionInServiceWorker(browser, collectTimestamps),
        "SW"
      );
      const unclamped = name =>
        values.some(
          ([label, value]) =>
            label.startsWith(name) && !isTimeValueRounded(value, PRECISION_MS)
        );
      for (const name of [
        "performance.timeOrigin",
        "mark",
        "measure",
        "PerformanceResourceTiming",
        "ExtendableMessageEvent.timeStamp",
      ]) {
        ok(
          unclamped(name),
          `SW ${name} should expose unclamped values when timer precision reduction is disabled`
        );
      }
    }
  );
});
