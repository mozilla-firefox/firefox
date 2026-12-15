/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Bug 2104185: the host resolves to a private IPv4 and a globally routable
// IPv6, as on a VPN without IPv6. A speculative Happy Eyeballs attempt refuses
// the IPv4 peer (Local Network Access) but actually attempts the IPv6 one.
// Once a real transaction has claimed the attempt, the refused IPv4 candidate
// must be reconsidered straight away, rather than the request waiting for the
// unreachable IPv6 destination to fail.
//
// The IPv6 candidate is mapped onto a server that accepts and then drops the
// connection, so it fails the way an unreachable peer eventually does, but
// only after the real request has had time to claim the attempt. The IPv4 one
// is mapped onto the real HTTP/2 server, so a reconsidered candidate connects.

"use strict";

var { setTimeout } = ChromeUtils.importESModule(
  "resource://gre/modules/Timer.sys.mjs"
);

const { NodeHTTP2Server } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

const override = Cc["@mozilla.org/network/native-dns-override;1"].getService(
  Ci.nsINativeDNSResolverOverride
);

const mockController = Cc[
  "@mozilla.org/network/mock-network-controller;1"
].getService(Ci.nsIMockNetworkLayerController);

// A host whose cert (http2-ca signed) is valid.
const HOST = "alt2.example.com";
const LOCAL_IP = "10.0.0.2";
const UNREACHABLE_IP = "2001:db8::1";

// How long the unreachable candidate is held open before it fails, and the
// budget the request has to complete without waiting for it.
const STALL_MS = 5000;
const MAX_ELAPSED_MS = 2000;

let server;
let serverPort;

// Accepts an IPv6 connection and closes it again after |delayMs| without ever
// completing the TLS handshake, so the attempt fails the way an unreachable
// peer does, but late enough for a real transaction to claim first.
function createStallingServer(delayMs) {
  let socket = Cc["@mozilla.org/network/server-socket;1"].createInstance(
    Ci.nsIServerSocket
  );
  socket.initIPv6(-1, true, -1);
  socket.asyncListen({
    onSocketAccepted(_server, transport) {
      // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
      setTimeout(() => transport.close(Cr.NS_ERROR_ABORT), delayMs);
    },
    onStopListening() {},
  });
  return socket;
}

add_setup(async function () {
  do_get_profile();

  let certdb = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  addCertFromFile(certdb, "http2-ca.pem", "CTu,u,u");

  Services.prefs.setBoolPref("network.http.http2.enabled", true);
  Services.prefs.setBoolPref("network.http.happy_eyeballs_enabled", true);
  Services.prefs.setBoolPref("network.dns.disableIPv6", false);
  // Allow a speculative connect, but only one: with several in flight a later
  // attempt, started after the claim already lifted the restriction, can serve
  // the request and hide the missing retry on the claimed one.
  Services.prefs.setIntPref("network.http.speculative-parallel-limit", 1);
  Services.prefs.setBoolPref("network.socket.attach_mock_network_layer", true);

  server = new NodeHTTP2Server();
  await server.start();
  await server.registerPathHandler("/local", (_req, resp) => {
    let body = "ok";
    resp.writeHead(200, {
      "Content-Type": "text/plain",
      "Content-Length": "" + body.length,
    });
    resp.end(body);
  });
  serverPort = server.port();

  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref("network.http.http2.enabled");
    Services.prefs.clearUserPref("network.http.happy_eyeballs_enabled");
    Services.prefs.clearUserPref("network.dns.disableIPv6");
    Services.prefs.clearUserPref("network.http.speculative-parallel-limit");
    Services.prefs.clearUserPref("network.socket.attach_mock_network_layer");
    override.clearOverrides();
    mockController.clearNetAddrOverrides();
    await server.stop();
  });
});

function openChan(path) {
  let chan = NetUtil.newChannel({
    uri: `https://${HOST}:${serverPort}${path}`,
    loadUsingSystemPrincipal: true,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_DOCUMENT,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadFlags = Ci.nsIChannel.LOAD_INITIAL_DOCUMENT_URI;

  return new Promise(resolve => {
    chan.asyncOpen({
      onStartRequest() {},
      onDataAvailable(req, stream, offset, count) {
        read_stream(stream, count);
      },
      onStopRequest(req) {
        let httpVersion = "";
        try {
          httpVersion = req.protocolVersion;
        } catch (e) {}
        resolve({ status: req.status, httpVersion });
      },
    });
  });
}

add_task(async function test_local_address_retry_after_claim_dual_stack() {
  Services.dns.clearCache(true);
  Services.obs.notifyObservers(null, "net:cancel-all-connections");

  let stallingServer = createStallingServer(STALL_MS);
  registerCleanupFunction(() => stallingServer.close());

  override.addIPOverride(HOST, LOCAL_IP);
  override.addIPOverride(HOST, UNREACHABLE_IP);
  // Both candidates are mapped to loopback, which also satisfies xpcshell's
  // non-local connection guard: ShouldBlockAddress resolves the override
  // before deciding. Redirecting within the same address family matters, as
  // connecting an AF_INET6 socket to an IPv4 address fails immediately.
  mockController.addNetAddrOverride(
    mockController.createScriptableNetAddr(LOCAL_IP, serverPort),
    mockController.createScriptableNetAddr("127.0.0.1", serverPort)
  );
  mockController.addNetAddrOverride(
    mockController.createScriptableNetAddr(UNREACHABLE_IP, serverPort),
    mockController.createScriptableNetAddr("::1", stallingServer.port)
  );

  Services.io.speculativeConnect(
    Services.io.newURI(`https://${HOST}:${serverPort}/`),
    Services.scriptSecurityManager.getSystemPrincipal(),
    null,
    false
  );

  // Let the speculative attempt refuse the IPv4 peer and start the IPv6 one
  // before the real request claims it.
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 500));

  let start = Date.now();
  let result = await Promise.race([
    openChan("/local"),
    new Promise(resolve =>
      // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
      setTimeout(() => resolve({ status: "TIMEOUT" }), 30000)
    ),
  ]);
  let elapsed = Date.now() - start;

  info(
    `status=${result.status} httpVersion=${result.httpVersion} elapsed=${elapsed}`
  );
  Assert.ok(
    Components.isSuccessCode(result.status),
    "request succeeds via the private IPv4 address"
  );
  Assert.equal(result.httpVersion, "h2", "connected over h2 to the local host");
  // The point of reconsidering the refused candidate is not having to wait for
  // the unreachable one, which this test holds open for STALL_MS.
  Assert.less(
    elapsed,
    MAX_ELAPSED_MS,
    "connects via the private IPv4 address without waiting for the " +
      "unreachable IPv6 one to fail"
  );
});
