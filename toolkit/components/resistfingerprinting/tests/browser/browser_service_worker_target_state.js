/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Checks that a service worker resolves the same set of active RFPTargets as
// its window under every protection mode: none, baseline, FPP (default and
// overridden), RFP, and the private browsing variants of FPP and RFP.

"use strict";

const NO_PROTECTION_PREFS = [
  ["privacy.fingerprintingProtection.testing", true],
  ["privacy.resistFingerprinting", false],
  ["privacy.resistFingerprinting.pbmode", false],
  ["privacy.fingerprintingProtection", false],
  ["privacy.fingerprintingProtection.pbmode", false],
  ["privacy.fingerprintingProtection.overrides", ""],
  ["privacy.baselineFingerprintingProtection", false],
  ["privacy.baselineFingerprintingProtection.overrides", ""],
];

// CanvasRandomization is only in the FPP defaults, ScreenAvailToResolution is
// in both the FPP and the baseline defaults, and NavigatorHWConcurrency is in
// neither.
const TARGETS = [
  "CanvasRandomization",
  "ScreenAvailToResolution",
  "NavigatorHWConcurrency",
];

const ALL_INACTIVE = Object.fromEntries(TARGETS.map(target => [target, false]));
const ALL_ACTIVE = Object.fromEntries(TARGETS.map(target => [target, true]));

async function checkTargetStates(browser, expected, context) {
  const windowStates = await SpecialPowers.spawn(browser, [TARGETS], targets =>
    Object.fromEntries(
      targets.map(target => [target, content.isRFPTargetActive(target)])
    )
  );
  // runFunctionInServiceWorker evaluates its argument's source, so the target
  // list has to be inlined.
  const workerStates = await runFunctionInServiceWorker(
    browser,
    `async () =>
      Object.fromEntries(
        ${JSON.stringify(TARGETS)}.map(target => [
          target,
          self.isRFPTargetActive(target),
        ])
      )`
  );

  for (const target of TARGETS) {
    is(
      windowStates[target],
      expected[target],
      `${target} in the ${context} window`
    );
    is(
      workerStates[target],
      expected[target],
      `${target} in the ${context} service worker`
    );
  }
}

async function checkPrivateTargetStates(expected) {
  const win = await BrowserTestUtils.openNewBrowserWindow({ private: true });
  try {
    const browser = win.gBrowser.selectedBrowser;
    BrowserTestUtils.startLoadingURIString(browser, TEST_EMPTY_PAGE);
    await BrowserTestUtils.browserLoaded(browser, false, TEST_EMPTY_PAGE);
    await checkTargetStates(browser, expected, "private");
  } finally {
    await BrowserTestUtils.closeWindow(win);
  }
}

async function runTest(prefs, expected, expectedPrivate) {
  await withServiceWorkerTab(
    [
      ["privacy.fingerprintingProtection.testing", true],
      ...NO_PROTECTION_PREFS,
      ...prefs,
    ],
    TEST_EMPTY_PAGE,
    async browser => {
      await checkTargetStates(browser, expected, "normal");
      if (expectedPrivate) {
        await checkPrivateTargetStates(expectedPrivate);
      }
    }
  );
}

add_task(async function test_no_protection() {
  await runTest([], ALL_INACTIVE);
});

add_task(async function test_baseline() {
  await runTest([["privacy.baselineFingerprintingProtection", true]], {
    CanvasRandomization: false,
    ScreenAvailToResolution: true,
    NavigatorHWConcurrency: false,
  });
});

add_task(async function test_baseline_overrides() {
  await runTest(
    [
      ["privacy.baselineFingerprintingProtection", true],
      [
        "privacy.baselineFingerprintingProtection.overrides",
        "+NavigatorHWConcurrency,-ScreenAvailToResolution",
      ],
    ],
    {
      CanvasRandomization: false,
      ScreenAvailToResolution: false,
      NavigatorHWConcurrency: true,
    }
  );
});

add_task(async function test_fpp_default() {
  await runTest([["privacy.fingerprintingProtection", true]], {
    CanvasRandomization: true,
    ScreenAvailToResolution: true,
    NavigatorHWConcurrency: false,
  });
});

add_task(async function test_fpp_overrides() {
  await runTest(
    [
      ["privacy.fingerprintingProtection", true],
      [
        "privacy.fingerprintingProtection.overrides",
        "+NavigatorHWConcurrency,-CanvasRandomization",
      ],
    ],
    {
      CanvasRandomization: false,
      ScreenAvailToResolution: true,
      NavigatorHWConcurrency: true,
    }
  );
});

add_task(async function test_rfp() {
  await runTest([["privacy.resistFingerprinting", true]], ALL_ACTIVE);
});

add_task(async function test_fpp_private_browsing() {
  await runTest(
    [["privacy.fingerprintingProtection.pbmode", true]],
    ALL_INACTIVE,
    {
      CanvasRandomization: true,
      ScreenAvailToResolution: true,
      NavigatorHWConcurrency: false,
    }
  );
});

add_task(async function test_rfp_private_browsing() {
  await runTest(
    [["privacy.resistFingerprinting.pbmode", true]],
    ALL_INACTIVE,
    ALL_ACTIVE
  );
});
