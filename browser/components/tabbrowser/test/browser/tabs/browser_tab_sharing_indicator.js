/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests which sharing indicator a tab shows in place of its favicon, i.e. the
 * tab's `sharing` attribute, depending on what the tab shares, on whether the
 * tab itself is being shared, and on the screenSharing Nimbus feature.
 *
 * These tests fake the sharing state instead of capturing anything. See
 * browser_devices_get_user_media_tab_sharing.js for tests with real streams.
 */

const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);

const { STATE_CAPTURE_ENABLED, STATE_CAPTURE_DISABLED } =
  Ci.nsIMediaManagerService;

const SCREEN_ICON = "chrome://browser/skin/notification-icons/screen.svg";

// WebRTC states as webrtcUI.getCombinedStateForBrowser reports them.
const SHARING_TAB = { sharing: "screen", screen: "Browser", paused: false };
const SHARING_CAMERA = {
  sharing: "camera",
  camera: STATE_CAPTURE_ENABLED,
  paused: false,
};

function enableScreenSharingFeature() {
  return NimbusTestUtils.enrollWithFeatureConfig({
    featureId: "screenSharing",
    value: { enabled: true },
  });
}

async function addBackgroundTab() {
  let tab = BrowserTestUtils.addTab(gBrowser, "https://example.com/");
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser);
  return tab;
}

/**
 * Marks a tab as being shared or not, like webrtcUI does when a tab sharing
 * stream starts or ends.
 */
function setBeingShared(aTab, aShared) {
  aTab.toggleAttribute("is-being-shared", aShared);
  gBrowser._tabAttrModified(aTab, ["is-being-shared"]);
  gBrowser.updateTabSharingIndicator(aTab);
}

/**
 * Collects the attribute names of the TabAttrModified events that a tab
 * receives while aCallback runs.
 */
function getModifiedAttributes(aTab, aCallback) {
  let changed = [];
  let listener = event => changed.push(...event.detail.changed);
  aTab.addEventListener("TabAttrModified", listener);
  aCallback();
  aTab.removeEventListener("TabAttrModified", listener);
  return changed;
}

/**
 * Tests the indicator of a tab that is sharing something.
 */
add_task(async function test_sharing_tab() {
  // Each case is the state of the tab that's sharing, and the expected
  // `sharing` attribute with the feature disabled and enabled.
  const CASES = [
    {
      desc: "a tab",
      state: { webRTC: SHARING_TAB },
      disabled: "screen",
      enabled: null,
    },
    {
      desc: "a tab, the camera and the microphone",
      state: {
        webRTC: {
          ...SHARING_TAB,
          camera: STATE_CAPTURE_ENABLED,
          microphone: STATE_CAPTURE_ENABLED,
        },
      },
      disabled: "screen",
      enabled: "camera",
    },
    {
      desc: "a tab, the muted camera and the microphone",
      state: {
        webRTC: {
          ...SHARING_TAB,
          camera: STATE_CAPTURE_DISABLED,
          microphone: STATE_CAPTURE_ENABLED,
        },
      },
      disabled: "screen",
      enabled: "microphone",
    },
    {
      desc: "a tab and the muted microphone",
      state: {
        webRTC: { ...SHARING_TAB, microphone: STATE_CAPTURE_DISABLED },
      },
      disabled: "screen",
      enabled: null,
    },
    {
      desc: "a tab and a serial port",
      state: { webRTC: SHARING_TAB, serial: "serial" },
      disabled: "screen",
      enabled: "serial",
    },
    {
      desc: "a paused tab share",
      state: {
        webRTC: { sharing: "screen", screen: "BrowserPaused", paused: true },
      },
      disabled: null,
      enabled: null,
    },
    {
      desc: "a screen",
      state: {
        webRTC: { sharing: "screen", screen: "Screen", paused: false },
      },
      disabled: "screen",
      enabled: "screen",
    },
    {
      desc: "a window and the camera",
      state: {
        webRTC: {
          sharing: "screen",
          screen: "Window",
          camera: STATE_CAPTURE_ENABLED,
          paused: false,
        },
      },
      disabled: "screen",
      enabled: "screen",
    },
    {
      desc: "the camera",
      state: { webRTC: SHARING_CAMERA },
      disabled: "camera",
      enabled: "camera",
    },
    {
      desc: "a serial port",
      state: { webRTC: {}, serial: "serial" },
      disabled: "serial",
      enabled: "serial",
    },
  ];

  let tab = await addBackgroundTab();
  let browser = tab.linkedBrowser;
  const RESET = { webRTC: {}, serial: null };

  for (let { desc, state, disabled } of CASES) {
    gBrowser.updateBrowserSharing(browser, { ...RESET, ...state });
    is(
      tab.getAttribute("sharing"),
      disabled,
      `Feature disabled: indicator of a tab sharing ${desc}`
    );
  }
  gBrowser.updateBrowserSharing(browser, RESET);

  let doExperimentCleanup = await enableScreenSharingFeature();
  for (let { desc, state, enabled } of CASES) {
    gBrowser.updateBrowserSharing(browser, { ...RESET, ...state });
    is(
      tab.getAttribute("sharing"),
      enabled,
      `Feature enabled: indicator of a tab sharing ${desc}`
    );
  }

  // Extensions rely on this to report a tab's sharing state.
  let changed = getModifiedAttributes(tab, () =>
    gBrowser.updateBrowserSharing(browser, { ...RESET, webRTC: SHARING_TAB })
  );
  ok(!tab.hasAttribute("sharing"), "The tab sharing a tab has no indicator");
  ok(
    changed.includes("sharing"),
    "The sharing state is still reported as modified"
  );

  await doExperimentCleanup();
  BrowserTestUtils.removeTab(tab);
});

