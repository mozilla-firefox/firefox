/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Under dFPI a third-party service worker carries a partitionKey rather than a
// firstPartyDomain, so its resistFingerprinting exemption is resolved from the
// partition key (PartionKeyIsAlsoExempted). Only the FPI path is covered by
// browser_fpiServiceWorkers_fingerprinting.js.

"use strict";

const TOP_LEVEL_PAGE =
  getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content",
    "https://example.net"
  ) + "empty.html";

const SPOOFED_HW_CONCURRENCY = Services.appinfo.OS == "Darwin" ? 8 : 4;
// dom.maxHardwareConcurrency clamps the real value, so an unspoofed worker
// reports 1 on any machine and can always be told apart from the spoofed one.
const UNSPOOFED_HW_CONCURRENCY = 1;

async function readHardwareConcurrency() {
  return self.navigator.hardwareConcurrency;
}

async function addFrame(browser, url) {
  return SpecialPowers.spawn(browser, [url], async src => {
    const frame = content.document.createElement("iframe");
    await new content.Promise(resolve => {
      frame.onload = resolve;
      frame.src = src;
      content.document.body.appendChild(frame);
    });
    return frame.browsingContext;
  });
}

async function runExemptionTest(exemptedDomains, expected) {
  await withServiceWorkerTab(
    [
      ["privacy.firstparty.isolate", false],
      [
        "network.cookie.cookieBehavior",
        Ci.nsICookieService.BEHAVIOR_PARTITION_FOREIGN,
      ],
      ["privacy.fingerprintingProtection", false],
      ["privacy.resistFingerprinting", true],
      ["privacy.resistFingerprinting.exemptedDomains", exemptedDomains],
      ["dom.maxHardwareConcurrency", UNSPOOFED_HW_CONCURRENCY],
    ],
    TOP_LEVEL_PAGE,
    async browser => {
      const frameBC = await addFrame(browser, TEST_EMPTY_PAGE);
      is(
        await SpecialPowers.spawn(
          frameBC,
          [],
          () =>
            content.document.effectiveStoragePrincipal.originAttributes
              .partitionKey
        ),
        "(https,example.net)",
        "The third-party frame is partitioned under the top-level site"
      );
      is(
        await runFunctionInServiceWorker(frameBC, readHardwareConcurrency),
        expected.thirdParty,
        `Third-party service worker hardwareConcurrency with exemptedDomains="${exemptedDomains}"`
      );

      BrowserTestUtils.startLoadingURIString(browser, TEST_EMPTY_PAGE);
      await BrowserTestUtils.browserLoaded(browser, false, TEST_EMPTY_PAGE);
      is(
        await runFunctionInServiceWorker(browser, readHardwareConcurrency),
        expected.firstParty,
        `First-party service worker hardwareConcurrency with exemptedDomains="${exemptedDomains}"`
      );
    }
  );
}

add_task(async function test_exempt_domain_not_exempt_partition() {
  await runExemptionTest("example.com", {
    firstParty: UNSPOOFED_HW_CONCURRENCY,
    thirdParty: SPOOFED_HW_CONCURRENCY,
  });
});

add_task(async function test_exempt_domain_and_partition() {
  await runExemptionTest("example.com,example.net", {
    firstParty: UNSPOOFED_HW_CONCURRENCY,
    thirdParty: UNSPOOFED_HW_CONCURRENCY,
  });
});

add_task(async function test_exempt_partition_only() {
  await runExemptionTest("example.net", {
    firstParty: SPOOFED_HW_CONCURRENCY,
    thirdParty: SPOOFED_HW_CONCURRENCY,
  });
});
