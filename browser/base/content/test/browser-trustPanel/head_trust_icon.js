/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from head.js */

ChromeUtils.defineESModuleGetters(this, {
  ContentBlockingAllowList:
    "moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs",
  RemoteSettings: "resource://services-settings/remote-settings.sys.mjs",
  BrowserTestUtils: "resource://testing-common/BrowserTestUtils.sys.mjs",
  ExperimentAPI: "resource://nimbus/ExperimentAPI.sys.mjs",
  NimbusTestUtils: "resource://testing-common/NimbusTestUtils.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  UrlClassifierTestUtils:
    "resource://testing-common/UrlClassifierTestUtils.sys.mjs",
});

const TRACKING_PAGE =
  // eslint-disable-next-line sdl/no-insecure-url
  "http://tracking.example.org/browser/browser/base/content/test/browser-protectionsUI/trackingPage.html";

// Same trackingPage.html, served from a different eTLD+1 than TRACKING_PAGE
// (and than the cryptomining/fingerprinting tracker hosts, which are under
// example.com) so that navigations between the two count as cross-site.
// another-tracking.example.net is a pre-registered test-only domain used
// elsewhere in the tree for this same purpose (see server-locations.txt).
const OTHER_HOST_TRACKING_PAGE =
  // eslint-disable-next-line sdl/no-insecure-url
  "http://another-tracking.example.net/browser/browser/base/content/test/browser-protectionsUI/trackingPage.html";

// Cross-site to TRACKING_PAGE. Responds with 204 No Content, or redirects when
// given a ?redirect=<url> query.
const NO_CONTENT_URL =
  // eslint-disable-next-line sdl/no-insecure-url
  "http://another-tracking.example.net/browser/browser/base/content/test/browser-trustPanel/navigation.sjs";

const TEST_BREACH = {
  // Make sure the breach is a recent one, since breaches older than a year are not taken into account:
  AddedDate: Temporal.Now.plainDateTimeISO().toString(),
  BreachDate: Temporal.Now.plainDateISO().toString(),
  Domain: "example.org",
  Name: "TestBreach",
  PwnCount: 42,
  DataClasses: ["Email addresses", "Passwords"],
  _status: "synced",
  id: "047940fe-d2fd-4314-b636-b4a952ee1234",
  last_modified: "1541615610052",
  schema: "1541615609018",
};

add_setup(async function setup() {
  await RemoteSettings("fxmonitor-breaches").emit("sync", {
    data: { current: [TEST_BREACH] },
  });

  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.trustPanel.featureGate", true],
      ["browser.urlbar.trustPanel.breachAlerts", true],
      [
        "urlclassifier.features.cryptomining.blacklistHosts",
        "cryptomining.example.com",
      ],
      [
        "urlclassifier.features.cryptomining.annotate.blacklistHosts",
        "cryptomining.example.com",
      ],
      [
        "urlclassifier.features.fingerprinting.blacklistHosts",
        "fingerprinting.example.com",
      ],
      [
        "urlclassifier.features.fingerprinting.annotate.blacklistHosts",
        "fingerprinting.example.com",
      ],
      // trackingPage.html contains a static <iframe src="http://trackertest.org/">.
      // These tests check for other types of tracking, but its
      // presence can interfere with tests that check for a specific number of
      // blocked trackers. Thus, we exclude them from being counted as trackers:
      ["urlclassifier.trackingSkipURLs", "*://trackertest.org/*"],
      ["urlclassifier.trackingAnnotationSkipURLs", "*://trackertest.org/*"],
      // Some platforms reduce motion by default, which skips the tracker
      // count animations.
      ["ui.prefersReducedMotion", 0],
    ],
  });
  await UrlClassifierTestUtils.addTestHostsFromPrefs();

  // Wait a tick to ensure any initial about:blank background fetches
  // complete BEFORE we reset the cache.
  /* eslint-disable mozilla/no-arbitrary-setTimeout */
  await new Promise(r => setTimeout(r, 500));

  registerCleanupFunction(async () => {
    // The trust icon lives in the (chrome) urlbar, so its animations can outlive
    // the tab that triggered them. Let them finish so vsync is disabled before
    // the harness's end-of-file teardown check.
    await Promise.all(
      trustIconContainer()
        .getAnimations({ subtree: true })
        .map(anim => anim.finished.catch(() => {}))
    );
    await UrlClassifierTestUtils.cleanupTestTrackers();
    await PlacesUtils.history.clear();
    Services.prefs.clearUserPref("browser.urlbar.trackerCountShown");
  });
});

function trustIconContainer() {
  return document.getElementById("trust-icon-container");
}

async function waitForTrustIconClass(className, message) {
  await TestUtils.waitForCondition(
    () => trustIconContainer()?.classList.contains(className),
    message,
    100,
    100
  );
}

async function waitForTrustIconWithoutClass(className, message) {
  await TestUtils.waitForCondition(
    () => !trustIconContainer()?.classList.contains(className),
    message,
    100,
    100
  );
}

/**
 * The tracker-count prefs only gate whether the trust icon reacts to blocked
 * trackers, not whether the platform records them. Waiting for the log to be
 * populated guarantees that any code under test observing
 * #computeTrackerCount() runs after the block has happened.
 *
 * @param {Browser} browser The browser whose content-blocking log to poll.
 */
async function waitForContentBlockingLog(browser) {
  await TestUtils.waitForCondition(
    () => Object.keys(JSON.parse(browser.getContentBlockingLog())).length,
    "Waiting for the content-blocking log to record the blocked tracker"
  );
}

async function toggleTrackerCount() {
  const popup = window.document.getElementById("trustpanel-popup");
  if (popup?.state != "open") {
    await UrlbarTestUtils.openTrustPanel(window);
  }

  EventUtils.synthesizeMouseAtCenter(
    window.document.getElementById("trackercount-toggle"),
    {},
    window
  );
}

function trackerCountShortform() {
  return document.getElementById("trust-icon-tracker-count-shortform")
    .textContent;
}
