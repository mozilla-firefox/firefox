/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* import-globals-from http3_proxy_common.js */

var { setTimeout } = ChromeUtils.importESModule(
  "resource://gre/modules/Timer.sys.mjs"
);

// The inner connection races an HTTP/3 endpoint (CONNECT-UDP) against a TCP
// one through the same outer proxy connection. Here the proxy answers the
// CONNECT-UDP late, so the TCP endpoint wins and the HTTP/3 one is torn down
// while its CONNECT-UDP request is still outstanding. The response that then
// arrives must not reach the stream that was given up.
const SLOW_HOST = "alt2.example.com";

add_setup(async function () {
  Services.prefs.setBoolPref("network.http.happy_eyeballs_enabled", true);
  Services.prefs.setBoolPref("network.http.happy_eyeballs_proxy_enabled", true);
  Services.prefs.setBoolPref(
    "network.http.happy_eyeballs_tunnel_enabled",
    true
  );
  Services.prefs.setIntPref(
    "network.http.happy_eyeballs_inner_connection_attempt_delay",
    10
  );
  await setup_http3_proxy({ MOZ_HTTP3_PROXY_SLOW_CONNECT_UDP: SLOW_HOST });

  registerCleanupFunction(() => {
    Services.prefs.clearUserPref("network.http.happy_eyeballs_enabled");
    Services.prefs.clearUserPref("network.http.happy_eyeballs_proxy_enabled");
    Services.prefs.clearUserPref("network.http.happy_eyeballs_tunnel_enabled");
    Services.prefs.clearUserPref(
      "network.http.happy_eyeballs_inner_connection_attempt_delay"
    );
    Services.prefs.clearUserPref(
      "network.http.http3.alt-svc-mapping-for-testing"
    );
  });
});

add_task(async function test_connect_udp_response_after_tcp_wins() {
  let server = new NodeHTTP2Server();
  await server.startWithNoResponseUdpPort();
  registerCleanupFunction(() => server.stop());
  let port = server.port();
  await server.registerPathHandler("/ok", (req, resp) => {
    resp.writeHead(200);
    resp.end("ok");
  });

  Services.prefs.setCharPref(
    "network.http.http3.alt-svc-mapping-for-testing",
    `${SLOW_HOST};h3=:${port}`
  );

  let [req, buf] = await channelOpenPromise(
    makeChan(`https://${SLOW_HOST}:${port}/ok`),
    CL_IGNORE_CL | CL_ALLOW_UNKNOWN_CL
  );
  Assert.equal(req.status, Cr.NS_OK, "the TCP endpoint carried the request");
  Assert.equal(buf, "ok");

  // The proxy answers the HTTP/3 endpoint's CONNECT-UDP about 1.5s after it
  // got it, long after that endpoint lost.
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 3000));

  [req, buf] = await channelOpenPromise(
    makeChan(`https://${SLOW_HOST}:${port}/ok`),
    CL_IGNORE_CL | CL_ALLOW_UNKNOWN_CL
  );
  Assert.equal(req.status, Cr.NS_OK, "still usable after the late response");
  Assert.equal(buf, "ok");
});
