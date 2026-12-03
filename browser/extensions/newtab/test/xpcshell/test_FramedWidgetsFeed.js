/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  actionTypes: "resource://newtab/common/Actions.mjs",
  sinon: "resource://testing-common/Sinon.sys.mjs",
  FramedWidgetsFeed: "resource://newtab/lib/Widgets/FramedWidgetsFeed.sys.mjs",
  MerinoClient: "moz-src:///browser/components/urlbar/MerinoClient.sys.mjs",
  MerinoTestUtils: "resource://testing-common/MerinoTestUtils.sys.mjs",
});

MerinoTestUtils.init(this);

add_setup(async () => {
  do_get_profile();
  Services.fog.initializeFOG();
  await MerinoTestUtils.server.start();
});

const PROD_ENDPOINT =
  "https://merino.services.mozilla.com/api/v1/widgets/framed";
const STAGE_ENDPOINT =
  "https://merino.services.allizom.org/api/v1/widgets/framed";
const CROSSWORD_URL =
  "https://prod-games-particle.merino.prod.webservices.mozgcp.net/index.html";
const MANIFEST = {
  date_utc: "2026-11-03T17:44:42.528272Z",
  locale: "en-US",
  widgets: [
    { id: "crossword", enabled: true, url: CROSSWORD_URL, vendor: "particle" },
    {
      id: "notARegisteredWidget",
      enabled: true,
      url: CROSSWORD_URL,
      vendor: "mozilla",
    },
  ],
};
const FRAMES = { crossword: { url: CROSSWORD_URL } };

const ENABLED_PREFS = {
  "widgets.enabled": true,
  "widgets.crossword.enabled": true,
  "widgets.system.crossword.enabled": true,
  "widgets.framed.endpoint.prod": PROD_ENDPOINT,
  "widgets.framed.endpoint.stage": STAGE_ENDPOINT,
  "widgets.framed.environment": "prod",
  "widgets.framed.allowedHostSuffixes": ".mozgcp.net,.mozilla.com",
  "discoverystream.endpoints": "https://merino.services.mozilla.com/",
};

function stubMerino(sandbox, feed, result) {
  feed.merino = { fetchFramedWidgets: sandbox.stub().resolves(result) };
  return feed.merino.fetchFramedWidgets;
}

function makeFeed(
  sandbox,
  { prefs = ENABLED_PREFS, cache = {}, nightly = true } = {}
) {
  const proto = FramedWidgetsFeed.prototype;
  if (!proto.PersistentCache.isSinonProxy) {
    sandbox.stub(proto, "PersistentCache");
  }
  const set = sandbox.stub().resolves();
  proto.PersistentCache.returns({ get: async () => cache, set });
  const feed = new FramedWidgetsFeed();
  feed.store = {
    dispatch: sandbox.spy(),
    getState: () => ({ Prefs: { values: prefs } }),
  };
  feed.cacheSet = set;
  feed.isNightlyBuild = () => nightly;
  stubMerino(sandbox, feed, { data: MANIFEST, error: null });
  return feed;
}

function lastUpdate(feed) {
  return feed.store.dispatch
    .getCalls()
    .filter(c => c.args[0]?.type === actionTypes.FRAMED_WIDGETS_UPDATE)
    .at(-1)?.args[0].data;
}

add_task(async function test_fetch_caches_and_broadcasts() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox);

  await feed.onAction({ type: actionTypes.INIT });

  Assert.ok(
    feed.merino.fetchFramedWidgets.calledWithMatch({
      endpointUrl: PROD_ENDPOINT,
      locale: Services.locale.appLocaleAsBCP47,
      timeoutMs: 7000,
    }),
    "Fetches the prod endpoint for the app locale, with a 7-second timeout"
  );
  Assert.deepEqual(
    lastUpdate(feed),
    FRAMES,
    "Broadcasts the enabled entries of registered framed widgets"
  );
  Assert.equal(
    feed.cacheSet.firstCall.args[1].environment,
    "prod",
    "Caches the manifest with its environment"
  );
  sandbox.restore();
});

