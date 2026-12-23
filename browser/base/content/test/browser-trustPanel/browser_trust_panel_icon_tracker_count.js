/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Test the trust icon's tracker count, entry page state and tooltip across
 * navigations, tab switches and tab moves.
 */

"use strict";

Services.scriptloader.loadSubScript(
  getRootDirectory(gTestPath) + "head_trust_icon.js",
  this
);

async function openTabWithBlockedCryptominer() {
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });
  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    content.postMessage("cryptomining", "*");
  });
  await TestUtils.waitForCondition(
    () => trackerCountShortform() == "1",
    "Waiting for the cryptominer to be counted"
  );
  return tab;
}

async function blockFingerprinterAndWaitForCount(browser, count) {
  await SpecialPowers.spawn(browser, [], () => {
    content.postMessage("fingerprinting", "*");
  });
  await TestUtils.waitForCondition(
    () => trackerCountShortform() == String(count),
    `Waiting for the tracker count to reach ${count}`
  );
}

add_task(async function test_cross_site_load_without_document_keeps_count() {
  await PlacesUtils.history.clear();
  const tab = await openTabWithBlockedCryptominer();

  try {
    // A 204 response starts a cross-site load that never replaces the page,
    // like a download or a stopped load.
    const stopped = BrowserTestUtils.browserStopped(
      tab.linkedBrowser,
      NO_CONTENT_URL,
      true
    );
    BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, NO_CONTENT_URL);
    await stopped;
    Assert.equal(
      tab.linkedBrowser.currentURI.spec,
      TRACKING_PAGE,
      "The page was not replaced"
    );

    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      TRACKING_PAGE + "?after-no-content"
    );
    await loaded;
    await blockFingerprinterAndWaitForCount(tab.linkedBrowser, 2);

    Assert.equal(
      trackerCountShortform(),
      "2",
      "The count is kept after a cross-site load that didn't load a page"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_same_site_link_through_cross_site_redirect() {
  await PlacesUtils.history.clear();
  const tab = await openTabWithBlockedCryptominer();

  try {
    const destination = TRACKING_PAGE + "?after-redirect";
    const loaded = BrowserTestUtils.browserLoaded(
      tab.linkedBrowser,
      false,
      destination
    );
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      `${NO_CONTENT_URL}?redirect=${encodeURIComponent(destination)}`
    );
    await loaded;
    await blockFingerprinterAndWaitForCount(tab.linkedBrowser, 2);

    Assert.equal(
      trackerCountShortform(),
      "2",
      "The count continues after redirecting through another site back to the same site"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_background_cross_site_navigation_resets_count() {
  await PlacesUtils.history.clear();
  const tabA = await openTabWithBlockedCryptominer();
  const tabB = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "about:blank",
  });

  try {
    const loaded = BrowserTestUtils.browserLoaded(tabA.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tabA.linkedBrowser,
      OTHER_HOST_TRACKING_PAGE
    );
    await loaded;
    await SpecialPowers.spawn(tabA.linkedBrowser, [], () => {
      content.postMessage("fingerprinting", "*");
    });
    await TestUtils.waitForCondition(
      () =>
        tabA.linkedBrowser
          .getContentBlockingLog()
          .includes("fingerprinting.example.com"),
      "Waiting for the fingerprinter to be blocked in the background tab"
    );

    await BrowserTestUtils.switchTab(gBrowser, tabA);
    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after switching to tab A"
    );

    Assert.equal(
      trackerCountShortform(),
      "1",
      "Only trackers from the site the tab navigated to in the background are counted"
    );
  } finally {
    await BrowserTestUtils.removeTab(tabB);
    await BrowserTestUtils.removeTab(tabA);
  }
});

add_task(async function test_trackers_blocked_after_load_are_counted() {
  await PlacesUtils.history.clear();
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "urlclassifier.features.cryptomining.blacklistHosts",
        "cryptomining.example.com,test1.example.com",
      ],
      [
        "urlclassifier.features.cryptomining.annotate.blacklistHosts",
        "cryptomining.example.com,test1.example.com",
      ],
    ],
  });
  await UrlClassifierTestUtils.addTestHostsFromPrefs();
  const tab = await openTabWithBlockedCryptominer();

  try {
    // A second cryptominer doesn't change the page's content-blocking state,
    // so it doesn't trigger a content-blocking event.
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      const iframe = content.document.createElement("iframe");
      // eslint-disable-next-line sdl/no-insecure-url
      iframe.src = "http://test1.example.com/";
      content.document.body.appendChild(iframe);
    });
    await TestUtils.waitForCondition(
      () =>
        tab.linkedBrowser.getContentBlockingLog().includes("test1.example.com"),
      "Waiting for the second cryptominer to be blocked"
    );

    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      TRACKING_PAGE + "?after-late-tracker"
    );
    await loaded;
    await TestUtils.waitForCondition(
      () => trackerCountShortform() == "2",
      "Waiting for the count to include the tracker blocked after load"
    );

    Assert.equal(
      trackerCountShortform(),
      "2",
      "Trackers blocked after the previous page loaded are included"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
});

