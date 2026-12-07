/**
 * Tests for Use-As-Dictionary match-dest handling (RFC 9842 2.1.2 and 2.2.2)
 * - match-dest=("") only matches requests with the empty destination
 * - Unrecognized match-dest values never match
 * - match-dest survives being reloaded from the cache metadata
 */

"use strict";

Services.scriptloader.loadSubScript("resource://test/head_cache.js", this);

const { NodeHTTPSServer } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

let server = null;

add_setup(async function () {
  Services.prefs.setBoolPref("network.http.dictionaries.enable", true);

  server = new NodeHTTPSServer();
  await server.start();

  evict_cache_entries("all");

  registerCleanupFunction(async () => {
    try {
      await server.stop();
    } catch (e) {
      // Ignore server stop errors during cleanup
    }
  });

  await server.registerPathHandler("/dict", function (request, response) {
    const url = new URL(request.url, "https://localhost");
    const dest = url.searchParams.get("dest");
    const match = url.searchParams.get("match");
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Use-As-Dictionary": `match="${match}", match-dest=${dest}`,
      "Cache-Control": "max-age=3600",
    });
    response.end(`DICTIONARY_FOR_${match}`, "binary");
  });

  for (let path of ["/empty/res", "/unknown/res", "/script/res"]) {
    await server.registerPathHandler(path, function (request, response) {
      global.availableDictionary =
        request.headers["available-dictionary"] || null;
      response.writeHead(200, {
        "Content-Type": "text/plain",
        "Cache-Control": "no-store",
      });
      response.end("RESOURCE", "binary");
    });
  }
});

function makeChan(url, contentPolicyType) {
  return NetUtil.newChannel({
    uri: url,
    loadUsingSystemPrincipal: true,
    contentPolicyType,
  }).QueryInterface(Ci.nsIHttpChannel);
}

function channelOpenPromise(chan) {
  return new Promise(resolve => {
    function finish(req, buffer) {
      resolve([req, buffer]);
    }
    chan.asyncOpen(new ChannelListener(finish, null, CL_ALLOW_UNKNOWN_CL));
  });
}

function syncCache() {
  return new Promise(resolve => {
    syncWithCacheIOThread(resolve, true);
  });
}

async function registerDictionary(dest, match) {
  let url =
    `https://localhost:${server.port()}/dict?` +
    `dest=${encodeURIComponent(dest)}&match=${encodeURIComponent(match)}`;
  let chan = makeChan(url, Ci.nsIContentPolicy.TYPE_FETCH);
  await channelOpenPromise(chan);
  let partitionKey = chan.loadInfo.cookieJarSettings.partitionKey;
  let lci = Services.loadContextInfo.custom(
    false,
    partitionKey ? { partitionKey } : {}
  );
  await new Promise(resolve => {
    asyncCheckCacheEntryPresence(url, "disk", true, lci, resolve);
  });
}

async function offersDictionary(path, contentPolicyType) {
  await server.execute("global.availableDictionary = null");
  let url = `https://localhost:${server.port()}${path}`;
  await channelOpenPromise(makeChan(url, contentPolicyType));
  return (await server.execute("global.availableDictionary")) !== null;
}

async function checkMatches() {
  Assert.ok(
    await offersDictionary("/empty/res", Ci.nsIContentPolicy.TYPE_FETCH),
    'match-dest=("") matches the "" destination'
  );
  Assert.ok(
    !(await offersDictionary("/empty/res", Ci.nsIContentPolicy.TYPE_SCRIPT)),
    'match-dest=("") does not match the "script" destination'
  );
  Assert.ok(
    !(await offersDictionary("/unknown/res", Ci.nsIContentPolicy.TYPE_FETCH)),
    'match-dest=("asdf") does not match the "" destination'
  );
  Assert.ok(
    !(await offersDictionary("/unknown/res", Ci.nsIContentPolicy.TYPE_SCRIPT)),
    'match-dest=("asdf") does not match the "script" destination'
  );
  Assert.ok(
    await offersDictionary("/script/res", Ci.nsIContentPolicy.TYPE_SCRIPT),
    'match-dest=("asdf" "script") matches the "script" destination'
  );
  Assert.ok(
    !(await offersDictionary("/script/res", Ci.nsIContentPolicy.TYPE_FETCH)),
    'match-dest=("asdf" "script") does not match the "" destination'
  );
}

add_task(async function test_match_dest() {
  await registerDictionary('("")', "/empty/res");
  await registerDictionary('("asdf")', "/unknown/res");
  await registerDictionary('("asdf" "script")', "/script/res");
  await checkMatches();
});

add_task(async function test_match_dest_after_reload_from_cache() {
  await syncCache();
  Services.cache2
    .QueryInterface(Ci.nsICacheTesting)
    .clearDictionaryCacheMemory();
  gc();
  await checkMatches();
});

add_task(async function cleanup() {
  evict_cache_entries("all");
});
