/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

// Tests handling of certificates marked as permitting delegated credentials

function shouldBeDelegatedCredential(aTransportSecurityInfo) {
  Assert.ok(
    aTransportSecurityInfo.isDelegatedCredential,
    "This host should have used a delegated credential"
  );
}

function shouldNotBeDelegatedCredential(aTransportSecurityInfo) {
  Assert.ok(
    !aTransportSecurityInfo.isDelegatedCredential,
    "This host should not have used a delegated credential"
  );
}

do_get_profile();

add_setup(async function setup() {
  Services.fog.initializeFOG();
  await asyncStartTLSTestServer(
    "DelegatedCredentialsServer",
    "test_delegated_credentials"
  );
});

// Test:
// Server certificate supports DC
// Server DC support enabled
// Client DC support disabled
// Result: Successful connection without DC
add_task(async function test_client_disabled() {
  clearSessionCache();
  Services.prefs.setBoolPref(
    "security.tls.enable_delegated_credentials",
    false
  );
  await asyncConnectTo(
    "delegated-enabled.example.com",
    PRErrorCodeSuccess,
    shouldNotBeDelegatedCredential
  );
});

// Test:
// Server certificate does not support DC
// Server DC support enabled
// Client DC support enabled
// Result: SSL_ERROR_DC_INVALID_KEY_USAGE from client when
//         checking DC against EE cert, no DC in aTransportSecurityInfo.
add_task(async function test_server_certificate_no_dc_support() {
  clearSessionCache();
  Services.prefs.setBoolPref("security.tls.enable_delegated_credentials", true);
  await asyncConnectTo(
    "standard-enabled.example.com",
    SSL_ERROR_DC_INVALID_KEY_USAGE,
    // We'll never |mHaveCipherSuiteAndProtocol|,
    // and therefore can't check IsDelegatedCredential
    null
  );
});

// Test:
// Server certificate supports DC
// Server DC support disabled
// Client DC support enabled
// Result: Successful connection without DC
add_task(async function test_server_disabled() {
  await asyncConnectTo(
    "delegated-disabled.example.com",
    PRErrorCodeSuccess,
    shouldNotBeDelegatedCredential
  );
});

// Test:
// Server certificate supports DC
// Server DC support enabled
// Client DC support enabled
// Result: Successful connection with DC
add_task(async function test_dc_enabled() {
  await asyncConnectTo(
    "delegated-enabled.example.com",
    PRErrorCodeSuccess,
    shouldBeDelegatedCredential
  );
});

add_task(function test_telemetry() {
  Assert.equal(
    Glean.tls.signatureScheme.get("tls1.3", "ECDSA-P256-SHA256").testGetValue(),
    2
  );
  Assert.equal(
    Glean.tls.signatureScheme.get("tls1.3", "ECDSA-P384-SHA384").testGetValue(),
    1
  );
});
