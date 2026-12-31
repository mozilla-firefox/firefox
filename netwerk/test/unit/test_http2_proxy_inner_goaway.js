/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* import-globals-from head_channels.js */

// We set up two HTTP/2 connections, tunneled through the same HTTP/2 outer
// connection. One of the inner connections is idle and gets closed by the
// server while the other connection is still active. This test ensures that
// only the idle connection gets closed, and that the other connection is
// unaffected.

const { NodeHTTP2ProxyServer, NodeHTTP2Server } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);
const { TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/TestUtils.sys.mjs"
);

let proxy;
let idleOrigin;
let busyOrigin;

add_setup(async function setup() {
  Services.prefs.setBoolPref("network.proxy.allow_hijacking_localhost", true);
  // Disable IPv6, because otherwise Happy Eyeballs may open more than one
  // session when the first attempt takes longer than expected.
  Services.prefs.setBoolPref("network.dns.disableIPv6", true);
  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref("network.proxy.allow_hijacking_localhost");
    Services.prefs.clearUserPref("network.dns.disableIPv6");
    await proxy?.stop();
    await idleOrigin?.stop();
    await busyOrigin?.stop();
  });

  let certdb = Cc["@mozilla.org/security/x509certdb;1"].getService(
    Ci.nsIX509CertDB
  );
  addCertFromFile(certdb, "http2-ca.pem", "CTu,u,u");
  addCertFromFile(certdb, "proxy-ca.pem", "CTu,u,u");

  idleOrigin = new NodeHTTP2Server();
  await idleOrigin.start();
  await idleOrigin.registerPathHandler("/idle", (_req, resp) => {
    resp.writeHead(200);
    resp.end("idle");
  });

  busyOrigin = new NodeHTTP2Server();
  await busyOrigin.start();
  await busyOrigin.registerPathHandler("/busy", (_req, resp) => {
    // Without a type, the first bytes would be held back for sniffing.
    resp.writeHead(200, { "Content-Type": "application/octet-stream" });
    resp.write("first,");
    global.finishResponse = () => resp.end("last");
  });
  await busyOrigin.registerPathHandler("/after", (_req, resp) => {
    resp.writeHead(200);
    resp.end("after");
  });

  proxy = new NodeHTTP2ProxyServer();
  await proxy.start();
  // Once global.held is set, the proxy keeps back what the idle origin sends
  // until that origin has closed, and then forwards it with a single write.
  await proxy.execute(`(() => {
    const net = require("net");
    const listeners = global.proxy.listeners("stream");
    global.proxy.removeAllListeners("stream");
    global.proxySessions = 0;
    global.held = null;
    global.heldRecords = 0;
    global.idleTunnelClosed = false;
    global.proxy.on("session", () => global.proxySessions++);
    global.proxy.on("stream", (stream, headers) => {
      if (headers[":authority"] !== "localhost:${idleOrigin.port()}") {
        for (const listener of listeners) {
          listener(stream, headers);
        }
        return;
      }
      const socket = net.connect(${idleOrigin.port()}, "127.0.0.1", () => {
        stream.respond({ ":status": 200 });
        stream.pipe(socket);
      });
      socket.on("data", data => {
        if (global.held) {
          global.held.push(data);
        } else {
          stream.write(data);
        }
      });
      socket.on("end", () => {
        if (global.held) {
          const data = Buffer.concat(global.held);
          // A TLS record is a 5-byte header (type, 2-byte version, 2-byte
          // length) followed by length bytes of payload.
          for (let i = 0; i < data.length; i += 5 + data.readUInt16BE(i + 3)) {
            global.heldRecords++;
          }
          stream.write(data);
        }
      });
      socket.on("error", () => {});
      stream.on("error", () => {});
      stream.on("close", () => {
        global.idleTunnelClosed = true;
        socket.destroy();
      });
    });
    return true;
  })()`);
});

function makeChan(uri) {
  let chan = NetUtil.newChannel({
    uri,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  chan.loadFlags = Ci.nsIChannel.LOAD_INITIAL_DOCUMENT_URI;
  return chan;
}

// `started` resolves when the first bytes of the body arrive (or the load
// ends), and `finished` with the final status and the body.
function load(uri) {
  let started = Promise.withResolvers();
  let finished = Promise.withResolvers();
  let body = "";
  makeChan(uri).asyncOpen({
    QueryInterface: ChromeUtils.generateQI([
      "nsIStreamListener",
      "nsIRequestObserver",
    ]),
    onStartRequest() {},
    onDataAvailable(_request, stream, _offset, count) {
      body += read_stream(stream, count);
      started.resolve();
    },
    onStopRequest(_request, status) {
      started.resolve();
      finished.resolve({ status, body });
    },
  });
  return { started: started.promise, finished: finished.promise };
}

async function assertLoads(uri, expected) {
  let { status, body } = await load(uri).finished;
  Assert.equal(status, Cr.NS_OK, `${uri} status 0x${status.toString(16)}`);
  Assert.equal(body, expected);
}

add_task(async function test_inner_goaway_keeps_other_tunnels() {
  await assertLoads(`${idleOrigin.origin()}/idle`, "idle");

  let busy = load(`${busyOrigin.origin()}/busy`);
  await busy.started;
  Assert.equal(
    await proxy.execute(`global.proxySessions`),
    1,
    "both tunnels share a proxy session"
  );

  await proxy.execute(`global.held = []; true`);
  // Sends a GOAWAY, followed by a TLS close_notify.
  await idleOrigin.execute(
    `global.sessions.forEach(session => session.close()); true`
  );
  await TestUtils.waitForCondition(
    () => proxy.execute(`global.idleTunnelClosed`),
    "waiting for Firefox to close the idle tunnel"
  );
  Assert.greater(
    await proxy.execute(`global.heldRecords`),
    1,
    "GOAWAY and close_notify were forwarded together"
  );

  await busyOrigin.execute(`global.finishResponse(); true`);
  let { status, body } = await busy.finished;
  Assert.equal(status, Cr.NS_OK, `busy status 0x${status.toString(16)}`);
  Assert.equal(body, "first,last", "the other response is complete");

  await assertLoads(`${busyOrigin.origin()}/after`, "after");
  Assert.equal(
    await proxy.execute(`global.proxySessions`),
    1,
    "the proxy session is still in use"
  );
});
