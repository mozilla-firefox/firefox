/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 1943536 - Tests that verify third-party trackers cannot trigger the
 *  opener and openerWithUserInteraction heuristics.
 */

const TEST_TRACKER_DOMAIN = "https://itisatracker.org/";
const TEST_TRACK_TOP_PAGE = TEST_TRACKER_DOMAIN + TEST_PATH + "page.html";

/**
 * A helper function to check the storage access permission.
 *
 * @param {string} top - The top level domain.
 * @param {string} third - The third party domain.
 * @param {boolean} set - Whether the storage access should be set.
 */
async function testStorageAccessPermission(top, third, set) {
  let expected = set
    ? Services.perms.ALLOW_ACTION
    : Services.perms.UNKNOWN_ACTION;

  let result = await SpecialPowers.testPermission(
    `3rdPartyStorage^${third}`,
    expected,
    top
  );

  ok(result, `The storage access ${set ? "should" : "shouldn't"} be set`);
}

/**
 * Interacts with the document in the given popup tab and waits for its
 * user-interaction permission, which gives the asynchronous opener heuristic
 * decision time to land before the caller checks the storage access
 * permission.
 *
 * @param {object} tab - The popup tab.
 */
async function interactWithPopup(tab) {
  let principal = tab.linkedBrowser.contentPrincipal;
  info("Interact with the popup to trigger the opener heuristic.");
  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    content.document.userInteractionForTesting();
  });
  await TestUtils.waitForCondition(
    () =>
      Services.perms.testPermissionFromPrincipal(
        principal,
        "storageAccessAPI"
      ) == Services.perms.ALLOW_ACTION,
    "The popup should have the user-interaction permission"
  );
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "network.cookie.cookieBehavior",
        Ci.nsICookieService.BEHAVIOR_PARTITION_FOREIGN,
      ],
      [
        "network.cookie.cookieBehavior.pbmode",
        Ci.nsICookieService.BEHAVIOR_PARTITION_FOREIGN,
      ],
      ["privacy.trackingprotection.enabled", false],
      ["privacy.trackingprotection.pbmode.enabled", false],
      ["privacy.trackingprotection.annotate_channels", true],
    ],
  });

  await UrlClassifierTestUtils.addTestTrackers();

  registerCleanupFunction(async _ => {
    await clearSiteTestData();
    await UrlClassifierTestUtils.cleanupTestTrackers();
  });

  await clearSiteTestData();
});

add_task(async function test_opener_heuristic_exclude_trackers() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "privacy.restrict3rdpartystorage.heuristic.exclude_third_party_trackers",
        true,
      ],
    ],
  });

  info("Creating a new tab.");
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_TOP_PAGE
  );

  info(
    "Call window.open() in the first-party context to open a third-party tracking URL."
  );
  let tabOpenPromise = BrowserTestUtils.waitForNewTab(gBrowser);

  await SpecialPowers.spawn(
    tab.linkedBrowser,
    [TEST_TRACK_TOP_PAGE],
    async domain => {
      content.open(domain);
    }
  );

  let openedTab = await tabOpenPromise;
  await interactWithPopup(openedTab);
  BrowserTestUtils.removeTab(openedTab);

  info(
    "Verify that the opener heuristic is not triggered when opening a third-party tracking URL."
  );
  await testStorageAccessPermission(
    TEST_TOP_PAGE,
    TEST_TRACKER_DOMAIN.slice(0, -1),
    false
  );

  info("Removing the tab");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_opener_heuristic_first_party_trackers() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "privacy.restrict3rdpartystorage.heuristic.exclude_third_party_trackers",
        true,
      ],
    ],
  });

  info("Creating a new tab with a first-party tracker.");
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_TRACK_TOP_PAGE
  );

  info("Call window.open() in the first-party context to open a URL.");
  let tabOpenPromise = BrowserTestUtils.waitForNewTab(gBrowser);

  await SpecialPowers.spawn(
    tab.linkedBrowser,
    [TEST_TOP_PAGE],
    async domain => {
      content.open(domain);
    }
  );

  let openedTab = await tabOpenPromise;
  await interactWithPopup(openedTab);
  BrowserTestUtils.removeTab(openedTab);

  info(
    "Verify that a first-party tracker is allowed to trigger opener heuristic."
  );
  await TestUtils.waitForCondition(
    () =>
      SpecialPowers.testPermission(
        `3rdPartyStorage^${TEST_DOMAIN.slice(0, -1)}`,
        Services.perms.ALLOW_ACTION,
        TEST_TRACKER_DOMAIN
      ),
    "The opener heuristic should grant storage access"
  );
  await testStorageAccessPermission(
    TEST_TRACKER_DOMAIN,
    TEST_DOMAIN.slice(0, -1),
    true
  );

  info("Removing the tab");
  BrowserTestUtils.removeTab(tab);
});

add_task(
  async function test_opener_user_interaction_heuristic_exclude_trackers() {
    await SpecialPowers.pushPrefEnv({
      set: [
        [
          "privacy.restrict3rdpartystorage.heuristic.opened_window_after_interaction",
          true,
        ],
        [
          "privacy.restrict3rdpartystorage.heuristic.exclude_third_party_trackers",
          true,
        ],
      ],
    });

    info("Creating a new tab.");
    let tab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      TEST_TOP_PAGE
    );

    info(
      "Call window.open() in the first-party context to open a third-party tracking URL."
    );
    let tabOpenPromise = BrowserTestUtils.waitForNewTab(gBrowser);

    await SpecialPowers.spawn(
      tab.linkedBrowser,
      [TEST_TRACK_TOP_PAGE],
      async domain => {
        content.open(domain);
      }
    );

    let openedTab = await tabOpenPromise;

    info("Trigger the user interaction in the tracking popup.");
    await interactWithPopup(openedTab);

    info("Close the tracking popup.");
    BrowserTestUtils.removeTab(openedTab);

    info("Verify that the user interaction heuristic is not triggered.");
    await testStorageAccessPermission(
      TEST_TOP_PAGE,
      TEST_TRACKER_DOMAIN.slice(0, -1),
      false
    );

    info("Removing the tab");
    BrowserTestUtils.removeTab(tab);
  }
);
