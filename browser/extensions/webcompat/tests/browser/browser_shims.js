"use strict";

registerCleanupFunction(() => {
  UrlClassifierTestUtils.cleanupTestTrackers();
  Services.prefs.clearUserPref(TRACKING_PREF);
  // It's unclear why/where this pref ends up getting set, but we ought to reset it.
  Services.prefs.clearUserPref(
    "privacy.trackingprotection.allow_list.hasUserInteractedWithETPSettings"
  );
});

add_setup(async function () {
  await UrlClassifierTestUtils.addTestTrackers();
  await generateTestShims();
});

add_task(async function test_shim_disabled_by_own_pref() {
  // Test that a shim will not apply if disabled in about:config

  Services.prefs.setBoolPref(DISABLE_SHIM1_PREF, true);
  Services.prefs.setBoolPref(TRACKING_PREF, true);

  await testShimDoesNotRun();

  Services.prefs.clearUserPref(DISABLE_SHIM1_PREF);
  Services.prefs.clearUserPref(TRACKING_PREF);
});

add_task(async function test_shim_disabled_by_global_pref() {
  // Test that a shim will not apply if disabled in about:config

  Services.prefs.setBoolPref(GLOBAL_PREF, false);
  Services.prefs.setBoolPref(DISABLE_SHIM1_PREF, false);
  Services.prefs.setBoolPref(TRACKING_PREF, true);

  await testShimDoesNotRun();

  Services.prefs.clearUserPref(GLOBAL_PREF);
  Services.prefs.clearUserPref(DISABLE_SHIM1_PREF);
  Services.prefs.clearUserPref(TRACKING_PREF);
});

add_task(async function test_shim_disabled_hosts_notHosts() {
  Services.prefs.setBoolPref(TRACKING_PREF, true);

  await testShimDoesNotRun(false, SHIMMABLE_TEST_PAGE_3);

  Services.prefs.clearUserPref(TRACKING_PREF);
});

add_task(async function test_shim_disabled_overridden_by_pref() {
  Services.prefs.setBoolPref(TRACKING_PREF, true);

  await testShimDoesNotRun(false, SHIMMABLE_TEST_PAGE_2);

  Services.prefs.setBoolPref(DISABLE_SHIM2_PREF, false);

  await testShimRuns(SHIMMABLE_TEST_PAGE_2);

  Services.prefs.clearUserPref(TRACKING_PREF);
  Services.prefs.clearUserPref(DISABLE_SHIM2_PREF);
});

add_task(async function test_shim() {
  // Test that a shim which only runs in strict mode works, and that it
  // is permitted to opt into showing normally-blocked tracking content.

  Services.prefs.setBoolPref(TRACKING_PREF, true);

  await testShimRuns(SHIMMABLE_TEST_PAGE);

  // test that if the user opts in on one domain, they will still have to opt
  // in on another domain which embeds an iframe to the first one.

  await testShimRuns(EMBEDDING_TEST_PAGE, 0, false, false);

  Services.prefs.clearUserPref(TRACKING_PREF);
});

add_task(async function test_facebook_login_status_uses_tab_cookie_store() {
  const TEST_URL = "https://example.com/";
  const CONTAINER_USER_CONTEXT_ID = 1;

  const addFacebookLoginCookie = originAttributes =>
    Services.cookies.add(
      ".facebook.com",
      "/",
      "c_user",
      "1",
      true /* secure */,
      false /* httpOnly */,
      false /* session */,
      Date.now() + 24 * 60 * 60 * 1000,
      originAttributes,
      Ci.nsICookie.SAMESITE_NONE,
      Ci.nsICookie.SCHEME_HTTPS
    );
  const isLoggedIn = tab =>
    WebCompatExtension.sendShimMessage(
      tab,
      "MochitestFacebookLoginShim",
      "checkFacebookLoginStatus"
    );

  await WebCompatExtension.shimsReady();
  addFacebookLoginCookie({});

  const normalTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_URL
  );
  const containerTab = BrowserTestUtils.addTab(gBrowser, TEST_URL, {
    userContextId: CONTAINER_USER_CONTEXT_ID,
  });
  await BrowserTestUtils.browserLoaded(containerTab.linkedBrowser);
  const privateWin = await BrowserTestUtils.openNewBrowserWindow({
    private: true,
  });
  const privateTab = await BrowserTestUtils.openNewForegroundTab(
    privateWin.gBrowser,
    TEST_URL
  );

  is(
    await isLoggedIn(normalTab),
    true,
    "Normal tab sees the default store login cookie"
  );
  is(
    await isLoggedIn(privateTab),
    false,
    "Private tab does not see the default store login cookie"
  );
  is(
    await isLoggedIn(containerTab),
    false,
    "Container tab does not see the default store login cookie"
  );

  addFacebookLoginCookie({ userContextId: CONTAINER_USER_CONTEXT_ID });
  is(
    await isLoggedIn(containerTab),
    true,
    "Container tab sees its own login cookie"
  );

  await BrowserTestUtils.closeWindow(privateWin);
  BrowserTestUtils.removeTab(containerTab);
  BrowserTestUtils.removeTab(normalTab);
  Services.cookies.removeAll();
});
