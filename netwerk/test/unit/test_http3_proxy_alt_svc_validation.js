/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// An origin behind an HTTP/3 MASQUE proxy answers over HTTP/2 and advertises an
// HTTP/3 alternate in Alt-Svc. Firefox must validate that alternate through the
// proxy, which opens a connect-udp tunnel to it, so a later request can be
// served over HTTP/3.
//
// Unlike waitForHttp3Route(), no connection is dropped between requests:
// dropping them forces the h3 route and hides a missing validation.
//
// Run with the Happy Eyeballs proxy pref on and off.

"use strict";

/* import-globals-from http3_common.js */

const { Http3ProxyFilter, NodeHTTP2ProxyServer } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);
const { TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/TestUtils.sys.mjs"
);

const override = Cc["@mozilla.org/network/native-dns-override;1"].getService(
  Ci.nsINativeDNSResolverOverride
);
const pps = Cc["@mozilla.org/network/protocol-proxy-service;1"].getService();

const ORIGIN_HOST = "foo.example.com";
const PROXY_HOST = "alt1.example.com";
const VALIDATION_TIMEOUT_MS = 10000;
const FAILURE_WAIT_MS = 5000;

let proxyFilter;

add_setup(async function () {
  do_get_profile();

  Services.prefs.setBoolPref("network.http.http3.enable", true);
  Services.prefs.setBoolPref("network.http.happy_eyeballs_enabled", true);
  // Give the H3 outer attempt to the MASQUE proxy a head start over the TCP
  // attempt that reaches the HTTP/2 fallback proxy on the same port. Without
  // it a slow build can end up with an HTTP/2 proxy connection, which can't
  // carry an inner HTTP/3 connection.
  Services.prefs.setIntPref(
    "network.http.happy_eyeballs_connection_attempt_delay",
    500
  );
  Services.prefs.setBoolPref("network.proxy.allow_hijacking_localhost", true);
  Services.prefs.setCharPref("network.dns.localDomains", ORIGIN_HOST);
  override.addIPOverride(PROXY_HOST, "127.0.0.1");

  let certdb = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  addCertFromFile(certdb, "http2-ca.pem", "CTu,u,u");
  addCertFromFile(certdb, "proxy-ca.pem", "CTu,u,u");

  let { masqueProxyPort } = await create_masque_proxy_server();
  Assert.ok(!!masqueProxyPort, "masque proxy started");

  // A dummy request so AltSvcCache::mStorage is ready.
  await channelOpenPromise(makeChan("https://localhost"), CL_EXPECT_FAILURE);

  proxyFilter = new Http3ProxyFilter(
    PROXY_HOST,
    masqueProxyPort,
    0,
    "/.well-known/masque/udp/{target_host}/{target_port}/",
    ""
  );
  pps.registerFilter(proxyFilter, 10);

  registerCleanupFunction(() => {
    for (let pref of [
      "network.http.http3.enable",
      "network.http.happy_eyeballs_enabled",
      "network.http.happy_eyeballs_connection_attempt_delay",
      "network.http.happy_eyeballs_proxy_enabled",
      "network.http.happy_eyeballs_tunnel_enabled",
      "network.http.http3.idle_timeout",
      "network.proxy.allow_hijacking_localhost",
      "network.dns.localDomains",
    ]) {
      Services.prefs.clearUserPref(pref);
    }
    pps.unregisterFilter(proxyFilter);
    override.clearOverrides();
  });
});

function requestOnce(uri, h3AltSvc) {
  return new Promise(resolve => {
    let chan = makeChan(uri);
    chan.setRequestHeader("x-altsvc", h3AltSvc, false);
    chan.asyncOpen({
      QueryInterface: ChromeUtils.generateQI([
        "nsIStreamListener",
        "nsIRequestObserver",
      ]),
      onStartRequest() {},
      onDataAvailable(request, stream, offset, count) {
        read_stream(stream, count);
      },
      onStopRequest(request, status) {
        let protocol = "";
        let route = "";
        try {
          protocol = request.QueryInterface(Ci.nsIHttpChannel).protocolVersion;
        } catch (e) {}
        try {
          route = request.getRequestHeader("Alt-Used");
        } catch (e) {}
        resolve({ status, protocol, route });
      },
    });
  });
}

function altSvcEntries(h3Port) {
  return new Promise(resolve => {
    let dashboard = Cc["@mozilla.org/network/dashboard;1"].getService(
      Ci.nsIDashboard
    );
    dashboard.requestAltSvcCache(data => {
      resolve(
        data.entries.filter(e => e.alpn == "h3" && e.alternatePort == h3Port)
      );
    });
  });
}

async function h3MappingValidated(h3Port) {
  return (await altSvcEntries(h3Port)).some(e => e.validated);
}

// Resolves true once the mapping is validated, false if it isn't in time.
function waitForValidation(h3Port, timeoutMs) {
  return TestUtils.waitForCondition(
    () => h3MappingValidated(h3Port),
    "the Alt-Svc h3 mapping was validated",
    100,
    timeoutMs / 100
  ).then(
    () => true,
    () => false
  );
}

function setProxyHappyEyeballs(aEnabled) {
  Services.prefs.setBoolPref(
    "network.http.happy_eyeballs_proxy_enabled",
    aEnabled
  );
  Services.prefs.setBoolPref(
    "network.http.happy_eyeballs_tunnel_enabled",
    aEnabled
  );
}

