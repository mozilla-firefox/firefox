/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const { LINKS, BANDWIDTH } = ChromeUtils.importESModule(
  "chrome://browser/content/ipprotection/ipprotection-constants.mjs"
);

const MAX_GB = 50;
const MAX_BYTES = MAX_GB * BANDWIDTH.BYTES_IN_GB;

function usageWithRemainingGB(remainingGB) {
  return {
    remaining: Math.round(remainingGB * BANDWIDTH.BYTES_IN_GB),
    max: MAX_BYTES,
  };
}

async function setupPromoTest() {
  setupService({
    isReady: true,
    canEnroll: true,
    proxyPass: {
      status: 200,
      error: undefined,
      pass: makePass(),
      usage: makeUsage(),
    },
    usageInfo: null,
  });
  IPProtectionService.updateState();
  await waitForProxyState(IPPProxyStates.READY);
}

async function openPanelWithUsage(bandwidthUsage) {
  let content = await openPanel({
    isProtectionEnabled: true,
    bandwidthUsage,
  });
  let bandwidthEl = content.bandwidthUsageEl;
  await bandwidthEl.updateComplete;
  return { content, bandwidthEl };
}

/**
 * Waits for Fluent to set the heading and message on the bandwidth-usage
 * element and for the promo button to render them.
 *
 * @param {Element} bandwidthEl - The bandwidth-usage element.
 */
async function waitForPromoLocalized(bandwidthEl) {
  await TestUtils.waitForCondition(
    () => bandwidthEl.heading && bandwidthEl.message,
    "Waiting for the promo strings to be localized"
  );
  await bandwidthEl.updateComplete;
}

function getPromoButton(bandwidthEl) {
  return bandwidthEl.shadowRoot.querySelector("#bandwidth-promo-button");
}

/**
 * Tests that the promo button renders the localized heading and message
 * along with the usage ring icon when more than 1 GB is left.
 */
add_task(async function test_promo_button_content() {
  await setupPromoTest();

  const remainingGB = 40;
  let { bandwidthEl } = await openPanelWithUsage(
    usageWithRemainingGB(remainingGB)
  );

  let button = getPromoButton(bandwidthEl);
  Assert.ok(button, "Promo button should be rendered");
  Assert.equal(button.localName, "moz-button", "Promo should be a moz-button");

  Assert.equal(
    bandwidthEl.getAttribute("data-l10n-id"),
    "ipprotection-panel-bandwidth-usage",
    "bandwidth-usage should use the promo string"
  );
  Assert.deepEqual(
    JSON.parse(bandwidthEl.getAttribute("data-l10n-args")),
    { usageLeft: "40", maxUsage: MAX_GB },
    "Promo string should receive the remaining and max usage"
  );

  await waitForPromoLocalized(bandwidthEl);

  let heading = button.querySelector("#promo-button-heading");
  let message = button.querySelector("#promo-button-message");
  Assert.equal(
    heading.textContent,
    bandwidthEl.heading,
    "Heading should render the localized heading"
  );
  Assert.ok(
    heading.textContent.includes(`${remainingGB} GB`),
    "Heading should include the remaining usage"
  );
  Assert.equal(
    message.textContent,
    bandwidthEl.message,
    "Message should render the localized message"
  );

  let progressIcon = button.querySelector("#bandwidth-progress-icon");
  Assert.ok(progressIcon, "Usage ring icon should be shown");
  Assert.ok(
    !button.querySelector("#bandwidth-warning-icon"),
    "Warning icon should not be shown"
  );
  Assert.equal(
    bandwidthEl.remainingPercent,
    80,
    "Remaining percent should match the usage"
  );
  Assert.equal(
    progressIcon
      .querySelector("#bandwidth-progress-inner")
      .style.getPropertyValue("--bandwidth-remaining-pcent"),
    "80%",
    "Usage ring should be filled according to the remaining usage"
  );

  await closePanel();
  cleanupService();
});

/**
 * Tests that the usage ring fill updates as usage changes, and is replaced by
 * the warning icon once the warning threshold is reached.
 */
