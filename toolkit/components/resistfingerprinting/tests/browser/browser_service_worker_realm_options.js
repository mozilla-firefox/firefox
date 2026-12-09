/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// The JSLocale, JSDateTimeUTC and JSMathFdlibm targets are applied through the
// realm options a service worker is created with, rather than checked at the
// call site, so they need their own coverage.

"use strict";

const DEFAULT_LOCALE = "tr-TR";
const SPOOFED_LOCALE = "en-US";
// PST8PDT is UTC-8 on 1 January.
const PST_TIMEZONE_OFFSET = 480;

// fdlibm results from
// browser/components/resistfingerprinting/test/browser/browser_math.js. They
// differ from glibc's, so the fdlibm checks catch regressions on Linux; other
// platforms' libm may agree with fdlibm for these inputs.
const FDLIBM_RESULTS = [
  -0.767224894221913, -0.7415825695514536, 0.7879079967710036,
];

function readRealmValues() {
  return {
    locale: Intl.DateTimeFormat().resolvedOptions().locale,
    timezoneOffset: new Date(2020, 0, 1).getTimezoneOffset(),
    math: [Math.cos(1e130), Math.cos(1e272), Math.tan(1e140)],
  };
}

async function readWindowValues(browser) {
  return SpecialPowers.spawn(
    browser,
    [readRealmValues.toString(), DEFAULT_LOCALE],
    (readSource, locale) => {
      const testing = SpecialPowers.Cu.getJSTestingFunctions();
      const previousLocale = testing.getDefaultLocale();
      testing.setDefaultLocale(locale);
      testing.setTimeZone("PST8PDT");
      try {
        return content.eval(`(${readSource})()`);
      } finally {
        testing.setDefaultLocale(previousLocale);
        testing.setTimeZone(undefined);
      }
    }
  );
}

async function readServiceWorkerValues(browser) {
  // runFunctionInServiceWorker evaluates its argument's source, so the reader
  // has to be inlined.
  return runFunctionInServiceWorker(
    browser,
    `async () => {
      const testing = getJSTestingFunctions();
      const previousLocale = testing.getDefaultLocale();
      testing.setDefaultLocale(${JSON.stringify(DEFAULT_LOCALE)});
      testing.setTimeZone("PST8PDT");
      try {
        return (${readRealmValues.toString()})();
      } finally {
        testing.setDefaultLocale(previousLocale);
        testing.setTimeZone(undefined);
      }
    }`
  );
}

async function runTest(prefs, expected) {
  await withServiceWorkerTab(
    [
      ["privacy.resistFingerprinting", false],
      ["privacy.fingerprintingProtection", false],
      ["privacy.fingerprintingProtection.pbmode", false],
      ["privacy.baselineFingerprintingProtection", false],
      ["javascript.options.use_fdlibm_for_sin_cos_tan", false],
      ...prefs,
    ],
    TEST_EMPTY_PAGE,
    async browser => {
      const windowValues = await readWindowValues(browser);
      const workerValues = await readServiceWorkerValues(browser);

      for (const [context, values] of [
        ["window", windowValues],
        ["service worker", workerValues],
      ]) {
        is(values.locale, expected.locale, `Locale in the ${context}`);
        is(
          values.timezoneOffset,
          expected.timezoneOffset,
          `Timezone offset in the ${context}`
        );
        if (expected.fdlibm) {
          Assert.deepEqual(
            values.math,
            FDLIBM_RESULTS,
            `Math uses fdlibm in the ${context}`
          );
        }
      }
      Assert.deepEqual(
        workerValues.math,
        windowValues.math,
        "The service worker and the window compute the same Math results"
      );
    }
  );
}

add_task(async function test_no_protection() {
  await runTest([], {
    locale: DEFAULT_LOCALE,
    timezoneOffset: PST_TIMEZONE_OFFSET,
  });
});

add_task(async function test_rfp_spoof_english() {
  await runTest(
    [
      ["privacy.resistFingerprinting", true],
      ["privacy.spoof_english", 2],
    ],
    { locale: SPOOFED_LOCALE, timezoneOffset: 0, fdlibm: true }
  );
});

add_task(async function test_rfp_without_spoof_english() {
  await runTest(
    [
      ["privacy.resistFingerprinting", true],
      ["privacy.spoof_english", 1],
    ],
    { locale: DEFAULT_LOCALE, timezoneOffset: 0, fdlibm: true }
  );
});

add_task(async function test_fpp_overrides() {
  await runTest(
    [
      ["privacy.fingerprintingProtection", true],
      [
        "privacy.fingerprintingProtection.overrides",
        "-AllTargets,+JSDateTimeUTC,+JSMathFdlibm,+JSLocale",
      ],
      ["privacy.spoof_english", 2],
    ],
    { locale: SPOOFED_LOCALE, timezoneOffset: 0, fdlibm: true }
  );
});
