/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

do_get_profile();

const gClientAuthDialogService = new MockClientAuthDialogService();

MockRegistrar.register(
  "@mozilla.org/security/ClientAuthDialogService;1",
  gClientAuthDialogService
);

add_task(async function run_test() {
  const certDB = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  const certFile = do_get_file("test_client_auth_ca_names/client-cert.p12");
  certDB.importPKCS12File(certFile, "password");
  gClientAuthDialogService.certificateNameToUse = "CN=Test Client Cert";

  await asyncStartTLSTestServer(
    "BadCertAndPinningServer",
    "test_client_auth_ca_names"
  );

  // This server is set up to use a certificate ("Test Server Cert") issued by
  // an intermediate ("Test Intermediate") issued by a trust anchor ("Test
  // CA"). The server is configured to ask for and require a client
  // authentication certificate. When it does so, it specifies that any such
  // presented certificate must be issued by the trust anchor. Firefox uses
  // this information when gathering potential client authentication
  // certificates to present to the user to select, and must be able to build a
  // (not cryptographically verified) chain from each potential certificate to
  // the specified trust anchor. In this test, the only client authentication
  // certificate Firefox knows about ("Test Client Cert") is issued by the same
  // intermediate that is issued by the trust anchor. Firefox only knows about
  // this intermediate through the TLS handshake, and must be able to make use
  // of it to find a path to the trust anchor.
  await asyncConnectTo("requireclientauth.example.com", PRErrorCodeSuccess);
});