/**
 * Check that a tab's cumulative tracker count survives moving it to another
 * window, and keeps adding up on the same site afterwards.
 *
 * @param {Function} moveTab
 *   Moves the given tab to another window, and resolves to the window and
 *   the moved tab's browser as `{ win, browser }`.
 */
async function doTabMoveTest(moveTab) {
  await PlacesUtils.history.clear();
  const tab = await openTabWithBlockedCryptominer();

  let loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  BrowserTestUtils.startLoadingURIString(
    tab.linkedBrowser,
    TRACKING_PAGE + "?before-move"
  );
  await loaded;
  await blockFingerprinterAndWaitForCount(tab.linkedBrowser, 2);

  const { win, browser } = await moveTab(tab);
  try {
    const shortform = () =>
      win.document.getElementById("trust-icon-tracker-count-shortform")
        .textContent;
    await TestUtils.waitForCondition(
      () => shortform() == "2",
      "Waiting for the moved tab to show its cumulative count"
    );
    Assert.ok(true, "Moving the tab to another window keeps its count");

    loaded = BrowserTestUtils.browserLoaded(browser);
    BrowserTestUtils.startLoadingURIString(
      browser,
      TRACKING_PAGE + "?after-move"
    );
    await loaded;
    await SpecialPowers.spawn(browser, [], () => {
      content.postMessage("cryptomining", "*");
    });
    await TestUtils.waitForCondition(
      () => shortform() == "3",
      "Waiting for the count to keep adding up after the move"
    );
    Assert.ok(
      true,
      "The count keeps adding up on the same site after the move"
    );
  } finally {
    await BrowserTestUtils.closeWindow(win);
  }
}

add_task(async function test_tab_moved_to_new_window_keeps_count() {
  await doTabMoveTest(async tab => {
    const win = gBrowser.replaceTabWithWindow(tab);
    await TestUtils.topicObserved(
      "browser-delayed-startup-finished",
      subject => subject == win
    );
    return { win, browser: win.gBrowser.selectedBrowser };
  });
});

add_task(async function test_tab_moved_to_existing_window_keeps_count() {
  await doTabMoveTest(async tab => {
    const win = await BrowserTestUtils.openNewBrowserWindow();
    const movedTab = win.gBrowser.adoptTab(tab, { selectTab: true });
    return { win, browser: movedTab.linkedBrowser };
  });
});

add_task(async function test_scanning_does_not_mask_breach() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.org",
    waitForLoad: true,
  });

  // A breached page is a definitive state and must show through, rather than
  // being replaced by the scanning shield.
  await waitForTrustIconClass("breached", "Waiting for breached class");
  Assert.ok(
    !trustIconContainer().classList.contains("scanning"),
    "Breach shows through instead of the scanning shield"
  );

  // Let the breach pulse animation finish before teardown, otherwise it can
  // leave the compositor's vsync enabled when the test file ends.
  await Promise.all(
    trustIconContainer()
      .getAnimations({ subtree: true })
      .map(anim => anim.finished.catch(() => {}))
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_no_scanning_when_feature_disabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.trackerCount.enabled", false]],
  });
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com",
    waitForLoad: true,
  });

  await waitForTrustIconClass("secure", "Waiting for secure icon");

  // With the tracker feature off there is no behavior change: navigation
  // start leaves the secure icon untouched.
  gTrustPanelHandler.resetIconForNavigation();

  Assert.ok(
    !trustIconContainer().classList.contains("scanning"),
    "Scanning shield does not appear when the tracker feature is disabled"
  );
  Assert.ok(
    trustIconContainer().classList.contains("secure"),
    "Secure icon is unchanged when the tracker feature is disabled"
  );

  await BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_no_entry_page_class_on_followup_navigations() {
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

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers class"
    );

    // Navigate within the same site (same host, new query).
    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      TRACKING_PAGE + "?same-site"
    );
    await loaded;

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Pill stays visible after same-site navigation with no new trackers"
    );

    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after a cryptominer is blocked on a new page"
    );

    Assert.ok(
      !trustIconContainer().classList.contains("entry-page"),
      "entry-page class is not present on followup navigations"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_tab_switch_preserves_resolved_secure_icon() {
  await PlacesUtils.history.clear();

  const noTrackerTab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com",
    waitForLoad: true,
  });
  await waitForTrustIconClass("secure", "No-tracker tab resolves to secure");

  const otherTab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "about:blank",
    waitForLoad: true,
  });

  // Returning must keep the check-mark, not re-enter scanning. Assert
  // synchronously: scanning self-resolves in seconds, so a polled wait would
  // miss the flash of the shield the user actually sees.
  await BrowserTestUtils.switchTab(gBrowser, noTrackerTab);
  Assert.ok(
    trustIconContainer().classList.contains("secure"),
    "Tab switch preserves the check-mark"
  );
  Assert.ok(
    !trustIconContainer().classList.contains("scanning"),
    "Tab switch does not drop to the scanning shield"
  );

  await BrowserTestUtils.removeTab(otherTab);
  await BrowserTestUtils.removeTab(noTrackerTab);
});

