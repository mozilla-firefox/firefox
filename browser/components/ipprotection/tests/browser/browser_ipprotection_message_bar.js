/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

"use strict";

const { BANDWIDTH } = ChromeUtils.importESModule(
  "chrome://browser/content/ipprotection/ipprotection-constants.mjs"
);

const { IPPUsageHelper } = ChromeUtils.importESModule(
  "moz-src:///browser/components/ipprotection/IPPUsageHelper.sys.mjs"
);

const MAX_BYTES = BANDWIDTH.MAX_IN_GB * BANDWIDTH.BYTES_IN_GB;
const ONBOARDING_MESSAGE_ID =
  "ipprotection-message-continuous-onboarding-intro";

function dispatchUsageAtThreshold(maxBytes, threshold) {
  IPPProxyManager.dispatchEvent(
    new CustomEvent("IPPProxyManager:UsageChanged", {
      bubbles: true,
      composed: true,
      detail: {
        usage: new ProxyUsage(
          String(maxBytes),
          String(maxBytes * threshold),
          "2026-03-01T00:00:00.000Z"
        ),
      },
    })
  );
}

async function resetUsageState(maxBytes) {
  const stateChangedPromise = BrowserTestUtils.waitForEvent(
    IPPUsageHelper,
    "IPPUsageHelper:StateChanged"
  );
  dispatchUsageAtThreshold(maxBytes, 1);
  await stateChangedPromise;
}

/**
 * Waits for the panel and its bandwidth-usage element to finish rendering.
 *
 * @param {Element} content - The ipprotection-content element.
 * @returns {Promise<Element|null>} The warning icon, or null if not rendered.
 */
async function getWarningIcon(content) {
  await content.updateComplete;
  const bandwidthEl = content.bandwidthUsageEl;
  if (!bandwidthEl) {
    return null;
  }
  await bandwidthEl.updateComplete;
  return bandwidthEl.shadowRoot.querySelector("#bandwidth-warning-icon");
}

/**
 * Tests that the warning icon is shown next to the bandwidth usage once 75%
 * or more of the bandwidth has been used, until the panel is paused.
 */
add_task(async function test_warning_icon_thresholds() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ipProtection.bandwidth.enabled", true]],
  });

  let content = await openPanel({
    unauthenticated: false,
    error: "",
    bandwidthUsage: { remaining: MAX_BYTES, max: MAX_BYTES },
  });

  Assert.ok(
    content.bandwidthUsageEl,
    "Bandwidth usage should be rendered with full bandwidth"
  );
  Assert.ok(
    !(await getWarningIcon(content)),
    "Warning icon should not be shown with full bandwidth"
  );

  await setPanelState({
    bandwidthUsage: {
      remaining: MAX_BYTES * BANDWIDTH.FIRST_THRESHOLD,
      max: MAX_BYTES,
    },
  });
  Assert.ok(
    !(await getWarningIcon(content)),
    "Warning icon should not be shown below 75% usage"
  );

  await setPanelState({
    bandwidthUsage: {
      remaining: MAX_BYTES * BANDWIDTH.SECOND_THRESHOLD,
      max: MAX_BYTES,
    },
  });
  Assert.ok(
    await getWarningIcon(content),
    "Warning icon should be shown at 75% usage"
  );

  await setPanelState({
    bandwidthUsage: {
      remaining: MAX_BYTES * BANDWIDTH.THIRD_THRESHOLD,
      max: MAX_BYTES,
    },
  });
  Assert.ok(
    await getWarningIcon(content),
    "Warning icon should be shown at 90% usage"
  );

  await setPanelState({
    bandwidthUsage: { remaining: 0, max: MAX_BYTES },
  });
  Assert.ok(
    !(await getWarningIcon(content)),
    "Warning icon should not be shown once bandwidth is exhausted"
  );

  await setPanelState({ paused: true });
  await content.updateComplete;
  Assert.ok(
    !content.bandwidthUsageEl,
    "Bandwidth usage should not be rendered when paused"
  );
  Assert.ok(
    !content.shadowRoot.querySelector("ipprotection-message-bar"),
    "No message bar should be shown when paused"
  );

  await closePanel();
  await SpecialPowers.popPrefEnv();
});

/**
 * Tests that usage updates show and hide the warning icon instead of a
 * message bar, and record the bandwidth threshold pref.
 */