add_task(async function test_fresh_cache_skips_fetch() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    cache: {
      frames: {
        environment: "prod",
        manifest: MANIFEST,
        lastUpdated: Date.now(),
      },
    },
  });

  await feed.onAction({ type: actionTypes.INIT });

  Assert.ok(feed.merino.fetchFramedWidgets.notCalled, "Serves a fresh cache");
  Assert.deepEqual(lastUpdate(feed), FRAMES, "Broadcasts the cached manifest");
  sandbox.restore();
});

add_task(async function test_cache_expires_after_30_minutes() {
  const sandbox = sinon.createSandbox();
  const NOW = Date.UTC(2026, 10, 6, 12, 0, 0);
  sandbox.stub(FramedWidgetsFeed.prototype, "Date").returns({ now: () => NOW });
  const feed = makeFeed(sandbox);
  const MINUTE = 60 * 1000;

  Assert.ok(feed.isStale(undefined), "No timestamp is stale");
  Assert.ok(!feed.isStale(NOW), "A just-fetched manifest is fresh");
  Assert.ok(!feed.isStale(NOW - 29 * MINUTE), "Fresh before 30 minutes");
  Assert.ok(feed.isStale(NOW - 30 * MINUTE), "Stale after 30 minutes");
  Assert.ok(feed.isStale(NOW + MINUTE), "A future timestamp is stale");
  Assert.ok(feed.isStale(NOW - 2 * 60 * MINUTE), "Stale after two hours");

  sandbox.restore();
});

add_task(async function test_expired_cache_refetches() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    cache: {
      frames: {
        environment: "prod",
        manifest: { widgets: [] },
        lastUpdated: Date.now() - 31 * 60 * 1000,
      },
    },
  });

  await feed.onAction({ type: actionTypes.INIT });

  Assert.ok(
    feed.merino.fetchFramedWidgets.calledOnce,
    "Refetches a cache older than 30 minutes"
  );
  Assert.deepEqual(lastUpdate(feed), FRAMES, "Broadcasts the new manifest");
  sandbox.restore();
});

add_task(async function test_system_tick_skips_fresh_cache() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    cache: {
      frames: {
        environment: "prod",
        manifest: MANIFEST,
        lastUpdated: Date.now(),
      },
    },
  });

  await feed.onAction({ type: actionTypes.SYSTEM_TICK });

  Assert.ok(feed.merino.fetchFramedWidgets.notCalled, "Serves a fresh cache");
  Assert.deepEqual(lastUpdate(feed), FRAMES, "Broadcasts the cached manifest");
  sandbox.restore();
});

add_task(async function test_system_tick_retries_failed_fetch() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox);
  stubMerino(sandbox, feed, { data: null, error: "load_error" });

  await feed.onAction({ type: actionTypes.INIT });
  Assert.deepEqual(lastUpdate(feed), {}, "No frames after the failed fetch");

  stubMerino(sandbox, feed, { data: MANIFEST, error: null });
  await feed.onAction({ type: actionTypes.SYSTEM_TICK });

  Assert.ok(
    feed.merino.fetchFramedWidgets.calledOnce,
    "The next tick fetches again"
  );
  Assert.deepEqual(lastUpdate(feed), FRAMES, "Broadcasts the new manifest");
  sandbox.restore();
});

add_task(async function test_fetch_error_uses_stale_cache() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    cache: {
      frames: { environment: "prod", manifest: MANIFEST, lastUpdated: 1 },
    },
  });
  stubMerino(sandbox, feed, { data: null, error: "load_error" });

  await feed.onAction({ type: actionTypes.INIT });

  Assert.deepEqual(lastUpdate(feed), FRAMES, "Falls back to the stale cache");
  sandbox.restore();
});