add_task(async function test_no_entry_page_class_on_refresh() {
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
    "Waiting for has-blocked-trackers on first load"
  );

  Assert.ok(
    trustIconContainer().classList.contains("entry-page"),
    "entry-page class is present on first-loaded page"
  );

  const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  tab.linkedBrowser.reload();
  await loaded;

  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "Waiting for has-blocked-trackers after reload"
  );

  Assert.ok(
    !trustIconContainer().classList.contains("entry-page"),
    "entry-page class is not re-applied after a reload"
  );

  await BrowserTestUtils.removeTab(tab);
});

add_task(async function test_no_entry_page_class_on_tab_switch_back() {
  await PlacesUtils.history.clear();

  const trackingTab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  await SpecialPowers.spawn(trackingTab.linkedBrowser, [], () => {
    content.postMessage("cryptomining", "*");
  });

  await waitForTrustIconClass(
    "has-blocked-trackers",
    "Waiting for has-blocked-trackers on first load"
  );

  Assert.ok(
    trustIconContainer().classList.contains("entry-page"),
    "entry-page class is present on first-loaded page"
  );

  const otherTab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "about:blank",
    waitForLoad: true,
  });

  try {
    await BrowserTestUtils.switchTab(gBrowser, trackingTab);

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers to reappear after switching back"
    );

    Assert.ok(
      !trustIconContainer().classList.contains("entry-page"),
      "entry-page class is not re-applied after switching back to the tab"
    );
  } finally {
    await BrowserTestUtils.removeTab(trackingTab);
    await BrowserTestUtils.removeTab(otherTab);
  }
});

add_task(async function test_entry_page_class_on_restored_tab() {
  await PlacesUtils.history.clear();
  await SpecialPowers.pushPrefEnv({
    set: [["browser.sessionstore.restore_on_demand", true]],
  });
  const tab = BrowserTestUtils.addTab(gBrowser, "about:blank", {
    createLazyBrowser: true,
  });
  SessionStore.setTabState(
    tab,
    JSON.stringify({
      entries: [
        {
          url: TRACKING_PAGE,
          triggeringPrincipal_base64: E10SUtils.SERIALIZED_SYSTEMPRINCIPAL,
        },
      ],
    })
  );

  try {
    await TestUtils.waitForCondition(
      () => tab.hasAttribute("pending"),
      "Waiting for the tab to be pending restore"
    );
    const loaded = BrowserTestUtils.browserLoaded(
      tab.linkedBrowser,
      false,
      TRACKING_PAGE
    );
    await BrowserTestUtils.switchTab(gBrowser, tab);
    await loaded;
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });
    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers on the restored tab"
    );

    Assert.ok(
      trustIconContainer().classList.contains("entry-page"),
      "entry-page class is present on a restored tab's first load"
    );
  } finally {
    BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_entry_page_class_after_enabling_tracker_count() {
  await PlacesUtils.history.clear();
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.trackerCount.enabled", false]],
  });
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await SpecialPowers.popPrefEnv();
    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    tab.linkedBrowser.reload();
    await loaded;
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });
    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers after enabling the tracker count"
    );

    Assert.ok(
      trustIconContainer().classList.contains("entry-page"),
      "entry-page class is present on a site's first load since the tracker count was enabled"
    );
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_tracker_count_shown_glean_event_entry_page() {
  await PlacesUtils.history.clear();

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    await Services.fog.testFlushAllChildren();
    Services.fog.testResetFOG();

    Assert.equal(
      Glean.trustpanel.trackerCountShown.testGetValue(),
      null,
      "No trackerCountShown event recorded yet"
    );

    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.postMessage("cryptomining", "*");
    });

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers class on the trust icon container"
    );

    await Services.fog.testFlushAllChildren();

    const events = Glean.trustpanel.trackerCountShown.testGetValue();
    Assert.ok(
      Array.isArray(events) && events.length === 1,
      "The trackerCountShown Glean event was recorded exactly once"
    );
    Assert.equal(
      events[0].extra.first_site_load_in_tab,
      "true",
      "first_site_load_in_tab is true on a first-visited page of the site"
    );
  } finally {
    await BrowserTestUtils.removeTab(tab);
  }
});

add_task(
  async function test_tracker_count_shown_glean_event_followup_navigation() {
    await PlacesUtils.history.clear();

    const tab = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: TRACKING_PAGE,
      waitForLoad: true,
    });

    try {
      await Services.fog.testFlushAllChildren();
      Services.fog.testResetFOG();

      Assert.equal(
        Glean.trustpanel.trackerCountShown.testGetValue(),
        null,
        "No trackerCountShown event recorded yet"
      );

      await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
        content.postMessage("cryptomining", "*");
      });

      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Waiting for has-blocked-trackers class on the trust icon container"
      );

      // Navigate within the same site (same host, new query).
      const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
      BrowserTestUtils.startLoadingURIString(
        tab.linkedBrowser,
        TRACKING_PAGE + "?same-site"
      );
      await loaded;

      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Pill stays visible after same-site navigation with no new trackers"
      );

      await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
        content.postMessage("cryptomining", "*");
      });

      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Waiting for has-blocked-trackers after a cryptominer is blocked on a new page"
      );

      await Services.fog.testFlushAllChildren();

      const events = Glean.trustpanel.trackerCountShown.testGetValue();
      Assert.ok(
        Array.isArray(events) && events.length === 2,
        "The trackerCountShown Glean event was recorded exactly twice"
      );
      Assert.equal(
        events[0].extra.first_site_load_in_tab,
        "true",
        "first_site_load_in_tab is true on the first page on the site"
      );
      Assert.equal(
        events[1].extra.first_site_load_in_tab,
        "false",
        "first_site_load_in_tab is false on subsequent pages on the site"
      );
    } finally {
      await BrowserTestUtils.removeTab(tab);
    }
  }
);