/**
 * Tests the indicator of a tab that is being shared.
 */
add_task(async function test_shared_tab() {
  let tab = await addBackgroundTab();
  let browser = tab.linkedBrowser;

  let changed = getModifiedAttributes(tab, () => setBeingShared(tab, true));
  ok(
    !tab.hasAttribute("sharing"),
    "Feature disabled: no indicator on the shared tab"
  );
  ok(
    !changed.includes("sharing"),
    "Feature disabled: the sharing state is not reported as modified"
  );
  gBrowser.updateBrowserSharing(browser, { webRTC: SHARING_CAMERA });
  is(
    tab.getAttribute("sharing"),
    "camera",
    "Feature disabled: the shared tab indicates what it shares"
  );
  gBrowser.updateBrowserSharing(browser, { webRTC: {} });
  setBeingShared(tab, false);

  let doExperimentCleanup = await enableScreenSharingFeature();

  changed = getModifiedAttributes(tab, () => setBeingShared(tab, true));
  is(
    tab.getAttribute("sharing"),
    "tab",
    "Feature enabled: the shared tab has an indicator"
  );
  ok(changed.includes("sharing"), "The sharing attribute was modified");

  let icon = tab.sharingIcon;
  isnot(
    getComputedStyle(icon).display,
    "none",
    "The sharing icon is shown on the shared tab in the background"
  );
  ok(
    getComputedStyle(icon).listStyleImage.includes(SCREEN_ICON),
    "The sharing icon is the screen sharing icon"
  );
  isnot(
    getComputedStyle(tab.iconImage).animationName,
    "none",
    "The favicon alternates with the sharing icon"
  );

  let previousTab = gBrowser.selectedTab;
  await BrowserTestUtils.switchTab(gBrowser, tab);
  isnot(
    getComputedStyle(icon).display,
    "none",
    "The sharing icon is also shown while the shared tab is selected"
  );
  isnot(
    getComputedStyle(tab.iconImage).animationName,
    "none",
    "The favicon of the selected shared tab alternates with the sharing icon"
  );

  info("Other sharing indicators stay hidden on the selected tab.");
  setBeingShared(tab, false);
  gBrowser.updateBrowserSharing(browser, { webRTC: SHARING_CAMERA });
  is(tab.getAttribute("sharing"), "camera", "The tab indicates the camera");
  is(
    getComputedStyle(icon).display,
    "none",
    "The camera icon is hidden while the tab is selected"
  );
  gBrowser.updateBrowserSharing(browser, { webRTC: {} });
  setBeingShared(tab, true);

  await BrowserTestUtils.switchTab(gBrowser, previousTab);
  isnot(
    getComputedStyle(icon).display,
    "none",
    "The sharing icon is still shown in the background"
  );

  info("Being shared takes precedence over what the tab shares itself.");
  for (let state of [
    { webRTC: SHARING_CAMERA },
    { webRTC: { sharing: "screen", screen: "Screen", paused: false } },
    { webRTC: SHARING_TAB },
    { webRTC: {}, serial: "serial" },
  ]) {
    gBrowser.updateBrowserSharing(browser, { serial: null, ...state });
    is(
      tab.getAttribute("sharing"),
      "tab",
      `The shared tab indicates that it's shared: ${JSON.stringify(state)}`
    );
  }

  gBrowser.updateBrowserSharing(browser, {
    webRTC: SHARING_CAMERA,
    serial: null,
  });
  setBeingShared(tab, false);
  is(
    tab.getAttribute("sharing"),
    "camera",
    "The tab indicates what it shares once it's no longer shared"
  );
  gBrowser.updateBrowserSharing(browser, { webRTC: {} });
  ok(!tab.hasAttribute("sharing"), "The indicator is gone");

  await doExperimentCleanup();
  BrowserTestUtils.removeTab(tab);
});

