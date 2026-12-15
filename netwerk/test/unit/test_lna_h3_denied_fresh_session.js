/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Bug 2093779: a request denied by LNA once the handshake of a fresh HTTP/3
// session has completed fails on its own; the session is kept and reused by a
// later allowed request.

"use strict";

/* import-globals-from head_http3.js */

var { setTimeout } = ChromeUtils.importESModule(
  "resource://gre/modules/Timer.sys.mjs"
);

const HOST = "foo.example.com";
const ALLOWED_ORIGIN = "https://public.example.com";
const DENIED_ORIGIN = "https://denied.example.com";

function makeChannel(path, triggeringOrigin) {
  let url = `https://${HOST}${path}`;
  let chan = NetUtil.newChannel({
    uri: url,
    loadingPrincipal: Services.scriptSecurityManager.createContentPrincipal(
      NetUtil.newURI(url),
      {}
    ),
    triggeringPrincipal:
      Services.scriptSecurityManager.createContentPrincipalFromOrigin(
        triggeringOrigin
      ),
    securityFlags: Ci.nsILoadInfo.SEC_REQUIRE_SAME_ORIGIN_INHERITS_SEC_CONTEXT,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadInfo.parentIpAddressSpace = Ci.nsILoadInfo.Public;
  return chan;
}

function openChannel(chan) {
  return new Promise(resolve => {
    chan.asyncOpen({
      QueryInterface: ChromeUtils.generateQI(["nsIStreamListener"]),
      onStartRequest() {},
      onDataAvailable(req, stream, offset, count) {
        read_stream(stream, count);
      },
      onStopRequest(req, status) {
        let protocol = "";
        try {
          protocol = req.protocolVersion;
        } catch (e) {}
        resolve({ status, protocol });
      },
    });
  });
}

function http3ConnectionCount() {
  let dashboard = Cc["@mozilla.org/network/dashboard;1"].getService(
    Ci.nsIDashboard
  );
  return new Promise(resolve => {
    dashboard.requestHttpConnections(data => {
      let count = 0;
      for (let conn of data.connections) {
        if (conn.host == HOST && conn.httpVersion == "HTTP/3") {
          count += conn.active.length + conn.idle.length;
        }
      }
      resolve(count);
    });
  });
}

async function closeConnections() {
  Services.obs.notifyObservers(null, "net:cancel-all-connections");
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 1000));
}

add_setup(async () => {
  let h3Port = await http3_setup_tests("h3");

  // Each session must do a full handshake: a session resuming with 0-RTT
  // checks LNA before connecting and is torn down when denied.
  Services.prefs.setBoolPref("network.http.http3.enable_0rtt", false);
  Services.prefs.setBoolPref("network.lna.blocking", true);
  Services.prefs.setBoolPref("network.lna.defer_https_check", true);
  Services.prefs.setBoolPref("network.localnetwork.prompt.testing", false);
  Services.prefs.setCharPref(
    "network.lna.address_space.private.override",
    `127.0.0.1:${h3Port}`
  );

  for (let [origin, action] of [
    [ALLOWED_ORIGIN, Services.perms.ALLOW_ACTION],
    [DENIED_ORIGIN, Services.perms.DENY_ACTION],
  ]) {
    Services.perms.addFromPrincipal(
      Services.scriptSecurityManager.createContentPrincipalFromOrigin(origin),
      "local-network",
      action
    );
  }

  registerCleanupFunction(() => {
    Services.perms.removeAll();
    Services.prefs.clearUserPref("network.http.http3.enable_0rtt");
    Services.prefs.clearUserPref("network.http.happy_eyeballs_enabled");
    Services.prefs.clearUserPref("network.lna.blocking");
    Services.prefs.clearUserPref("network.lna.defer_https_check");
    Services.prefs.clearUserPref("network.localnetwork.prompt.testing");
    Services.prefs.clearUserPref("network.lna.address_space.private.override");
    http3_clear_prefs();
  });
});

async function runTest(happyEyeballs) {
  Services.prefs.setBoolPref(
    "network.http.happy_eyeballs_enabled",
    happyEyeballs
  );
  await closeConnections();
  Assert.equal(await http3ConnectionCount(), 0, "No HTTP/3 connection is left");

  let denied = await openChannel(makeChannel("/30", DENIED_ORIGIN));
  Assert.equal(
    denied.status,
    Cr.NS_ERROR_LOCAL_NETWORK_ACCESS_DENIED,
    "Denied request on a fresh HTTP/3 session is blocked"
  );
  Assert.equal(
    await http3ConnectionCount(),
    1,
    "The HTTP/3 session opened for the denied request is kept"
  );

  let allowed = await openChannel(makeChannel("/30", ALLOWED_ORIGIN));
  Assert.equal(allowed.status, Cr.NS_OK, "A later allowed request succeeds");
  Assert.equal(allowed.protocol, "h3", "A later allowed request uses HTTP/3");
  Assert.equal(
    await http3ConnectionCount(),
    1,
    "The allowed request reused the HTTP/3 session"
  );
}

add_task(async function lna_denied_on_fresh_h3_session() {
  await runTest(false);
});

add_task(async function lna_denied_on_fresh_h3_session_happy_eyeballs() {
  await runTest(true);
});
