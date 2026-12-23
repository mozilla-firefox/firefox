/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Test TrustPanel Breach Icon logic.
 */

"use strict";

Services.scriptloader.loadSubScript(
  getRootDirectory(gTestPath) + "head_trust_icon.js",
  this
);

add_task(async function test_breached_urlbar_icon_animation_logic() {
  let tab1;
  let tab2;
  let tab3;

  try {
    info("1. Visit breached site in first tab");

    tab1 = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: "https://example.org",
      waitForLoad: true,
    });

    await waitForTrustIconClass("breached", "Waiting for breached class");

    Assert.ok(
      trustIconContainer().classList.contains("breached"),
      "The trust icon has the breached class"
    );

    await waitForTrustIconClass(
      "breach-animating",
      "Waiting for breach animation"
    );

    Assert.ok(
      trustIconContainer().classList.contains("breach-animating"),
      "Should have breach-animating class on first visit"
    );

    info("2. Open a second, safe tab");

    tab2 = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: "about:blank",
      waitForLoad: true,
    });

    await waitForTrustIconWithoutClass(
      "breached",
      "Waiting for no breached class"
    );

    Assert.ok(
      !trustIconContainer().classList.contains("breached"),
      "Icon should not be breached on blank page"
    );

    info("3. Switch back to the first tab");

    await BrowserTestUtils.switchTab(gBrowser, tab1);

    await waitForTrustIconClass(
      "breached",
      "Waiting for breached after tab switch"
    );

    Assert.ok(
      trustIconContainer().classList.contains("breached"),
      "The trust icon should be breached again after switching back"
    );

    await waitForTrustIconWithoutClass(
      "breach-animating",
      "Waiting for no animation on tab switch"
    );

    Assert.ok(
      !trustIconContainer().classList.contains("breach-animating"),
      "Should NOT animate on tab switch back"
    );

    info("4. Visit a DIFFERENT breached site");

    await RemoteSettings("fxmonitor-breaches").emit("sync", {
      data: {
        current: [
          TEST_BREACH,
          {
            ...TEST_BREACH,
            id: "different-guid",
            Domain: "example.com",
          },
        ],
      },
    });

    tab3 = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: "https://example.com",
      waitForLoad: true,
    });

    await waitForTrustIconClass(
      "breached",
      "Waiting for breached on second domain"
    );

    Assert.ok(
      trustIconContainer().classList.contains("breached"),
      "The trust icon should be breached for the second site"
    );

    await waitForTrustIconClass("breach-animating", "Waiting for re-animation");

    Assert.ok(
      trustIconContainer().classList.contains("breach-animating"),
      "Should re-animate on new breached domain"
    );
  } finally {
    for (let tab of [tab3, tab2, tab1]) {
      if (tab && !tab.closing) {
        await BrowserTestUtils.removeTab(tab);
      }
    }
  }
});

