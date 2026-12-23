/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

Services.scriptloader.loadSubScript("resource://test/head_cache.js", this);

const { NodeHTTPSServer } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

const BLOCK_SIZE = 128 * 1024;

let server;

async function load(path, flags = 0) {
  let chan = NetUtil.newChannel({
    uri: `${server.origin()}${path}`,
    loadUsingSystemPrincipal: true,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_DOCUMENT,
  });
  return new Promise(resolve => {
    chan.asyncOpen(
      new ChannelListener(
        (request, data) =>
          resolve({
            status: request.status,
            httpStatus: request.QueryInterface(Ci.nsIHttpChannel)
              .responseStatus,
            data,
          }),
        null,
        CL_ALLOW_UNKNOWN_CL | CL_IGNORE_DELAYS | CL_EXPECT_GZIP | flags
      )
    );
  });
}

// Serves /<name>-<blocks>: one zstd frame of <blocks> 128 KiB blocks of "x",
// whose window is as large as its content.
function windowHandler(request, response) {
  let [name, blocks] = request.url.slice(1).split("-");
  blocks = Number(blocks);
  let parts = [];
  if (name != "plain") {
    let hash = request.headers["available-dictionary"];
    if (!hash) {
      response.writeHead(404);
      response.end("");
      return;
    }
    parts.push(
      Buffer.from("5e2a4d1820000000", "hex"),
      Buffer.from(hash.slice(1, -1), "base64")
    );
  }
  response.writeHead(200, {
    "Content-Type": "text/html",
    "Content-Encoding": name == "plain" ? "zstd" : "dcz",
    "Cache-Control": "no-store",
  });
  // Magic number, single segment flag, and a 4 byte content size.
  let frame = Buffer.from("28b52ffda000000000", "hex");
  frame.writeUInt32LE(blocks << 17, 5);
  parts.push(frame);
  for (let i = 1; i <= blocks; i++) {
    // An RLE block: size << 3 | type << 1 | last, and the byte to repeat.
    let block = Buffer.from("00000078", "hex");
    block.writeUIntLE((1 << 20) | 2 | (i == blocks), 0, 3);
    parts.push(block);
  }
  response.end(Buffer.concat(parts));
}

add_setup(async function () {
  Services.prefs.setBoolPref("network.http.dictionaries.enable", true);
  server = new NodeHTTPSServer();
  await server.start();
  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref("network.http.dictionaries.enable");
    await server.stop();
  });
  let lci = Services.loadContextInfo.custom(false, {
    partitionKey: `(https,localhost)`,
  });
  evict_cache_entries("all", lci);

  await server.registerPathHandler("/dictionary/small", (request, response) => {
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Use-As-Dictionary": `match="/small-*", type=raw`,
      "Cache-Control": "max-age=3600",
    });
    response.end("dictionary");
  });
  await server.registerPathHandler("/dictionary/large", (request, response) => {
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Use-As-Dictionary": `match="/large-*", type=raw`,
      "Cache-Control": "max-age=3600",
    });
    response.end(Buffer.alloc(9 << 20, "dictionary"));
  });
});

async function checkWindowLimit(name, blocks) {
  let accepted = `/${name}-${blocks}`;
  let rejected = `/${name}-${blocks + 1}`;
  await server.registerPathHandler(accepted, windowHandler);
  await server.registerPathHandler(rejected, windowHandler);

  let result = await load(accepted);
  equal(result.httpStatus, 200);
  equal(result.status, Cr.NS_OK);
  equal(result.data.length, blocks * BLOCK_SIZE);
  ok(/^x*$/.test(result.data), "The content is right");

  result = await load(rejected, CL_EXPECT_LATE_FAILURE);
  equal(result.httpStatus, 200);
  equal(result.status, Cr.NS_ERROR_INVALID_CONTENT_ENCODING);
}

add_task(async function test_plain_window() {
  await checkWindowLimit("plain", 64);
});

add_task(async function test_small_dictionary_window() {
  equal((await load("/dictionary/small")).status, Cr.NS_OK);
  await checkWindowLimit("small", 64);
});

// RFC 9842 asks for windows of up to 1.25 times the dictionary.
add_task(async function test_large_window() {
  equal((await load("/dictionary/large")).status, Cr.NS_OK);
  // 1.25 * 9 MiB
  await checkWindowLimit("large", 90);
});