add_task(async function test_warning_icon_from_usage_event() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ipProtection.bandwidth.enabled", true]],
  });

  let content = await openPanel({
    unauthenticated: false,
    error: "",
    bandwidthUsage: { remaining: MAX_BYTES, max: MAX_BYTES },
  });

  Assert.ok(
    !(await getWarningIcon(content)),
    "Warning icon should not be shown initially"
  );

  dispatchUsageAtThreshold(MAX_BYTES, BANDWIDTH.SECOND_THRESHOLD);

  Assert.ok(
    await getWarningIcon(content),
    "Warning icon should be shown after reaching the 75% threshold"
  );
  Assert.ok(
    !content.shadowRoot.querySelector("ipprotection-message-bar"),
    "No message bar should be shown for the 75% bandwidth warning"
  );
  Assert.equal(
    Services.prefs.getIntPref("browser.ipProtection.bandwidthThreshold", 0),
    (1 - BANDWIDTH.SECOND_THRESHOLD) * 100,
    "Bandwidth threshold pref should be set for the 75% threshold"
  );

  dispatchUsageAtThreshold(MAX_BYTES, BANDWIDTH.THIRD_THRESHOLD);

  Assert.ok(
    await getWarningIcon(content),
    "Warning icon should be shown after reaching the 90% threshold"
  );
  Assert.ok(
    !content.shadowRoot.querySelector("ipprotection-message-bar"),
    "No message bar should be shown for the 90% bandwidth warning"
  );
  Assert.equal(
    Services.prefs.getIntPref("browser.ipProtection.bandwidthThreshold", 0),
    (1 - BANDWIDTH.THIRD_THRESHOLD) * 100,
    "Bandwidth threshold pref should be set for the 90% threshold"
  );

  await resetUsageState(MAX_BYTES);

  Assert.ok(
    !(await getWarningIcon(content)),
    "Warning icon should be removed when bandwidth resets"
  );

  await closePanel();
  await SpecialPowers.popPrefEnv();
  Services.prefs.clearUserPref("browser.ipProtection.bandwidthThreshold");
});

/**
 * Tests that dismissing the message bar dispatches the expected events and
 * removes it from the DOM.
 */
add_task(async function test_dismiss() {
  let content = await openPanel({
    unauthenticated: false,
    error: "",
    onboardingMessage: ONBOARDING_MESSAGE_ID,
  });

  let messageBar = content.shadowRoot.querySelector("ipprotection-message-bar");

  Assert.ok(messageBar, "Message bar should be present");
  Assert.ok(
    messageBar.mozMessageBarEl,
    "Wrapped moz-message-bar should be present"
  );

  await messageBar.updateComplete;
  await messageBar.mozMessageBarEl.updateComplete;

  let closeButton = messageBar.mozMessageBarEl.closeButton;

  Assert.ok(closeButton, "Message bar should have close button");

  let dismissEvent = BrowserTestUtils.waitForEvent(
    document,
    messageBar.DISMISS_EVENT
  );
  let messageBarUnloadedPromise = BrowserTestUtils.waitForMutationCondition(
    content.shadowRoot,
    { childList: true, subtree: true },
    () => !content.shadowRoot.querySelector("ipprotection-message-bar")
  );

  closeButton.click();

  await dismissEvent;
  Assert.ok(true, "Dismiss event was dispatched");

  await messageBarUnloadedPromise;
  Assert.ok(
    !content.shadowRoot.querySelector("ipprotection-message-bar"),
    "Message bar should not be present"
  );

  await closePanel();
});

/**
 * Tests that signing out removes the bandwidth usage and its warning icon
 * from the panel.
 */
add_task(async function test_remove_warning_after_sign_out() {
  setupService({
    isReady: true,
    usageInfo: makeUsage(
      String(MAX_BYTES),
      String(MAX_BYTES * BANDWIDTH.SECOND_THRESHOLD)
    ),
  });

  IPProtectionService.updateState();

  let content = await openPanel();

  dispatchUsageAtThreshold(MAX_BYTES, BANDWIDTH.SECOND_THRESHOLD);

  Assert.ok(
    await getWarningIcon(content),
    "Warning icon should be shown before sign out"
  );

  setupService({ isReady: false });
  IPProtectionService.updateState();
  await content.updateComplete;

  Assert.ok(
    !content.bandwidthUsageEl,
    "Bandwidth usage should be removed after sign out"
  );

  await closePanel();
  cleanupService();
  Services.prefs.clearUserPref("browser.ipProtection.bandwidthThreshold");
});