/**
 * Tests that a shared tab keeps its indicator when it navigates, which resets
 * what the tab itself shares.
 */
add_task(async function test_shared_tab_navigation() {
  let doExperimentCleanup = await enableScreenSharingFeature();
  let tab = await addBackgroundTab();
  let browser = tab.linkedBrowser;

  gBrowser.updateBrowserSharing(browser, { webRTC: SHARING_CAMERA });
  setBeingShared(tab, true);

  BrowserTestUtils.startLoadingURIString(browser, "https://example.org/");
  await BrowserTestUtils.browserLoaded(browser);
  is(
    tab.getAttribute("sharing"),
    "tab",
    "The shared tab still has an indicator after navigating"
  );

  setBeingShared(tab, false);
  ok(
    !tab.hasAttribute("sharing"),
    "The tab no longer indicates the camera it shared before navigating"
  );

  await doExperimentCleanup();
  BrowserTestUtils.removeTab(tab);
});

/**
 * Tests that the indicator is removed when the shared tab is unloaded.
 */
add_task(async function test_shared_tab_unload() {
  let doExperimentCleanup = await enableScreenSharingFeature();
  let tab = await addBackgroundTab();

  setBeingShared(tab, true);
  is(tab.getAttribute("sharing"), "tab", "The shared tab has an indicator");

  ok(gBrowser.discardBrowser(tab), "The shared tab was unloaded");
  ok(
    !tab.hasAttribute("is-being-shared"),
    "The unloaded tab is no longer marked as being shared"
  );
  ok(!tab.hasAttribute("sharing"), "The unloaded tab has no indicator");

  await doExperimentCleanup();
  BrowserTestUtils.removeTab(tab);
});

/**
 * Tests that a tab's sharing state follows it into a new window, also if the
 * tab has no indicator because it's sharing a tab.
 */
add_task(async function test_sharing_tab_tear_off() {
  async function tearOffTabSharingTab() {
    let tab = await addBackgroundTab();
    gBrowser.updateBrowserSharing(tab.linkedBrowser, { webRTC: SHARING_TAB });
    let win = gBrowser.replaceTabWithWindow(tab);
    await TestUtils.topicObserved(
      "browser-delayed-startup-finished",
      subject => subject == win
    );
    return win;
  }

  let win = await tearOffTabSharingTab();
  is(
    win.gBrowser.selectedTab.getAttribute("sharing"),
    "screen",
    "Feature disabled: the torn off tab still has its indicator"
  );
  is(
    win.gBrowser.selectedBrowser.sharingState?.webRTC?.screen,
    "Browser",
    "Feature disabled: the torn off tab is still known to share a tab"
  );
  await BrowserTestUtils.closeWindow(win);

  let doExperimentCleanup = await enableScreenSharingFeature();
  win = await tearOffTabSharingTab();
  ok(
    !win.gBrowser.selectedTab.hasAttribute("sharing"),
    "Feature enabled: the torn off tab still has no indicator"
  );
  is(
    win.gBrowser.selectedBrowser.sharingState?.webRTC?.screen,
    "Browser",
    "Feature enabled: the torn off tab is still known to share a tab"
  );
  await BrowserTestUtils.closeWindow(win);
  await doExperimentCleanup();
});