// The breach list stores domains in their ASCII (punycode) form, so an IDN
// site has to be matched against its ASCII host rather than the host we
// display in the panel.
add_task(async function test_breached_idn_site() {
  const IDN_ASCII_HOST = "xn--hxajbheg2az3al.xn--jxalpdlp";
  const IDN_URL = `https://${IDN_ASCII_HOST}/`;

  Assert.notEqual(
    Services.io.newURI(IDN_URL).displayHost,
    IDN_ASCII_HOST,
    "The test site is displayed as an IDN, not as punycode"
  );

  await RemoteSettings("fxmonitor-breaches").emit("sync", {
    data: {
      current: [
        TEST_BREACH,
        {
          ...TEST_BREACH,
          id: "idn-guid",
          Domain: IDN_ASCII_HOST,
        },
      ],
    },
  });

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: IDN_URL,
    waitForLoad: true,
  });

  try {
    await waitForTrustIconClass(
      "breached",
      "Waiting for breached class on the IDN site"
    );

    await Promise.all(
      trustIconContainer()
        .getAnimations({ subtree: true })
        .map(anim => anim.finished.catch(() => {}))
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_no_trackers_blocked() {
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com",
    waitForLoad: true,
  });

  Assert.ok(
    !trustIconContainer().classList.contains("has-blocked-trackers"),
    "has-blocked-trackers class not present when no trackers are blocked"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_trackerCountShown_pref() {
  Services.prefs.clearUserPref("browser.urlbar.trackerCountShown");
  await PlacesUtils.history.clear();

  Assert.ok(
    !UrlbarPrefs.get("trackerCountShown"),
    "trackerCountShown pref starts as false"
  );

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    // See trackingAPI.js - this postMessage causes it to inject an iframe with
    // one of the blocked tracking hosts:
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "Waiting for has-blocked-trackers class"
  );

  Assert.ok(
    UrlbarPrefs.get("trackerCountShown"),
    "trackerCountShown pref is set to true after first tracker count display"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_blocked_trackers_updates_toolbar() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    // See trackingAPI.js - this postMessage causes it to inject an iframe with
    // one of the blocked tracking hosts:
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "has-blocked-trackers class should appear after a cryptominer is blocked"
  );

  Assert.equal(
    document.getElementById("trust-icon-tracker-count-shortform").textContent,
    "1",
    "Shortform label shows the blocked tracker count"
  );

  const iconContainer = document.getElementById("trust-icon-container");
  document.l10n.translateElements([iconContainer]);
  await TestUtils.waitForCondition(
    () =>
      iconContainer.getAttribute("aria-label") ===
      "View site information (1 tracker blocked)",
    "The accessibility tree exposes the number of trackers blocked"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_multiple_blockers_count() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    // See trackingAPI.js - this postMessage causes it to inject an iframe with
    // one of the blocked tracking hosts:
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "Waiting for has-blocked-trackers after cryptomining"
  );

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    content.postMessage("fingerprinting", "*");
  });

  await TestUtils.waitForCondition(
    () =>
      document.getElementById("trust-icon-tracker-count-shortform")
        .textContent == "2",
    "Shortform count should update to 2 after a second blocker fires"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_blocked_trackers_cleared_on_navigation() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    // See trackingAPI.js - this postMessage causes it to inject an iframe with
    // one of the blocked tracking hosts:
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "Waiting for has-blocked-trackers class to appear"
  );

  const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  BrowserTestUtils.startLoadingURIString(
    tab.linkedBrowser,
    "https://example.com"
  );
  await loaded;

  await waitForTrustIconWithoutClass(
    "has-blocked-trackers",
    "has-blocked-trackers class should be removed after navigating to a new page"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_tracker_count_cache_cleared_on_navigation() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "Waiting for has-blocked-trackers class"
  );

  Assert.equal(
    document.getElementById("trust-icon-tracker-count-shortform").textContent,
    "1",
    "Shortform shows 1 blocked tracker before navigation"
  );

  const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  BrowserTestUtils.startLoadingURIString(
    tab.linkedBrowser,
    "https://example.com"
  );
  await loaded;

  await waitForTrustIconWithoutClass(
    "has-blocked-trackers",
    "has-blocked-trackers should be absent after navigating to a clean page"
  );

  // The count text updates once the scanning hold resolves (it's hidden behind
  // the scanning shield until then), so wait for it rather than reading eagerly.
  await TestUtils.waitForCondition(
    () =>
      document.getElementById("trust-icon-tracker-count-shortform")
        .textContent === "0",
    "Shortform count becomes 0 after navigating to a clean page"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_entry_page_class_on_entry_page() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    // See trackingAPI.js - this postMessage causes it to inject an iframe with
    // one of the blocked tracking hosts:
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "Waiting for has-blocked-trackers class"
  );

  Assert.ok(
    trustIconContainer().classList.contains("entry-page"),
    "entry-page class is present on a site's first-visited page"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_tracker_count_hidden_when_feature_gate_disabled() {
  await ExperimentAPI.ready();
  const doCleanup = await NimbusTestUtils.enrollWithFeatureConfig({
    featureId: "urlbar",
    value: { trackerCountFeatureGate: false },
  });

  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      // See trackingAPI.js - this postMessage causes it to inject an iframe with
      // one of the blocked tracking hosts:
      content.postMessage("cryptomining", "*");
    });

    await waitForContentBlockingLog(tab.linkedBrowser);

    Assert.ok(
      !trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should not appear when trackerCountFeatureGate is false"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
    await doCleanup();
  }
});

