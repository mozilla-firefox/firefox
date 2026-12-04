/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// ZeroRttAcceptServer tries to renegotiate TLS 1.2 on an HTTP/2 connection
// before answering the request. The client must refuse.

"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);
const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

const HOST = "renegotiate-h2.example.com";
const SSL_ERROR_RENEGOTIATION_NOT_ALLOWED = -0x3000 + 112;

let callbackServer;
let gServerStarted = false;
let renegotiateRequestedCount = 0;
let renegotiateRequested = Promise.withResolvers();
let renegotiatedCount = 0;

add_setup(
  {
    skip_if: () => AppConstants.MOZ_SYSTEM_NSS,
  },
  async () => {
    callbackServer = new HttpServer();
    callbackServer.registerPathHandler(
      "/callback/renegotiate-requested",
      () => {
        renegotiateRequestedCount++;
        renegotiateRequested.resolve();
      }
    );
    callbackServer.registerPathHandler("/callback/renegotiated", () => {
      renegotiatedCount++;
    });
    callbackServer.registerPrefixHandler("/callback/request/", () => {});
    callbackServer.start(-1);
    registerCleanupFunction(async () => {
      await callbackServer.stop();
    });

    Services.env.set(
      "MOZ_ZERORTT_ACCEPT_CALLBACK_PORT",
      callbackServer.identity.primaryPort
    );
    gServerStarted = await asyncStartTLSTestServer(
      "ZeroRttAcceptServer",
      "../../../security/manager/ssl/tests/unit/test_faulty_server"
    );
    if (!gServerStarted) {
      return;
    }

    Services.prefs.setIntPref("security.tls.version.max", 3);
    Services.prefs.setBoolPref("network.http.http3.enable", false);
    Services.prefs.setIntPref("network.http.speculative-parallel-limit", 0);
    Services.prefs.setBoolPref("network.dns.disableIPv6", true);
    Services.prefs.setCharPref("network.dns.localDomains", HOST);

    registerCleanupFunction(async () => {
      Services.prefs.clearUserPref("security.tls.version.max");
      Services.prefs.clearUserPref("network.http.http3.enable");
      Services.prefs.clearUserPref("network.http.speculative-parallel-limit");
      Services.prefs.clearUserPref("network.dns.disableIPv6");
      Services.prefs.clearUserPref("network.dns.localDomains");
    });
  }
);

add_task(
  {
    skip_if: () => AppConstants.MOZ_SYSTEM_NSS || !gServerStarted,
  },
  async function test_h2_renegotiation() {
    let chan = NetUtil.newChannel({
      uri: `https://${HOST}:${gTLSServerPort}/`,
      loadUsingSystemPrincipal: true,
    }).QueryInterface(Ci.nsIHttpChannel);
    chan.loadFlags = Ci.nsIChannel.LOAD_INITIAL_DOCUMENT_URI;
    let [req] = await new Promise(resolve => {
      chan.asyncOpen(
        new ChannelListener(
          (r, buffer) => resolve([r, buffer]),
          null,
          CL_EXPECT_FAILURE
        )
      );
    });
    let nssErrors = Cc["@mozilla.org/nss_errors_service;1"].getService(
      Ci.nsINSSErrorsService
    );
    Assert.equal(
      req.status,
      nssErrors.getXPCOMFromNSSError(SSL_ERROR_RENEGOTIATION_NOT_ALLOWED),
      "renegotiation is refused"
    );
    await renegotiateRequested.promise;
    Assert.equal(renegotiateRequestedCount, 1, "server asked to renegotiate");
    Assert.equal(renegotiatedCount, 0, "server did not renegotiate");
  }
);