add_task(async function test_no_manifest_broadcasts_empty() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox);
  stubMerino(sandbox, feed, { data: null, error: "load_error" });

  await feed.onAction({ type: actionTypes.INIT });

  Assert.deepEqual(lastUpdate(feed), {}, "No framed widget has a frame");
  sandbox.restore();
});

add_task(async function test_endpoint_must_be_allowlisted() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    prefs: {
      ...ENABLED_PREFS,
      "widgets.framed.endpoint.prod": "https://evil.example.com/frames",
    },
  });

  await feed.onAction({ type: actionTypes.INIT });

  Assert.ok(feed.merino.fetchFramedWidgets.notCalled, "Does not fetch");
  Assert.deepEqual(lastUpdate(feed), {}, "No framed widget has a frame");
  sandbox.restore();
});

add_task(async function test_unchanged_manifest_is_not_rebroadcast() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox);
  await feed.onAction({ type: actionTypes.INIT });
  const broadcasts = () =>
    feed.store.dispatch
      .getCalls()
      .filter(c => c.args[0]?.type === actionTypes.FRAMED_WIDGETS_UPDATE)
      .length;
  Assert.equal(broadcasts(), 1, "Broadcasts the first manifest");

  feed.update();
  Assert.equal(broadcasts(), 1, "Skips an identical rebroadcast");

  feed.manifest = { widgets: [] };
  feed.update();
  Assert.equal(broadcasts(), 2, "Broadcasts a changed manifest");
  sandbox.restore();
});

add_task(async function test_endpoint_follows_environment() {
  const sandbox = sinon.createSandbox();
  const prefs = { ...ENABLED_PREFS };
  const feed = makeFeed(sandbox, { prefs });
  Assert.equal(feed.getEndpoint(), PROD_ENDPOINT, "prod by default");

  prefs["widgets.framed.environment"] = "stage";
  Assert.equal(feed.getEndpoint(), STAGE_ENDPOINT, "stage when selected");

  prefs["widgets.framed.environment"] = "bogus";
  Assert.equal(feed.getEndpoint(), PROD_ENDPOINT, "prod for unknown values");
  sandbox.restore();
});

add_task(async function test_stage_outside_nightly_needs_allowlist() {
  const sandbox = sinon.createSandbox();
  const prefs = { ...ENABLED_PREFS, "widgets.framed.environment": "stage" };
  const feed = makeFeed(sandbox, { prefs, nightly: false });
  Assert.equal(feed.getEnvironment(), "prod", "Falls back to prod");
  Assert.equal(feed.getEndpoint(), PROD_ENDPOINT, "Fetches prod");

  prefs["discoverystream.endpoints"] += ",https://merino.services.allizom.org/";
  Assert.equal(feed.getEndpoint(), STAGE_ENDPOINT, "Stage once allowlisted");
  sandbox.restore();
});

add_task(async function test_nightly_stage_must_be_stage_merino() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    prefs: {
      ...ENABLED_PREFS,
      "widgets.framed.environment": "stage",
      "widgets.framed.endpoint.stage": "https://evil.example.com/framed",
    },
  });
  Assert.equal(feed.getEndpoint(), PROD_ENDPOINT, "Falls back to prod");
  sandbox.restore();
});

add_task(async function test_environment_change_refetches() {
  const sandbox = sinon.createSandbox();
  const prefs = { ...ENABLED_PREFS };
  const feed = makeFeed(sandbox, { prefs });
  await feed.onAction({ type: actionTypes.INIT });

  prefs["widgets.framed.environment"] = "stage";
  await feed.onAction({
    type: actionTypes.PREF_CHANGED,
    data: { name: "widgets.framed.environment", value: "stage" },
  });

  const { fetchFramedWidgets } = feed.merino;
  Assert.equal(fetchFramedWidgets.callCount, 2, "Fetches again");
  Assert.equal(
    fetchFramedWidgets.secondCall.args[0].endpointUrl,
    STAGE_ENDPOINT,
    "The second fetch is for the stage endpoint"
  );
  sandbox.restore();
});

