/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* based on netwerk/test/unit/test_retry_0rtt.js */

"use strict";

/* import-globals-from ../../../../../netwerk/test/unit/head_channels.js */
load("../../../../../netwerk/test/unit/head_channels.js");

var httpServer = null;

let handlerCallbacks = {};

function listenHandler(metadata) {
  info(metadata.path);
  handlerCallbacks[metadata.path] = (handlerCallbacks[metadata.path] || 0) + 1;
}

function handlerCount(path) {
  return handlerCallbacks[path] || 0;
}

ChromeUtils.importESModule("resource://gre/modules/AppConstants.sys.mjs");
const { TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/TestUtils.sys.mjs"
);

// Bug 1805371: Tests that require FaultyServer can't currently be built
// with system NSS.
add_setup(
  {
    skip_if: () => AppConstants.MOZ_SYSTEM_NSS,
  },
  async () => {
    do_get_profile();
    Services.fog.initializeFOG();

    httpServer = new HttpServer();
    httpServer.registerPrefixHandler("/callback/", listenHandler);
    httpServer.start(-1);

    registerCleanupFunction(async () => {
      await httpServer.stop();
    });

    Services.env.set(
      "FAULTY_SERVER_CALLBACK_PORT",
      httpServer.identity.primaryPort
    );
    await asyncStartTLSTestServer("FaultyServer", "test_faulty_server");
  }
);

function makeChan(url) {
  let chan = NetUtil.newChannel({
    uri: url,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);

  chan.loadFlags = Ci.nsIChannel.LOAD_INITIAL_DOCUMENT_URI;
  return chan;
}

function channelOpenPromise(chan, flags) {
  return new Promise(resolve => {
    chan.asyncOpen(
      new ChannelListener((req, buffer) => resolve([req, buffer]), null, flags)
    );
  });
}

add_task(
  {
    skip_if: () => AppConstants.MOZ_SYSTEM_NSS,
  },
  async function testMlkem768x25519NoX25519Fallback() {
    const retryDomain = "mlkem768x25519-net-interrupt.example.com";

    Services.prefs.setBoolPref("security.tls.enable_kyber", true);
    Services.prefs.setCharPref("network.dns.localDomains", [retryDomain]);
    Services.prefs.setIntPref("network.http.speculative-parallel-limit", 0);

    // Get the number of mlkem768x25519 and x25519 callbacks prior to making the request
    // ssl_grp_kem_mlkem768x25519 = 4588
    // ssl_grp_ec_curve25519 = 29
    let countOfMlkem = handlerCount("/callback/4588");
    let countOfX25519 = handlerCount("/callback/29");

    let chan = makeChan(`https://${retryDomain}:${gTLSServerPort}`);
    let [req] = await channelOpenPromise(chan, CL_EXPECT_FAILURE);
    // PR_END_OF_FILE_ERROR maps to NS_ERROR_NET_RESET, so the transaction retries.
    equal(req.status, Cr.NS_ERROR_NET_RESET);
    // At least one mlkem attempt was made (may be more due to retries).
    Assert.greater(
      handlerCount("/callback/4588"),
      countOfMlkem,
      "negotiated mlkem768x25519"
    );
    // x25519 was never negotiated across the original attempt or any retry.
    equal(
      handlerCount("/callback/29"),
      countOfX25519,
      "did not negotiate x25519"
    );
  }
);

add_task(
  {
    skip_if: () => AppConstants.MOZ_SYSTEM_NSS,
  },
  async function testNoRetryMlkem768x25519HandshakeFailed() {
    const retryDomain = "mlkem768x25519-alert-after-server-hello.example.com";

    Services.prefs.setBoolPref("security.tls.enable_kyber", true);
    Services.prefs.setCharPref("network.dns.localDomains", [retryDomain]);
    Services.prefs.setIntPref("network.http.speculative-parallel-limit", 0);

    // Get the number of mlkem768x25519 and x25519 callbacks prior to making
    // the request
    // ssl_grp_kem_mlkem768x25519 = 4588
    // ssl_grp_ec_curve25519 = 29
    let countOfMlkem = handlerCount("/callback/4588");
    let countOfX25519 = handlerCount("/callback/29");
    let chan = makeChan(`https://${retryDomain}:${gTLSServerPort}`);
    let [req] = await channelOpenPromise(chan, CL_EXPECT_FAILURE);
    equal(req.status, 0x805a2f4d); // psm::GetXPCOMFromNSSError(SSL_ERROR_HANDSHAKE_FAILED)
    // The server will make a mlkem768x25519 callback for the initial request and
    // the client should not retry.
    equal(
      handlerCount("/callback/4588"),
      countOfMlkem + 1,
      "negotiated mlkem768x25519"
    );
    equal(
      handlerCount("/callback/29"),
      countOfX25519,
      "did not negotiate x25519"
    );
  }
);

// SSL_ERROR_BASE + 155. The client aborts when a HelloRetryRequest selects a
// group it did not offer.
const SSL_ERROR_RX_MALFORMED_HELLO_RETRY_REQUEST = SSL_ERROR_BASE + 155;

// With the pref disabled, the client does not enable ML-KEM-1024. The server
// offers only ML-KEM-1024 and requests it via a HelloRetryRequest, but since
// the client did not advertise ML-KEM-1024 it rejects the retry.
add_connection_test(
  "mlkem1024.example.com",
  SSL_ERROR_RX_MALFORMED_HELLO_RETRY_REQUEST,
  function () {
    Services.prefs.setBoolPref("security.tls.enable_mlkem1024", false);
  }
);

// With the pref enabled, the client advertises ML-KEM-1024 in supported_groups
// without sending a key share for it. A server that offers only ML-KEM-1024
// therefore completes the handshake via a HelloRetryRequest.
add_connection_test(
  "mlkem1024.example.com",
  PRErrorCodeSuccess,
  function () {
    Services.prefs.setBoolPref("security.tls.enable_mlkem1024", true);
  },
  function (aSecurityInfo) {
    equal(
      aSecurityInfo.keaGroupName,
      "mlkem1024",
      "should have negotiated ML-KEM-1024 via HelloRetryRequest"
    );
  }
);

// The server only supports P-256. If the client's initial key shares include
// P-256 the handshake completes directly, otherwise the server has to send a
// HelloRetryRequest.
function addKeyShareTest(host, sendP384KeyShare, expectHelloRetry) {
  const expected = expectHelloRetry
    ? "/callback/hello-retry"
    : "/callback/no-hello-retry";
  const unexpected = expectHelloRetry
    ? "/callback/no-hello-retry"
    : "/callback/hello-retry";
  let expectedBefore;
  let unexpectedBefore;

  add_connection_test(
    host,
    PRErrorCodeSuccess,
    function () {
      Services.prefs.setBoolPref(
        "security.tls.client_hello.send_p384_keyshare",
        sendP384KeyShare
      );
      expectedBefore = handlerCount(expected);
      unexpectedBefore = handlerCount(unexpected);
    },
    function (aSecurityInfo) {
      equal(aSecurityInfo.keaGroupName, "P256", "should negotiate P-256");
    }
  );

  add_task(async function () {
    await TestUtils.waitForCondition(
      () => handlerCount(expected) > expectedBefore,
      `server reported ${expected}`
    );
    equal(
      handlerCount(unexpected),
      unexpectedBefore,
      `server did not report ${unexpected}`
    );
  });
}

addKeyShareTest("p256-only-share-p384.example.com", true, true);
addKeyShareTest("p256-only-share-p256.example.com", false, false);
