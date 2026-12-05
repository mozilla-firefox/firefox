/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

// Every chunked HTTP/1.x response is counted once in
// networking.http_chunked_line_endings, by whether it was sent through an HTTP
// proxy without CONNECT and whether any of its lines ended with a bare LF.

const { NodeHTTPServer, NodeHTTPProxyServer } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

const LABELS = [
  "direct_crlf",
  "direct_bare_lf",
  "proxied_crlf",
  "proxied_bare_lf",
];

function rawChunkedHandler(req, resp) {
  const url = new URL(req.url, "http://localhost");
  const body =
    url.searchParams.get("body") == "lf"
      ? "5\nhello\r\n0\r\n\r\n"
      : "5\r\nhello\r\n0\r\n\r\n";
  resp.socket.end(
    "HTTP/1.1 200 OK\r\n" +
      "Content-Type: text/plain\r\n" +
      "Transfer-Encoding: chunked\r\n" +
      "Connection: close\r\n" +
      "\r\n" +
      body
  );
}

// Relays the origin's response bytes unchanged instead of re-encoding them.
function installRawForwardingCode() {
  global.proxy.removeAllListeners("request");
  global.proxy.on("request", (req, res) => {
    const net = require("net");
    const url = new URL(req.url);
    const upstream = net.connect(url.port, "127.0.0.1", () => {
      upstream.write(
        `GET ${url.pathname}${url.search} HTTP/1.1\r\n` +
          `Host: ${url.host}\r\n` +
          "Connection: close\r\n" +
          "\r\n"
      );
    });
    upstream.on("data", data => res.socket.write(data));
    upstream.on("end", () => res.socket.end());
    upstream.on("error", () => res.socket.destroy());
  });
  return true;
}

let gLoadId = 0;

function load(uri) {
  let chan = NetUtil.newChannel({
    uri: `${uri}&id=${++gLoadId}`,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadFlags =
    Ci.nsIRequest.LOAD_FRESH_CONNECTION |
    Ci.nsIRequest.INHIBIT_CACHING |
    Ci.nsIRequest.LOAD_BYPASS_CACHE;
  return new Promise(resolve => {
    chan.asyncOpen({
      QueryInterface: ChromeUtils.generateQI([
        "nsIStreamListener",
        "nsIRequestObserver",
      ]),
      onStartRequest() {},
      onDataAvailable(request, stream, offset, count) {
        NetUtil.readInputStreamToString(stream, count);
      },
      onStopRequest(request, status) {
        resolve(status);
      },
    });
  });
}

function checkCounts(expected, what) {
  for (let label of LABELS) {
    Assert.equal(
      Glean.networking.httpChunkedLineEndings[label].testGetValue() ?? 0,
      expected[label] ?? 0,
      `${what}: ${label}`
    );
  }
}

let server;

add_setup(async function setup() {
  do_get_profile();
  Services.fog.initializeFOG();
  Services.prefs.setBoolPref("network.proxy.allow_hijacking_localhost", true);
  server = new NodeHTTPServer();
  await server.start();
  await server.registerPathHandler("/raw", rawChunkedHandler);
  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref("network.proxy.allow_hijacking_localhost");
    await server.stop();
  });
});

add_task(async function test_direct() {
  Services.fog.testResetFOG();
  Assert.equal(await load(`${server.origin()}/raw?body=crlf`), Cr.NS_OK);
  checkCounts({ direct_crlf: 1 }, "direct, CRLF");
  Assert.equal(await load(`${server.origin()}/raw?body=lf`), Cr.NS_OK);
  checkCounts({ direct_crlf: 1, direct_bare_lf: 1 }, "direct, bare LF");
});

add_task(async function test_proxied() {
  let proxy = new NodeHTTPProxyServer();
  await proxy.start();
  await proxy.execute(`(${installRawForwardingCode.toString()})()`);

  Services.fog.testResetFOG();
  Assert.equal(await load(`${server.origin()}/raw?body=crlf`), Cr.NS_OK);
  checkCounts({ proxied_crlf: 1 }, "proxied, CRLF");
  // Rejected by strict parsing, but still counted.
  Assert.equal(
    await load(`${server.origin()}/raw?body=lf`),
    Cr.NS_ERROR_UNEXPECTED
  );
  checkCounts({ proxied_crlf: 1, proxied_bare_lf: 1 }, "proxied, bare LF");

  await proxy.stop();
});
