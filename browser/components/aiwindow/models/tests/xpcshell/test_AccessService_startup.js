/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AccessService } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs"
);
const { AuthProvider } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs"
);
const { FxaSignedInWatcher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/FxaSignedInWatcher.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

add_task(async function test_saved_guest_token_starts_ready() {
  const sb = sinon.createSandbox();
  sb.stub(FxaSignedInWatcher, "init").resolves();
  sb.stub(FxaSignedInWatcher, "signedIn").get(() => false);
  Services.prefs.setBoolPref("browser.smartwindow.enabled", true);
  Services.prefs.setIntPref("browser.smartwindow.tos.consentTime", 1735689600);
  Services.prefs.setStringPref(
    "browser.smartwindow.auth.guest.token",
    "guest-token"
  );
  Services.prefs.setStringPref("browser.smartwindow.auth.impl", "");
  registerCleanupFunction(() => {
    AccessService.uninit();
    sb.restore();
    for (const pref of [
      "browser.smartwindow.enabled",
      "browser.smartwindow.tos.consentTime",
      "browser.smartwindow.auth.guest.token",
      "browser.smartwindow.auth.impl",
      "browser.smartwindow.access.lastState",
    ]) {
      Services.prefs.clearUserPref(pref);
    }
  });

  const events = [];
  AccessService.addEventListener(
    "AccessService:StateChanged",
    ({ detail: { state, prevState, reason } }) =>
      events.push({ state, prevState, reason })
  );

  AccessService.init();
  Assert.equal(
    AccessService.state,
    "uninitialized",
    "The state waits for the auth backend"
  );
  await AuthProvider.getProviderName();

  Assert.deepEqual(
    events,
    [{ state: "ready", prevState: "uninitialized", reason: null }],
    "A guest with a saved token is never reported as unauthenticated"
  );
  Assert.equal(AuthProvider.currentProviderName, "guest");
});
