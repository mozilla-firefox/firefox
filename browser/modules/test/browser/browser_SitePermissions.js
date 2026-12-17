/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const LOCAL_NETWORK_ACCESS_ENABLED = Services.prefs.getBoolPref(
  "network.lna.blocking"
);

add_task(async function testGetAllForBrowser() {
  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );

  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    principal.spec
  );

  Services.prefs.setIntPref("permissions.default.shortcuts", 2);

  let browser = tab.linkedBrowser;

  SitePermissions.setForPrincipal(principal, "camera", SitePermissions.ALLOW);

  SitePermissions.setForPrincipal(
    principal,
    "cookie",
    SitePermissions.ALLOW_COOKIES_FOR_SESSION
  );
  SitePermissions.setForPrincipal(principal, "popup", SitePermissions.ALLOW);
  SitePermissions.setForPrincipal(
    principal,
    "geo",
    SitePermissions.ALLOW,
    SitePermissions.SCOPE_SESSION
  );

  SitePermissions.setForPrincipal(
    principal,
    "loopback-network",
    SitePermissions.ALLOW,
    SitePermissions.SCOPE_SESSION
  );

  SitePermissions.setForPrincipal(
    principal,
    "local-network",
    SitePermissions.ALLOW,
    SitePermissions.SCOPE_SESSION
  );

  SitePermissions.setForPrincipal(
    principal,
    "shortcuts",
    SitePermissions.ALLOW
  );

  SitePermissions.setForPrincipal(principal, "xr", SitePermissions.ALLOW);

  let permissions = SitePermissions.getAllForBrowser(browser);

  let camera = permissions.find(({ id }) => id === "camera");
  Assert.deepEqual(camera, {
    id: "camera",
    state: SitePermissions.ALLOW,
    scope: SitePermissions.SCOPE_PERSISTENT,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(camera.id),
    "site-permissions-name-camera"
  );

  // Check that removed permissions (State.UNKNOWN) are skipped.
  SitePermissions.removeFromPrincipal(principal, "camera");
  permissions = SitePermissions.getAllForBrowser(browser);

  camera = permissions.find(({ id }) => id === "camera");
  Assert.equal(camera, undefined);

  let cookie = permissions.find(({ id }) => id === "cookie");
  Assert.deepEqual(cookie, {
    id: "cookie",
    state: SitePermissions.ALLOW_COOKIES_FOR_SESSION,
    scope: SitePermissions.SCOPE_PERSISTENT,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(cookie.id),
    "site-permissions-name-cookie"
  );

  // The label of the popup permission changes based on the current pref
  // configuration. In testing, the default configuration is pop-up blocking
  // disabled by default, and framebusting ("third-party redirect") protection
  // enabled by default, so this is the first test case.
  let popup = permissions.find(({ id }) => id === "popup");
  Assert.deepEqual(popup, {
    id: "popup",
    state: SitePermissions.ALLOW,
    scope: SitePermissions.SCOPE_PERSISTENT,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(popup.id),
    "site-permissions-name-framebusting-only"
  );

  // Now enable the pop-up blocker and check the different label
  Services.prefs.setBoolPref("dom.disable_open_during_load", true);
  permissions = SitePermissions.getAllForBrowser(browser);
  popup = permissions.find(({ id }) => id === "popup");

  Assert.deepEqual(popup, {
    id: "popup",
    state: SitePermissions.ALLOW,
    scope: SitePermissions.SCOPE_PERSISTENT,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(popup.id),
    "site-permissions-name-popup-and-framebusting"
  );

  // Disable framebusting protection
  Services.prefs.setBoolPref(
    "dom.security.framebusting_intervention.enabled",
    false
  );
  permissions = SitePermissions.getAllForBrowser(browser);
  popup = permissions.find(({ id }) => id === "popup");

  Assert.deepEqual(popup, {
    id: "popup",
    state: SitePermissions.ALLOW,
    scope: SitePermissions.SCOPE_PERSISTENT,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(popup.id),
    "site-permissions-name-popup-only"
  );

  // Disable both pop-up blocker and framebusting protection
  Services.prefs.setBoolPref("dom.disable_open_during_load", false);
  permissions = SitePermissions.getAllForBrowser(browser);
  popup = permissions.find(({ id }) => id === "popup");

  Assert.equal(popup, undefined);

  Services.prefs.clearUserPref(
    "dom.security.framebusting_intervention.enabled"
  );

  let geo = permissions.find(({ id }) => id === "geo");
  Assert.deepEqual(geo, {
    id: "geo",
    state: SitePermissions.ALLOW,
    scope: SitePermissions.SCOPE_SESSION,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(geo.id),
    "site-permissions-name-geo"
  );

  if (LOCAL_NETWORK_ACCESS_ENABLED) {
    let loopbackNetwork = permissions.find(
      ({ id }) => id === "loopback-network"
    );
    Assert.deepEqual(loopbackNetwork, {
      id: "loopback-network",
      state: SitePermissions.ALLOW,
      scope: SitePermissions.SCOPE_SESSION,
    });
    Assert.equal(
      SitePermissions.getPermissionL10nId(loopbackNetwork.id),
      "site-permissions-name-localhost"
    );

    let localNetwork = permissions.find(({ id }) => id === "local-network");
    Assert.deepEqual(localNetwork, {
      id: "local-network",
      state: SitePermissions.ALLOW,
      scope: SitePermissions.SCOPE_SESSION,
    });
    Assert.equal(
      SitePermissions.getPermissionL10nId(localNetwork.id),
      "site-permissions-name-local-network"
    );
  }

  let shortcuts = permissions.find(({ id }) => id === "shortcuts");
  Assert.deepEqual(shortcuts, {
    id: "shortcuts",
    state: SitePermissions.ALLOW,
    scope: SitePermissions.SCOPE_PERSISTENT,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(shortcuts.id),
    "site-permissions-name-shortcuts"
  );

  let xr = permissions.find(({ id }) => id === "xr");
  Assert.deepEqual(xr, {
    id: "xr",
    state: SitePermissions.ALLOW,
    scope: SitePermissions.SCOPE_PERSISTENT,
  });
  Assert.equal(
    SitePermissions.getPermissionL10nId(xr.id),
    "site-permissions-name-xr"
  );

  SitePermissions.removeFromPrincipal(principal, "cookie");
  SitePermissions.removeFromPrincipal(principal, "popup");
  SitePermissions.removeFromPrincipal(principal, "geo");
  SitePermissions.removeFromPrincipal(principal, "loopback-network");
  SitePermissions.removeFromPrincipal(principal, "local-network");
  SitePermissions.removeFromPrincipal(principal, "shortcuts");

  SitePermissions.removeFromPrincipal(principal, "xr");

  Services.prefs.clearUserPref("permissions.default.shortcuts");

  BrowserTestUtils.removeTab(gBrowser.selectedTab);
});

add_task(async function testTemporaryChangeEvent() {
  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );

  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    principal.spec
  );

  let browser = tab.linkedBrowser;

  let changeEventCount = 0;
  function listener() {
    changeEventCount++;
  }

  browser.addEventListener("PermissionStateChange", listener);

  // Test browser-specific permissions.
  SitePermissions.setForPrincipal(
    browser.contentPrincipal,
    "autoplay-media",
    SitePermissions.BLOCK,
    SitePermissions.SCOPE_GLOBAL,
    browser
  );
  is(changeEventCount, 1, "Should've changed");

  // Setting the same value shouldn't dispatch a change event.
  SitePermissions.setForPrincipal(
    browser.contentPrincipal,
    "autoplay-media",
    SitePermissions.BLOCK,
    SitePermissions.SCOPE_GLOBAL,
    browser
  );
  is(changeEventCount, 1, "Shouldn't have changed");

  browser.removeEventListener("PermissionStateChange", listener);

  BrowserTestUtils.removeTab(tab);
});

add_task(async function testGloballyBlockedClearedOnReloadAfterGC() {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "https://example.com"
  );
  let browser = tab.linkedBrowser;

  SitePermissions.setForPrincipal(
    browser.contentPrincipal,
    "autoplay-media",
    SitePermissions.BLOCK,
    SitePermissions.SCOPE_GLOBAL,
    browser
  );
  let isGloballyBlocked = () =>
    SitePermissions.getAllForBrowser(browser).some(
      ({ id, scope }) =>
        id == "autoplay-media" && scope == SitePermissions.SCOPE_GLOBAL
    );
  ok(isGloballyBlocked(), "Should be globally blocked before the reload");

  // The listener that clears the block on navigation must survive a GC.
  Cu.forceGC();
  Cu.forceCC();

  let loaded = BrowserTestUtils.browserLoaded(browser);
  BrowserCommands.reload();
  await loaded;
  ok(!isGloballyBlocked(), "Should no longer be blocked after the reload");

  BrowserTestUtils.removeTab(tab);
});

// Bulk clears of browser-scoped permissions report the affected tab as a bare
// browserId instead of an nsIPermission, so they need separate coverage from
// testTemporaryChangeEvent above.
add_task(async function testTemporaryBulkClearChangeEvent() {
  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );

  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    principal.spec
  );

  let browser = tab.linkedBrowser;
  let browserId = browser.browserId;

  let changeEventCount = 0;
  function listener() {
    changeEventCount++;
  }

  browser.addEventListener("PermissionStateChange", listener);

  let setTemporaryBlock = () =>
    SitePermissions.setForPrincipal(
      browser.contentPrincipal,
      "geo",
      SitePermissions.BLOCK,
      SitePermissions.SCOPE_TEMPORARY,
      browser
    );

  setTemporaryBlock();
  is(changeEventCount, 1, "Should've changed on set");

  // Goes through removeByActionForBrowser.
  SitePermissions.clearTemporaryBlockPermissions(browser);
  is(
    changeEventCount,
    2,
    "Should've changed on clearTemporaryBlockPermissions"
  );

  setTemporaryBlock();
  is(changeEventCount, 3, "Should've changed on set");

  Services.perms.removeAllForBrowser(browserId);
  is(changeEventCount, 4, "Should've changed on removeAllForBrowser");

  browser.removeEventListener("PermissionStateChange", listener);

  BrowserTestUtils.removeTab(tab);
});