add_task(async function test_tracker_count_hidden_when_pref_disabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.trackerCount.enabled", false]],
  });

  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForContentBlockingLog(tab.linkedBrowser);

    Assert.ok(
      !trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should not appear when trackerCount.enabled is false"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_tracker_count_hidden_when_toggle_switched_off() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.trackerCount.enabled", true]],
  });

  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForContentBlockingLog(tab.linkedBrowser);

    Assert.ok(
      trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should appear when trackerCount.enabled is true"
    );

    const prefChangeFalsePromise = TestUtils.waitForPrefChange(
      "browser.urlbar.trackerCount.enabled",
      newPrefValue => {
        if (newPrefValue) {
          return false;
        }
        is(
          newPrefValue,
          false,
          "trackerCount.enabled should be false after disabling it"
        );
        return true;
      }
    );

    await toggleTrackerCount();
    await prefChangeFalsePromise;

    Assert.ok(
      !trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should not appear after toggling trackerCount.enabled off"
    );

    const prefChangeTruePromise = TestUtils.waitForPrefChange(
      "browser.urlbar.trackerCount.enabled",
      newPrefValue => {
        if (!newPrefValue) {
          return false;
        }
        is(
          newPrefValue,
          true,
          "trackerCount.enabled should be true after re-enabling it"
        );
        return true;
      }
    );

    await toggleTrackerCount();
    await prefChangeTruePromise;

    Assert.ok(
      trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should re-appear after toggling trackerCount.enabled on again"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_tracker_count_hidden_when_etp_turned_off() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after a cryptominer is blocked"
    );

    await UrlbarTestUtils.openTrustPanel(window);

    const reloaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    EventUtils.synthesizeMouseAtCenter(
      window.document.getElementById("trustpanel-toggle"),
      {},
      window
    );
    await reloaded;

    await waitForTrustIconWithoutClass(
      "has-blocked-trackers",
      "has-blocked-trackers should be removed once ETP is off for the site"
    );
    Assert.equal(
      trackerCountShortform(),
      "0",
      "The count is cleared once ETP is off for the site"
    );
    await document.l10n.translateElements([trustIconContainer()]);
    Assert.equal(
      trustIconContainer().getAttribute("aria-label"),
      "View site information",
      "The accessible name no longer mentions blocked trackers"
    );

    await UrlbarTestUtils.openTrustPanel(window);

    const reloadedAgain = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    EventUtils.synthesizeMouseAtCenter(
      window.document.getElementById("trustpanel-toggle"),
      {},
      window
    );
    await reloadedAgain;

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "The count blocked while ETP was on is shown again once it is back on"
    );
  } finally {
    ContentBlockingAllowList.remove(tab.linkedBrowser);
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_tracker_count_updated_after_enabling() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.trackerCount.enabled", false]],
  });

  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForContentBlockingLog(tab.linkedBrowser);

    Assert.ok(
      !trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should not be applied when trackerCount.enabled is false"
    );

    await toggleTrackerCount();

    Assert.ok(
      trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should appear after toggling trackerCount.enabled on"
    );
    Assert.equal(
      trackerCountShortform(),
      "1",
      "Trackers blocked before the pref was enabled are counted"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
});

