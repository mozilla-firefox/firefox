/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// The existing ServiceWorkerGlobalScope coverage only checks
// navigator.hardwareConcurrency (browser_fpiServiceWorkers_fingerprinting.js).
// Each property is compared against the controlling window, and the userAgent is
// also pinned to the value nsIRFPService spoofs, because on desktop the spoofed
// platform strings match the real ones and a comparison alone would pass even if
// the worker stopped spoofing.

"use strict";

const spoofedUserAgent = Services.rfp.getSpoofedUserAgent(false);

// oscpu, buildID and doNotTrack are Navigator-only, so they cannot be read from
// worker scope. Stringified and evaluated in the target scope, so it must be
// self-contained.
async function readNavigatorIdentity() {
  const result = {};
  for (const name of [
    "userAgent",
    "appVersion",
    "platform",
    "hardwareConcurrency",
  ]) {
    result[name] = self.navigator[name];
  }
  return result;
}

// navigator.language and navigator.languages are not spoofed by
// resistFingerprinting: accept-language spoofing is driven by
// privacy.spoof_english, which rewrites intl.accept_languages (RFPHelper).
async function readNavigatorLanguages() {
  return {
    language: self.navigator.language,
    languages: self.navigator.languages.join(","),
  };
}

async function runIdentityTest(resistFingerprinting) {
  await withServiceWorkerTab(
    [["privacy.resistFingerprinting", resistFingerprinting]],
    TEST_EMPTY_PAGE,
    async browser => {
      const windowValues = await runFunctionInWindow(
        browser,
        readNavigatorIdentity
      );
      const workerValues = await runFunctionInServiceWorker(
        browser,
        readNavigatorIdentity
      );

      const names = Object.keys(windowValues);
      Assert.greater(names.length, 0, "navigator properties were read");
      Assert.deepEqual(
        Object.keys(workerValues),
        names,
        "the service worker reported the same navigator properties as the window"
      );

      for (const name of names) {
        is(
          workerValues[name],
          windowValues[name],
          `navigator.${name} in the service worker should match the window ` +
            `(resistFingerprinting=${resistFingerprinting})`
        );
      }

      if (resistFingerprinting) {
        is(
          workerValues.userAgent,
          spoofedUserAgent,
          "navigator.userAgent in the service worker should be spoofed"
        );
        is(
          workerValues.hardwareConcurrency,
          SpecialPowers.Services.appinfo.OS == "Darwin" ? 8 : 4,
          "navigator.hardwareConcurrency in the service worker should be spoofed"
        );
      }
    }
  );
}

add_task(async function test_sw_navigator_spoofing_enabled() {
  await runIdentityTest(true);
});

add_task(async function test_sw_navigator_consistency_disabled() {
  await runIdentityTest(false);
});

// A non-English accept-language list makes the spoofed value observable: with
// spoofing off the service worker must expose the configured list, with spoofing
// on the English one.
add_task(async function test_sw_navigator_language_spoofing() {
  for (const [spoofEnglish, expected] of [
    [1, { language: "de-DE", languages: "de-DE,de" }],
    [2, { language: "en-US", languages: "en-US,en" }],
  ]) {
    await withServiceWorkerTab(
      [
        ["intl.accept_languages", "de-DE, de"],
        ["privacy.resistFingerprinting", true],
        ["privacy.spoof_english", spoofEnglish],
      ],
      TEST_EMPTY_PAGE,
      async browser => {
        const windowValues = await runFunctionInWindow(
          browser,
          readNavigatorLanguages
        );
        const workerValues = await runFunctionInServiceWorker(
          browser,
          readNavigatorLanguages
        );

        for (const name of Object.keys(expected)) {
          is(
            workerValues[name],
            expected[name],
            `navigator.${name} in the service worker (spoof_english=${spoofEnglish})`
          );
          is(
            workerValues[name],
            windowValues[name],
            `navigator.${name} in the service worker should match the window ` +
              `(spoof_english=${spoofEnglish})`
          );
        }
      }
    );
  }
});

async function readHardwareConcurrency() {
  return self.navigator.hardwareConcurrency;
}

// Pinning dom.maxHardwareConcurrency to 1 keeps the unprotected value apart
// from the tiered ones (4 or 8).
add_task(async function test_sw_navigator_hw_concurrency_tiered() {
  for (const [overrides, tiered] of [
    ["", true],
    ["-NavigatorHWConcurrencyTiered", false],
  ]) {
    await withServiceWorkerTab(
      [
        ["dom.maxHardwareConcurrency", 1],
        ["privacy.resistFingerprinting", false],
        ["privacy.fingerprintingProtection", true],
        ["privacy.fingerprintingProtection.overrides", overrides],
      ],
      TEST_EMPTY_PAGE,
      async browser => {
        const windowValue = await runFunctionInWindow(
          browser,
          readHardwareConcurrency
        );
        const workerValue = await runFunctionInServiceWorker(
          browser,
          readHardwareConcurrency
        );

        if (tiered) {
          ok(
            [4, 8].includes(workerValue),
            `navigator.hardwareConcurrency in the service worker should be tiered, got ${workerValue}`
          );
        } else {
          is(
            workerValue,
            1,
            "navigator.hardwareConcurrency in the service worker should follow dom.maxHardwareConcurrency"
          );
        }
        is(
          workerValue,
          windowValue,
          `navigator.hardwareConcurrency in the service worker should match the window (overrides="${overrides}")`
        );
      }
    );
  }
});

async function readNetworkState() {
  return {
    onLine: self.navigator.onLine,
    connectionType: self.navigator.connection?.type,
  };
}

// Going offline makes navigator.onLine observable. The service worker is
// registered while still online, since its script cannot be fetched offline;
// runFunctionInServiceWorker then reuses that registration. On desktop the
// unspoofed connection type is "none", the spoofed one "unknown".
add_task(async function test_sw_navigator_network_state() {
  for (const resistFingerprinting of [true, false]) {
    await withServiceWorkerTab(
      [
        ["dom.netinfo.enabled", true],
        ["privacy.resistFingerprinting", resistFingerprinting],
      ],
      TEST_EMPTY_PAGE,
      async browser => {
        await registerTesterServiceWorker(browser);

        const manageOfflineStatus = Services.io.manageOfflineStatus;
        const wasOffline = Services.io.offline;
        Services.io.manageOfflineStatus = false;
        Services.io.offline = true;
        try {
          await SpecialPowers.spawn(browser, [], () =>
            ContentTaskUtils.waitForCondition(
              () => Services.io.offline,
              "the content process went offline"
            )
          );

          const windowValues = await runFunctionInWindow(
            browser,
            readNetworkState
          );
          const workerValues = await runFunctionInServiceWorker(
            browser,
            readNetworkState
          );

          is(
            workerValues.onLine,
            resistFingerprinting,
            `navigator.onLine in the service worker while offline (resistFingerprinting=${resistFingerprinting})`
          );
          is(
            workerValues.connectionType,
            resistFingerprinting ? "unknown" : "none",
            `navigator.connection.type in the service worker (resistFingerprinting=${resistFingerprinting})`
          );
          Assert.deepEqual(
            workerValues,
            windowValues,
            `navigator network state in the service worker should match the window (resistFingerprinting=${resistFingerprinting})`
          );
        } finally {
          Services.io.offline = wasOffline;
          Services.io.manageOfflineStatus = manageOfflineStatus;
        }
      }
    );
  }
});
