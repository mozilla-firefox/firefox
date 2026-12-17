/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Tests that the Alt-Used header an HTTP/1.1 channel reports, which
// test_altsvc.js reads, doesn't name an h2 alt-svc alternate that lost the
// Happy Eyeballs race to the origin. HTTP/1 still sends the header
// nsHttpTransaction::Init flattened, so the server can get the stale value.

"use strict";

const { NodeHTTPSServer } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

add_setup(async function () {
  let certdb = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  addCertFromFile(certdb, "http2-ca.pem", "CTu,u,u");
  // Off by default on Android outside Nightly.
  Services.prefs.setBoolPref("network.http.happy_eyeballs_enabled", true);
  Services.prefs.setCharPref("network.dns.localDomains", "foo.example.com");
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("network.http.happy_eyeballs_enabled");
    Services.prefs.clearUserPref("network.dns.localDomains");
  });
});

// A listener that accepts connections but never answers, so the alternate's
// TLS handshake stalls and the origin wins the race. Keeping it open also
// keeps a server of a test running in parallel from taking its port.
function getSilentPort() {
  let socket = Cc["@mozilla.org/network/server-socket;1"].createInstance(
    Ci.nsIServerSocket
  );
  socket.init(-1, true, -1);
  socket.asyncListen({ onSocketAccepted() {}, onStopListening() {} });
  registerCleanupFunction(() => socket.close());
  return socket.port;
}

async function fetchAltUsed(url) {
  let chan = NetUtil.newChannel({
    uri: url,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadFlags = Ci.nsIRequest.LOAD_BYPASS_CACHE;
  await new Promise(resolve => {
    chan.asyncOpen(new ChannelListener(resolve, null, CL_ALLOW_UNKNOWN_CL));
  });
  Assert.equal(chan.protocolVersion, "http/1.1");
  try {
    return chan.getRequestHeader("Alt-Used");
  } catch (e) {
    return "";
  }
}

let gServer;
let gUrl;

// Stores the alt-svc mapping. Happy Eyeballs already resets Alt-Used for the
// transaction of its own attempt.
add_task(async function setup_alt_svc_mapping() {
  gServer = new NodeHTTPSServer();
  await gServer.start();
  registerCleanupFunction(() => gServer.stop());
  await gServer.registerPathHandler("/altused", (req, resp) => {
    let altPort = new URL(req.url, "https://localhost").searchParams.get(
      "port"
    );
    resp.writeHead(200, {
      "Content-Type": "text/plain",
      "Cache-Control": "no-store",
      "Alt-Svc": `h2=":${altPort}"`,
    });
    resp.end("ok");
  });

  gUrl = `https://foo.example.com:${gServer.port()}/altused?port=${getSilentPort()}`;
  let altUsed = "";
  // The alt-svc mapping is stored asynchronously after the first response.
  for (let i = 0; i < 20 && !altUsed; i++) {
    Services.obs.notifyObservers(null, "net:cancel-all-connections");
    altUsed = await fetchAltUsed(gUrl);
  }
  Assert.equal(
    altUsed,
    "0",
    "the request didn't name the alternate it lost to"
  );
});

// With a single connection per server, the requests queued behind the first
// one are dispatched onto the origin connection its Happy Eyeballs attempt
// opened.
add_task(async function test_alt_used_reset_on_queued_requests() {
  Services.prefs.setIntPref(
    "network.http.max-persistent-connections-per-server",
    1
  );
  registerCleanupFunction(() =>
    Services.prefs.clearUserPref(
      "network.http.max-persistent-connections-per-server"
    )
  );
  Services.obs.notifyObservers(null, "net:cancel-all-connections");
  let results = await Promise.all(
    [1, 2, 3].map(i => fetchAltUsed(`${gUrl}&i=${i}`))
  );
  Assert.deepEqual(results, ["0", "0", "0"], "no request named the alternate");
});