// The pref can also be changed outside the panel, through the checkbox in
// about:preferences. The icon, including its accessible name, must react to that
// as well, since nothing else rewrites the count while the feature is off.
add_task(async function test_pref_changed_outside_panel_updates_icon() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers class"
    );

    await document.l10n.translateElements([trustIconContainer()]);
    Assert.equal(
      trustIconContainer().getAttribute("aria-label"),
      "View site information (1 tracker blocked)",
      "The tracker count is included in the accessible name"
    );

    Services.prefs.setBoolPref("browser.urlbar.trackerCount.enabled", false);

    Assert.ok(
      !trustIconContainer().classList.contains("has-blocked-trackers"),
      "Disabling the pref elsewhere removes the tracker count from the icon"
    );

    await document.l10n.translateElements([trustIconContainer()]);
    Assert.equal(
      trustIconContainer().getAttribute("aria-label"),
      "View site information",
      "Disabling the pref elsewhere also hides the count from the accessible name"
    );
  } finally {
    Services.prefs.clearUserPref("browser.urlbar.trackerCount.enabled");
    await BrowserTestUtils.removeTab(tab);
  }
});

// Regression test for bug 2070204: when the tracker count feature is disabled,
// switching away from and back to a tab that has blocked trackers must not
// reveal (and animate) the tracker-count pill. On tab switch, updateIdentity
// runs #updateUrlbarIcon while the content-blocking log is already populated,
// which previously added the has-blocked-trackers class regardless of the pref.
add_task(async function test_no_tracker_count_on_tab_switch_when_disabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.trackerCount.enabled", false]],
  });

  await PlacesUtils.history.clear();

  const trackingTab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(trackingTab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    // Ensure the tracker blocking event is recorded:
    await waitForContentBlockingLog(trackingTab.linkedBrowser);

    const otherTab = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: "about:blank",
      waitForLoad: true,
    });

    await BrowserTestUtils.switchTab(gBrowser, trackingTab);

    Assert.ok(
      !trustIconContainer().classList.contains("has-blocked-trackers"),
      "has-blocked-trackers class should not appear after switching back when the tracker count is disabled"
    );

    await BrowserTestUtils.removeTab(otherTab);
  } finally {
    await BrowserTestUtils.removeTab(trackingTab);
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_scanning_shield_at_navigation_start() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com",
    waitForLoad: true,
  });

  await waitForTrustIconClass("secure", "Waiting for secure icon");

  // Simulate navigation start: the icon must drop to the neutral scanning
  // shield immediately and must NOT keep showing the secure check-mark before
  // the blocker check has run.
  gTrustPanelHandler.resetIconForNavigation();

  Assert.ok(
    trustIconContainer().classList.contains("scanning"),
    "Icon shows the scanning shield at navigation start"
  );
  Assert.ok(
    !trustIconContainer().classList.contains("secure"),
    "Icon does not show the secure check-mark before the blocker check"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_scanning_resolves_to_secure() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com",
    waitForLoad: true,
  });

  await waitForTrustIconClass(
    "secure",
    "Scanning resolves to secure once the blocker check completes"
  );
  Assert.ok(
    !trustIconContainer().classList.contains("scanning"),
    "Scanning shield is not left showing after the blocker check"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_reset_icon_same_vs_cross_host() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com",
    waitForLoad: true,
  });

  await waitForTrustIconClass("secure", "Waiting for resolved secure icon");

  // A navigation to a subdomain of the same site (different host, same base
  // domain) preserves the resolved icon: no re-scan.
  gTrustPanelHandler.resetIconForNavigation(
    Services.io.newURI("https://www.example.com/other")
  );
  Assert.ok(
    !trustIconContainer().classList.contains("scanning"),
    "Same-site navigation (subdomain) preserves the icon, no re-scan"
  );
  Assert.ok(
    trustIconContainer().classList.contains("secure"),
    "Same-site navigation keeps the resolved secure state"
  );

  // A navigation to a different site (different base domain) drops back to
  // the scanning shield.
  gTrustPanelHandler.resetIconForNavigation(
    Services.io.newURI("https://example.org/")
  );
  Assert.ok(
    trustIconContainer().classList.contains("scanning"),
    "Cross-site navigation drops to the scanning shield"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_same_site_navigation_preserves_state() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com",
    waitForLoad: true,
  });

  await waitForTrustIconClass("secure", "Initial page resolves to secure");

  // Navigate within the same site; the icon must stay resolved (no scanning,
  // no re-animation) rather than re-scanning.
  const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  BrowserTestUtils.startLoadingURIString(
    tab.linkedBrowser,
    "https://example.com/?same-site"
  );
  await loaded;

  Assert.ok(
    !trustIconContainer().classList.contains("scanning"),
    "Same-site navigation does not re-enter the scanning state"
  );
  Assert.ok(
    trustIconContainer().classList.contains("secure"),
    "Same-site navigation preserves the resolved secure icon"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_same_site_navigation_cumulative_tracker_count() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after a cryptominer is blocked"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      1,
      "One tracker is blocked on the first page"
    );

    // Removing has-blocked-trackers or adding entry-page would replay the
    // count pill's animation.
    const classChanges = [];
    const observer = new MutationObserver(() => {
      classChanges.push([...trustIconContainer().classList]);
    });
    observer.observe(trustIconContainer(), {
      attributes: true,
      attributeFilter: ["class"],
    });

    // Navigate within the same site (same host, new query) and block an
    // additional tracker of a different type.
    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      TRACKING_PAGE + "?same-site-page-2"
    );
    await loaded;

    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("fingerprinting", "*");
    });

    await TestUtils.waitForCondition(
      () =>
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent == "2",
      "Waiting for the cumulative count to reach 2 after a fingerprinter is blocked on the second page"
    );
    observer.disconnect();

    Assert.ok(
      classChanges.every(classes => classes.includes("has-blocked-trackers")),
      "The count pill stays shown throughout the same-site navigation"
    );
    Assert.ok(
      !trustIconContainer().classList.contains("entry-page"),
      "The entry-page animation is not replayed on a same-site page"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      2,
      "The tracker count is cumulative across same-site navigations"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_different_host_navigation_resets_tracker_count() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after a cryptominer is blocked"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      1,
      "One tracker is blocked on the first host"
    );

    // Navigate to a different host that also blocks a tracker.
    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      OTHER_HOST_TRACKING_PAGE
    );
    await loaded;

    await waitForTrustIconWithoutClass(
      "has-blocked-trackers",
      "Pill is absent right after navigating to a different host"
    );

    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("fingerprinting", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after a fingerprinter is blocked on the new host"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      1,
      "The tracker count resets when navigating to a different host"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(
  async function test_same_site_navigation_no_new_trackers_keeps_count_visible() {
    await PlacesUtils.history.clear();

    const tab = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: TRACKING_PAGE,
      waitForLoad: true,
    });

    try {
      await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
        content.postMessage("cryptomining", "*");
      });

      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Waiting for has-blocked-trackers after a cryptominer is blocked"
      );

      Assert.equal(
        Number(
          document.getElementById("trust-icon-tracker-count-shortform")
            .textContent
        ),
        1,
        "One tracker is blocked on the first page"
      );

      // Navigate within the same site without blocking any new trackers.
      const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
      BrowserTestUtils.startLoadingURIString(
        tab.linkedBrowser,
        TRACKING_PAGE + "?same-site-no-new-trackers"
      );
      await loaded;

      Assert.ok(
        trustIconContainer().classList.contains("has-blocked-trackers"),
        "The tracker pill stays visible when the next page on the same site blocks no new trackers"
      );
      Assert.equal(
        Number(
          document.getElementById("trust-icon-tracker-count-shortform")
            .textContent
        ),
        1,
        "The tracker count is unchanged when no new trackers are blocked on the next same-site page"
      );
    } finally {
      await BrowserTestUtils.removeTab(tab);
    }
  }
);