add_task(
  async function test_tracker_count_shown_not_recorded_again_on_tab_switch() {
    await PlacesUtils.history.clear();

    const trackerTab = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: TRACKING_PAGE,
      waitForLoad: true,
    });

    const otherTab = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: TRACKING_PAGE,
      waitForLoad: true,
    });

    try {
      await Services.fog.testFlushAllChildren();
      Services.fog.testResetFOG();

      // Trigger the tracker count on the first tab.
      await BrowserTestUtils.switchTab(gBrowser, trackerTab);
      await SpecialPowers.spawn(trackerTab.linkedBrowser, [], () => {
        content.postMessage("cryptomining", "*");
      });
      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Waiting for has-blocked-trackers class"
      );

      await Services.fog.testFlushAllChildren();
      Assert.equal(
        Glean.trustpanel.trackerCountShown.testGetValue().length,
        1,
        "Event recorded once after first appearance of the tracker count"
      );

      // Switch to the other tab (also a tracking page) and trigger its trackers.
      await BrowserTestUtils.switchTab(gBrowser, otherTab);
      await SpecialPowers.spawn(otherTab.linkedBrowser, [], () => {
        content.postMessage("cryptomining", "*");
      });
      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Waiting for has-blocked-trackers class on the other tab"
      );

      await Services.fog.testFlushAllChildren();
      Assert.equal(
        Glean.trustpanel.trackerCountShown.testGetValue().length,
        2,
        "Event also recorded for the other tab"
      );

      // Switch back to the first tab.
      await BrowserTestUtils.switchTab(gBrowser, trackerTab);
      await waitForTrustIconClass(
        "has-blocked-trackers",
        "Waiting for has-blocked-trackers class to reappear after tab switch"
      );

      await Services.fog.testFlushAllChildren();
      Assert.equal(
        Glean.trustpanel.trackerCountShown.testGetValue().length,
        2,
        "No new event recorded after switching back to the same tab"
      );
    } finally {
      await BrowserTestUtils.removeTab(trackerTab);
      await BrowserTestUtils.removeTab(otherTab);
    }
  }
);

add_task(
  // We update the tracker count in the address bar when
  // `onContentBlockingEvent` is called; however, that only gets called when a
  // particular category of trackers is first blocked (e.g. fingerprinters), not
  // for every blocked origin, leaving the count incomplete. To compensate,
  // we also update it in onNavigationComplete. This test verifies that.
  async function test_navigation_complete_refreshes_count() {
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
        "Waiting for has-blocked-trackers"
      );

      const correctCount = document.getElementById(
        "trust-icon-tracker-count-shortform"
      ).textContent;
      Assert.greater(
        Number(correctCount),
        0,
        "Some trackers are blocked after postMessage"
      );

      // Fake a stale tracker count:
      document.getElementById(
        "trust-icon-tracker-count-shortform"
      ).textContent = "42";

      await gTrustPanelHandler.onNavigationComplete();

      Assert.equal(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent,
        correctCount,
        "onNavigationComplete corrects a stale toolbar count"
      );
      Assert.ok(
        trustIconContainer().classList.contains("has-blocked-trackers"),
        "has-blocked-trackers is still present after the correction"
      );
      Assert.ok(
        !trustIconContainer().classList.contains("scanning"),
        "scanning state is not re-entered after the correction"
      );
    } finally {
      await BrowserTestUtils.removeTab(tab);
    }
  }
);

add_task(async function test_tab_switch_back_shows_correct_count() {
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

    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for has-blocked-trackers on the tracking tab"
    );

    Assert.greater(
      Number(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent
      ),
      0,
      "Count is positive before switching away"
    );

    const otherTab = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      opening: "about:blank",
      waitForLoad: true,
    });

    try {
      await BrowserTestUtils.switchTab(gBrowser, trackingTab);

      await waitForTrustIconClass(
        "has-blocked-trackers",
        "has-blocked-trackers reappears after switching back to the tracking tab"
      );

      Assert.greater(
        Number(
          document.getElementById("trust-icon-tracker-count-shortform")
            .textContent
        ),
        0,
        "Count is still positive after switching back to the tracking tab"
      );
    } finally {
      await BrowserTestUtils.removeTab(otherTab);
    }
  } finally {
    await BrowserTestUtils.removeTab(trackingTab);
  }
});

/**
 * Open a foreground tab whose content blocking log reports `count` blocked
 * fingerprinters, so the tracker count doesn't depend on loading trackers.
 *
 * @param {number} count
 * @param {string} [url]
 * @returns {Promise<MozTabbrowserTab>}
 */