async function checkAltSvcValidation(aProxyHappyEyeballs) {
  setProxyHappyEyeballs(aProxyHappyEyeballs);

  // A fresh origin and alternate per run: the mapping is keyed by port.
  let h2Port = await create_h3_fallback_origin();
  let h3Port = await create_h3_server();
  let h3Route = `${ORIGIN_HOST}:${h3Port}`;
  let uri = `https://${ORIGIN_HOST}:${h2Port}/http3-test`;

  let first = await requestOnce(uri, ":" + h3Port);
  info(`first: status=${first.status} protocol=${first.protocol}`);
  Assert.equal(first.status, Cr.NS_OK, "first request succeeds");
  Assert.equal(first.protocol, "h2", "first request is served over h2");

  let validated = await waitForValidation(h3Port, VALIDATION_TIMEOUT_MS);
  Assert.ok(validated, "the h3 alternate was validated through the proxy");

  let followUp = await requestOnce(uri, ":" + h3Port);
  info(`follow-up: protocol=${followUp.protocol} route=${followUp.route}`);
  Assert.equal(followUp.status, Cr.NS_OK, "follow-up request succeeds");
  Assert.equal(followUp.protocol, "h3", "follow-up is served over h3");
  Assert.equal(followUp.route, h3Route, "follow-up uses the alt-svc route");
}

// The origin advertises an h3 route that nothing listens on. The mapping must
// not be validated, and requests keep working over h2 without that route.
async function checkAltSvcValidationFailure(aProxyHappyEyeballs) {
  setProxyHappyEyeballs(aProxyHappyEyeballs);
  // Give up on the handshake sooner than the default 30 s.
  Services.prefs.setIntPref("network.http.http3.idle_timeout", 2);

  let deadServer = new HeadHTTP3Server();
  let deadPort = await deadServer.start(SERVER_PATH, CERT_DB_PATH);
  await deadServer.stop();

  let h2Port = await create_h3_fallback_origin();
  let uri = `https://${ORIGIN_HOST}:${h2Port}/http3-test`;

  let first = await requestOnce(uri, ":" + deadPort);
  info(`first: status=${first.status} protocol=${first.protocol}`);
  Assert.equal(first.status, Cr.NS_OK, "first request succeeds");
  Assert.equal(first.protocol, "h2", "first request is served over h2");

  let validated = await waitForValidation(deadPort, FAILURE_WAIT_MS);
  info(`entries: ${JSON.stringify(await altSvcEntries(deadPort))}`);
  Assert.ok(!validated, "an unreachable h3 alternate is not validated");

  let followUp = await requestOnce(uri, ":" + deadPort);
  info(`follow-up: protocol=${followUp.protocol} route=${followUp.route}`);
  Assert.equal(followUp.status, Cr.NS_OK, "follow-up request succeeds");
  Assert.equal(followUp.protocol, "h2", "follow-up stays on h2");
  Assert.equal(followUp.route, "", "follow-up does not use the alt-svc route");
  Services.prefs.clearUserPref("network.http.http3.idle_timeout");
}

add_task(async function test_alt_svc_validation_through_proxy_he() {
  await checkAltSvcValidation(true);
});

add_task(async function test_alt_svc_validation_through_proxy_no_he() {
  await checkAltSvcValidation(false);
});

add_task(async function test_alt_svc_validation_failure_through_proxy_he() {
  await checkAltSvcValidationFailure(true);
});

add_task(async function test_alt_svc_validation_failure_through_proxy_no_he() {
  await checkAltSvcValidationFailure(false);
});

// An origin behind an HTTP/2 proxy advertises an h3 alternate. The proxy can't
// carry the QUIC connection to it, so the mapping must not be created, and
// requests keep going over h2 without the alt-svc route.
async function checkAltSvcThroughHttp2Proxy(aProxyHappyEyeballs) {
  setProxyHappyEyeballs(aProxyHappyEyeballs);

  // Swap the MASQUE proxy for an HTTP/2 one for this case.
  pps.unregisterFilter(proxyFilter);
  let h2Proxy = new NodeHTTP2ProxyServer();
  await h2Proxy.start();
  try {
    let h2Port = await create_h3_fallback_origin();
    let h3Port = await create_h3_server();
    let uri = `https://${ORIGIN_HOST}:${h2Port}/http3-test`;

    let first = await requestOnce(uri, ":" + h3Port);
    info(`first: status=${first.status} protocol=${first.protocol}`);
    Assert.equal(first.status, Cr.NS_OK, "first request succeeds");
    Assert.equal(first.protocol, "h2", "first request is served over h2");

    let validated = await waitForValidation(h3Port, FAILURE_WAIT_MS);
    info(`entries: ${JSON.stringify(await altSvcEntries(h3Port))}`);
    Assert.ok(!validated, "the h3 alternate is not validated");
    Assert.equal(
      (await altSvcEntries(h3Port)).length,
      0,
      "no mapping is kept for an alternate behind an HTTP/2 proxy"
    );

    let followUp = await requestOnce(uri, ":" + h3Port);
    info(`follow-up: protocol=${followUp.protocol} route=${followUp.route}`);
    Assert.equal(followUp.status, Cr.NS_OK, "follow-up request succeeds");
    Assert.equal(followUp.protocol, "h2", "follow-up stays on h2");
    Assert.equal(followUp.route, "", "follow-up does not use the route");
  } finally {
    await h2Proxy.stop();
    pps.registerFilter(proxyFilter, 10);
  }
}

add_task(async function test_alt_svc_through_http2_proxy_he() {
  await checkAltSvcThroughHttp2Proxy(true);
});

add_task(async function test_alt_svc_through_http2_proxy_no_he() {
  await checkAltSvcThroughHttp2Proxy(false);
});
