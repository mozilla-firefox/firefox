/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that compression dictionaries are only stored from connections whose
 * certificate chain ends in a built-in root (or from loopback hosts), unless
 * network.http.dictionaries.require_built_in_root is false.  The test CA used
 * by NodeHTTPSServer is never a built-in root.
 */

"use strict";

const { NodeHTTPSServer } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

let server;

add_setup(async function () {
  Services.prefs.setBoolPref("network.http.dictionaries.enable", true);
  Services.prefs.setCharPref("network.dns.localDomains", "foo.example.com");

  server = new NodeHTTPSServer();
  await server.start();

  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref("network.http.dictionaries.enable");
    Services.prefs.clearUserPref(
      "network.http.dictionaries.require_built_in_root"
    );
    Services.prefs.clearUserPref("network.dns.localDomains");
    await server.stop();
  });

  await server.registerPathHandler("/dict", function (request, response) {
    let name = request.url.split("?")[1];
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Use-As-Dictionary": `match="/res-${name}", id="${name}"`,
      "Cache-Control": "max-age=3600",
    });
    response.end("DICTIONARY_DATA_" + name, "binary");
  });

  for (let name of ["required", "loopback", "notrequired"]) {
    await server.registerPathHandler(
      `/res-${name}`,
      function (request, response) {
        response.writeHead(200, {
          "Content-Type": "text/plain",
          "Cache-Control": "no-store",
        });
        response.end(request.headers["available-dictionary"] || "none");
      }
    );
  }
});

function makeChan(url) {
  return NetUtil.newChannel({
    uri: url,
    loadUsingSystemPrincipal: true,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_DOCUMENT,
  }).QueryInterface(Ci.nsIHttpChannel);
}

function channelOpenPromise(chan) {
  return new Promise(resolve => {
    chan.asyncOpen(
      new ChannelListener(
        (req, buffer) => resolve([req, buffer]),
        null,
        CL_ALLOW_UNKNOWN_CL
      )
    );
  });
}

async function dictionaryOffered(host, name) {
  let origin = `https://${host}:${server.port()}`;
  await channelOpenPromise(makeChan(`${origin}/dict?${name}`));
  let [, available] = await channelOpenPromise(
    makeChan(`${origin}/res-${name}`)
  );
  return available != "none";
}

add_task(async function test_non_built_in_root_not_stored() {
  Services.prefs.clearUserPref(
    "network.http.dictionaries.require_built_in_root"
  );
  Assert.ok(
    !(await dictionaryOffered("foo.example.com", "required")),
    "Dictionary from a non-built-in root should not be stored"
  );
});

add_task(async function test_loopback_stored() {
  Services.prefs.clearUserPref(
    "network.http.dictionaries.require_built_in_root"
  );
  Assert.ok(
    await dictionaryOffered("localhost", "loopback"),
    "Dictionary from a loopback host should be stored"
  );
});

add_task(async function test_non_built_in_root_pref_off() {
  Services.prefs.setBoolPref(
    "network.http.dictionaries.require_built_in_root",
    false
  );
  Assert.ok(
    await dictionaryOffered("foo.example.com", "notrequired"),
    "Dictionary from a non-built-in root should be stored with the pref off"
  );
});
