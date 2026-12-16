/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* global add_setup, add_task, Assert, do_timeout, registerCleanupFunction */

const {
  Method,
  NetworkError,
  NetworkTimeoutError,
  OhttpConfig,
  Request,
  ViaductError,
  clearOhttpChannels,
  configureOhttpChannel,
  sendOhttpRequest,
} = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/uniffi-bindgen-gecko-js/components/generated/RustViaduct.sys.mjs"
);

// We can't test normal requests yet
// (https://bugzilla.mozilla.org/show_bug.cgi?id=2104509), but we can use
// `sendOhttpRequest` as a workaround.
//
// The gateway config is fetched over HTTPS before anything is sent to the
// relay, so this is essentially testing HTTPS requests to `gatewayHost`.
async function sendTestRequest(url) {
  configureOhttpChannel(
    "viaduct-necko-errors",
    new OhttpConfig({
      relayUrl: "https://relay.example.com/",
      gatewayHost: url,
    })
  );
  return sendOhttpRequest(
    new Request({
      method: Method.GET,
      url: "https://example.com/",
      headers: new Map(),
      body: null,
    }),
    "viaduct-necko-errors"
  );
}

function createServerSocket() {
  let server = Cc["@mozilla.org/network/server-socket;1"].createInstance(
    Ci.nsIServerSocket
  );
  server.init(-1, true, -1);
  return server;
}

add_setup(() => {
  registerCleanupFunction(() => clearOhttpChannels());
});

add_task(async function test_connection_refused_is_network_error() {
  // Bind a port and release it so that nothing is listening on it.
  let server = createServerSocket();
  let port = server.port;
  server.close();

  await Assert.rejects(
    sendTestRequest(`localhost:${port}`),
    e => e instanceof NetworkError && e instanceof ViaductError,
    "A refused connection is reported as NetworkError"
  );
});

add_task(async function test_connection_closed_is_network_error() {
  // Accept connections and close them without sending a response.
  let server = createServerSocket();
  server.asyncListen({
    onSocketAccepted(aServ, aTransport) {
      aTransport.close(Cr.NS_OK);
    },
    onStopListening() {},
  });

  try {
    await Assert.rejects(
      sendTestRequest(`localhost:${server.port}`),
      e => e instanceof NetworkError,
      "A connection closed by the server is reported as NetworkError"
    );
  } finally {
    server.close();
  }
});

add_task(async function test_unknown_host_is_network_error() {
  await Assert.rejects(
    sendTestRequest("does-not-exist.invalid"),
    e => e instanceof NetworkError,
    "An unresolvable host is reported as NetworkError"
  );
});

add_task(
  {
    // Skipped because we can't configure the timeout, so this takes about 10s
    // to finish.  Let's re-enable this once
    // https://bugzilla.mozilla.org/show_bug.cgi?id=2104509 is merged.  Then we
    // can test directly against the client and specify a short timeout.
    skip_if: () => true,
  },
  async function test_stalled_server_is_network_timeout_error() {
    // Accept connections but never respond, so the TLS handshake stalls until
    // the request times out.
    let server = createServerSocket();
    let connections = [];
    server.asyncListen({
      onSocketAccepted(aServ, aTransport) {
        connections.push(aTransport);
      },
      onStopListening() {},
    });

    // The gateway config fetch uses a 10s timeout.  Give up well after that so
    // that a request that never times out fails the test instead of hanging.
    let giveUp = new Promise((resolve, reject) =>
      do_timeout(20000, () => reject(new Error("Request never timed out")))
    );

    try {
      await Assert.rejects(
        Promise.race([sendTestRequest(`localhost:${server.port}`), giveUp]),
        e => e instanceof NetworkTimeoutError && e instanceof ViaductError,
        "A request that times out is reported as NetworkTimeoutError"
      );
    } finally {
      connections.forEach(c => c.close(Cr.NS_OK));
      server.close();
    }
  }
);

// TODO:
//
// It would be nice to also have an end-to-end test that verifies what Glean
// reports after various operations.  For example, does a request result in a
// `rust-component-errors` ping being sent or does it result in one of the
// `expected_failures` counters being incremented.  However, there's no way to
// test this directly because of the way that the Rust and Glean are wired
// together.
//
// https://bugzilla.mozilla.org/show_bug.cgi?id=2104509 should enable this.