add_task(async function test_ignores_cache_from_other_environment() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    cache: {
      frames: {
        environment: "stage",
        manifest: { widgets: [] },
        lastUpdated: Date.now(),
      },
    },
  });

  await feed.onAction({ type: actionTypes.INIT });

  Assert.ok(
    feed.merino.fetchFramedWidgets.calledOnce,
    "Fetches instead of serving the stage cache"
  );
  Assert.deepEqual(
    lastUpdate(feed),
    FRAMES,
    "Broadcasts the freshly fetched prod manifest"
  );
  sandbox.restore();
});

add_task(async function test_keeps_only_enabled_entries() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox);
  Assert.deepEqual(
    feed.normalize({
      widgets: [{ id: "crossword", enabled: true, url: CROSSWORD_URL }],
    }),
    FRAMES,
    "Keeps an enabled entry"
  );
  for (const enabled of [false, undefined, "true", 1]) {
    Assert.deepEqual(
      feed.normalize({
        widgets: [{ id: "crossword", enabled, url: CROSSWORD_URL }],
      }),
      {},
      `Drops enabled: ${JSON.stringify(enabled)}`
    );
  }
  sandbox.restore();
});

add_task(async function test_rejects_non_array_widgets() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox);
  Assert.deepEqual(
    feed.normalize({
      widgets: { crossword: { enabled: true, url: CROSSWORD_URL } },
    }),
    {},
    "Ignores the old keyed-object shape"
  );
  stubMerino(sandbox, feed, {
    data: { widgets: { crossword: { enabled: true, url: CROSSWORD_URL } } },
    error: null,
  });
  await feed.onAction({ type: actionTypes.INIT });
  Assert.ok(feed.cacheSet.notCalled, "Does not cache a malformed response");
  sandbox.restore();
});

add_task(async function test_drops_untrusted_urls() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox);
  for (const url of [
    "http://prod-games.example.mozgcp.net/index.html",
    "https://evil.example.com/index.html",
    "https://mozgcp.net.evil.example/index.html",
    "not a url",
  ]) {
    Assert.deepEqual(
      feed.normalize({ widgets: [{ id: "crossword", enabled: true, url }] }),
      {},
      `Drops ${url}`
    );
  }
  sandbox.restore();
});

add_task(async function test_skips_when_no_framed_widget_enabled() {
  const sandbox = sinon.createSandbox();
  const feed = makeFeed(sandbox, {
    prefs: { ...ENABLED_PREFS, "widgets.crossword.enabled": false },
  });

  await feed.onAction({ type: actionTypes.INIT });

  Assert.ok(feed.merino.fetchFramedWidgets.notCalled, "Does not fetch");
  Assert.ok(!lastUpdate(feed), "Does not broadcast");
  Assert.ok(!feed.loaded, "Stays unloaded");
  sandbox.restore();
});

add_task(async function test_merino_client_sends_source_and_locale() {
  await MerinoTestUtils.server.start();
  MerinoTestUtils.server.reset();

  const client = new FramedWidgetsFeed().MerinoClient("FRAMED_TEST");
  const { data, error } = await client.fetchFramedWidgets({
    source: "newtab",
    endpointUrl: MerinoTestUtils.server.url.toString(),
    locale: "fr",
  });

  Assert.equal(error, null, "No error on a successful fetch");
  Assert.ok(data, "The response body comes back as data");
  Assert.equal(MerinoTestUtils.server.requests.length, 1, "One request made");
  const [request] = MerinoTestUtils.server.requests;
  const params = new URLSearchParams(request.queryString);
  Assert.equal(params.get("source"), "newtab", "The source param is set");
  Assert.equal(params.get("locale"), "fr", "The locale param is set");
  Assert.equal(
    request.getHeader("Accept-Language"),
    "fr",
    "The Accept-Language header is sent"
  );
});

