/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

var gTestTab;
var gContentAPI;

add_task(setup_UITourTest);

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.referrals.enabled", true]],
  });
  registerCleanupFunction(() => {
    Services.prefs.unlockPref("browser.referrals.code");
    Services.prefs.clearUserPref("browser.referrals.code");
  });
});

add_UITour_task(async function test_showReferrals_disabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.referrals.enabled", false]],
  });
  Services.fog.testResetFOG();
  const tabCount = gBrowser.tabs.length;

  await gContentAPI.showReferrals();
  await getConfigurationPromise("appinfo");

  is(gBrowser.tabs.length, tabCount, "No referrals tab was opened");
  ok(
    !Glean.referrals.entrypointClicked.testGetValue(),
    "No entrypoint_clicked event was recorded"
  );

  await SpecialPowers.popPrefEnv();
});

add_UITour_task(async function test_showReferrals() {
  Services.fog.testResetFOG();
  await gContentAPI.showReferrals();

  await TestUtils.waitForCondition(
    () =>
      gBrowser.currentURI.displaySpec === "about:referrals" ||
      gBrowser.currentURI.displaySpec.startsWith(
        "https://www.firefox.com/invite"
      ),
    "Waiting for the referrals tab to be opened"
  );

  const events = Glean.referrals.entrypointClicked.testGetValue();
  is(events.length, 1, "One entrypoint_clicked event was recorded");
  is(events[0].extra.entrypoint, "uitour", "Recorded the uitour entrypoint");

  gBrowser.removeTab(gBrowser.selectedTab);
});
