/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const SJS_URL = "http://mochi.test:8888/" + TEST_PATH + "searchHashesV5.sjs";
const MALWARE_URL = "https://malware.example.com/";
const TEST1_HOST = "test1.example.com/";
const TEST1_URL = "https://test1.example.com/";

const { UrlClassifierTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/UrlClassifierTestUtils.sys.mjs"
);

const dbService = Cc["@mozilla.org/url-classifier/dbservice;1"].getService(
  Ci.nsIUrlClassifierDBService
);

async function sjs(query) {
  let response = await fetch(SJS_URL + "?" + query);
  return response.text();
}

async function requestCount() {
  return Number(await sjs("action=count"));
}

async function setupTask(name, ...v5Entry) {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "browser.safebrowsing.provider.google5.gethashURL",
        `${SJS_URL}?t=${name}&`,
      ],
    ],
  });
  await UrlClassifierTestUtils.addTestV5Entry(...v5Entry);
  dbService.clearCache();
  await sjs("action=reset");
}

async function cleanupTask() {
  dbService.clearCache();
  await sjs("action=reset");
  UrlClassifierTestUtils.cleanupTestV5Entry();
  await SpecialPowers.popPrefEnv();
}

async function expectBlocked(url) {
  let tab = BrowserTestUtils.addTab(gBrowser, url);
  await BrowserTestUtils.waitForContentEvent(
    tab.linkedBrowser,
    "AboutBlockedLoaded",
    true,
    undefined,
    true
  );
  ok(
    tab.linkedBrowser.documentURI.spec.includes("e=malwareBlocked"),
    `${url} is blocked as malware`
  );
  BrowserTestUtils.removeTab(tab);
}

async function expectLoaded(url) {
  let tab = BrowserTestUtils.addTab(gBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);
  is(tab.linkedBrowser.documentURI.spec, url, `${url} is not blocked`);
  BrowserTestUtils.removeTab(tab);
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.safebrowsing.provider.google5.enabled", true],
      [
        "browser.safebrowsing.provider.google5.excludeFromGoogleSafeBrowsingKeyCheck",
        true,
      ],
    ],
  });
});

add_task(async function test_completion_cached() {
  await setupTask("cached");

  await expectBlocked(MALWARE_URL);
  await expectBlocked(MALWARE_URL);
  is(await requestCount(), 1, "The second load is answered from the cache");

  dbService.expireSearchHashesCache();
  await expectBlocked(MALWARE_URL);
  is(await requestCount(), 2, "An expired shared cache entry is completed");

  await cleanupTask();
});

add_task(async function test_other_threat_type_does_not_confirm_table() {
  await setupTask("other_threat_type", undefined, TEST1_HOST);
  await sjs("action=setHost&host=" + TEST1_HOST + "&type=2");

  await expectLoaded(TEST1_URL);
  is(await requestCount(), 1, "The malware table hit is completed");

  await expectLoaded(TEST1_URL);
  is(await requestCount(), 1, "The cached answer does not list the URL");

  await cleanupTask();
});

add_task(async function test_clear_cache_resends() {
  await setupTask("clear_cache");

  await expectBlocked(MALWARE_URL);
  dbService.clearCache();
  await expectBlocked(MALWARE_URL);
  is(await requestCount(), 2, "clearCache() empties the shared cache");

  await cleanupTask();
});

add_task(async function test_memory_pressure_clears() {
  await setupTask("memory_pressure");

  await expectBlocked(MALWARE_URL);
  Services.obs.notifyObservers(null, "memory-pressure", "heap-minimize");
  await expectBlocked(MALWARE_URL);
  is(await requestCount(), 2, "memory-pressure empties the shared cache");

  await cleanupTask();
});

add_task(async function test_empty_body_not_confirmed() {
  await setupTask("empty_body");
  await sjs("action=setMode&mode=empty-once");

  await expectLoaded(MALWARE_URL);
  await expectBlocked(MALWARE_URL);
  is(await requestCount(), 2, "An empty response is not cached");

  await cleanupTask();
});