async function openTabWithBlockedTrackers(count, url = "https://example.com/") {
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: url,
    waitForLoad: true,
  });
  setBlockedTrackers(tab, count);
  return tab;
}

/**
 * Make the tab's content blocking log report `count` blocked fingerprinters.
 *
 * @param {MozTabbrowserTab} tab
 * @param {number} count
 */
function setBlockedTrackers(tab, count) {
  const log = {};
  for (let i = 0; i < count; i++) {
    log[`https://fingerprinter${i}.example.net`] = [
      [Ci.nsIWebProgressListener.STATE_BLOCKED_FINGERPRINTING_CONTENT, true, 1],
    ];
  }
  const serializedLog = JSON.stringify(log);
  tab.linkedBrowser.getContentBlockingLog = () => serializedLog;
  Object.defineProperty(
    tab.linkedBrowser.browsingContext.currentWindowGlobal,
    "contentBlockingLog",
    { get: () => serializedLog, configurable: true }
  );
}

function trackerCountTabSwitchAnimations() {
  const cssAnimations = (element, name) =>
    element
      .getAnimations()
      .filter(animation => animation.animationName == name);
  return {
    icon: cssAnimations(
      trustIconContainer(),
      "tracker-count-tab-switch-resize"
    ),
    count: cssAnimations(
      document.getElementById("trust-icon-tracker-count-shortform-wrapper"),
      "fade-in-tracker-count-tab-switch"
    ),
    shrink: cssAnimations(
      trustIconContainer(),
      "tracker-count-tab-switch-shrink"
    ),
  };
}

/**
 * Switch to `tab` and return the tracker count tab switch animations. They
 * are paused until switchTab resolves, as it can resolve after these 110ms
 * animations would have ended, when getAnimations() no longer returns them.
 *
 * @param {MozTabbrowserTab} tab
 */
async function switchTabAndGetTrackerCountAnimations(tab) {
  const style = document.createElementNS(
    "http://www.w3.org/1999/xhtml",
    "style"
  );
  style.textContent = `
    #trust-icon-container[tracker-count-tab-switch],
    #trust-icon-container[tracker-count-tab-switch] * {
      animation-play-state: paused !important;
    }
  `;
  document.documentElement.appendChild(style);
  try {
    await BrowserTestUtils.switchTab(gBrowser, tab);
    return trackerCountTabSwitchAnimations();
  } finally {
    style.remove();
  }
}

function trackerCountTabSwitchFromWidth() {
  return parseFloat(
    trustIconContainer().style.getPropertyValue("--tracker-count-from-width")
  );
}

async function finishTrustIconAnimations() {
  await Promise.all(
    trustIconContainer()
      .getAnimations({ subtree: true })
      .map(animation => animation.finished.catch(() => {}))
  );
}

function shieldOnlyWidth() {
  return (
    document.getElementById("trust-icon").getBoundingClientRect().width +
    2 * parseFloat(getComputedStyle(trustIconContainer()).paddingInlineStart)
  );
}

add_task(async function test_tab_switch_resizes_tracker_count() {
  const smallTab = await openTabWithBlockedTrackers(4);
  const bigTab = await openTabWithBlockedTrackers(208);

  try {
    await BrowserTestUtils.switchTab(gBrowser, smallTab);
    await finishTrustIconAnimations();

    for (const [tab, count] of [
      [bigTab, "208"],
      [smallTab, "4"],
    ]) {
      const previousWidth = trustIconContainer().getBoundingClientRect().width;
      const animations = await switchTabAndGetTrackerCountAnimations(tab);

      Assert.equal(
        document.getElementById("trust-icon-tracker-count-shortform")
          .textContent,
        count,
        "The selected tab's count is shown"
      );
      Assert.equal(animations.icon.length, 1, "The icon resizes");
      Assert.equal(animations.count.length, 1, "The count fades in");
      Assert.less(
        Math.abs(trackerCountTabSwitchFromWidth() - previousWidth),
        0.5,
        "The icon resizes from its width in the previous tab"
      );
      const toWidth = parseFloat(
        trustIconContainer().style.getPropertyValue("--tracker-count-to-width")
      );
      for (const animation of [animations.icon[0], animations.count[0]]) {
        Assert.equal(
          animation.effect.getComputedTiming().duration,
          110,
          "Animation lasts 110ms"
        );
        Assert.equal(
          animation.effect.getKeyframes()[0].easing,
          "cubic-bezier(0.2, 0.8, 0.2, 1)",
          "Animation uses the tracker count easing"
        );
      }

      await finishTrustIconAnimations();
      Assert.less(
        Math.abs(toWidth - trustIconContainer().getBoundingClientRect().width),
        0.5,
        "The icon resizes to its width for the selected tab"
      );
      Assert.ok(
        !trustIconContainer().hasAttribute("tracker-count-tab-switch"),
        "The tab switch attribute is removed once the animation ends"
      );
      Assert.deepEqual(
        trustIconContainer()
          .getAnimations({ subtree: true })
          .filter(animation => animation.playState == "running")
          .map(animation => animation.animationName),
        [],
        "Nothing animates again once the tab switch animation ends"
      );
    }
  } finally {
    BrowserTestUtils.removeTab(smallTab);
    BrowserTestUtils.removeTab(bigTab);
  }
});