add_task(async function test_progress_icon_updates_and_warning() {
  await setupPromoTest();

  let { bandwidthEl } = await openPanelWithUsage(usageWithRemainingGB(50));

  const cases = [
    { remainingGB: 50, percent: 100, warning: false },
    { remainingGB: 30, percent: 60, warning: false },
    { remainingGB: 15, percent: 30, warning: false },
    { remainingGB: 10, percent: 20, warning: true },
    { remainingGB: 2, percent: 4, warning: true },
  ];

  for (let { remainingGB, percent, warning } of cases) {
    await setPanelState({ bandwidthUsage: usageWithRemainingGB(remainingGB) });
    await bandwidthEl.updateComplete;

    let button = getPromoButton(bandwidthEl);
    Assert.ok(button, `Promo button should be shown with ${remainingGB} GB`);

    let progressIcon = button.querySelector("#bandwidth-progress-icon");
    let warningIcon = button.querySelector("#bandwidth-warning-icon");

    if (warning) {
      Assert.ok(warningIcon, `Warning icon should show with ${remainingGB} GB`);
      Assert.equal(
        warningIcon.getAttribute("data-l10n-id"),
        "ipprotection-panel-bandwidth-warning-icon",
        "Warning icon should have alt text"
      );
      Assert.ok(
        !progressIcon,
        `Usage ring should be hidden with ${remainingGB} GB`
      );
    } else {
      Assert.ok(
        !warningIcon,
        `Warning icon should be hidden with ${remainingGB} GB`
      );
      Assert.equal(
        progressIcon
          .querySelector("#bandwidth-progress-inner")
          .style.getPropertyValue("--bandwidth-remaining-pcent"),
        `${percent}%`,
        `Usage ring should be ${percent}% full with ${remainingGB} GB`
      );
    }
  }

  await closePanel();
  cleanupService();
});

/**
 * Tests that the promo button uses the MB string when less than 1 GB is left,
 * and that the promo is replaced by the limit reached string once the
 * allowance is exhausted.
 */
add_task(async function test_promo_button_mb_and_limit_reached() {
  await setupPromoTest();

  let { bandwidthEl } = await openPanelWithUsage(usageWithRemainingGB(20));
  Assert.ok(getPromoButton(bandwidthEl), "Promo button should be shown");

  await setPanelState({ bandwidthUsage: usageWithRemainingGB(0.5) });
  await bandwidthEl.updateComplete;

  let button = getPromoButton(bandwidthEl);
  Assert.ok(button, "Promo button should be shown with less than 1 GB left");
  Assert.equal(
    bandwidthEl.getAttribute("data-l10n-id"),
    "ipprotection-panel-bandwidth-usage-mb",
    "bandwidth-usage should use the MB promo string"
  );
  Assert.deepEqual(
    JSON.parse(bandwidthEl.getAttribute("data-l10n-args")),
    { usageLeft: 512, maxUsage: MAX_GB },
    "MB promo string should receive the remaining MB and max usage"
  );

  await TestUtils.waitForCondition(
    () => bandwidthEl.heading?.includes("512 MB"),
    "Waiting for the MB promo heading to be localized"
  );
  await bandwidthEl.updateComplete;

  Assert.equal(
    button.querySelector("#promo-button-heading").textContent,
    bandwidthEl.heading,
    "Heading should render the localized MB heading"
  );
  Assert.equal(
    button.querySelector("#promo-button-message").textContent,
    bandwidthEl.message,
    "Message should render the localized message"
  );
  Assert.ok(
    button.querySelector("#bandwidth-warning-icon"),
    "Warning icon should be shown with less than 1 GB left"
  );

  await setPanelState({ bandwidthUsage: usageWithRemainingGB(0) });
  await bandwidthEl.updateComplete;

  Assert.ok(
    !getPromoButton(bandwidthEl),
    "Promo button should not be shown once the limit is reached"
  );
  Assert.ok(
    !bandwidthEl.hasAttribute("data-l10n-id"),
    "Promo string should be removed once the limit is reached"
  );
  Assert.equal(
    bandwidthEl.description.getAttribute("data-l10n-id"),
    "ip-protection-bandwidth-hit-for-the-month",
    "Limit reached string should be shown"
  );

  await closePanel();
  cleanupService();
});

/**
 * Tests that clicking the promo button opens the Mozilla VPN product page with
 * the promo's utm_content and closes the panel.
 */
add_task(async function test_promo_button_click() {
  await setupPromoTest();

  let openLinkStub = sinon.stub(window, "openWebLinkIn");

  let { bandwidthEl } = await openPanelWithUsage(usageWithRemainingGB(30));
  let button = getPromoButton(bandwidthEl);

  let panelHiddenPromise = waitForPanelEvent(document, "popuphidden");
  button.click();
  await panelHiddenPromise;

  Assert.ok(
    openLinkStub.calledOnceWith(LINKS.BANDWIDTH_USAGE_PROMO_URL, "tab"),
    "Promo button should open the bandwidth usage promo URL in a new tab"
  );
  let url = new URL(openLinkStub.firstCall.args[0]);
  Assert.equal(
    url.pathname,
    "/products/vpn/",
    "Promo should link to the Mozilla VPN product page"
  );
  Assert.equal(
    url.searchParams.get("utm_content"),
    "bandwidth-usage-promo",
    "Promo URL should identify the bandwidth usage promo"
  );

  openLinkStub.restore();
  IPProtection.getPanel(window).setState(defaultState);
  cleanupService();
});
