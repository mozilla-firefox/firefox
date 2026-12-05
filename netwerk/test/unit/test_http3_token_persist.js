/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Tests that SSLTokensCache persists the tokens of HTTP/3 connections.

"use strict";

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

registerCleanupFunction(http3_clear_prefs);

add_task(
  { skip_if: () => AppConstants.MOZ_SYSTEM_NSS },
  async function test_h3_token_persisted() {
    activatePersistence();
    await http3_setup_tests("h3");
    await resetTokensAndTelemetry();

    await openFreshH3Connection();
    await TestUtils.waitForCondition(
      () => getCacheServices().testCache.countSSLTokens() == 1,
      "the h3 connection cached its token"
    );

    Services.obs.notifyObservers(null, "idle-daily");
    await waitForCacheKeys(["foo.example.com:443"]);
  }
);