add_task(async function testInvalidPrincipal() {
  // Check that an error is thrown when an invalid principal argument is passed.
  try {
    SitePermissions.isSupportedPrincipal("file:///example.js");
  } catch (e) {
    Assert.equal(
      e.message,
      "Argument passed as principal is not an instance of Ci.nsIPrincipal"
    );
  }
  try {
    SitePermissions.removeFromPrincipal(null, "canvas");
  } catch (e) {
    Assert.equal(
      e.message,
      "Atleast one of the arguments, either principal or browser should not be null."
    );
  }
  try {
    SitePermissions.setForPrincipal(
      "blah",
      "camera",
      SitePermissions.ALLOW,
      SitePermissions.SCOPE_PERSISTENT,
      gBrowser.selectedBrowser
    );
  } catch (e) {
    Assert.equal(
      e.message,
      "Argument passed as principal is not an instance of Ci.nsIPrincipal"
    );
  }
  try {
    SitePermissions.getAllByPrincipal("blah");
  } catch (e) {
    Assert.equal(
      e.message,
      "Argument passed as principal is not an instance of Ci.nsIPrincipal"
    );
  }
  try {
    SitePermissions.getAllByPrincipal(null);
  } catch (e) {
    Assert.equal(e.message, "principal argument cannot be null.");
  }
  try {
    SitePermissions.getForPrincipal(5, "camera");
  } catch (e) {
    Assert.equal(
      e.message,
      "Argument passed as principal is not an instance of Ci.nsIPrincipal"
    );
  }
  // Check that no error is thrown when passing valid principal and browser arguments.
  Assert.deepEqual(
    SitePermissions.getForPrincipal(gBrowser.contentPrincipal, "camera"),
    {
      state: SitePermissions.UNKNOWN,
      scope: SitePermissions.SCOPE_PERSISTENT,
    }
  );
  Assert.deepEqual(
    SitePermissions.getForPrincipal(null, "camera", gBrowser.selectedBrowser),
    {
      state: SitePermissions.UNKNOWN,
      scope: SitePermissions.SCOPE_PERSISTENT,
    }
  );
});