add_task(
  async function test_new_tab_same_host_tracker_count_independent_of_other_tabs() {
    await PlacesUtils.history.clear();

    const tabA = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: TRACKING_PAGE,
      waitForLoad: true,
    });

    try {
      await SpecialPowers.spawn(tabA.linkedBrowser, [], () => {
        content.postMessage("cryptomining", "*");
      });

      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Waiting for has-blocked-trackers on the first page of tab A"
      );

      // Navigate within the same site on tab A, blocking an additional tracker.
      const loaded = BrowserTestUtils.browserLoaded(tabA.linkedBrowser);
      BrowserTestUtils.startLoadingURIString(
        tabA.linkedBrowser,
        TRACKING_PAGE + "?tab-a-page-2"
      );
      await loaded;

      await SpecialPowers.spawn(tabA.linkedBrowser, [], () => {
        content.postMessage("fingerprinting", "*");
      });

      await TestUtils.waitForCondition(
        () =>
          document.getElementById("trust-icon-tracker-count-shortform")
            .textContent == "2",
        "Waiting for tab A's cumulative count to reach 2 after a fingerprinter is blocked on the second page"
      );

      Assert.equal(
        Number(
          document.getElementById("trust-icon-tracker-count-shortform")
            .textContent
        ),
        2,
        "Tab A shows a cumulative count of 2 across its own same-site navigations"
      );

      const tabB = await BrowserTestUtils.openNewForegroundTab({
        gBrowser,
        opening: TRACKING_PAGE,
        waitForLoad: true,
      });

      try {
        await SpecialPowers.spawn(tabB.linkedBrowser, [], () => {
          content.postMessage("cryptomining", "*");
        });

        await waitForTrustIconClass(
          "has-blocked-trackers",
          "Waiting for has-blocked-trackers on tab B"
        );

        Assert.equal(
          Number(
            document.getElementById("trust-icon-tracker-count-shortform")
              .textContent
          ),
          1,
          "Tab B only counts its own blocked tracker, independent of tab A"
        );

        await BrowserTestUtils.switchTab(gBrowser, tabA);

        await waitForTrustIconClass(
          "has-blocked-trackers",
          "Waiting for has-blocked-trackers to reappear after switching back to tab A"
        );

        Assert.equal(
          Number(
            document.getElementById("trust-icon-tracker-count-shortform")
              .textContent
          ),
          2,
          "Switching back to tab A shows its cumulative count again"
        );
      } finally {
        await BrowserTestUtils.removeTab(tabB);
      }
    } finally {
      await BrowserTestUtils.removeTab(tabA);
    }
  }
);