const LOCAL_ENDPOINTS = "http://localhost";

/**
 * @returns {object}
 *   The counts recorded for framed_widgets, as { category: n }.
 */
function getMerinoResults() {
  return getWidgetsMerinoResults(["framed_widgets"]).framed_widgets ?? {};
}

/**
 * Creates a feed that talks to the mock Merino server through a real client.
 *
 * @param {object} sandbox
 * @returns {FramedWidgetsFeed}
 */
function makeMerinoFeed(sandbox) {
  const feed = makeFeed(sandbox, {
    prefs: {
      ...ENABLED_PREFS,
      "widgets.framed.endpoint.prod": MerinoTestUtils.server.url.toString(),
      "discoverystream.endpoints": LOCAL_ENDPOINTS,
    },
  });
  feed.merino = null;
  return feed;
}

add_task(async function test_merino_result_framed_widgets() {
  const cases = [
    { response: { body: MANIFEST }, expected: "success" },
    { response: { body: { locale: "en-US" } }, expected: "no_suggestion" },
    { response: { body: MANIFEST, delay: 1000 }, expected: "timeout" },
  ];
  for (let { response, expected } of cases) {
    info(`Response ${JSON.stringify(response)}`);
    Services.fog.testResetFOG();
    MerinoTestUtils.server.reset();
    MerinoTestUtils.server.response = response;
    const sandbox = sinon.createSandbox();
    const feed = makeMerinoFeed(sandbox);
    if (expected === "timeout") {
      feed.merinoTimeoutMs = 200;
    }

    const entry = await feed.fetch();

    Assert.deepEqual(
      entry?.manifest ?? null,
      expected === "success" ? MANIFEST : null,
      "Got the manifest only on success"
    );
    Assert.deepEqual(
      getMerinoResults(),
      { [expected]: 1 },
      `Recorded framed_widgets ${expected}`
    );
    sandbox.restore();
  }
  MerinoTestUtils.server.reset();
});

// Before 164 MerinoClient takes no timeoutMs or onResult: on 162 the wrapper's
// own fetchFramedWidgets runs, and on 163 MerinoClient's runs but ignores both.
// Either way the feed still gets its manifest, without a timeout, and nothing
// is recorded.
add_task(async function test_merino_result_framed_before_164() {
  // The 163 stand-in calls today's method, which defaults to this pref's
  // timeout. 163 had none, so make it far longer than the response's delay.
  Services.prefs.setIntPref("browser.urlbar.merino.timeoutMs", 10000);
  const original = MerinoClient.prototype.fetchFramedWidgets;
  const standIns = {
    162: undefined,
    async 163({ source, endpointUrl, locale }) {
      const { data, error } = await original.call(this, {
        source,
        endpointUrl,
        locale,
      });
      return { data, error };
    },
  };
  for (let [version, method] of Object.entries(standIns)) {
    info(`Firefox ${version}`);
    Services.fog.testResetFOG();
    MerinoTestUtils.server.reset();
    MerinoTestUtils.server.response = { body: MANIFEST, delay: 400 };
    const sandbox = sinon.createSandbox();
    sandbox.stub(MerinoClient.prototype, "fetchFramedWidgets").value(method);
    const feed = makeMerinoFeed(sandbox);
    feed.merinoTimeoutMs = 200;

    const entry = await feed.fetch();

    Assert.deepEqual(
      entry?.manifest,
      MANIFEST,
      "The feed gets its manifest, without a timeout"
    );
    Assert.deepEqual(getMerinoResults(), {}, "Nothing is recorded");
    sandbox.restore();
  }
  MerinoTestUtils.server.reset();
  Services.prefs.clearUserPref("browser.urlbar.merino.timeoutMs");
});
