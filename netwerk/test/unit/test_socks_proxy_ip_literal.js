/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

// Bug 2098853: with a manually configured SOCKS5 proxy and remote DNS, loads
// of a private IPv4 address were never sent to the proxy once Happy Eyeballs
// handled proxy connections, while loads of a hostname still were.
//
// The SOCKS server forwards every CONNECT to loopback, so a load of an address
// that isn't reachable directly only succeeds through the proxy. Both proxy DNS
// settings are covered: with local DNS, Firefox resolves the name itself and
// the proxy is given the address.

const { NodeHTTPServer, NodeSocks5ForwardServer } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

const override = Cc["@mozilla.org/network/native-dns-override;1"].getService(
  Ci.nsINativeDNSResolverOverride
);

const PATH = "/socks-ip-literal";
const BODY = "through the proxy";

let originServer = new NodeHTTPServer();
let socksServer = new NodeSocks5ForwardServer();

add_setup(async function setup() {
  do_get_profile();
  // Fail a direct connection to an unreachable address quickly.
  Services.prefs.setIntPref("network.http.connection-timeout", 5);

  await originServer.start();
  await socksServer.start();

  await originServer.execute(`global.BODY = ${JSON.stringify(BODY)}`);
  await originServer.registerPathHandler(PATH, (req, resp) => {
    resp.writeHead(200, {
      "Content-Type": "text/plain",
      "Content-Length": String(global.BODY.length),
    });
    resp.end(global.BODY);
  });

  // The reporter's settings: manual SOCKS v5 proxy, proxy DNS, no exceptions.
  Services.prefs.setIntPref("network.proxy.type", 1);
  Services.prefs.setCharPref("network.proxy.socks", "127.0.0.1");
  Services.prefs.setIntPref("network.proxy.socks_port", socksServer.port());
  Services.prefs.setIntPref("network.proxy.socks_version", 5);
  Services.prefs.setBoolPref("network.proxy.socks_remote_dns", true);
  Services.prefs.setCharPref("network.proxy.no_proxies_on", "");
  // Lets the loopback case go to the proxy too.
  Services.prefs.setBoolPref("network.proxy.allow_hijacking_localhost", true);
  Services.prefs.setBoolPref("network.http.happy_eyeballs_enabled", true);

  registerCleanupFunction(async () => {
    for (let pref of [
      "network.http.connection-timeout",
      "network.proxy.type",
      "network.proxy.socks",
      "network.proxy.socks_port",
      "network.proxy.socks_version",
      "network.proxy.socks_remote_dns",
      "network.proxy.no_proxies_on",
      "network.proxy.allow_hijacking_localhost",
      "network.http.happy_eyeballs_enabled",
      "network.http.happy_eyeballs_proxy_enabled",
    ]) {
      Services.prefs.clearUserPref(pref);
    }
    override.clearOverrides();
    await socksServer.stop();
    await originServer.stop();
  });
});

// Resolves with the status and body whether or not the load succeeds.
function fetch(host) {
  let chan = NetUtil.newChannel({
    uri: `http://${host}:${originServer.port()}${PATH}`,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadFlags =
    Ci.nsIRequest.LOAD_FRESH_CONNECTION |
    Ci.nsIChannel.LOAD_INITIAL_DOCUMENT_URI;
  return new Promise(resolve => {
    let buffer = "";
    chan.asyncOpen({
      QueryInterface: ChromeUtils.generateQI(["nsIStreamListener"]),
      onStartRequest() {},
      onDataAvailable(request, stream, offset, count) {
        buffer += NetUtil.readInputStreamToString(stream, count);
      },
      onStopRequest(request, status) {
        resolve({ status, buffer });
      },
    });
  });
}

async function checkThroughProxy(host) {
  let { status, buffer } = await fetch(host);
  info(`${host}: status ${status.toString(16)}`);
  Assert.equal(status, Cr.NS_OK, `${host}: load succeeded`);
  Assert.equal(buffer, BODY, `${host}: got the body through the proxy`);
}

// Hosts: a name, a private IPv4 address that isn't reachable directly, and
// loopback. With local DNS the name resolves to the private address.
const NAME = "origin.socks-ip.example";
const HOSTS = [NAME, "10.255.255.1", "127.0.0.1"];

async function checkAllThroughProxy(aHappyEyeballsProxy, aRemoteDns) {
  Services.prefs.setBoolPref(
    "network.http.happy_eyeballs_proxy_enabled",
    aHappyEyeballsProxy
  );
  Services.prefs.setBoolPref("network.proxy.socks_remote_dns", aRemoteDns);
  Services.dns.clearCache(true);
  for (let host of HOSTS) {
    await checkThroughProxy(host);
  }
}

add_setup(function setupLocalDns() {
  override.addIPOverride(NAME, "10.255.255.1");
});

add_task(async function test_happy_eyeballs_proxy_disabled() {
  await checkAllThroughProxy(false, true);
});

add_task(async function test_happy_eyeballs_proxy_enabled() {
  await checkAllThroughProxy(true, true);
});

add_task(async function test_happy_eyeballs_proxy_disabled_local_dns() {
  await checkAllThroughProxy(false, false);
});

add_task(async function test_happy_eyeballs_proxy_enabled_local_dns() {
  await checkAllThroughProxy(true, false);
});