add_task(async function test_tab_switch_from_no_tracker_count() {
  const emptyTab = await openTabWithBlockedTrackers(0);
  const trackerTab = await openTabWithBlockedTrackers(12);

  try {
    await BrowserTestUtils.switchTab(gBrowser, emptyTab);
    await finishTrustIconAnimations();
    const animations = await switchTabAndGetTrackerCountAnimations(trackerTab);

    Assert.equal(animations.icon.length, 1, "The icon resizes");
    Assert.less(
      Math.abs(trackerCountTabSwitchFromWidth() - shieldOnlyWidth()),
      0.5,
      "The icon grows from just the shield"
    );
    const toWidth = parseFloat(
      trustIconContainer().style.getPropertyValue("--tracker-count-to-width")
    );
    await finishTrustIconAnimations();
    Assert.less(
      Math.abs(toWidth - trustIconContainer().getBoundingClientRect().width),
      0.5,
      "The icon grows to its width for the selected tab"
    );
  } finally {
    BrowserTestUtils.removeTab(emptyTab);
    BrowserTestUtils.removeTab(trackerTab);
  }
});

add_task(async function test_tab_switch_to_loading_tab_keeps_tracker_count() {
  const loadingTab = await openTabWithBlockedTrackers(12);
  await openTabWithBlockedTrackers(0);
  const idleTab = gBrowser.selectedTab;

  try {
    await TestUtils.waitForCondition(
      () => !idleTab.hasAttribute("busy"),
      "Waiting for the selected tab to finish loading"
    );
    // Switching from an idle tab to a busy one makes the tabbrowser fire a
    // synthetic STATE_START, which must not reset the icon to scanning.
    loadingTab.setAttribute("busy", "true");
    gBrowser.selectedTab = loadingTab;

    Assert.ok(
      trustIconContainer().classList.contains("has-blocked-trackers"),
      "The loading tab keeps showing its tracker count"
    );
    Assert.ok(
      !trustIconContainer().classList.contains("scanning"),
      "The loading tab doesn't go back to the scanning shield"
    );
    Assert.equal(
      document.getElementById("trust-icon-tracker-count-shortform").textContent,
      "12",
      "The loading tab's count is shown"
    );
  } finally {
    loadingTab.removeAttribute("busy");
    BrowserTestUtils.removeTab(idleTab);
    BrowserTestUtils.removeTab(loadingTab);
  }
});

add_task(async function test_tab_switch_from_hidden_tracker_count() {
  const firstTab = await openTabWithBlockedTrackers(4);
  const secondTab = await openTabWithBlockedTrackers(208);

  try {
    await BrowserTestUtils.switchTab(gBrowser, firstTab);
    await finishTrustIconAnimations();

    // The icon is hidden while the address bar is being edited.
    gURLBar.setPageProxyState("invalid");
    Assert.equal(
      trustIconContainer().getBoundingClientRect().width,
      0,
      "The icon is hidden"
    );
    await BrowserTestUtils.switchTab(gBrowser, secondTab);

    Assert.less(
      Math.abs(trackerCountTabSwitchFromWidth() - shieldOnlyWidth()),
      0.5,
      "The icon grows from just the shield, not from 0px"
    );
    await finishTrustIconAnimations();
  } finally {
    BrowserTestUtils.removeTab(firstTab);
    BrowserTestUtils.removeTab(secondTab);
  }
});

add_task(async function test_tab_switch_to_no_tracker_count() {
  const trackerTab = await openTabWithBlockedTrackers(12);
  const emptyTab = await openTabWithBlockedTrackers(0);

  try {
    await BrowserTestUtils.switchTab(gBrowser, trackerTab);
    await finishTrustIconAnimations();
    const previousWidth = trustIconContainer().getBoundingClientRect().width;
    const animations = await switchTabAndGetTrackerCountAnimations(emptyTab);
    Assert.equal(
      animations.shrink.length,
      1,
      "The previous tab's pill shrinks"
    );
    Assert.less(
      Math.abs(trackerCountTabSwitchFromWidth() - previousWidth),
      0.5,
      "The pill shrinks from its width in the previous tab"
    );
    Assert.equal(
      animations.shrink[0].effect.getComputedTiming().duration,
      110,
      "Animation lasts 110ms"
    );

    await finishTrustIconAnimations();
    Assert.less(
      Math.abs(
        shieldOnlyWidth() - trustIconContainer().getBoundingClientRect().width
      ),
      0.5,
      "The icon ends at just the shield"
    );
    Assert.ok(
      !trustIconContainer().hasAttribute("tracker-count-tab-switch"),
      "The tab switch attribute is removed once the animation ends"
    );

    await BrowserTestUtils.switchTab(gBrowser, trackerTab);
    await finishTrustIconAnimations();
    await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 1]] });
    try {
      await BrowserTestUtils.switchTab(gBrowser, emptyTab);
      Assert.ok(
        !trustIconContainer().hasAttribute("tracker-count-tab-switch"),
        "No shrink with reduced motion"
      );
    } finally {
      await SpecialPowers.popPrefEnv();
    }
  } finally {
    BrowserTestUtils.removeTab(trackerTab);
    BrowserTestUtils.removeTab(emptyTab);
  }
});

