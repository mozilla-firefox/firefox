/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const { NodeWebSocketPlainServer, WebSocketConnection } =
  ChromeUtils.importESModule("resource://testing-common/NodeServer.sys.mjs");

async function startServerWithExtension(extension) {
  let wss = new NodeWebSocketPlainServer();
  await wss.start();
  registerCleanupFunction(async () => wss.stop());
  Assert.notEqual(wss.port(), null);
  await wss.registerMessageHandler((data, ws) => {
    ws.send(data);
  });
  await wss.execute(`
    global.webSocketServer.on("headers", headers => {
      headers.push("Sec-WebSocket-Extensions: ${extension}");
    });
  `);
  return wss;
}

add_task(async function test_client_max_window_bits_8_fails() {
  let wss = await startServerWithExtension(
    "permessage-deflate; client_max_window_bits=8"
  );

  let conn = new WebSocketConnection();
  let result = await Promise.race([
    conn.open(`ws://localhost:${wss.port()}`).then(() => "open"),
    conn.finished(),
  ]);
  Assert.notEqual(result, "open", "WebSocket must not open");
  Assert.equal(result.status, Cr.NS_ERROR_UNEXPECTED);
  await wss.stop();
});

add_task(async function test_client_max_window_bits_9_works() {
  let wss = await startServerWithExtension(
    "permessage-deflate; client_max_window_bits=9"
  );

  let conn = new WebSocketConnection();
  await conn.open(`ws://localhost:${wss.port()}`);
  conn.close();
  let { status } = await conn.finished();
  Assert.equal(status, Cr.NS_OK);
  await wss.stop();
});