add_task(async function test_reload_accumulates_tracker_count() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after a cryptominer is blocked"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      1,
      "One tracker is blocked before the reload"
    );

    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    tab.linkedBrowser.reload();
    await loaded;

    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await TestUtils.waitForCondition(
      () =>
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent == "2",
      "Waiting for the cumulative count to reach 2 after the reload blocks the tracker again"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      2,
      "The tracker count is cumulative across reloads"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_returning_to_previous_host_resets_tracker_count() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
      content.postMessage("fingerprinting", "*");
    });

    await TestUtils.waitForCondition(
      () =>
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent == "2",
      "Waiting for the count to reach 2 on the first host"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      2,
      "Two trackers are blocked on the first host"
    );

    // Leave to a different host that blocks no trackers.
    let loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      OTHER_HOST_TRACKING_PAGE
    );
    await loaded;

    await waitForTrustIconWithoutClass(
      "has-blocked-trackers",
      "Pill is absent on the other host, which blocks no trackers"
    );
    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      0,
      "The count is 0 on the other host"
    );

    // Return to the first host: its earlier count must not resurface.
    loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, TRACKING_PAGE);
    await loaded;

    await waitForTrustIconWithoutClass(
      "has-blocked-trackers",
      "Pill is absent after returning to the first host with no trackers blocked yet"
    );

    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after a cryptominer is blocked on the revisited host"
    );

    Assert.equal(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      1,
      "The tracker count resets when returning to a previously visited host"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});
