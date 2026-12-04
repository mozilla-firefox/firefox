/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const ORIGIN = "ai://cookie-recipes";

function principalFor(spec, attrs = {}) {
  return Services.scriptSecurityManager.createContentPrincipal(
    Services.io.newURI(spec),
    attrs
  );
}

function newChannel(spec, loadingPrincipal) {
  if (!loadingPrincipal) {
    return NetUtil.newChannel({ uri: spec, loadUsingSystemPrincipal: true });
  }
  return NetUtil.newChannel({
    uri: spec,
    loadingPrincipal,
    securityFlags: Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
  });
}

function load(spec, loadingPrincipal) {
  const channel = newChannel(spec, loadingPrincipal);
  return new Promise(resolve => {
    try {
      NetUtil.asyncFetch(channel, (stream, status) => {
        resolve({
          status,
          text: Components.isSuccessCode(status)
            ? NetUtil.readInputStreamToString(stream, stream.available())
            : null,
          contentType: channel.contentType,
        });
      });
    } catch (e) {
      resolve({ status: e.result });
    }
  });
}

add_setup(async function () {
  do_get_profile();
  Cu.importGlobalProperties(["caches"]);
  Services.prefs.setBoolPref("network.ai-scheme.enabled", true);
  registerCleanupFunction(() =>
    Services.prefs.clearUserPref("network.ai-scheme.enabled")
  );

  const cache = await new CacheStorage("chrome", principalFor(ORIGIN)).open(
    "ai"
  );
  await cache.put(
    `${ORIGIN}/index.aitab`,
    new Response("aitab", {
      headers: { "Content-Type": "application/vnd.mozilla.aitab+json" },
    })
  );
  await cache.put(`${ORIGIN}/notes.txt`, new Response("notes"));
  await cache.put(`${ORIGIN}/binary`, new Response(new Uint8Array([65, 66])));
});

add_task(async function test_root_serves_aitab() {
  for (const spec of [
    `${ORIGIN}/`,
    `${ORIGIN}`,
    `${ORIGIN}/index.aitab`,
    `${ORIGIN}/?query=1#ref`,
  ]) {
    const { status, text, contentType } = await load(spec);
    Assert.equal(status, Cr.NS_OK, spec);
    Assert.equal(text, "aitab", spec);
    Assert.equal(contentType, "application/vnd.mozilla.aitab+json", spec);
  }
});

add_task(async function test_resources() {
  let result = await load(`${ORIGIN}/notes.txt`);
  Assert.equal(result.text, "notes");
  Assert.equal(result.contentType, "text/plain");

  result = await load(`${ORIGIN}/binary`);
  Assert.equal(result.text, "AB");
  Assert.equal(result.contentType, "application/octet-stream");

  result = await load(`${ORIGIN}/missing`);
  Assert.equal(result.status, Cr.NS_ERROR_FILE_NOT_FOUND);

  result = await load("ai://other-page/");
  Assert.equal(result.status, Cr.NS_ERROR_FILE_NOT_FOUND);
});

add_task(async function test_loadable_by_same_origin_only() {
  let result = await load(`${ORIGIN}/notes.txt`, principalFor(ORIGIN));
  Assert.equal(result.text, "notes");

  for (const origin of ["https://example.com", "ai://other-page"]) {
    result = await load(`${ORIGIN}/notes.txt`, principalFor(origin));
    Assert.equal(result.status, Cr.NS_ERROR_DOM_BAD_URI, origin);
  }
});

add_task(async function test_rejected_urls() {
  for (const spec of [
    "ai://cookie-recipes:8080/",
    "ai://user@cookie-recipes/",
    "ai://user:pass@cookie-recipes/",
  ]) {
    Assert.throws(() => newChannel(spec), /NS_ERROR_DOM_BAD_URI/, spec);
  }
});

add_task(async function test_origin_attributes() {
  const result = await load(
    `${ORIGIN}/notes.txt`,
    principalFor(ORIGIN, { userContextId: 1 })
  );
  Assert.equal(result.text, "notes", "Containers share the same content");

  Assert.throws(
    () =>
      newChannel(
        `${ORIGIN}/notes.txt`,
        principalFor(ORIGIN, { privateBrowsingId: 1 })
      ),
    /NS_ERROR_DOM_BAD_URI/,
    "Private browsing is refused"
  );
});

add_task(async function test_disabled() {
  Services.prefs.setBoolPref("network.ai-scheme.enabled", false);
  Assert.throws(() => newChannel(`${ORIGIN}/`), /NS_ERROR_DOM_BAD_URI/);
  Services.prefs.setBoolPref("network.ai-scheme.enabled", true);
});