add_task(async function test_tab_switch_shrink_preserves_hover_background() {
  const style = document.createElementNS(
    "http://www.w3.org/1999/xhtml",
    "style"
  );
  // Supply a distinct palette that forced colors cannot collapse, but leave the
  // choice of background-color to the production state rules and keyframes.
  style.textContent = `
    #trust-icon-container {
      --urlbar-box-background-color: rgb(32, 64, 96);
      --urlbar-box-background-color-hover: rgb(160, 192, 224);
      --urlbar-box-background-color-active: rgb(96, 32, 64);
      forced-color-adjust: none;
    }
  `;
  document.documentElement.appendChild(style);
  const icon = trustIconContainer();
  let trackerTab;
  let emptyTab;
  let shrink;
  try {
    trackerTab = await openTabWithBlockedTrackers(12);
    emptyTab = await openTabWithBlockedTrackers(0);
    await finishTrustIconAnimations();

    // Observe the hovered shield without an animation as an independent oracle.
    // Target the shield, not the count end that moves during shrink, in LTR or RTL.
    const shield = document.getElementById("trust-icon");
    const hoverIcon = async () => {
      const bounds = shield.getBoundingClientRect();
      EventUtils.synthesizeMouseAtCenter(shield, { type: "mousemove" });
      await TestUtils.waitForCondition(
        () => icon.matches(":hover"),
        "Waiting for the trust icon to be hovered"
      );
      return {
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      };
    };
    await hoverIcon();
    const hoveredBackground = getComputedStyle(icon).backgroundColor;

    await BrowserTestUtils.switchTab(gBrowser, trackerTab);
    await finishTrustIconAnimations();
    EventUtils.synthesizeMouse(document.documentElement, 0, 0, {
      type: "mousemove",
    });
    await TestUtils.waitForCondition(
      () => !icon.matches(":hover"),
      "Waiting for the pointer to leave the tracker pill"
    );
    const idleBackground = getComputedStyle(icon).backgroundColor;
    Assert.notEqual(
      idleBackground,
      hoveredBackground,
      "Idle and hovered backgrounds are distinguishable"
    );
    const pointer = await hoverIcon();
    Assert.equal(
      getComputedStyle(icon).backgroundColor,
      hoveredBackground,
      "The hovered pill and shield have the same resting background"
    );

    // Hold the real 110ms animation before switchTab can wait past its end.
    style.sheet.insertRule(`
      #trust-icon-container[tracker-count-tab-switch]:not(.has-blocked-trackers, .breached, .insecure) {
        animation-play-state: paused;
      }
    `);
    await BrowserTestUtils.switchTab(gBrowser, emptyTab);
    shrink = icon
      .getAnimations()
      .find(
        animation =>
          animation.animationName == "tracker-count-tab-switch-shrink"
      );
    Assert.ok(shrink, "The real tab-switch shrink animation is present");
    shrink.pause();
    const duration = shrink.effect.getComputedTiming().duration;
    for (const progress of [0, 0.5]) {
      shrink.currentTime = duration * progress;
      Assert.ok(
        icon.contains(document.elementFromPoint(pointer.x, pointer.y)),
        `The pointer is inside the shrinking icon at progress ${progress}`
      );
      Assert.ok(icon.matches(":hover"), "The shrinking shield remains hovered");
      const background = getComputedStyle(icon).backgroundColor;
      info(
        `Hover shrink at ${progress}: idle=${idleBackground}, hovered=${hoveredBackground}, actual=${background}`
      );
      Assert.equal(
        background,
        hoveredBackground,
        `The shrink preserves the hovered background at progress ${progress}`
      );
    }
  } finally {
    shrink?.finish();
    // Remove the pause rule before tab cleanup can trigger another shrink.
    style.remove();
    EventUtils.synthesizeMouse(document.documentElement, 0, 0, {
      type: "mousemove",
    });
    for (const tab of [emptyTab, trackerTab]) {
      if (tab && !tab.closing) {
        await BrowserTestUtils.removeTab(tab);
      }
    }
    await finishTrustIconAnimations();
  }
});

add_task(async function test_tab_switch_without_tracker_count_animation() {
  const trackerTab = await openTabWithBlockedTrackers(12);
  const insecureTab = await openTabWithBlockedTrackers(
    12,
    // eslint-disable-next-line sdl/no-insecure-url
    "http://example.com/"
  );

  try {
    await BrowserTestUtils.switchTab(gBrowser, trackerTab);
    await finishTrustIconAnimations();
    await BrowserTestUtils.switchTab(gBrowser, insecureTab);
    Assert.equal(
      trackerCountTabSwitchAnimations().icon.length,
      0,
      "No resize when the selected tab is insecure"
    );

    await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 1]] });
    try {
      await BrowserTestUtils.switchTab(gBrowser, trackerTab);
      Assert.equal(
        trackerCountTabSwitchAnimations().icon.length,
        0,
        "No resize with reduced motion"
      );
    } finally {
      await SpecialPowers.popPrefEnv();
    }
  } finally {
    BrowserTestUtils.removeTab(trackerTab);
    BrowserTestUtils.removeTab(insecureTab);
  }
});

