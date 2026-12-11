/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Bug 2093779: a request denied by LNA while its connection resumes with
// HTTP/2 0-RTT must tear the connection down rather than leave it half set up,
// and a later allowed request must still succeed.

"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);
var { setTimeout } = ChromeUtils.importESModule(
  "resource://gre/modules/Timer.sys.mjs"
);
const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

const HOST = "0rtt-accept-h2.example.com";
const ALLOWED_ORIGIN = "https://public.example.com";
const DENIED_ORIGIN = "https://denied.example.com";

let callbackServer;
let gServerStarted = false;
let earlyCount = 0;
let stdCount = 0;

function callbackHandler(metadata) {
  if (metadata.path === "/callback/request/early") {
    earlyCount++;
  } else if (metadata.path === "/callback/request/std") {
    stdCount++;
  }
}

add_setup(
  {
    skip_if: () => AppConstants.MOZ_SYSTEM_NSS,
  },
  async () => {
    callbackServer = new HttpServer();
    callbackServer.registerPrefixHandler("/callback/", callbackHandler);
    callbackServer.start(-1);

    Services.env.set(
      "MOZ_ZERORTT_ACCEPT_CALLBACK_PORT",
      callbackServer.identity.primaryPort
    );
    Services.env.set("MOZ_TLS_SERVER_0RTT", "1");
    const started = await asyncStartTLSTestServer(
      "ZeroRttAcceptServer",
      "../../../security/manager/ssl/tests/unit/test_faulty_server"
    );
    if (!started) {
      return;
    }
    gServerStarted = true;

    Services.prefs.setIntPref("network.http.speculative-parallel-limit", 0);
    Services.prefs.setBoolPref("network.ssl_tokens_cache_enabled", true);
    Services.prefs.setBoolPref("network.http.http3.enable", false);
    // The test server listens on IPv4 only; an IPv6 attempt would use up the
    // single-use session ticket.
    Services.prefs.setBoolPref("network.dns.disableIPv6", true);
    Services.prefs.setCharPref("network.dns.localDomains", HOST);

    Services.prefs.setBoolPref("network.lna.blocking", true);
    Services.prefs.setBoolPref("network.lna.defer_https_check", true);
    Services.prefs.setBoolPref("network.localnetwork.prompt.testing", false);
    Services.prefs.setCharPref(
      "network.lna.address_space.private.override",
      `127.0.0.1:${gTLSServerPort}`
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

    registerCleanupFunction(async () => {
      Services.perms.removeAll();
      Services.prefs.clearUserPref("network.http.happy_eyeballs_enabled");
      Services.prefs.clearUserPref("network.http.speculative-parallel-limit");
      Services.prefs.clearUserPref("network.ssl_tokens_cache_enabled");
      Services.prefs.clearUserPref("network.http.http3.enable");
      Services.prefs.clearUserPref("network.dns.disableIPv6");
      Services.prefs.clearUserPref("network.dns.localDomains");
      Services.prefs.clearUserPref("network.lna.blocking");
      Services.prefs.clearUserPref("network.lna.defer_https_check");
      Services.prefs.clearUserPref("network.localnetwork.prompt.testing");
      Services.prefs.clearUserPref(
        "network.lna.address_space.private.override"
      );
      if (callbackServer) {
        await callbackServer.stop();
      }
    });
  }
);

function fetch(triggeringOrigin) {
  return new Promise(resolve => {
    let url = `https://${HOST}:${gTLSServerPort}/`;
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
      securityFlags:
        Ci.nsILoadInfo.SEC_REQUIRE_SAME_ORIGIN_INHERITS_SEC_CONTEXT,
      contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
    }).QueryInterface(Ci.nsIHttpChannel);
    chan.loadInfo.parentIpAddressSpace = Ci.nsILoadInfo.Public;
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
        try {
          protocol = request.QueryInterface(Ci.nsIHttpChannel).protocolVersion;
        } catch (e) {}
        resolve({ status, protocol });
      },
    });
  });
}

async function closeConnections() {
  Services.obs.notifyObservers(null, "net:cancel-all-connections");
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 200));
}

async function runTest(happyEyeballs) {
  Services.prefs.setBoolPref(
    "network.http.happy_eyeballs_enabled",
    happyEyeballs
  );
  let tokenCache = Cc["@mozilla.org/network/ssl-tokens-cache;1"].getService(
    Ci.nsISSLTokensCache
  );
  await tokenCache.asyncClearSSLExternalAndInternalSessionCache();
  await closeConnections();

  let first = await fetch(ALLOWED_ORIGIN);
  Assert.equal(first.status, Cr.NS_OK, "Allowed request succeeds");
  Assert.equal(first.protocol, "h2", "Allowed request uses HTTP/2");

  // Let the NewSessionTicket arrive and the anti-replay window pass.
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 1500));
  await closeConnections();
  earlyCount = 0;
  stdCount = 0;

  let denied = await fetch(DENIED_ORIGIN);
  Assert.equal(
    denied.status,
    Cr.NS_ERROR_LOCAL_NETWORK_ACCESS_DENIED,
    "Request denied while resuming with 0-RTT is blocked"
  );
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 500));
  Assert.equal(earlyCount, 0, "The denied request was not sent as early data");
  Assert.equal(stdCount, 0, "The denied request never reached the server");

  let after = await fetch(ALLOWED_ORIGIN);
  Assert.equal(after.status, Cr.NS_OK, "A later allowed request succeeds");
  Assert.equal(after.protocol, "h2", "A later allowed request uses HTTP/2");

  await closeConnections();
}

add_task(
  {
    skip_if: () => AppConstants.MOZ_SYSTEM_NSS || !gServerStarted,
  },
  async function test_lna_denied_h2_0rtt() {
    await runTest(false);
  }
);
