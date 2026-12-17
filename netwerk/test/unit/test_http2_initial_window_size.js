/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Checks the SETTINGS_INITIAL_WINDOW_SIZE value the server receives.

"use strict";

/* import-globals-from head_cache.js */
/* import-globals-from head_cookies.js */
/* import-globals-from head_channels.js */

const { NodeHTTP2Server } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

const INITIAL_WINDOW_PREF = "network.http.http2.push-allowance";

add_setup(async function () {
  let certdb = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  addCertFromFile(certdb, "http2-ca.pem", "CTu,u,u");
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(INITIAL_WINDOW_PREF);
  });
});

// Each call uses a new server, so the request opens a new HTTP/2 session
// that picks up the current prefs. Returns the setting the server received.
async function receivedInitialWindowSize() {
  let server = new NodeHTTP2Server();
  await server.start();
  try {
    await server.registerPathHandler("/", (req, res) => {
      let settings = req.stream.session.remoteSettings;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({ initialWindowSize: settings.initialWindowSize })
      );
    });

    let chan = NetUtil.newChannel({
      uri: `https://localhost:${server.port()}/`,
      loadUsingSystemPrincipal: true,
    }).QueryInterface(Ci.nsIHttpChannel);
    let { req, buffer } = await new Promise(resolve => {
      chan.asyncOpen(
        new ChannelListener(
          (request, data) => resolve({ req: request, buffer: data }),
          null,
          CL_ALLOW_UNKNOWN_CL
        )
      );
    });
    Assert.equal(req.status, Cr.NS_OK);
    Assert.equal(req.protocolVersion, "h2");
    return JSON.parse(buffer).initialWindowSize;
  } finally {
    await server.stop();
  }
}

// Some servers never start a response whose first write doesn't fit in the
// initial window (bug 2106319), so every platform advertises the 128KB default.
add_task(async function test_default() {
  Assert.equal(await receivedInitialWindowSize(), 128 * 1024);
});

add_task(async function test_sends_pref_value() {
  Services.prefs.setIntPref(INITIAL_WINDOW_PREF, 32768);
  Assert.equal(await receivedInitialWindowSize(), 32768);
});