add_task(async function test_same_site_navigation_expands_tracker_count() {
  const tab = await openTabWithBlockedTrackers(4);

  try {
    await finishTrustIconAnimations();
    setBlockedTrackers(tab, 0);
    const loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      "https://example.com/?same-site"
    );
    await loaded;
    await waitForTrustIconWithoutClass(
      "has-blocked-trackers",
      "Waiting for the count to clear on the new page"
    );

    setBlockedTrackers(tab, 4);
    gTrustPanelHandler.onNavigationComplete();
    Assert.ok(
      trustIconContainer().matches(".has-blocked-trackers:not(.entry-page)"),
      "The count is shown beyond the entry page"
    );
    const expand = document
      .getElementById("trust-icon-tracker-count-shortform-wrapper")
      .getAnimations()
      .find(
        animation => animation.animationName == "show-shortform-tracker-count"
      );
    Assert.ok(expand, "The count expands in");
    Assert.equal(
      expand.effect.getComputedTiming().duration,
      110,
      "Animation lasts 110ms"
    );
    await finishTrustIconAnimations();
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_entry_page_crossfades_into_shortform() {
  const tab = await openTabWithBlockedTrackers(12);

  try {
    BrowserTestUtils.startLoadingURIString(
      tab.linkedBrowser,
      "https://example.net/"
    );
    await BrowserTestUtils.browserLoaded(tab.linkedBrowser);
    await waitForTrustIconClass("entry-page", "Waiting for the entry page");
    setBlockedTrackers(tab, 12);
    gTrustPanelHandler.onNavigationComplete();
    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for the tracker count"
    );

    const cssAnimation = (id, name) =>
      document
        .getElementById(id)
        .getAnimations()
        .find(animation => animation.animationName == name);
    const hideLongform = cssAnimation(
      "trust-icon-tracker-count-longform-wrapper",
      "hide-longform-tracker-count"
    );
    const showShortform = cssAnimation(
      "trust-icon-tracker-count-shortform-wrapper",
      "show-shortform-tracker-count"
    );
    Assert.ok(hideLongform && showShortform, "Both animations are present");
    Assert.equal(
      showShortform.effect.getComputedTiming().delay,
      hideLongform.effect.getComputedTiming().delay,
      "The shortform expands while the longform collapses"
    );
    for (const animation of [hideLongform, showShortform]) {
      Assert.equal(
        animation.effect.getComputedTiming().duration,
        110,
        "Animation lasts 110ms"
      );
    }
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

async function waitForTrustIconTooltip(tooltip) {
  await TestUtils.waitForCondition(
    () =>
      trustIconContainer().getAttribute("tooltip") == "trust-icon-tooltip" &&
      document.getElementById("trust-icon-tooltip-label").textContent ==
        tooltip,
    `Waiting for the trust icon tooltip to be "${tooltip}"`
  );
}

add_task(async function test_tooltip_reflects_blocked_trackers() {
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.com/",
    waitForLoad: true,
  });

  try {
    await waitForTrustIconTooltip("No trackers found on this site");

    setBlockedTrackers(tab, 1);
    gTrustPanelHandler.onNavigationComplete();
    await waitForTrustIconTooltip("1 tracker blocked on this site");

    setBlockedTrackers(tab, 3);
    gTrustPanelHandler.onNavigationComplete();
    await waitForTrustIconTooltip("3 trackers blocked on this site");
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_tooltip_on_insecure_page() {
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: TRACKING_PAGE,
    waitForLoad: true,
  });

  try {
    setBlockedTrackers(tab, 3);
    gTrustPanelHandler.onNavigationComplete();
    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for the tracker count"
    );
    await waitForTrustIconTooltip("Connection is not secure");
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_tooltip_when_tracker_count_hidden() {
  const tab = await openTabWithBlockedTrackers(3);
  const otherTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "https://example.net/"
  );

  try {
    await BrowserTestUtils.switchTab(gBrowser, tab);
    await waitForTrustIconClass(
      "has-blocked-trackers",
      "Waiting for the tracker count"
    );
    await waitForTrustIconTooltip("3 trackers blocked on this site");

    await SpecialPowers.pushPrefEnv({
      set: [["browser.urlbar.trackerCount.enabled", false]],
    });
    await BrowserTestUtils.switchTab(gBrowser, otherTab);
    await BrowserTestUtils.switchTab(gBrowser, tab);
    await waitForTrustIconWithoutClass(
      "has-blocked-trackers",
      "The tracker count is hidden"
    );
    await waitForTrustIconTooltip("Verified by: Mozilla Testing");
  } finally {
    await SpecialPowers.popPrefEnv();
    BrowserTestUtils.removeTab(otherTab);
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_tooltip_on_breached_page() {
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    opening: "https://example.org/",
    waitForLoad: true,
  });

  try {
    await waitForTrustIconClass("breached", "Waiting for breached class");
    await waitForTrustIconTooltip("Verified by: Mozilla Testing");
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});
