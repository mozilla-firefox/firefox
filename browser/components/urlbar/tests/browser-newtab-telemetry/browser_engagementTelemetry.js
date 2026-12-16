/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// Tests `sap` and `engagement_type`/`abandonment_type` extra keys of urlbar
// engagement and abandonment telemetry on private and regular newtab searchbars.
// The bar lives in the page, so a tab switch or a navigation takes the bar with
// the page.

"use strict";

add_setup(async function () {
  await SearchTestUtils.installSearchExtension({}, { setAsDefault: true });
});

add_telemetry_task(async function engagement(browser, privateMode) {
  await doSearch(browser);
  await doEnter(browser);

  await assertEngagementTelemetry([
    { sap: getSapName(privateMode), engagement_type: "enter" },
  ]);
});

add_telemetry_task(async function engagementByClick(browser, privateMode) {
  await doSearch(browser);
  let loaded = BrowserTestUtils.browserLoaded(browser);
  await BrowserTestUtils.synthesizeMouseAtCenter(
    ".urlbarView-row[selected]",
    {},
    browser
  );
  await loaded;

  await assertEngagementTelemetry([
    { sap: getSapName(privateMode), engagement_type: "click" },
  ]);
});

add_telemetry_task(async function abandonmentOnBlur(browser, privateMode) {
  await doSearch(browser);
  await NewtabSearchbarTestUtils.blur(browser);
  await NewtabSearchbarTestUtils.waitForViewClosed(browser);

  await assertAbandonmentTelemetry([
    { sap: getSapName(privateMode), abandonment_type: "blur" },
  ]);
});

// `tab_switch` is what the address bar records when a session survives the
// switch with the input still focused. The bar goes into the background along
// with its page, so the switch reaches it as the focus loss it is.
add_telemetry_task(async function abandonmentOnTabSwitch(browser, privateMode) {
  await doSearch(browser);
  let tab = await BrowserTestUtils.openNewForegroundTab(
    browser.documentGlobal.gBrowser
  );

  await assertAbandonmentTelemetry([
    { sap: getSapName(privateMode), abandonment_type: "blur" },
  ]);

  BrowserTestUtils.removeTab(tab);
});

// A navigation takes the page and the bar with it, and the abandonment is
// recorded from the blur that tearing the bar down fires.
add_telemetry_task(
  async function abandonmentOnNavigation(browser, privateMode) {
    await doSearch(browser);
    BrowserTestUtils.startLoadingURIString(browser, "https://example.com/");
    await BrowserTestUtils.browserLoaded(browser);

    await assertAbandonmentTelemetry([
      { sap: getSapName(privateMode), abandonment_type: "blur" },
    ]);
  }
);
