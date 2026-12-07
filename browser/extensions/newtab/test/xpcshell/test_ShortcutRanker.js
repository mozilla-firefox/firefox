"use strict";

ChromeUtils.defineESModuleGetters(this, {
  PlacesTestUtils: "resource://testing-common/PlacesTestUtils.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  sinon: "resource://testing-common/Sinon.sys.mjs",
});

const PREF_SYSTEM_SHORTCUTS_PERSONALIZATION =
  "discoverystream.shortcuts.personalization.enabled";

function attachLocalWorker(provider, WorkerMod) {
  provider._rankShortcutsWorker = {
    async post(name, args) {
      const fn = WorkerMod[name];
      if (typeof fn === "function") {
        return Array.isArray(args) ? fn(...args) : fn(args);
      }
      throw new Error(`No worker function for ${name}`);
    },
  };
}

add_task(function test_shouldRerank_interval_boundaries() {
  const { shouldRerank } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const acceptedOrder = { guids: ["a", "b"], lastRerank: 1000 };
  for (const reason of ["SYSTEM_TICK", "SPONSORED_TILES_UPDATED"]) {
    for (const [now, expected] of [
      [1999, false],
      [2000, true],
      [2001, true],
    ]) {
      Assert.equal(
        shouldRerank({ acceptedOrder, reason, now, interval: 1000 }),
        expected,
        `${reason} at ${now} respects the interval boundary`
      );
    }
    Assert.ok(
      shouldRerank({ acceptedOrder, reason, now: 1000, interval: 0 }),
      `${reason} always reranks with a zero interval`
    );
  }
});

add_task(function test_shouldRerank_missing_state_and_clock_rollback() {
  const { shouldRerank } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  for (const reason of ["SYSTEM_TICK", "SPONSORED_TILES_UPDATED"]) {
    for (const [acceptedOrder, description] of [
      [undefined, "no accepted state"],
      [{ lastRerank: 1000 }, "missing GUID order"],
      [{ guids: "a", lastRerank: 1000 }, "invalid GUID order"],
      [{ guids: ["a"] }, "missing timestamp"],
      [{ guids: ["a"], lastRerank: 0 }, "zero timestamp"],
      [{ guids: ["a"], lastRerank: 2001 }, "clock rollback"],
    ]) {
      Assert.ok(
        shouldRerank({ acceptedOrder, reason, now: 2000, interval: 10000 }),
        `${reason} reranks with ${description}`
      );
    }
  }
});

add_task(function test_shouldRerank_other_reasons_bypass_interval() {
  const { shouldRerank } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  for (const reason of [
    undefined,
    "DISCOVERY_STREAM_DEV_SYSTEM_TICK",
    "DISCOVERY_STREAM_DEV_EXPIRE_CACHE",
    "PREF_CHANGED",
    "PLACES_LINKS_CHANGED",
    "PIN",
    "UNPIN",
    "BLOCK_URL",
  ]) {
    Assert.ok(
      shouldRerank({
        acceptedOrder: { guids: ["a"], lastRerank: 1000 },
        reason,
        now: 1001,
        interval: 10000,
      }),
      `${reason} bypasses the interval`
    );
  }
});

add_task(async function test_rankTopSites_reuses_order_without_scoring() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  await NewTabUtils.init();
  const sandbox = sinon.createSandbox();
  try {
    const provider = new Ranker.RankShortcutsProvider();
    const acceptedCache = {
      ranked_state: { guids: ["b", "a"], lastRerank: Date.now() },
      score_map: {
        a: { training: 0.111111, ranking: 0.123456, frec: 0.345678 },
        b: { training: 0.999999, ranking: 0.987654, frec: 0.765432 },
      },
      weights: { frec: 0.876543, hour: 0.5 },
      norms: { frec: 42 },
      time_last_update: 123,
      hourly_seasonality: { pvec: [1], timestamp: 456 },
      daily_seasonality: { pvec: [1], timestamp: 789 },
    };
    provider._acceptedCache = acceptedCache;
    const originalCache = structuredClone(acceptedCache);
    const persistedCache = { snapshot: structuredClone(acceptedCache) };
    const originalPersistedCache = structuredClone(persistedCache);
    sandbox.stub(provider.sc_obj, "get").resolves(persistedCache);
    const setStub = sandbox.stub(provider.sc_obj, "set").resolves();
    const queryStub = sandbox.stub(
      NewTabUtils.activityStreamProvider,
      "executePlacesQuery"
    );
    const interactionsStub = sandbox.stub(provider, "getLatestInteractions");
    const hourlyStub = sandbox.stub(provider, "getHourlySeasonalityData");
    const dailyStub = sandbox.stub(provider, "getDailySeasonalityData");
    const refreStub = sandbox.stub(provider, "fetchRefreFeatures");
    const workerPost = sandbox.stub().throws("Unexpected scoring work");
    provider._rankShortcutsWorker = { post: workerPost };
    const onRankedSnapshot = sandbox.spy();
    const prefValues = {
      trainhopConfig: {
        smartShortcuts: {
          enabled: true,
          telem: true,
          features: ["frec", "hour", "daily", "bmark", "open"],
          rerank_interval_ms: 1800000,
        },
      },
    };
    for (const reason of ["SYSTEM_TICK", "SPONSORED_TILES_UPDATED"]) {
      const input = [
        { guid: "a", title: "fresh a", frecency: 100 },
        { guid: "b", title: "fresh b", frecency: 50 },
        { guid: "new", title: "new site", frecency: 25 },
        { url: "https://without-guid.example" },
      ];
      const result = await provider.rankTopSites(input, prefValues, {
        reason,
        numItems: 2,
        onRankedSnapshot,
      });
      Assert.deepEqual(
        result.map(site => site.guid),
        ["b", "a", "new", undefined],
        `${reason} reuses the accepted order and keeps sites without GUIDs last`
      );
      Assert.strictEqual(result[0], input[1], "uses current site objects");
      Assert.deepEqual(
        result[0].scores,
        {
          training: Ranker.roundNum(acceptedCache.score_map.b.training),
          ranking: Ranker.roundNum(acceptedCache.score_map.b.ranking),
          frec: Ranker.roundNum(acceptedCache.score_map.b.frec),
        },
        "telemetry uses scores from the accepted ranking"
      );
      Assert.deepEqual(
        result[0].weights,
        {
          frec: Ranker.roundNum(acceptedCache.weights.frec),
          hour: Ranker.roundNum(acceptedCache.weights.hour),
        },
        "telemetry uses the learned weights of reporting features"
      );
      Assert.equal(result[2].scores, null, "new sites have no cached scores");
      Assert.equal(
        result[3].scores,
        null,
        "sites without GUIDs have no scores"
      );
    }
    for (const [stub, description] of [
      [queryStub, "Places queries"],
      [interactionsStub, "interaction consumption"],
      [hourlyStub, "hourly seasonality"],
      [dailyStub, "daily seasonality"],
      [refreStub, "frecency features"],
      [workerPost, "worker scoring"],
      [onRankedSnapshot, "snapshot proposals"],
      [setStub, "persistent cache writes"],
    ]) {
      Assert.ok(stub.notCalled, `reused rankings skip ${description}`);
    }
    Assert.deepEqual(
      acceptedCache,
      originalCache,
      "accepted scores, weights, priors and interaction timestamp remain unchanged"
    );
    Assert.deepEqual(
      persistedCache,
      originalPersistedCache,
      "the persisted snapshot remains unchanged"
    );
  } finally {
    sandbox.restore();
  }
});

add_task(async function test_weightedSampleTopSites_no_guid_last() {
  // Ranker are utilities we are testing
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const provider = new Ranker.RankShortcutsProvider();

  attachLocalWorker(provider, Worker);
  // We are going to stub a database call
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );

  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();

  // Stub DB call
  sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .resolves([
      ["a", 5, 10],
      ["b", 2, 10],
    ]);
  sandbox.stub(provider.sc_obj, "get").resolves({});
  sandbox.stub(provider.sc_obj, "set").resolves();

  // First item here intentially has no guid
  const input = [
    { url: "no-guid.com" },
    { guid: "a", url: "a.com", frecency: 10 },
    { guid: "b", url: "b.com", frecency: 5 },
  ];

  const prefValues = {
    trainhopConfig: {
      smartShortcuts: {
        enabled: true,
        features: ["frec"],
        frec_weight: 100,
        eta: 0,
        click_bonus: 10,
        positive_prior: 1,
        negative_prior: 1,
      },
    },
  };

  const result = await provider.rankTopSites(input, prefValues, {
    isStartup: false,
  });

  Assert.ok(Array.isArray(result), "returns an array");
  Assert.equal(
    result[result.length - 1].url,
    "no-guid.com",
    "top-site without GUID is last"
  );

  provider._rankShortcutsWorker?.terminate?.();
  sandbox.restore();
});

add_task(
  async function test_rankTopSites_uses_local_defaults_without_trainhop() {
    const Ranker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
    );
    const provider = new Ranker.RankShortcutsProvider();
    const { NewTabUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/NewTabUtils.sys.mjs"
    );

    await NewTabUtils.init();

    const sandbox = sinon.createSandbox();
    let weightedInput;

    sandbox
      .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
      .resolves([
        ["a", 0, 0],
        ["b", 0, 0],
      ]);
    sandbox.stub(provider, "getLatestInteractions").resolves({});
    sandbox.stub(provider, "fetchRefreFeatures").resolves({
      rece: { a: 10, b: 1 },
      freq: null,
      refre: null,
      unid: null,
    });
    sandbox.stub(provider.sc_obj, "get").resolves({});
    sandbox.stub(provider.sc_obj, "set").resolves();
    provider._rankShortcutsWorker = {
      post(method, args) {
        const [input] = args;
        if (method === "updateWeights") {
          return input.weights;
        }
        if (method === "weightedSampleTopSites") {
          weightedInput = input;
          return {
            norms: {},
            score_map: {
              a: { training: 2, ranking: 2, frec: 1, rece: 1, bias: 1 },
              b: { training: 1, ranking: 1, frec: 0, rece: 0, bias: 1 },
            },
          };
        }
        throw new Error(`unexpected worker method: ${method}`);
      },
    };

    const out = await provider.rankTopSites(
      [
        { url: "https://no-guid.com" },
        { guid: "a", url: "https://a.com", frecency: 10 },
        { guid: "b", url: "https://b.com", frecency: 1 },
      ],
      {
        [PREF_SYSTEM_SHORTCUTS_PERSONALIZATION]: true,
      },
      { isStartup: true }
    );

    Assert.deepEqual(
      weightedInput.features,
      ["thom", "rece", "freq", "bmark", "ctr"],
      "built-in feature defaults are used without trainhop config"
    );
    Assert.equal(
      weightedInput.weights.thom,
      0,
      "thom is gated without enough engagement"
    );
    Assert.equal(
      weightedInput.weights.rece,
      4.66,
      "rece uses the built-in default"
    );
    Assert.equal(
      weightedInput.weights.freq,
      2,
      "freq uses the built-in default"
    );
    Assert.equal(
      weightedInput.weights.ctr,
      9.54,
      "ctr uses the built-in default"
    );
    Assert.equal(
      out[0].guid,
      "a",
      "ranking still runs without trainhop config"
    );
    Assert.equal(
      out[out.length - 1].url,
      "https://no-guid.com",
      "no-guid item stays last"
    );

    sandbox.restore();
  }
);

add_task(
  async function test_rankTopSites_preserves_weights_after_rollout_removal() {
    // Tests a user's learned weights are preserved after rollout ends and
    // and prefs come from local files instead.
    const { RankShortcutsProvider } = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
    );
    const { updateWeights } = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );
    const { NewTabUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/NewTabUtils.sys.mjs"
    );
    await NewTabUtils.init();

    const sandbox = sinon.createSandbox();
    try {
      const provider = new RankShortcutsProvider();
      const rollout = {
        type: "smartShortcuts",
        payload: {
          enabled: true,
          telem: false,
          force_log: true,
          eta: 10,
          click_bonus: 20,
          positive_prior: 1,
          negative_prior: 1000,
          sticky_numimps: 0,
          min_exp_clicks: 10,
          min_exp_impressions: 1000,
          features: ["thom", "rece", "freq", "bmark", "ctr"],
          frec_weight: 0,
          thom_weight: 181,
          hour_weight: 0,
          daily_weight: 0,
          bmark_weight: 0,
          rece_weight: 466,
          freq_weight: 200,
          refre_weight: 0,
          open_weight: 0,
          unid_weight: 0,
          ctr_weight: 954,
          bias_weight: 0,
        },
      };
      const prefs = {
        [PREF_SYSTEM_SHORTCUTS_PERSONALIZATION]: true,
        trainhopConfig: { [rollout.type]: rollout.payload },
      };
      const sites = [{ guid: "a", url: "https://a.com", frecency: 10 }];
      const scoreMap = {
        a: {
          training: 0,
          ranking: 0,
          thom: 0.5,
          rece: 0.5,
          freq: 0.5,
          bmark: 1,
          ctr: 0.5,
        },
      };
      const cache = { score_map: scoreMap };
      let learningInput;
      let rankingInput;

      sandbox
        .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
        .callsFake(async sql =>
          sql.includes("FROM moz_bookmarks") ? [["a", 1]] : [["a", 10, 1000]]
        );
      const interactions = sandbox
        .stub(provider, "getLatestInteractions")
        .resolves({ a: { clicks: 1, impressions: 0 } });
      sandbox.stub(provider, "fetchRefreFeatures").resolves({
        rece: { a: 1 },
        freq: { a: 1 },
      });
      sandbox
        .stub(provider.sc_obj, "get")
        .callsFake(async () => structuredClone(cache));
      sandbox.stub(provider.sc_obj, "set").callsFake(async (key, value) => {
        cache[key] = structuredClone(value);
      });
      provider._rankShortcutsWorker = {
        post(method, [input]) {
          if (method === "updateWeights") {
            learningInput = structuredClone(input);
            return updateWeights(structuredClone(input));
          }
          if (method === "weightedSampleTopSites") {
            rankingInput = structuredClone(input);
            return { norms: {}, score_map: scoreMap };
          }
          throw new Error(`unexpected worker method: ${method}`);
        },
      };

      // Rankings only propose a snapshot; commit each one as TopSitesFeed does
      // for an accepted refresh, so the next ranking starts from it.
      const rankAndCommit = async () => {
        let snapshot;
        await provider.rankTopSites(sites, prefs, {
          isStartup: false,
          onRankedSnapshot: proposed => {
            snapshot = proposed;
          },
        });
        await provider.commitSnapshot(snapshot);
      };

      await rankAndCommit();
      const learnedWeights = structuredClone(cache.snapshot.weights);
      const initialWeights = structuredClone(cache.snapshot.init_weights);
      for (const feature of rollout.payload.features) {
        Assert.notEqual(
          learnedWeights[feature],
          initialWeights[feature],
          `${feature} learns from the click during the rollout`
        );
      }

      delete prefs.trainhopConfig;
      interactions.resolves({});
      await rankAndCommit();

      Assert.deepEqual(
        learningInput.weights,
        learnedWeights,
        "removing the rollout passes learned weights into learning without a reset"
      );
      Assert.deepEqual(
        rankingInput.weights,
        learnedWeights,
        "local defaults rank with the learned weights"
      );
      Assert.deepEqual(
        cache.snapshot.weights,
        learnedWeights,
        "learned weights remain cached"
      );
      Assert.deepEqual(
        cache.snapshot.init_weights,
        initialWeights,
        "local initial weights match the rollout's initial weights"
      );
      Assert.deepEqual(rankingInput.features, rollout.payload.features);
      Assert.equal(learningInput.eta, rollout.payload.eta / 10000);
      Assert.equal(learningInput.click_bonus, rollout.payload.click_bonus / 10);

      interactions.resolves({ a: { clicks: 1, impressions: 0 } });
      await rankAndCommit();
      Assert.deepEqual(
        learningInput.weights,
        learnedWeights,
        "local learning continues from the previously learned weights"
      );
      for (const feature of rollout.payload.features) {
        Assert.greater(
          cache.snapshot.weights[feature],
          learnedWeights[feature],
          `${feature} continues learning after rollout removal`
        );
      }
    } finally {
      sandbox.restore();
    }
  }
);

add_task(async function test_rankTopSites_remote_false_overrides_local_pref() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const provider = new Ranker.RankShortcutsProvider();
  const input = [{ guid: "a", url: "https://a.com", frecency: 10 }];

  const out = await provider.rankTopSites(
    input,
    {
      [PREF_SYSTEM_SHORTCUTS_PERSONALIZATION]: true,
      trainhopConfig: { smartShortcuts: { enabled: false } },
    },
    { isStartup: true }
  );

  Assert.equal(out, input, "explicit remote false skips ranking");
});

add_task(
  async function test_rankTopSites_partial_trainhop_falls_back_to_local_pref() {
    const Ranker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
    );
    const provider = new Ranker.RankShortcutsProvider();
    const sandbox = sinon.createSandbox();

    sandbox.stub(provider, "getLatestInteractions").resolves({});
    sandbox.stub(provider, "fetchRefreFeatures").resolves({
      rece: { a: 10, b: 1 },
      freq: null,
      refre: null,
      unid: null,
    });
    sandbox.stub(provider.sc_obj, "get").resolves({});
    sandbox.stub(provider.sc_obj, "set").resolves();
    provider._rankShortcutsWorker = {
      post(method, args) {
        const [input] = args;
        if (method === "updateWeights") {
          return input.weights;
        }
        if (method === "weightedSampleTopSites") {
          return {
            norms: {},
            score_map: {
              a: { training: 2, ranking: 2, frec: 1, rece: 1, bias: 1 },
              b: { training: 1, ranking: 1, frec: 0, rece: 0, bias: 1 },
            },
          };
        }
        throw new Error(`unexpected worker method: ${method}`);
      },
    };

    const { NewTabUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/NewTabUtils.sys.mjs"
    );
    await NewTabUtils.init();
    sandbox
      .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
      .resolves([
        ["a", 0, 0],
        ["b", 0, 0],
      ]);

    const out = await provider.rankTopSites(
      [
        { guid: "a", url: "https://a.com", frecency: 10 },
        { guid: "b", url: "https://b.com", frecency: 1 },
      ],
      {
        [PREF_SYSTEM_SHORTCUTS_PERSONALIZATION]: true,
        trainhopConfig: { smartShortcuts: {} },
      },
      { isStartup: true }
    );

    Assert.equal(
      out[0].guid,
      "a",
      "partial trainhop config falls back to local defaults"
    );

    sandbox.restore();
  }
);

add_task(async function test_rankTopSites_uses_trainhop_tau() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const provider = new Ranker.RankShortcutsProvider();
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );

  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  let weightedInput;

  sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .resolves([
      ["a", 0, 0],
      ["b", 0, 0],
    ]);
  sandbox.stub(provider, "getLatestInteractions").resolves({});
  sandbox.stub(provider, "getHourlySeasonalityData").resolves({
    pvec: Array(24).fill(1 / 24),
    hists: {
      a: Array(24).fill(1),
      b: Array(24).fill(1),
    },
  });
  sandbox.stub(provider.sc_obj, "get").resolves({});
  sandbox.stub(provider.sc_obj, "set").resolves();
  provider._rankShortcutsWorker = {
    post(method, args) {
      const [input] = args;
      if (method === "updateWeights") {
        return input.weights;
      }
      if (method === "weightedSampleTopSites") {
        weightedInput = input;
        return {
          norms: {},
          score_map: {
            a: { training: 2, ranking: 2, hour: 1 },
            b: { training: 1, ranking: 1, hour: 0 },
          },
        };
      }
      throw new Error(`unexpected worker method: ${method}`);
    },
  };

  await provider.rankTopSites(
    [
      { guid: "a", url: "https://a.com", frecency: 10 },
      { guid: "b", url: "https://b.com", frecency: 1 },
    ],
    {
      trainhopConfig: {
        smartShortcuts: {
          enabled: true,
          features: ["hour"],
          hour_weight: 100,
          tau: 37,
        },
      },
    },
    { isStartup: true }
  );

  Assert.equal(
    weightedInput.tau,
    37,
    "seasonality tau is taken from trainhop config"
  );

  sandbox.restore();
});

add_task(async function test_sumNorm() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  let vec = [1, 1];
  let result = Ranker.sumNorm(vec);
  Assert.ok(
    result.every((v, i) => Math.abs(v - [0.5, 0.5][i]) < 1e-6),
    "sum norm works as expected for dense array"
  );

  vec = [0, 0];
  result = Ranker.sumNorm(vec);
  Assert.ok(
    result.every((v, i) => Math.abs(v - [0.0, 0.0][i]) < 1e-6),
    "if sum is 0.0, it should return the original vector, input is zeros"
  );

  vec = [1, -1];
  result = Ranker.sumNorm(vec);
  Assert.ok(
    result.every((v, i) => Math.abs(v - [1.0, -1.0][i]) < 1e-6),
    "if sum is 0.0, it should return the original vector, input contains negatives"
  );
});

add_task(async function test_computeLinearScore() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  let entry = { a: 1, b: 0, bias: 1 };
  let weights = { a: 1, b: 0, bias: 0 };
  let result = Ranker.computeLinearScore(entry, weights);
  Assert.equal(result, 1, "check linear score with one non-zero weight");

  entry = { a: 1, b: 1, bias: 1 };
  weights = { a: 1, b: 1, bias: 1 };
  result = Ranker.computeLinearScore(entry, weights);
  Assert.equal(result, 3, "check linear score with 1 everywhere");

  entry = { bias: 1 };
  weights = { a: 1, b: 1, bias: 1 };
  result = Ranker.computeLinearScore(entry, weights);
  Assert.equal(result, 1, "check linear score with empty entry, get bias");

  entry = { a: 1, b: 1, bias: 1 };
  weights = {};
  result = Ranker.computeLinearScore(entry, weights);
  Assert.equal(result, 0, "check linear score with empty weights");

  entry = { a: 1, b: 1, bias: 1 };
  weights = { a: 3 };
  result = Ranker.computeLinearScore(entry, weights);
  Assert.equal(result, 3, "check linear score with a missing weight");
});

add_task(async function test_interpolateWrappedHistogram() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  let hist = [1, 2];
  let t = 0.5;
  let result = Ranker.interpolateWrappedHistogram(hist, t);
  Assert.equal(result, 1.5, "test linear interpolation square in the middle");

  hist = [1, 2, 5];
  t = 2.5;
  result = Ranker.interpolateWrappedHistogram(hist, t);
  Assert.equal(
    result,
    (hist[0] + hist[2]) / 2,
    "test linear interpolation correctly wraps around"
  );

  Assert.equal(
    Ranker.interpolateWrappedHistogram(hist, -0.5),
    (hist[2] + hist[0]) / 2,
    "negative t interpolates across the wrap"
  );
  Assert.equal(
    Ranker.interpolateWrappedHistogram(hist, -0.25),
    0.25 * hist[2] + 0.75 * hist[0],
    "negative t weights the bins by distance"
  );

  hist = [1, 2, 5];
  t = 5;
  result = Ranker.interpolateWrappedHistogram(hist, t);
  Assert.equal(
    result,
    hist[2],
    "linear interpolation will wrap around to the last index"
  );

  Assert.equal(
    Ranker.interpolateWrappedHistogram([], 3),
    0,
    "an empty histogram interpolates to 0"
  );
});

add_task(async function test_bayesHist() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  let vec = [1, 2];
  let pvec = [0.5, 0.5];
  let tau = 2;
  let result = Ranker.bayesHist(vec, pvec, tau);
  // checking the math
  // (1+2*.5)/(3+2)........... 2/5
  // (2+2*.5)/(3+2)........... 3/5
  Assert.ok(
    result.every((v, i) => Math.abs(v - [0.4, 0.6][i]) < 1e-6),
    "bayes histogram is expected for typical input"
  );
  vec = [1, 2];
  pvec = [0.5, 0.5];
  tau = 0.0;
  result = Ranker.bayesHist(vec, pvec, tau);
  Assert.ok(
    result.every((v, i) => Math.abs(v - vec[i] / 3) < 1e-6), // 3 is sum of vec
    "bayes histogram is a sum norming function if tau is 0"
  );
});

add_task(async function test_normSites() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  let Y = {
    a: [2, 2],
    b: [3, 3],
  };
  let result = Ranker.normHistDict(Y);
  Assert.ok(
    result.a.every(
      (v, i) => Math.abs(v - [4 / (4 + 9), 4 / (4 + 9)][i]) < 1e-6
    ),
    "normSites, basic input, first array"
  );
  Assert.ok(
    result.b.every(
      (v, i) => Math.abs(v - [9 / (4 + 9), 9 / (4 + 9)][i]) < 1e-6
    ),
    "normSites, basic input, second array"
  );

  Y = [];
  result = Ranker.normHistDict(Y);
  Assert.deepEqual(result, [], "normSites handles empty array");
});

add_task(async function test_clampWeights() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  let weights = { a: 0, b: 1000, bias: 0 };
  let result = Ranker.clampWeights(weights, 100);
  info("clampWeights clamps a big weight vector");
  Assert.equal(result.a, 0);
  Assert.equal(result.b, 100);
  Assert.equal(result.bias, 0);

  weights = { a: 1, b: 1, bias: 1 };
  result = Ranker.clampWeights(weights, 100);
  info("clampWeights ignores a small weight vector");
  Assert.equal(result.a, 1);
  Assert.equal(result.b, 1);
  Assert.equal(result.bias, 1);
});

add_task(async function test_updateWeights_batch() {
  // Import the module that exports updateWeights
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  const eta = 1;
  const click_bonus = 1;
  const features = ["a", "b", "bias"];

  function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }
  function approxEqual(actual, expected, eps = 1e-12) {
    Assert.lessOrEqual(
      Math.abs(actual - expected),
      eps,
      `expected ${actual} ≈ ${expected}`
    );
  }

  //  single click on guid_A updates all weights
  const initial1 = { a: 0, b: 1, bias: 0.1 };
  const scores1 = {
    guid_A: { training: 1.1, a: 1, b: 1, bias: 1 },
  };

  let updated = await Ranker.updateWeights(
    {
      data: { guid_A: { clicks: 1, impressions: 0 } },
      scores: scores1,
      features,
      weights: { ...initial1 },
      eta,
      click_bonus,
    },
    false
  );

  const delta = sigmoid(1.1) - 1; // gradient term for a positive click
  approxEqual(updated.a, 0 - Number(delta) * 1);
  approxEqual(updated.b, 1 - Number(delta) * 1);
  approxEqual(updated.bias, 0.1 - Number(delta) * 1);

  // missing guid -> no-op (weights unchanged)
  const initial2 = { a: 0, b: 1000, bias: 0 };
  const scores2 = {
    guid_A: { training: 1, a: 1, b: 1e-3, bias: 1 },
  };

  updated = await Ranker.updateWeights(
    {
      data: { guid_B: { clicks: 1, impressions: 0 } }, // guid_B not in scores
      scores: scores2,
      features,
      weights: { ...initial2 },
      eta,
      click_bonus,
    },
    false
  );

  Assert.equal(updated.a, 0);
  Assert.equal(updated.b, 1000);
  Assert.equal(updated.bias, 0);
});

add_task(
  async function test_weightedSampleTopSites_training_and_ranking_lists() {
    const Worker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );
    const baseInput = () => ({
      features: ["rece", "freq", "bias"],
      guid: ["g1", "g2"],
      norms: { rece: null, freq: null },
      rece_scores: { g1: 1, g2: 0 },
      freq_scores: { g1: 0, g2: 1 },
    });

    const split = await Worker.weightedSampleTopSites({
      ...baseInput(),
      training_features: ["rece"],
      ranking_features: ["rece", "freq"],
      weights: { rece: 2, freq: 3, bias: 100 },
      training_weights: { rece: 5, freq: 7, bias: 100 },
    });
    for (const g of ["g1", "g2"]) {
      const s = split.score_map[g];
      Assert.equal(
        s.training,
        5 * s.rece,
        `${g} training uses only training features and training weights`
      );
      Assert.equal(
        s.ranking,
        2 * s.rece + 3 * s.freq,
        `${g} ranking uses only ranking features and ranking weights`
      );
    }
    Assert.notEqual(
      split.score_map.g2.ranking,
      split.score_map.g2.training,
      "a ranking-only feature moves ranking but not training"
    );

    const combined = await Worker.weightedSampleTopSites({
      ...baseInput(),
      weights: { rece: 2, freq: 3, bias: 0.5 },
    });
    for (const g of ["g1", "g2"]) {
      const s = combined.score_map[g];
      Assert.equal(
        s.ranking,
        2 * s.rece + 3 * s.freq + 0.5 * s.bias,
        `${g} ranking uses all features and the weights without lists`
      );
      Assert.equal(s.training, s.ranking, `${g} training equals ranking`);
    }
  }
);

add_task(
  async function test_weightedSampleTopSites_visit_rates_and_ctr2_by_guid() {
    const { normUpdate, weightedSampleTopSites } = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );
    const guid = ["b", "a"];
    const features = ["follow_on_rate", "redirect_dead_end_rate", "ctr2"];
    const norms = {
      follow_on_rate: { beta: 0.1, mean: 0.3, var: 0.2 },
      redirect_dead_end_rate: { beta: 0.1, mean: 0.4, var: 0.3 },
      ctr2: { beta: 0.1, mean: 0.1, var: 0.02 },
    };
    const { score_map, norms: updatedNorms } = await weightedSampleTopSites({
      guid,
      features,
      norms,
      follow_on_rate_scores: { a: 0.75, b: 0 },
      redirect_dead_end_rate_scores: { a: 0, b: 0.5 },
      ctr2_scores: { a: 0.2, b: 0.05 },
      weights: {},
    });
    const vectors = {
      follow_on_rate: [0, 0.75],
      redirect_dead_end_rate: [0.5, 0],
      ctr2: [0.05, 0.2],
    };
    for (const feature of features) {
      const [expectedScores, expectedNorm] = normUpdate(
        vectors[feature],
        norms[feature]
      );
      Assert.deepEqual(
        guid.map(g => score_map[g][feature]),
        expectedScores,
        `${feature} uses candidate order for normalization and scoring`
      );
      Assert.deepEqual(updatedNorms[feature], expectedNorm);
    }
  }
);

add_task(function test_updateWeights_leaves_non_training_features() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const updated = Worker.updateWeights({
    data: { g: { clicks: 1, impressions: 0 } },
    scores: { g: { training: 0, a: 1, b: 1, c: 1 } },
    features: ["a", "b"],
    weights: { a: 80, b: 80, c: 5 },
    eta: 1,
    click_bonus: 1,
  });
  Assert.equal(
    updated.c,
    5,
    "a non-training weight is neither learned nor clamped"
  );
  Assert.equal(updated.a, updated.b, "training weights move together");
  Assert.less(
    Math.abs(Math.hypot(updated.a, updated.b) - 100),
    1e-9,
    "only training weights are clamped to the max norm"
  );

  const clamped = Worker.clampWeights({ a: 0, b: 1000, c: 1000 }, 100, [
    "a",
    "b",
  ]);
  Assert.deepEqual(
    clamped,
    { a: 0, b: 100, c: 1000 },
    "clampWeights only measures and scales the selected features"
  );
});

add_task(async function test_buildFrecencyFeatures_shape_and_empty() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  // empty inputs → empty feature maps
  let out = await Ranker.buildFrecencyFeatures({}, {});
  Assert.ok(
    out && "refre" in out && "rece" in out && "freq" in out,
    "returns transposed object with feature keys"
  );
  Assert.deepEqual(out.refre, {}, "refre empty");
  Assert.deepEqual(out.rece, {}, "rece  empty");
  Assert.deepEqual(out.freq, {}, "freq  empty");

  // single guid with no visits → zeros
  out = await Ranker.buildFrecencyFeatures({ guidA: [] }, { guidA: 42 });
  Assert.equal(out.refre.guidA, 0, "refre zero with no visits");
  Assert.equal(out.freq.guidA, 0, "freq  zero with no visits");
  Assert.equal(out.rece.guidA, 0, "rece  zero with no visits");
});

add_task(async function test_buildFrecencyFeatures_recency_monotonic() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const sandbox = sinon.createSandbox();

  // Fix time so the decay is deterministic
  const nowMs = Date.UTC(2025, 0, 1); // Jan 1, 2025
  const clock = sandbox.useFakeTimers({ now: nowMs });

  const dayMs = 864e5;
  // visits use microseconds since epoch; function computes age with visit_date_us / 1000
  const us = v => Math.round(v * 1000);

  const visitsByGuid = {
    // one very recent visit (age ~0d)
    recent: [{ visit_date_us: us(nowMs), visit_type: 2 /* any value */ }],
    // one older visit (age 10d)
    old: [{ visit_date_us: us(nowMs - 10 * dayMs), visit_type: 2 }],
    // both recent + old → should have larger rece (sum of decays)
    both: [
      { visit_date_us: us(nowMs), visit_type: 2 },
      { visit_date_us: us(nowMs - 10 * dayMs), visit_type: 2 },
    ],
  };
  const visitCounts = { recent: 10, old: 10, both: 10 };

  const out = await Ranker.buildFrecencyFeatures(visitsByGuid, visitCounts, {
    halfLifeDays: 28, // default
  });

  Assert.greater(
    out.rece.recent,
    out.rece.old,
    "more recent visit → larger recency score"
  );
  Assert.greater(
    out.rece.both,
    out.rece.recent,
    "two visits (recent+old) → larger recency sum than just recent"
  );

  clock.restore();
  sandbox.restore();
});

add_task(
  async function test_buildFrecencyFeatures_log_scaling_and_interaction() {
    const Ranker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );
    const sandbox = sinon.createSandbox();
    const clock = sandbox.useFakeTimers({ now: Date.UTC(2025, 0, 1) });

    const nowMs = Date.now();
    const us = v => Math.round(v * 1000);

    // Same single visit (type held constant) for both GUIDs → same rece and same type sum.
    // Only visit_count differs → freq/refre should scale with log1p(visit_count).
    const visitsByGuid = {
      A: [{ visit_date_us: us(nowMs), visit_type: 2 /* 'typed' typically */ }],
      B: [{ visit_date_us: us(nowMs), visit_type: 2 }],
    };
    const visitCounts = { A: 9, B: 99 }; // different lifetime counts

    const out = await Ranker.buildFrecencyFeatures(visitsByGuid, visitCounts);

    // rece should be identical (same timestamps)
    Assert.equal(
      out.rece.A,
      out.rece.B,
      "recency is independent of visit_count"
    );

    // freq and refre should scale with log1p(total)
    const ratio = Math.log1p(visitCounts.B) / Math.log1p(visitCounts.A);
    const approxEqual = (a, b, eps = 1e-9) =>
      Assert.lessOrEqual(Math.abs(a - b), eps);

    approxEqual(out.freq.B / out.freq.A, ratio, 1e-9);
    approxEqual(out.refre.B / out.refre.A, ratio, 1e-9);

    clock.restore();
    sandbox.restore();
  }
);

add_task(async function test_buildFrecencyFeatures_halfLife_effect() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const sandbox = sinon.createSandbox();
  const nowMs = Date.UTC(2025, 0, 1);
  const clock = sandbox.useFakeTimers({ now: nowMs });

  const dayMs = 864e5;
  const us = v => Math.round(v * 1000);

  // Two visits: one now, one 28 days ago.
  const visits = [
    {
      visit_date_us: us(nowMs),
      visit_type: 1,
    },
    {
      visit_date_us: us(nowMs - 28 * dayMs),
      visit_type: 1,
    },
  ];
  const visitsByGuid = { X: visits };
  const visitCounts = { X: 10 };

  const outShort = await Ranker.buildFrecencyFeatures(
    visitsByGuid,
    visitCounts,
    {
      halfLifeDays: 7, // faster decay
    }
  );
  const outLong = await Ranker.buildFrecencyFeatures(
    visitsByGuid,
    visitCounts,
    {
      halfLifeDays: 56, // slower decay
    }
  );

  Assert.greater(
    outLong.rece.X,
    outShort.rece.X,
    "larger half-life → slower decay → bigger recency sum"
  );

  clock.restore();
  sandbox.restore();
});

add_task(
  async function test_buildFrecencyFeatures_unknown_types_are_zero_bonus() {
    const Ranker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );
    const sandbox = sinon.createSandbox();
    const clock = sandbox.useFakeTimers({ now: Date.UTC(2025, 0, 1) });

    const nowMs = Date.now();
    const us = v => Math.round(v * 1000);

    // Use an unknown visit_type so TYPE_SCORE[visit_type] falls back to 0.
    const visitsByGuid = {
      U: [{ visit_date_us: us(nowMs), visit_type: 99999 }],
    };
    const visitCounts = { U: 100 };

    const out = await Ranker.buildFrecencyFeatures(visitsByGuid, visitCounts);

    Assert.equal(out.freq.U, 0, "unknown visit_type → zero frequency bonus");
    Assert.equal(out.refre.U, 0, "unknown visit_type → zero interaction");
    Assert.greater(out.rece.U, 0, "recency is still > 0 for a recent visit");

    clock.restore();
    sandbox.restore();
  }
);

add_task(async function test_buildFrecencyFeatures_freq2_and_visit_props() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const near = (actual, expected, msg) =>
    Assert.less(Math.abs(actual - expected), 1e-9, msg);
  const visit = (visit_type, resolved_type) => ({
    visit_date_us: Date.now() * 1000,
    visit_type,
    resolved_type,
  });

  // A: 2 typed. B: 6 links and 2 redirects from typed. C: no visits.
  // Pooled shares: typed 4/10, link 6/10, bookmark and other 0.
  const visitsByGuid = {
    A: [visit(2, 2), visit(2, 2)],
    B: [...Array(6).fill(visit(1, 1)), visit(6, 2), visit(5, 2)],
    C: [],
  };
  const visitCounts = { A: 2, B: 8, C: 0 };

  let out = await Ranker.buildFrecencyFeatures(visitsByGuid, visitCounts);
  near(out.freq.B, Math.log(9) * 600, "freq scores redirects as 0");
  near(out.freq2.B, Math.log(9) * 1000, "freq2 scores redirects as typed");
  near(out.freq2.A, out.freq.A, "freq2 matches freq without redirects");

  near(out.ptyped.A, 6 / 12, "few typed visits are shrunk toward the prior");
  near(out.plink.A, 6 / 12, "unseen link share is lifted by the prior");
  near(out.ptyped.B, 6 / 18, "B typed share");
  near(out.plink.B, 12 / 18, "B link share");
  near(out.pbmark.B, 0, "no bookmarks anywhere");
  near(out.pother.B, 0, "every redirect resolved");
  near(out.ptyped.C, 0.4, "no visits gives the prior");
  near(out.plink.C, 0.6, "no visits gives the prior");

  out = await Ranker.buildFrecencyFeatures(visitsByGuid, visitCounts, {
    propPriorStrength: 0,
  });
  near(out.ptyped.A, 1, "no prior gives the raw share");
  near(out.ptyped.B, 0.25, "no prior gives the raw share");
  near(out.ptyped.C, 0.4, "no visits and no prior still gives the prior");

  out = await Ranker.buildFrecencyFeatures(
    {
      D: [visit(9, 9), visit(6, 6), visit(3)],
    },
    { D: 3 },
    { propPriorStrength: 0 }
  );
  near(out.pbmark.D, 1 / 3, "missing resolved_type falls back to visit_type");
  near(out.pother.D, 2 / 3, "reloads and unresolved redirects are other");

  out = await Ranker.buildFrecencyFeatures({ E: [] }, { E: 0 });
  for (const k of ["ptyped", "plink", "pbmark", "pother"]) {
    Assert.equal(out[k].E, 0, `${k} is 0 with no visits at all`);
  }
});

add_task(
  async function test_weightedSampleTopSites_new_features_scores_and_norms() {
    const Ranker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );

    // 2 GUIDs with simple, distinct raw values so ordering is obvious
    const guids = ["g1", "g2"];
    const input = {
      guid: guids,
      features: ["bmark", "rece", "freq", "refre", "bias"],

      // raw feature maps keyed by guid
      bmark_scores: { g1: 1, g2: 0 }, // bookmark flag/intensity
      rece_scores: { g1: 2.0, g2: 1.0 }, // recency-only raw
      freq_scores: { g1: 0.5, g2: 0.25 }, // frequency-only raw
      refre_scores: { g1: 10, g2: 5 }, // interaction raw

      // per-feature normalization state (whatever your normUpdate expects)
      norms: { bmark: null, rece: null, freq: null, refre: null },

      // weights: only new features (and bias) contribute to final
      weights: { bmark: 1, rece: 1, freq: 1, refre: 1, bias: 0 },

      // unused here (no "thom", "hour", "daily")
      clicks: [],
      impressions: [],
      alpha: 1,
      beta: 1,
      tau: 0,
      hourly_seasonality: {},
      daily_seasonality: {},
    };

    // Pre-compute what normUpdate will return for each raw vector,
    // so we can assert exact equality with weightedSampleTopSites output.
    const vecBmark = guids.map(g => input.bmark_scores[g]); // [1, 0]
    const vecRece = guids.map(g => input.rece_scores[g]); // [2, 1]
    const vecFreq = guids.map(g => input.freq_scores[g]); // [0.5, 0.25]
    const vecRefre = guids.map(g => input.refre_scores[g]); // [10, 5]

    const [expBmark, expBmarkNorm] = Ranker.normUpdate(
      vecBmark,
      input.norms.bmark
    );
    const [expRece, expReceNorm] = Ranker.normUpdate(vecRece, input.norms.rece);
    const [expFreq, expFreqNorm] = Ranker.normUpdate(vecFreq, input.norms.freq);
    const [expRefre, expRefreNorm] = Ranker.normUpdate(
      vecRefre,
      input.norms.refre
    );

    const result = await Ranker.weightedSampleTopSites(input);

    // shape
    Assert.ok(
      result && result.score_map && result.norms,
      "returns {score_map, norms}"
    );

    // per-feature, per-guid scores match normUpdate outputs
    Assert.equal(
      result.score_map.g1.bmark,
      expBmark[0],
      "bmark g1 normalized value"
    );
    Assert.equal(
      result.score_map.g2.bmark,
      expBmark[1],
      "bmark g2 normalized value"
    );

    Assert.equal(
      result.score_map.g1.rece,
      expRece[0],
      "rece g1 normalized value"
    );
    Assert.equal(
      result.score_map.g2.rece,
      expRece[1],
      "rece g2 normalized value"
    );

    Assert.equal(
      result.score_map.g1.freq,
      expFreq[0],
      "freq g1 normalized value"
    );
    Assert.equal(
      result.score_map.g2.freq,
      expFreq[1],
      "freq g2 normalized value"
    );

    Assert.equal(
      result.score_map.g1.refre,
      expRefre[0],
      "refre g1 normalized value"
    );
    Assert.equal(
      result.score_map.g2.refre,
      expRefre[1],
      "refre g2 normalized value"
    );

    // updated norms propagated back out
    Assert.deepEqual(result.norms.bmark, expBmarkNorm, "bmark norms updated");
    Assert.deepEqual(result.norms.rece, expReceNorm, "rece norms updated");
    Assert.deepEqual(result.norms.freq, expFreqNorm, "freq norms updated");

    // THIS WILL FAIL until you fix the bug in the refre block:
    //   updated_norms.rece = refre_norm;
    // should be:
    //   updated_norms.refre = refre_norm;
    Assert.deepEqual(result.norms.refre, expRefreNorm, "refre norms updated");

    // without separate lists, both scores are computeLinearScore with the weights
    const expectedFinalG1 = Ranker.computeLinearScore(
      result.score_map.g1,
      input.weights
    );
    const expectedFinalG2 = Ranker.computeLinearScore(
      result.score_map.g2,
      input.weights
    );
    for (const key of ["training", "ranking"]) {
      Assert.equal(
        result.score_map.g1[key],
        expectedFinalG1,
        `${key} matches linear score (g1)`
      );
      Assert.equal(
        result.score_map.g2[key],
        expectedFinalG2,
        `${key} matches linear score (g2)`
      );
    }

    // sanity: g1 should outrank g2 with strictly larger raw vectors across all features
    Assert.greaterOrEqual(
      result.score_map.g1.ranking,
      result.score_map.g2.ranking,
      "g1 ranking ≥ g2 ranking as all contributing features favor g1"
    );
  }
);

add_task(async function test_rankshortcuts_queries_returning_nothing() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  const stub = sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .resolves([]); // <— mock: query returns nothing

  const topsites = [{ guid: "g1" }, { guid: "g2" }];
  const places = "moz_places";
  const hist = "moz_historyvisits";

  // fetchVisitCountsByGuid: returns {} if no rows come back
  {
    const out = await Ranker.fetchVisitCountsByGuid(topsites, places);
    Assert.deepEqual(out, {}, "visit counts: empty rows → empty map");
  }

  // fetchLast10VisitsByGuid: pre-seeds all guids → each should be []
  {
    const out = await Ranker.fetchLast10VisitsByGuid(topsites, hist, places);
    Assert.deepEqual(
      out,
      { g1: [], g2: [] },
      "last 10 visits: empty rows → each guid has []"
    );
  }

  // fetchBookmarkedFlags: ensures every guid present with false
  {
    const out = await Ranker.fetchBookmarkedFlags(
      topsites,
      "moz_bookmarks",
      places
    );
    Assert.deepEqual(
      out,
      { g1: false, g2: false },
      "bookmarks: empty rows → every guid is false"
    );
  }

  // fetchDailyVisitsSpecific: ensures every guid has a 7-bin zero hist
  {
    const out = await Ranker.fetchDailyVisitsSpecific(topsites, hist, places);
    Assert.ok(
      Array.isArray(out.g1) && out.g1.length === 7,
      "daily specific: 7 bins"
    );
    Assert.ok(
      Array.isArray(out.g2) && out.g2.length === 7,
      "daily specific: 7 bins"
    );
    Assert.ok(
      out.g1.every(v => v === 0) && out.g2.every(v => v === 0),
      "daily specific: all zeros"
    );
  }

  // fetchDailyVisitsAll: returns a 7-bin zero hist
  {
    const out = await Ranker.fetchDailyVisitsAll(hist);
    Assert.ok(Array.isArray(out) && out.length === 7, "daily all: 7 bins");
    Assert.ok(
      out.every(v => v === 0),
      "daily all: all zeros"
    );
  }

  // fetchHourlyVisitsSpecific: ensures every guid has a 24-bin zero hist
  {
    const out = await Ranker.fetchHourlyVisitsSpecific(topsites, hist, places);
    Assert.ok(
      Array.isArray(out.g1) && out.g1.length === 24,
      "hourly specific: 24 bins"
    );
    Assert.ok(
      Array.isArray(out.g2) && out.g2.length === 24,
      "hourly specific: 24 bins"
    );
    Assert.ok(
      out.g1.every(v => v === 0) && out.g2.every(v => v === 0),
      "hourly specific: all zeros"
    );
  }

  // fetchHourlyVisitsAll: returns a 24-bin zero hist
  {
    const out = await Ranker.fetchHourlyVisitsAll(hist);
    Assert.ok(Array.isArray(out) && out.length === 24, "hourly all: 24 bins");
    Assert.ok(
      out.every(v => v === 0),
      "hourly all: all zeros"
    );
  }

  // sanity: we actually exercised the stub at least once
  Assert.greater(stub.callCount, 0, "executePlacesQuery was called");

  sandbox.restore();
});

// cover the explicit "no topsites" early-return branches
add_task(async function test_rankshortcuts_no_topsites_inputs() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  const stub = sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .resolves([]); // should not matter (early return)

  // empty topsites → {}
  Assert.deepEqual(
    await Ranker.fetchVisitCountsByGuid([], "moz_places"),
    {},
    "visit counts early return {}"
  );
  Assert.deepEqual(
    await Ranker.fetchLast10VisitsByGuid([], "moz_historyvisits", "moz_places"),
    {},
    "last10 early return {}"
  );
  Assert.deepEqual(
    await Ranker.fetchBookmarkedFlags([], "moz_bookmarks", "moz_places"),
    {},
    "bookmarks early return {}"
  );
  Assert.deepEqual(
    await Ranker.fetchDailyVisitsSpecific(
      [],
      "moz_historyvisits",
      "moz_places"
    ),
    {},
    "daily specific early return {}"
  );
  Assert.deepEqual(
    await Ranker.fetchHourlyVisitsSpecific(
      [],
      "moz_historyvisits",
      "moz_places"
    ),
    {},
    "hourly specific early return {}"
  );

  // note: the *All* variants don't take topsites and thus aren't part of this early-return set.

  // make sure we didn't query DB for early-return cases
  Assert.equal(stub.callCount, 0, "no DB calls for early-return functions");

  sandbox.restore();
});

add_task(async function test_rankTopSites_sql_pipeline_happy_path() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );

  await NewTabUtils.init();
  const sandbox = sinon.createSandbox();

  // freeze time so recency/seasonality are stable
  const nowFixed = Date.UTC(2025, 0, 1, 12, 0, 0); // Jan 1, 2025 @ noon UTC
  const clock = sandbox.useFakeTimers({ now: nowFixed });

  // inputs: one strong site (g1), one weaker (g2), and one without guid
  const topsites = [
    { guid: "g1", url: "https://g1.com", frecency: 1000 },
    { guid: "g2", url: "https://g2.com", frecency: 10 },
    { url: "https://no-guid.com" }, // should end up last
  ];

  // provider under test
  const provider = new Ranker.RankShortcutsProvider();
  attachLocalWorker(provider, Worker);

  // keep cache interactions in-memory + observable
  const initialWeights = {
    bmark: 1,
    rece: 1,
    freq: 1,
    refre: 1,
    hour: 1,
    daily: 1,
    bias: 0,
    frec: 0,
  };
  const fakeCache = {
    weights: { ...initialWeights },
    init_weights: { ...initialWeights },
    norms: null,
    // minimal score_map so updateWeights can run even if eta > 0 (we set eta=0 below)
    score_map: { g1: { final: 0 }, g2: { final: 0 } },
  };
  sandbox.stub(provider.sc_obj, "get").resolves(fakeCache);
  const setSpy = sandbox.stub(provider.sc_obj, "set").resolves();

  // stub DB: return realistic rows per SQL shape
  const execStub = sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .callsFake(async sql => {
      const s = String(sql);

      // --- Bookmarks (fetchBookmarkedFlags)
      if (s.includes("FROM moz_bookmarks")) {
        // rows: [key, bookmark_count]
        return [
          ["g1", 2], // bookmarked
          ["g2", 0], // not bookmarked
        ];
      }

      // --- Visit counts (fetchVisitCountsByGuid)
      if (s.includes("COALESCE(p.visit_count")) {
        // rows: [guid, visit_count]
        return [
          ["g1", 42],
          ["g2", 3],
        ];
      }

      // --- Last 10 visits (fetchLast10VisitsByGuid)
      if (s.includes("LIMIT 10") && s.includes("ORDER BY vv.visit_date DESC")) {
        // rows: [guid, visit_date_us, visit_type], ordered by guid/date DESC
        const nowUs = nowFixed * 1000;
        const dayUs = 864e8;
        // g1: two recent visits (typed + link); g2: one older link
        return [
          ["g1", nowUs, 2], // TYPED
          ["g1", nowUs - 1 * Number(dayUs), 1], // LINK (yesterday)
          ["g2", nowUs - 10 * Number(dayUs), 1], // LINK (older)
        ];
      }

      // --- Daily specific (fetchDailyVisitsSpecific): rows [key, dow, count]
      if (
        s.includes("strftime('%w'") &&
        s.includes("GROUP BY place_ids.guid")
      ) {
        return [
          ["g1", 1, 3], // Mon
          ["g1", 2, 2], // Tue
          ["g2", 1, 1], // Mon
        ];
      }

      // --- Daily all (fetchDailyVisitsAll): rows [dow, count]
      if (s.includes("strftime('%w'") && !s.includes("place_ids.guid")) {
        return [
          [0, 10],
          [1, 20],
          [2, 15],
          [3, 12],
          [4, 8],
          [5, 5],
          [6, 4],
        ];
      }

      // --- Hourly specific (fetchHourlyVisitsSpecific): rows [key, hour, count]
      if (
        s.includes("strftime('%H'") &&
        s.includes("GROUP BY place_ids.guid")
      ) {
        return [
          ["g1", 9, 5],
          ["g1", 10, 3],
          ["g2", 9, 1],
        ];
      }

      // --- Hourly all (fetchHourlyVisitsAll): rows [hour, count]
      if (s.includes("strftime('%H'") && !s.includes("place_ids.guid")) {
        return Array.from({ length: 24 }, (_, h) => [
          h,
          h >= 8 && h <= 18 ? 10 : 2,
        ]);
      }

      // --- Shortcut interactions (fetchShortcutInteractions)
      // The query varies by implementation; if your helper hits SQL, fall back to "empty"
      if (
        s.toLowerCase().includes("shortcut") ||
        s.toLowerCase().includes("smartshortcuts")
      ) {
        return [];
      }

      // default: empty for any other SQL the provider might issue
      return [];
    });

  // prefs: set eta=0 so updateWeights is a no-op (deterministic)
  const prefValues = {
    trainhopConfig: {
      smartShortcuts: {
        enabled: true,
        features: [
          "bmark",
          "rece",
          "freq",
          "refre",
          "hour",
          "daily",
          "bias",
          "frec",
        ],
        eta: 0,
        click_bonus: 10,
        positive_prior: 1,
        negative_prior: 1,
        telem: true,
      },
    },
  };

  // run
  const onRankedSnapshot = sandbox.spy();
  const out = await provider.rankTopSites(topsites, prefValues, {
    isStartup: false,
    onRankedSnapshot,
  });

  // assertions
  Assert.ok(Array.isArray(out), "returns an array");
  Assert.ok(
    out.every(
      site =>
        Object.prototype.hasOwnProperty.call(site, "scores") &&
        Object.prototype.hasOwnProperty.call(site, "weights")
    ),
    "Every shortcut should expose scores and weights (even when null) because telem=true"
  );
  Assert.equal(
    out[out.length - 1].url,
    "https://no-guid.com",
    "no-guid item is last"
  );

  // If the active fset includes the “new” features, g1 should outrank g2 based on our SQL.
  const rankedGuids = out.filter(x => x.guid).map(x => x.guid);
  if (rankedGuids.length === 2) {
    // This is a soft assertion—kept as ok() instead of equal() so the test still passes
    // on builds where the active fset does not include those features.
    Assert.strictEqual(
      rankedGuids[0],
      "g1",
      `expected g1 to outrank g2 when feature set includes (bmark/rece/freq/refre/hour/daily); got ${rankedGuids}`
    );
  }

  Assert.ok(onRankedSnapshot.calledOnce, "proposes one ranked snapshot");
  const [snapshot] = onRankedSnapshot.firstCall.args;
  Assert.ok(snapshot.norms, "norms included in the proposed snapshot");
  Assert.deepEqual(
    Object.keys(snapshot.score_map).sort(),
    ["g1", "g2"],
    "scores included in the proposed snapshot"
  );
  Assert.ok(
    setSpy.notCalled,
    "ranking does not persist an unaccepted snapshot"
  );

  // sanity: DB stub exercised
  Assert.greater(execStub.callCount, 0, "executePlacesQuery was called");

  // cleanup
  provider._rankShortcutsWorker?.terminate?.();
  clock.restore();
  sandbox.restore();
});

//
// 2) weightedSampleTopSites: "open" feature sets per-guid scores and norms
//
add_task(async function test_weightedSampleTopSites_open_feature_basic() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  // Three guids; g1 and g3 are open, g2 is closed.
  const guid = ["g1", "g2", "g3"];
  const input = {
    features: ["open", "bias"],
    guid,
    // keep only "open" contributing to final; set bias to 0 for clarity
    weights: { open: 1, bias: 0 },
    // no prior norms → normUpdate will initialize from first value
    norms: { open: null },
    // provide the open_scores dict in the format rankTopSites will pass
    open_scores: { g1: 1, g2: 0, g3: 1 },
  };

  const out = await Worker.weightedSampleTopSites(input);

  // shape
  Assert.ok(out && out.score_map && out.norms, "returns {score_map, norms}");
  Assert.ok(out.norms.open, "norms include 'open'");

  // The normalized values are opaque, but ordering should reflect inputs:
  const s1 = out.score_map.g1.open;
  const s2 = out.score_map.g2.open;
  const s3 = out.score_map.g3.open;

  Assert.greater(s1, s2, "an open guid should score higher than a closed one");
  Assert.greater(s3, s2, "another open guid should score higher than closed");
  Assert.equal(
    Math.abs(s1 - s3) < 1e-12, // normalization treats identical inputs identically
    true,
    "two open guids with identical inputs get identical normalized scores"
  );

  // final should reflect the 'open' score since bias has weight 0
  Assert.equal(out.score_map.g1.ranking, s1, "ranking = open (g1)");
  Assert.equal(out.score_map.g2.ranking, s2, "ranking = open (g2)");
  Assert.equal(out.score_map.g3.ranking, s3, "ranking = open (g3)");
});

//
// 3) weightedSampleTopSites: "open" feature honors existing running-norm state
//
add_task(async function test_weightedSampleTopSites_open_with_existing_norms() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  const guid = ["A", "B", "C", "D"];
  const open_scores = { A: 0, B: 1, C: 0, D: 1 };

  // Seed a prior norm object to ensure running mean/var is updated & used.
  const prior = { beta: 1e-3, mean: 0.5, var: 1.0 };
  const input = {
    features: ["open", "bias"],
    guid,
    weights: { open: 1, bias: 0 },
    norms: { open: prior },
    open_scores,
  };

  const out = await Worker.weightedSampleTopSites(input);

  // Norm object should be updated (mean or var shifts minutely due to beta)
  Assert.ok(out.norms.open, "open norm returned");
  Assert.notEqual(out.norms.open.mean, prior.mean, "running mean updated");
  Assert.greater(out.norms.open.var, 0, "variance stays positive");

  // Basic ordering still holds
  const finals = guid.map(g => out.score_map[g].ranking);
  // open (1) items should outrank closed (0) items after normalization
  const maxClosed = Math.max(finals[0], finals[2]); // A,C
  const minOpen = Math.min(finals[1], finals[3]); // B,D
  Assert.greater(minOpen, maxClosed, "open > closed after normalization");
});

add_task(async function test_buildFrecencyFeatures_unid_counts_unique_days() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const sandbox = sinon.createSandbox();

  // Fix the clock so "now" is deterministic
  const nowMs = Date.UTC(2025, 0, 10); // Jan 10, 2025
  const clock = sandbox.useFakeTimers({ now: nowMs });
  const us = ms => Math.round(ms * 1000);
  const dayMs = 864e5;

  const visitsByGuid = {
    g1: [
      { visit_date_us: us(nowMs), visit_type: 1 }, // today
      { visit_date_us: us(nowMs - 2 * dayMs), visit_type: 1 }, // 2 days ago
      { visit_date_us: us(nowMs - 2 * dayMs), visit_type: 1 }, // same day as above
    ],
    g2: [
      { visit_date_us: us(nowMs - 7 * dayMs), visit_type: 1 }, // 7 days ago
    ],
  };
  const visitCounts = { g1: 3, g2: 1 };

  const out = await Ranker.buildFrecencyFeatures(visitsByGuid, visitCounts);

  Assert.equal(out.unid.g1, 2, "g1 has visits on 2 unique days");
  Assert.equal(out.unid.g2, 1, "g2 has visits on 1 unique day");

  clock.restore();
  sandbox.restore();
});

add_task(async function test_weightedSampleTopSites_unid_feature() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  const guids = ["a", "b"];
  const input = {
    features: ["unid", "bias"],
    guid: guids,
    // explicit scores: a=5 unique days, b=1
    unid_scores: { a: 5, b: 1 },
    norms: { unid: null },
    weights: { unid: 1, bias: 0 },
  };

  const result = await Worker.weightedSampleTopSites(input);

  Assert.ok(result.norms.unid, "norms include 'unid'");
  const ua = result.score_map.a.unid;
  const ub = result.score_map.b.unid;
  Assert.greater(ua, ub, "site with more unique days visited scores higher");
  Assert.equal(result.score_map.a.ranking, ua, "ranking equals unid score (a)");
  Assert.equal(result.score_map.b.ranking, ub, "ranking equals unid score (b)");
});

//
// 1) CTR feature: ordering + final uses normalized CTR when weighted
//
add_task(async function test_weightedSampleTopSites_ctr_basic() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  // g1: (9+1)/(10+1+1) = .833; g2: (1+1)/(10+1+1) = .167;
  // g3: (0+1)/(0+1+1) = .5. After normalization, g1 > g3 > g2.
  const input = {
    features: ["ctr", "bias"],
    guid: ["g1", "g2", "g3"],
    clicks: [9, 1, 0],
    impressions: [10, 10, 0],
    alpha: 1,
    beta: 1,
    norms: { ctr: null },
    weights: { ctr: 1, bias: 0 },
  };

  const out = await Worker.weightedSampleTopSites(input);

  // shape
  Assert.ok(out && out.score_map && out.norms, "returns {score_map, norms}");
  Assert.ok(out.norms.ctr, "returns ctr norms");

  // ordering by normalized ctr (highest to lowest): g1 > g3 > g2
  const s1 = out.score_map.g1.ctr;
  const s2 = out.score_map.g2.ctr;
  const s3 = out.score_map.g3.ctr;

  Assert.greater(s1, s3, "g1 (.833) > g3 (.5)");
  Assert.greater(s3, s2, "g3 (.5) > g2 (.167)");

  // finals reflect ctr weight only
  Assert.equal(out.score_map.g1.ranking, s1, "ranking equals ctr (g1)");
  Assert.equal(out.score_map.g2.ranking, s2, "ranking equals ctr (g2)");
  Assert.equal(out.score_map.g3.ranking, s3, "ranking equals ctr (g3)");
});

//
// 2) CTR defaults to legacy +1/+1 smoothing when priors are omitted
//
add_task(
  async function test_weightedSampleTopSites_ctr_defaults_missing_priors() {
    const Worker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );

    const input = {
      features: ["ctr"],
      guid: ["g1", "g2", "g3"],
      clicks: [9, 1, 0],
      impressions: [10, 10, 0],
      norms: { ctr: null },
      weights: { ctr: 1 },
    };

    const out = await Worker.weightedSampleTopSites(input);

    const s1 = out.score_map.g1.ctr;
    const s2 = out.score_map.g2.ctr;
    const s3 = out.score_map.g3.ctr;

    Assert.greater(s1, s3, "missing priors default to g1 > g3");
    Assert.greater(s3, s2, "missing priors default to g3 > g2");
  }
);

//
// 3) CTR smoothing edge cases: zero impressions produce finite values
//
add_task(async function test_weightedSampleTopSites_ctr_smoothing_zero_imps() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  // gA: (0+1)/(0+1+1) = .5
  // gB: (5+1)/(0+1+1) = 3.0
  const input = {
    features: ["ctr"],
    guid: ["gA", "gB"],
    clicks: [0, 5],
    impressions: [0, 0],
    alpha: 1,
    beta: 1,
    norms: { ctr: null },
    weights: { ctr: 1 },
  };

  const out = await Worker.weightedSampleTopSites(input);

  const a = out.score_map.gA.ctr;
  const b = out.score_map.gB.ctr;

  // normalized values are opaque, but ordering must follow raw_ctr (B > A)
  Assert.greater(b, a, "higher smoothed CTR should score higher");

  // finiteness check
  Assert.ok(Number.isFinite(a) && Number.isFinite(b), "scores are finite");
});

//
// 4) CTR with zero priors: non-finite raw CTRs are clamped to zero
//
add_task(
  async function test_weightedSampleTopSites_ctr_nonfinite_clamped_to_zero() {
    const Worker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
    );

    const input = {
      features: ["ctr"],
      guid: ["gA", "gB"],
      clicks: [0, 5],
      impressions: [0, 0],
      alpha: 0,
      beta: 0,
      norms: { ctr: null },
      weights: { ctr: 1 },
    };

    const out = await Worker.weightedSampleTopSites(input);

    const a = out.score_map.gA.ctr;
    const b = out.score_map.gB.ctr;

    Assert.ok(Number.isFinite(a) && Number.isFinite(b), "scores stay finite");
    Assert.equal(a, 0, "0/0 CTR is clamped to zero");
    Assert.equal(b, 0, "infinite CTR is clamped to zero");
  }
);

//
// 5) CTR running norm: prior norm influences (mean,var) and persists
//
add_task(async function test_weightedSampleTopSites_ctr_with_prior_norm() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );

  const prior = { beta: 1e-3, mean: 0.3, var: 1.0 }; // seeded running stats
  const input = {
    features: ["ctr"],
    guid: ["x", "y"],
    clicks: [3, 0],
    impressions: [10, 10], // raw ctr: x=(3+1)/(10+1+1), y=(0+1)/(10+1+1)
    alpha: 1,
    beta: 1,
    norms: { ctr: prior },
    weights: { ctr: 1 },
  };

  const out = await Worker.weightedSampleTopSites(input);

  Assert.ok(out.norms.ctr, "ctr norm returned");
  Assert.notEqual(out.norms.ctr.mean, prior.mean, "running mean updated");
  Assert.greater(out.norms.ctr.var, 0, "variance positive");

  const x = out.score_map.x.ctr;
  const y = out.score_map.y.ctr;
  Assert.greater(x, y, "higher ctr ranks higher under prior normalization");
});

function prefsFor(features, extra = {}) {
  // Map every feature in FEATURE_META to a weight; default 0, chosen ones 100.
  const baseWeights = {
    thom_weight: 0,
    frec_weight: 0,
    hour_weight: 0,
    daily_weight: 0,
    bmark_weight: 0,
    rece_weight: 0,
    freq_weight: 0,
    refre_weight: 0,
    open_weight: 0,
    unid_weight: 0,
    freq2_weight: 0,
    ptyped_weight: 0,
    plink_weight: 0,
    pbmark_weight: 0,
    pother_weight: 0,
    ctr_weight: 0,
    bias_weight: 100,
  };
  for (const f of features) {
    const key = {
      thom: "thom_weight",
      frec: "frec_weight",
      hour: "hour_weight",
      daily: "daily_weight",
      bmark: "bmark_weight",
      rece: "rece_weight",
      freq: "freq_weight",
      refre: "refre_weight",
      open: "open_weight",
      unid: "unid_weight",
      freq2: "freq2_weight",
      ptyped: "ptyped_weight",
      plink: "plink_weight",
      pbmark: "pbmark_weight",
      pother: "pother_weight",
      ctr: "ctr_weight",
      bias: "bias_weight",
    }[f];
    if (key) {
      baseWeights[key] = 100;
    }
  }

  return {
    trainhopConfig: {
      smartShortcuts: {
        enabled: true,
        features,
        // make training a no-op for determinism
        eta: 0,
        click_bonus: 10,
        positive_prior: 1,
        negative_prior: 1,
        ...baseWeights,
        ...extra,
      },
    },
  };
}

function stubDB(sinon, NewTabUtils, nowFixed) {
  return sinon
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .callsFake(async (sql, opts) => {
      const s = String(sql);

      // Latest interactions by position (getLatestInteractions). It passes
      // `columns`, so executePlacesQuery returns objects keyed by name.
      if (opts?.columns?.includes("position")) {
        return [
          { guid: "g1", position: 0, clicks: 1, impressions: 3 },
          { guid: "g1", position: 9, clicks: 0, impressions: 2 },
          { guid: "g2", position: 1, clicks: 0, impressions: 4 },
        ];
      }

      // Bookmarks
      if (s.includes("FROM moz_bookmarks")) {
        return [
          ["g1", 1],
          ["g2", 0],
          ["g3", 0],
        ];
      }

      // Visit counts
      if (s.includes("COALESCE(p.visit_count")) {
        return [
          ["g1", 20],
          ["g2", 10],
          ["g3", 5],
        ];
      }

      // Last 10 visits (guid, visit_date_us, visit_type, resolved_type)
      if (s.includes("LIMIT 10") && s.includes("ORDER BY vv.visit_date DESC")) {
        const us = ms => Math.round(ms * 1000);
        const day = 864e5;
        return [
          ["g1", us(nowFixed), 2, 2], // typed now
          ["g1", us(nowFixed - day), 1, 1], // link
          ["g2", us(nowFixed - 2 * day), 6, 2], // redirect from typed
          ["g3", us(nowFixed - 10 * day), 1, 1],
        ];
      }

      // Daily specific (guid, dow, count)
      if (
        s.includes("strftime('%w'") &&
        s.includes("GROUP BY place_ids.guid")
      ) {
        return [
          ["g1", 1, 3],
          ["g2", 1, 1],
        ];
      }

      // Daily all (dow, count)
      if (s.includes("strftime('%w'") && !s.includes("place_ids.guid")) {
        return [
          [0, 10],
          [1, 20],
          [2, 15],
          [3, 12],
          [4, 8],
          [5, 5],
          [6, 4],
        ];
      }

      // Hourly specific (guid, hour, count)
      if (
        s.includes("strftime('%H'") &&
        s.includes("GROUP BY place_ids.guid")
      ) {
        return [
          ["g1", 9, 5],
          ["g2", 10, 1],
        ];
      }

      // Hourly all (hour, count)
      if (s.includes("strftime('%H'") && !s.includes("place_ids.guid")) {
        return Array.from({ length: 24 }, (_, h) => [
          h,
          h >= 8 && h <= 18 ? 10 : 2,
        ]);
      }

      // Shortcut interactions (clicks/imps aggregation over 2 months)
      if (
        s.includes("moz_newtab_shortcuts_interaction") &&
        s.includes("SUM(")
      ) {
        return [
          ["g1", 5, 10], // clicks, imps
          ["g2", 1, 10],
          ["g3", 0, 0],
        ];
      }

      // Sticky-clicks helper (only in its dedicated test)
      if (s.includes("ROW_NUMBER()") && s.includes("tile_position")) {
        // Shape: [guid, position|null]
        return [
          ["g1", 3],
          ["g2", null],
          ["g3", null],
        ];
      }

      return [];
    });
}

add_task(async function test_rankTopSites_feature_matrix() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const { sinon } = ChromeUtils.importESModule(
    "resource://testing-common/Sinon.sys.mjs"
  );
  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  const nowFixed = Date.UTC(2025, 0, 1, 12, 0, 0);
  const clock = sandbox.useFakeTimers({ now: nowFixed });

  // provider under test
  const provider = new Ranker.RankShortcutsProvider();
  attachLocalWorker(provider, Worker);

  // cache stubs: keep simple but real-ish
  const fakeCache = {
    weights: {},
    init_weights: {},
    norms: null,
    score_map: { g1: { final: 0 }, g2: { final: 0 }, g3: { final: 0 } },
    time_last_update: 0,
  };
  sandbox.stub(provider.sc_obj, "get").resolves(fakeCache);
  sandbox.stub(provider.sc_obj, "set").resolves();

  const dbStub = stubDB(sandbox, NewTabUtils, nowFixed);

  // input topsites
  const topsites = [
    { guid: "g1", url: "https://g1", frecency: 100 },
    { guid: "g2", url: "https://g2", frecency: 10 },
    { guid: "g3", url: "https://g3", frecency: 1 },
    { url: "https://no-guid" }, // should remain last
  ];

  // build feature lists
  const ALL = [
    "thom",
    "frec",
    "hour",
    "daily",
    "bmark",
    "rece",
    "freq",
    "refre",
    "unid",
    "freq2",
    "ptyped",
    "plink",
    "pbmark",
    "pother",
    "ctr",
    "bias",
  ];
  const singles = ALL.map(f => [f]);
  const pairs = [
    ["frec", "bias"],
    ["thom", "bias"],
    ["ctr", "bias"],
    ["bmark", "bias"],
    ["rece", "freq"],
  ];
  const triples = [
    ["frec", "thom", "bias"],
    ["rece", "freq", "refre"],
    ["freq2", "ptyped", "plink"],
  ];

  const cases = [...singles, ...pairs, ...triples];

  for (const features of cases) {
    const prefs = prefsFor(features);
    const out = await provider.rankTopSites(topsites, prefs, {
      isStartup: true,
    });

    // basic shape assertions
    Assert.ok(Array.isArray(out), `(${features}) returns array`);
    Assert.equal(out.length, topsites.length, `(${features}) length stable`);
    Assert.equal(
      out[out.length - 1].url,
      "https://no-guid",
      `(${features}) no-guid item is last`
    );

    // permutation check for guided items
    const inGuids = topsites
      .filter(x => x.guid)
      .map(x => x.guid)
      .sort();
    const outGuids = out
      .filter(x => x.guid)
      .map(x => x.guid)
      .sort();
    Assert.deepEqual(outGuids, inGuids, `(${features}) guids preserved`);
  }

  Assert.greater(dbStub.callCount, 0, "DB stub used at least once");
  clock.restore();
  sandbox.restore();
});

add_task(function test_roundNum_precision_and_edge_cases() {
  const { roundNum } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );

  Assert.equal(
    roundNum(1.23456789),
    1.235,
    "roundNum rounds to four significant digits by default"
  );
  Assert.equal(
    roundNum(987.65, 2),
    990,
    "roundNum respects the requested precision"
  );
  Assert.equal(
    roundNum(5e-7),
    0,
    "roundNum clamps magnitudes smaller than eps to zero"
  );
  Assert.equal(
    roundNum(-5e-7),
    0,
    "roundNum clamps small negative magnitudes to zero"
  );
  Assert.equal(
    roundNum(5e-7, 4, 1e-9),
    5e-7,
    "roundNum uses the provided eps override when keeping small values"
  );
  Assert.strictEqual(
    roundNum(Number.POSITIVE_INFINITY),
    Number.POSITIVE_INFINITY,
    "roundNum leaves non-finite numbers unchanged"
  );
  Assert.ok(Number.isNaN(roundNum(NaN)), "roundNum returns NaN for NaN");
  const sentinel = { foo: "bar" };
  Assert.strictEqual(
    roundNum(sentinel),
    sentinel,
    "roundNum returns non-number inputs unchanged"
  );
});

add_task(function test_gateRuntimeConfigByEngagement_gates_below_thresholds() {
  const { gateRuntimeConfigByEngagement } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );

  const runtimeConfig = {
    eta: 0.003,
    weights: { thom: 0.4, frec: 0.6, bias: 1 },
  };
  const gated = gateRuntimeConfigByEngagement(
    runtimeConfig,
    {
      min_exp_clicks: 3,
      min_exp_impressions: 10,
    },
    {
      clicks: [1, 1],
      impressions: [5, 4],
    }
  );

  Assert.equal(gated.eta, 0, "eta is disabled below the thresholds");
  Assert.equal(gated.weights.thom, 0, "thom is disabled below the thresholds");
  Assert.equal(
    gated.weights.frec,
    runtimeConfig.weights.frec,
    "other weights are preserved"
  );
  Assert.equal(runtimeConfig.eta, 0.003, "input eta is not mutated");
  Assert.equal(
    runtimeConfig.weights.thom,
    0.4,
    "input weights are not mutated"
  );
});

add_task(
  function test_gateRuntimeConfigByEngagement_preserves_values_at_threshold() {
    const { gateRuntimeConfigByEngagement } = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
    );

    const runtimeConfig = {
      eta: 0.0025,
      weights: { thom: 0.25, frec: 0.75 },
    };
    const gated = gateRuntimeConfigByEngagement(
      runtimeConfig,
      {
        min_exp_clicks: 2,
        min_exp_impressions: 7,
      },
      {
        clicks: [1, 1],
        impressions: [3, 4],
      }
    );

    Assert.strictEqual(
      gated,
      runtimeConfig,
      "runtime config stays unchanged once both thresholds are met"
    );
  }
);

add_task(function test_gateRuntimeConfigByEngagement_defaults_and_noop_cases() {
  const { gateRuntimeConfigByEngagement } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );

  Assert.strictEqual(
    gateRuntimeConfigByEngagement(
      { weights: { frec: 1 } },
      {},
      { clicks: [1], impressions: [1] }
    ).weights.frec,
    1,
    "weight sets without thom are left alone"
  );

  const noGatingTargets = { click_bonus: 1 };
  Assert.strictEqual(
    gateRuntimeConfigByEngagement(noGatingTargets),
    noGatingTargets,
    "configs without eta or weights are left alone"
  );

  const gated = gateRuntimeConfigByEngagement({
    eta: 0.1,
    weights: { thom: 0.5, frec: 0.5 },
  });
  Assert.equal(gated.eta, 0, "default thresholds gate eta");
  Assert.equal(gated.weights.thom, 0, "default thresholds gate thom");
});

function reorderGuids(currentGuids, previousOrder, numItems) {
  const { reorderFromAcceptedOrder } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const sites = currentGuids.map(guid => ({ guid }));
  return reorderFromAcceptedOrder(sites, previousOrder, numItems).map(
    site => site.guid
  );
}

add_task(function test_reorderFromAcceptedOrder_top_site_missing() {
  Assert.deepEqual(
    reorderGuids(
      ["b", "c", "d", "e", "f", "g"],
      ["a", "b", "c", "d", "e", "f", "g"],
      4
    ),
    ["e", "b", "c", "d", "f", "g"],
    "the next best cached site fills the top slot and the rest stay put"
  );
});

add_task(function test_reorderFromAcceptedOrder_unchanged_input() {
  Assert.deepEqual(
    reorderGuids(["a", "b", "c", "d", "e"], ["d", "b", "e", "a", "c"], 3),
    ["d", "b", "e", "a", "c"],
    "the accepted order is kept, including the tail past the visible slots"
  );
});

add_task(function test_reorderFromAcceptedOrder_new_sites_queue_behind_cache() {
  Assert.deepEqual(
    reorderGuids(["new", "a", "c", "d"], ["a", "b", "c", "d"], 2),
    ["a", "c", "d", "new"],
    "a gap takes the cached tail before sites new since the last ranking"
  );
  Assert.deepEqual(
    reorderGuids(["new1", "new2", "b"], ["a", "b", "c"], 2),
    ["new1", "b", "new2"],
    "new sites fill gaps in input order once the cached tail runs out"
  );
});

add_task(function test_reorderFromAcceptedOrder_fewer_sites_than_slots() {
  Assert.deepEqual(
    reorderGuids(["c"], ["a", "b", "c"], 3),
    ["c"],
    "unfillable gaps are dropped rather than left as holes"
  );
});

add_task(function test_reorderFromAcceptedOrder_without_numItems() {
  Assert.deepEqual(
    reorderGuids(["a", "c", "new"], ["c", "b", "a"]),
    ["c", "new", "a"],
    "without numItems the whole accepted order is frozen"
  );
});

add_task(function test_reorderFromAcceptedOrder_uses_current_site_objects() {
  const { reorderFromAcceptedOrder } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const current = [
    { guid: "a", title: "fresh a" },
    { guid: "b", title: "fresh b" },
  ];
  const [first, second] = reorderFromAcceptedOrder(current, ["b", "a"], 2);
  Assert.strictEqual(first, current[1], "returns the current site objects");
  Assert.strictEqual(second, current[0], "returns the current site objects");
});

add_task(async function test_rankTopSites_old_rollout_payload_keeps_weights() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  try {
    // A rollout payload from before the feature sets were split: only the
    // single `features` list is set.
    const oldPayload = {
      enabled: true,
      telem: false,
      force_log: true,
      eta: 10,
      click_bonus: 20,
      positive_prior: 1,
      negative_prior: 1000,
      sticky_numimps: 0,
      min_exp_clicks: 10,
      min_exp_impressions: 1000,
      features: ["thom", "rece", "freq", "bmark", "ctr"],
      frec_weight: 0,
      thom_weight: 181,
      hour_weight: 0,
      daily_weight: 0,
      bmark_weight: 0,
      rece_weight: 466,
      freq_weight: 200,
      refre_weight: 0,
      open_weight: 0,
      unid_weight: 0,
      ctr_weight: 954,
      bias_weight: 0,
    };
    const { features } = oldPayload;
    // The cache as the old code wrote it: flat keys, learned weights that have
    // moved away from the payload's initial weights, and `final` scores.
    const initWeights = {
      thom: 1.81,
      rece: 4.66,
      freq: 2,
      bmark: 0,
      ctr: 9.54,
    };
    const learnedWeights = {
      thom: 1.5,
      rece: 4.2,
      freq: 2.3,
      bmark: 0.4,
      ctr: 9,
    };
    const oldCache = {
      weights: { ...learnedWeights },
      init_weights: { ...initWeights },
      norms: Object.fromEntries(features.map(f => [f, null])),
      score_map: { a: { final: 1 }, b: { final: 0 } },
      time_last_update: Math.floor(Date.now() / 1000) - 60,
    };

    const provider = new Ranker.RankShortcutsProvider();
    sandbox.stub(provider.sc_obj, "get").resolves(structuredClone(oldCache));
    sandbox.stub(provider.sc_obj, "set").resolves();
    sandbox
      .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
      .resolves([]);
    sandbox.stub(provider, "getLatestInteractions").resolves({});
    sandbox.stub(provider, "fetchRefreFeatures").resolves({
      rece: { a: 1, b: 0 },
      freq: { a: 1, b: 0 },
    });
    let learningInput;
    let rankingInput;
    provider._rankShortcutsWorker = {
      async post(method, [input]) {
        if (method === "updateWeights") {
          learningInput = structuredClone(input);
          return input.weights;
        }
        if (method === "weightedSampleTopSites") {
          rankingInput = structuredClone(input);
          return {
            norms: input.norms,
            score_map: {
              a: { training: 0.2, ranking: 0.2 },
              b: { training: 0.8, ranking: 0.8 },
            },
          };
        }
        throw new Error(`unexpected worker method: ${method}`);
      },
    };

    const onRankedSnapshot = sandbox.spy();
    const result = await provider.rankTopSites(
      [
        { guid: "a", url: "https://a.com", frecency: 100 },
        { guid: "b", url: "https://b.com", frecency: 10 },
      ],
      { trainhopConfig: { smartShortcuts: oldPayload } },
      { isStartup: false, numItems: 2, onRankedSnapshot }
    );

    Assert.deepEqual(
      result.map(site => site.guid),
      ["b", "a"],
      "the old payload still ranks by score"
    );
    Assert.deepEqual(
      learningInput.weights,
      learnedWeights,
      "learning continues from the learned weights instead of re-initializing"
    );
    Assert.deepEqual(
      learningInput.features,
      features,
      "the old features list is used for training"
    );
    Assert.deepEqual(
      rankingInput.features,
      features,
      "the old features list is used for computing features"
    );
    Assert.deepEqual(
      rankingInput.ranking_features,
      features,
      "the old features list is used for ranking"
    );
    Assert.deepEqual(
      rankingInput.weights,
      { ...learnedWeights, thom: 0 },
      "ranking uses the learned weights, with thom gated as before"
    );

    Assert.ok(onRankedSnapshot.calledOnce, "a snapshot is proposed");
    const [snapshot] = onRankedSnapshot.firstCall.args;
    Assert.deepEqual(
      snapshot.weights,
      learnedWeights,
      "learned weights are kept in the snapshot"
    );
    Assert.deepEqual(
      snapshot.init_weights,
      initWeights,
      "initial weights are unchanged, so nothing was re-initialized"
    );
  } finally {
    sandbox.restore();
  }
});

/**
 * Runs testFn with a provider that ranks sites "a" and "b" through the real
 * worker functions. Site "a" is bookmarked and has rece 1, freq 0; site "b"
 * the reverse.
 *
 * @param {object} options
 * @param {object} [options.cache] Persisted shortcut cache.
 * @param {object} [options.interactions] guid -> { clicks, impressions } since
 *   the last weight update.
 * @param {Function} testFn Receives { Ranker, provider, rank, workerInputs,
 *   bookmarkQueries }. rank(smartShortcuts, options) ranks with that trainhop
 *   config and resolves to { sites, snapshot }. workerInputs maps each worker
 *   method to the input of its latest call.
 */
async function withLocalRanking({ cache = {}, interactions = {} }, testFn) {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  try {
    const execStub = sandbox
      .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
      .callsFake(async sql =>
        sql.includes("moz_bookmarks") ? [["a", 1]] : []
      );
    const provider = new Ranker.RankShortcutsProvider();
    sandbox.stub(provider.sc_obj, "get").resolves(structuredClone(cache));
    sandbox.stub(provider.sc_obj, "set").resolves();
    sandbox.stub(provider, "getLatestInteractions").resolves(interactions);
    sandbox.stub(provider, "fetchRefreFeatures").resolves({
      rece: { a: 1, b: 0 },
      freq: { a: 0, b: 1 },
      refre: null,
      unid: null,
    });
    const workerInputs = {};
    provider._rankShortcutsWorker = {
      async post(method, [input]) {
        workerInputs[method] = structuredClone(input);
        return Worker[method](input);
      },
    };
    const rank = async (smartShortcuts, options = {}) => {
      let snapshot;
      const sites = await provider.rankTopSites(
        [
          { guid: "a", url: "https://a.com", frecency: 10 },
          { guid: "b", url: "https://b.com", frecency: 1 },
        ],
        {
          trainhopConfig: {
            smartShortcuts: {
              enabled: true,
              min_exp_clicks: 0,
              min_exp_impressions: 0,
              ...smartShortcuts,
            },
          },
        },
        {
          isStartup: false,
          numItems: 2,
          onRankedSnapshot: proposed => {
            snapshot = proposed;
          },
          ...options,
        }
      );
      return { sites, snapshot };
    };
    const bookmarkQueries = () =>
      execStub.getCalls().filter(call => call.args[0].includes("moz_bookmarks"))
        .length;
    await testFn({ Ranker, provider, rank, workerInputs, bookmarkQueries });
  } finally {
    sandbox.restore();
  }
}

const sortedKeys = obj => Object.keys(obj ?? {}).sort();

add_task(
  async function test_rankTopSites_adding_feature_keeps_learned_weights() {
    const learned = { rece: 3, freq: 1.5 };
    const init = { rece: 466 / 100, freq: 200 / 100 };
    const config = {
      features: ["rece", "freq", "ctr"],
      rece_weight: 466,
      freq_weight: 200,
      ctr_weight: 954,
    };

    await withLocalRanking(
      { cache: { weights: learned, init_weights: init } },
      async ({ rank, workerInputs }) => {
        const { snapshot } = await rank(config);
        Assert.deepEqual(
          workerInputs.updateWeights.weights,
          { ...learned, ctr: 954 / 100 },
          "learning keeps the learned weights and starts the new feature at its initial weight"
        );
        Assert.deepEqual(
          snapshot.init_weights,
          { ...init, ctr: 954 / 100 },
          "the new feature's initial weight is recorded"
        );
      }
    );

    await withLocalRanking(
      { cache: { weights: learned, init_weights: init } },
      async ({ rank, workerInputs }) => {
        await rank({ ...config, rece_weight: 500 });
        Assert.deepEqual(
          workerInputs.updateWeights.weights,
          { rece: 5, freq: 2, ctr: 954 / 100 },
          "changing an existing initial weight still resets every weight"
        );
      }
    );

    await withLocalRanking(
      {
        cache: {
          weights: { ...learned, ctr: 8 },
          init_weights: { ...init, ctr: 954 / 100 },
        },
      },
      async ({ provider, rank, workerInputs }) => {
        const { snapshot } = await rank({
          ...config,
          features: ["rece", "freq"],
        });
        Assert.deepEqual(
          workerInputs.updateWeights.features,
          ["rece", "freq"],
          "a removed feature is not trained"
        );
        Assert.equal(
          snapshot.weights.ctr,
          8,
          "a removed feature's weight is kept"
        );

        provider._acceptedCache = snapshot;
        await rank(config);
        Assert.deepEqual(
          workerInputs.updateWeights.weights,
          { ...learned, ctr: 8 },
          "re-adding it with the same initial weight resumes its learned weight"
        );
      }
    );
  }
);

add_task(async function test_rankTopSites_split_feature_lists() {
  await withLocalRanking(
    {},
    async ({ rank, workerInputs, bookmarkQueries }) => {
      const { sites, snapshot } = await rank({
        telem: true,
        training_features: ["rece"],
        ranking_features: ["rece", "freq"],
        reporting_features: ["rece", "freq", "bmark", "training", "ranking"],
        rece_weight: 100,
        freq_weight: 300,
      });
      const ranked = workerInputs.weightedSampleTopSites;
      Assert.deepEqual(
        [...ranked.features].sort(),
        ["bmark", "freq", "rece"],
        "features from every list are computed"
      );
      Assert.deepEqual(ranked.training_features, ["rece"]);
      Assert.deepEqual(ranked.ranking_features, ["rece", "freq"]);
      Assert.deepEqual(
        workerInputs.updateWeights.features,
        ["rece"],
        "only training features are learned"
      );
      Assert.equal(
        bookmarkQueries(),
        1,
        "a reporting-only feature is still fetched"
      );
      Assert.deepEqual(
        sortedKeys(snapshot.weights),
        ["freq", "rece"],
        "a reporting-only feature has no weight"
      );
      for (const g of ["a", "b"]) {
        const s = snapshot.score_map[g];
        Assert.equal(s.training, s.rece, `${g} training uses rece only`);
        Assert.equal(
          s.ranking,
          s.rece + 3 * s.freq,
          `${g} ranking uses rece and freq, not the reporting-only bmark`
        );
      }
      Assert.greaterOrEqual(
        snapshot.score_map[sites[0].guid].ranking,
        snapshot.score_map[sites[1].guid].ranking,
        "sites are sorted by the ranking score"
      );
      for (const site of sites) {
        Assert.deepEqual(
          sortedKeys(site.scores),
          ["bmark", "freq", "ranking", "rece", "training"],
          `${site.guid} reports the reporting features' scores`
        );
        Assert.deepEqual(
          sortedKeys(site.weights),
          ["freq", "rece"],
          `${site.guid} reports weights only for reported features that have one`
        );
      }
    }
  );
});

add_task(async function test_rankTopSites_ctr2_and_visit_rate_feature_lists() {
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  await withLocalRanking(
    { interactions: { b: { clicks: 1, impressions: 1 } } },
    async ({ provider, rank, workerInputs }) => {
      const query = NewTabUtils.activityStreamProvider.executePlacesQuery;
      const visitsQuery = query
        .withArgs(sinon.match("eligible_visits"))
        .resolves([["b", 0.75, 0.25]]);
      const ctr2Query = query
        .withArgs(sinon.match("exp(-:decay"))
        .resolves([["b", 2, 10]]);
      const base = {
        telem: true,
        training_features: ["rece"],
        ranking_features: ["rece"],
        reporting_features: ["rece", "training", "ranking"],
      };
      const { snapshot: baseline } = await rank(base);
      Assert.ok(
        visitsQuery.notCalled,
        "Unselected visit rates are not fetched"
      );
      Assert.ok(ctr2Query.notCalled, "Unselected CTR2 is not fetched");
      await rank({
        ...base,
        reporting_features: [
          ...base.reporting_features,
          "follow_on_rate",
          "redirect_dead_end_rate",
        ],
      });
      Assert.ok(visitsQuery.calledOnce, "Both rates share one Places query");

      for (const feature of [
        "follow_on_rate",
        "redirect_dead_end_rate",
        "ctr2",
      ]) {
        const featureQuery = feature === "ctr2" ? ctr2Query : visitsQuery;
        for (const role of ["training", "ranking", "reporting"]) {
          const featureList = `${role}_features`;
          const context = `${feature} in ${featureList}`;
          const config = {
            ...base,
            [featureList]: [...base[featureList], feature],
            [`${feature}_weight`]: 200,
          };
          const previousQueries = featureQuery.callCount;
          const { sites, snapshot } = await rank(config);
          Assert.equal(
            featureQuery.callCount,
            previousQueries + 1,
            `${context} fetches the feature once`
          );
          Assert.deepEqual(
            workerInputs.weightedSampleTopSites.features,
            ["rece", feature],
            context
          );
          Assert.deepEqual(
            workerInputs.updateWeights.features,
            config.training_features,
            context
          );
          Assert.equal(
            snapshot.weights[feature],
            role === "reporting" ? undefined : 2,
            context
          );
          Assert.greater(
            snapshot.score_map.b[feature],
            snapshot.score_map.a[feature],
            context
          );
          for (const { guid, scores } of sites) {
            const score = snapshot.score_map[guid];
            Assert.ok(Number.isFinite(score[feature]), context);
            Assert.equal(
              Object.hasOwn(scores, feature),
              role === "reporting",
              context
            );
            if (role === "reporting") {
              Assert.ok(Number.isFinite(scores[feature]), context);
            }
            for (const scoreType of ["training", "ranking"]) {
              Assert.equal(
                score[scoreType],
                baseline.score_map[guid][scoreType] +
                  (role === scoreType ? 2 * score[feature] : 0),
                `${context} produces the expected ${scoreType} score`
              );
            }
          }
          if (role !== "reporting") {
            const { snapshot: withoutTelemetry } = await rank({
              ...config,
              telem: false,
            });
            Assert.equal(
              featureQuery.callCount,
              previousQueries + 2,
              `${context} still fetches the feature with telemetry disabled`
            );
            Assert.deepEqual(
              withoutTelemetry.score_map,
              snapshot.score_map,
              `${context} produces the same scores with telemetry disabled`
            );
          }
          if (role === "training") {
            provider._acceptedCache = snapshot;
            const { snapshot: trained } = await rank(config);
            provider._acceptedCache = null;
            Assert.ok(Number.isFinite(trained.weights[feature]), context);
            Assert.notEqual(trained.weights[feature], 2, `${context} learns`);
          }
        }
      }
    }
  );
});

add_task(async function test_rankTopSites_reporting_score_keys() {
  const config = {
    telem: true,
    features: ["rece", "freq"],
    rece_weight: 100,
    freq_weight: 100,
  };

  await withLocalRanking(
    {},
    async ({ Ranker, provider, rank, workerInputs }) => {
      const { sites, snapshot } = await rank({
        ...config,
        reporting_features: ["rece", "training"],
      });
      Assert.deepEqual(
        [...workerInputs.weightedSampleTopSites.features].sort(),
        ["freq", "rece"],
        "score keys are never computed as features"
      );
      for (const stored of [
        snapshot.norms,
        snapshot.weights,
        snapshot.init_weights,
      ]) {
        Assert.deepEqual(
          sortedKeys(stored),
          ["freq", "rece"],
          "score keys get no norms or weights"
        );
      }
      for (const site of sites) {
        Assert.deepEqual(
          sortedKeys(site.scores),
          ["rece", "training"],
          `${site.guid} reports training but not the unlisted ranking score`
        );
        Assert.equal(
          site.scores.training,
          Ranker.roundNum(snapshot.score_map[site.guid].training),
          `${site.guid} reports the training score it was ranked with`
        );
        Assert.deepEqual(
          sortedKeys(site.weights),
          ["rece"],
          `${site.guid} reports no weight for a score key`
        );
      }

      provider._acceptedCache = snapshot;
      const reused = await rank(
        {
          ...config,
          reporting_features: ["rece", "training"],
          rerank_interval_ms: 1e9,
        },
        { reason: "SYSTEM_TICK" }
      );
      Assert.equal(reused.snapshot, undefined, "the accepted order is reused");
      Assert.deepEqual(
        sortedKeys(reused.sites[0].scores),
        ["rece", "training"],
        "a reused order reports the same score keys"
      );
    }
  );

  await withLocalRanking({}, async ({ rank }) => {
    const { sites } = await rank({
      ...config,
      reporting_features: ["ranking"],
    });
    Assert.deepEqual(
      sortedKeys(sites[0].scores),
      ["ranking"],
      "only the ranking score can be reported"
    );
    Assert.deepEqual(sites[0].weights, {}, "with no feature weights");
  });
});

add_task(async function test_rankTopSites_proposed_state_stays_isolated() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  const now = Date.now();
  sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .resolves([]);

  const provider = new Ranker.RankShortcutsProvider();
  attachLocalWorker(provider, Worker);
  sandbox.stub(provider.sc_obj, "get").resolves({});
  const setStub = sandbox.stub(provider.sc_obj, "set").resolves();

  // Expired priors and an old interaction timestamp, so a full ranking has
  // something to refresh in every field.
  const seed = {
    time_last_update: Math.floor(now / 1000) - 3600,
    hourly_seasonality: { pvec: new Array(24).fill(1 / 24), timestamp: 0 },
    daily_seasonality: { pvec: new Array(7).fill(1 / 7), timestamp: 0 },
    score_map: { g1: { final: 0 }, g2: { final: 0 } },
    ranked_state: { guids: ["g2", "g1"], lastRerank: now - 1000 },
  };
  const seedBefore = structuredClone(seed);
  provider._acceptedCache = seed;

  const onRankedSnapshot = sandbox.spy();
  const before = Date.now();
  await provider.rankTopSites(
    [
      { guid: "g1", url: "https://g1.com", frecency: 100 },
      { guid: "g2", url: "https://g2.com", frecency: 10 },
    ],
    {
      trainhopConfig: {
        smartShortcuts: {
          enabled: true,
          features: ["thom", "frec", "hour", "daily"],
        },
      },
    },
    { isStartup: false, numItems: 2, onRankedSnapshot }
  );
  const after = Date.now();
  // The module has its own Date, so timestamps are checked against the window
  // the ranking ran in rather than a faked clock.
  const ranDuring = (ms, msg) =>
    Assert.ok(ms >= before && ms <= after, `${msg} (${ms})`);

  Assert.deepEqual(seed, seedBefore, "the accepted cache is not mutated");
  Assert.ok(setStub.notCalled, "nothing is persisted before acceptance");
  Assert.ok(onRankedSnapshot.calledOnce, "a snapshot is proposed");

  const [snapshot] = onRankedSnapshot.firstCall.args;
  Assert.notStrictEqual(snapshot, seed, "the proposal is a separate object");
  Assert.ok(
    snapshot.time_last_update >= Math.floor(before / 1000) &&
      snapshot.time_last_update <= Math.floor(after / 1000),
    "the proposal consumes interactions up to now"
  );
  ranDuring(
    snapshot.hourly_seasonality.timestamp,
    "the proposal carries a fresh hourly prior"
  );
  ranDuring(
    snapshot.daily_seasonality.timestamp,
    "the proposal carries a fresh daily prior"
  );
  Assert.ok(snapshot.weights, "the proposal carries weights");
  Assert.deepEqual(
    Object.keys(snapshot.score_map).sort(),
    ["g1", "g2"],
    "the proposal carries fresh scores"
  );
  ranDuring(
    snapshot.ranked_state.lastRerank,
    "the proposal records the rerank time"
  );

  sandbox.restore();
});

add_task(async function test_commitSnapshot_writes_in_order() {
  const { RankShortcutsProvider } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const sandbox = sinon.createSandbox();
  const provider = new RankShortcutsProvider();
  const writeA = Promise.withResolvers();
  const writeB = Promise.withResolvers();
  const setStub = sandbox.stub(provider.sc_obj, "set");
  setStub.onFirstCall().returns(writeA.promise);
  setStub.onSecondCall().returns(writeB.promise);
  const flush = () => new Promise(resolve => executeSoon(resolve));

  const a = { id: "a" };
  const b = { id: "b" };
  const committedA = provider.commitSnapshot(a);
  await flush();
  Assert.ok(
    setStub.calledOnceWithExactly("snapshot", a),
    "the first snapshot starts writing"
  );

  const committedB = provider.commitSnapshot(b);
  Assert.strictEqual(
    provider._acceptedCache,
    b,
    "the newest snapshot is accepted in memory right away"
  );
  await flush();
  Assert.ok(setStub.calledOnce, "the second write waits for the first");

  writeA.resolve();
  await committedA;
  await flush();
  Assert.ok(setStub.calledTwice, "the second write starts after the first");
  Assert.deepEqual(
    setStub.secondCall.args,
    ["snapshot", b],
    "the newest snapshot is written last"
  );

  writeB.resolve();
  await committedB;

  sandbox.restore();
});

add_task(async function test_commitSnapshot_recovers_from_failed_write() {
  const { RankShortcutsProvider } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const sandbox = sinon.createSandbox();
  const provider = new RankShortcutsProvider();
  const writeA = Promise.withResolvers();
  const setStub = sandbox.stub(provider.sc_obj, "set");
  setStub.onFirstCall().returns(writeA.promise);
  setStub.onSecondCall().resolves();
  const flush = () => new Promise(resolve => executeSoon(resolve));

  const b = { id: "b" };
  const committedA = provider.commitSnapshot({ id: "a" });
  const committedB = provider.commitSnapshot(b);
  await flush();

  writeA.reject(new Error("disk full"));
  await Assert.rejects(
    committedA,
    /disk full/,
    "a failed write rejects the promise for that snapshot"
  );
  await committedB;

  Assert.ok(setStub.calledTwice, "the next write still runs");
  Assert.deepEqual(
    setStub.secondCall.args,
    ["snapshot", b],
    "the next snapshot is persisted"
  );
  Assert.strictEqual(
    provider._acceptedCache,
    b,
    "the newest snapshot is accepted"
  );

  sandbox.restore();
});

add_task(async function test_rankTopSites_gates_runtime_thom_weight_and_eta() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const provider = new Ranker.RankShortcutsProvider();
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );

  await NewTabUtils.init();

  const sandbox = sinon.createSandbox();
  let weightedInput;
  let updateInput;
  const learnedWeights = { thom: 0.4, frec: 0.6, bias: 1 };
  const initialCache = {
    weights: { ...learnedWeights },
    init_weights: { ...learnedWeights },
    score_map: {
      a: { final: 0, thom: 0, frec: 0 },
      b: { final: 0, thom: 0, frec: 0 },
    },
    norms: null,
  };

  sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .resolves([
      ["a", 1, 80],
      ["b", 0, 80],
    ]);
  sandbox.stub(provider, "getLatestInteractions").resolves({});
  sandbox.stub(provider.sc_obj, "get").resolves(initialCache);
  const setStub = sandbox.stub(provider.sc_obj, "set").resolves();
  provider._rankShortcutsWorker = {
    post(method, args) {
      const [input] = args;
      if (method === "updateWeights") {
        updateInput = input;
        return { ...input.weights, ...learnedWeights };
      }
      if (method === "weightedSampleTopSites") {
        weightedInput = input;
        return {
          norms: {},
          score_map: {
            a: { training: 2, ranking: 2, thom: 1, frec: 1 },
            b: { training: 1, ranking: 1, thom: 0, frec: 0 },
          },
        };
      }
      throw new Error(`unexpected worker method: ${method}`);
    },
  };

  const onRankedSnapshot = sandbox.spy();
  await provider.rankTopSites(
    [
      { guid: "a", url: "https://a.com", frecency: 10 },
      { guid: "b", url: "https://b.com", frecency: 1 },
    ],
    {
      trainhopConfig: {
        smartShortcuts: {
          enabled: true,
          features: ["thom", "frec", "bias"],
          thom_weight: 40,
          frec_weight: 60,
          bias_weight: 100,
          min_exp_clicks: 2,
          min_exp_impressions: 200,
          eta: 30,
          click_bonus: 10,
        },
      },
    },
    { isStartup: true, onRankedSnapshot }
  );

  Assert.equal(updateInput.eta, 0, "learning receives gated eta");
  Assert.equal(weightedInput.weights.thom, 0, "ranking receives gated thom");
  Assert.equal(
    weightedInput.weights.frec,
    learnedWeights.frec,
    "non-thom ranking weights are preserved"
  );
  Assert.equal(
    onRankedSnapshot.firstCall.args[0].weights.thom,
    learnedWeights.thom,
    "proposed snapshot weights keep the learned thom value"
  );
  Assert.ok(
    setStub.notCalled,
    "ranking does not persist an unaccepted snapshot"
  );

  sandbox.restore();
});

add_task(async function test_rankShortcutsWorker() {
  const { BasePromiseWorker } = ChromeUtils.importESModule(
    "resource://gre/modules/PromiseWorker.sys.mjs"
  );
  const worker = new BasePromiseWorker(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.worker.mjs",
    { type: "module" }
  );
  Assert.deepEqual(
    await worker.post("sumNorm", [[1, 3]]),
    [0.25, 0.75],
    "the worker dispatches to RankShortcutsWorker"
  );
  worker.terminate();
});

add_task(async function test_fetchLast10VisitsByGuid_database() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  await PlacesUtils.history.clear();

  const now = Date.now();
  const visits = (url, count) =>
    Array.from({ length: count }, (_, i) => ({
      url,
      visitDate: (now - i * 60000) * 1000,
      transition:
        i % 2
          ? PlacesUtils.history.TRANSITION_TYPED
          : PlacesUtils.history.TRANSITION_LINK,
    }));
  const manyVisits = visits("https://many.example.com/", 12);
  const fewVisits = visits("https://few.example.com/", 3);
  await PlacesTestUtils.addVisits([...manyVisits, ...fewVisits]);

  const many = await PlacesUtils.history.fetch("https://many.example.com/");
  const few = await PlacesUtils.history.fetch("https://few.example.com/");
  const out = await Ranker.fetchLast10VisitsByGuid(
    [{ guid: many.guid }, { guid: few.guid }, { guid: "missingGuid0" }],
    "moz_historyvisits",
    "moz_places"
  );

  const expected = list =>
    list.map(v => ({
      visit_date_us: v.visitDate,
      visit_type: v.transition,
      resolved_type: v.transition,
    }));
  Assert.deepEqual(
    out[many.guid],
    expected(manyVisits.slice(0, 10)),
    "Only the 10 most recent visits, newest first"
  );
  Assert.deepEqual(
    out[few.guid],
    expected(fewVisits),
    "All the visits of a page with less than 10"
  );
  Assert.deepEqual(out.missingGuid0, [], "No visits for an unknown page");

  await PlacesUtils.history.clear();
});

add_task(async function test_seasonality_buckets_use_local_time() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  await PlacesUtils.history.clear();

  // 02:30 UTC is the previous evening in EST, so hour and day both differ.
  const visit = new Date();
  visit.setUTCDate(visit.getUTCDate() - 1);
  visit.setUTCHours(2, 30, 0, 0);
  const url = "https://tz.example.com/";
  await PlacesTestUtils.addVisits({ url, visitDate: visit.getTime() * 1000 });
  const { guid } = await PlacesUtils.history.fetch(url);
  const hist = "moz_historyvisits";
  const places = "moz_places";

  const expectHit = (bins, index, label) => {
    const expected = Array(bins.length).fill(0);
    expected[index] = 1;
    Assert.deepEqual(bins, expected, label);
  };
  expectHit(
    await Ranker.fetchHourlyVisitsAll(hist),
    visit.getHours(),
    "hourly all: local hour"
  );
  expectHit(
    (await Ranker.fetchHourlyVisitsSpecific([{ guid }], hist, places))[guid],
    visit.getHours(),
    "hourly specific: local hour"
  );
  expectHit(
    await Ranker.fetchDailyVisitsAll(hist),
    visit.getDay(),
    "daily all: local day"
  );
  expectHit(
    (await Ranker.fetchDailyVisitsSpecific([{ guid }], hist, places))[guid],
    visit.getDay(),
    "daily specific: local day"
  );

  await PlacesUtils.history.clear();
});

add_task(async function test_fetchLast10VisitsByGuid_resolves_redirects() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { TRANSITION_TYPED, TRANSITION_LINK, TRANSITION_REDIRECT_TEMPORARY } =
    PlacesUtils.history;
  await PlacesUtils.history.clear();

  const src = "https://src.example.com/";
  const dst = "https://dst.example.com/";
  const hop = "https://hop.example.com/";
  const link = "https://link.example.com/";
  await PlacesTestUtils.addVisits([
    { url: src, transition: TRANSITION_TYPED },
    { url: link, transition: TRANSITION_LINK },
  ]);
  await PlacesTestUtils.addVisits({
    url: dst,
    transition: TRANSITION_REDIRECT_TEMPORARY,
    referrer: src,
  });
  await PlacesTestUtils.addVisits({
    url: hop,
    transition: TRANSITION_REDIRECT_TEMPORARY,
    referrer: dst,
  });

  const guids = {};
  for (const url of [dst, hop, link]) {
    guids[url] = (await PlacesUtils.history.fetch(url)).guid;
  }
  const out = await Ranker.fetchLast10VisitsByGuid(
    Object.values(guids).map(guid => ({ guid })),
    "moz_historyvisits",
    "moz_places"
  );
  const only = url => {
    Assert.equal(out[guids[url]].length, 1, `one visit to ${url}`);
    return out[guids[url]][0];
  };

  Assert.equal(only(dst).visit_type, TRANSITION_REDIRECT_TEMPORARY);
  Assert.equal(
    only(dst).resolved_type,
    TRANSITION_TYPED,
    "A redirect target takes its source's type"
  );
  Assert.equal(
    only(hop).resolved_type,
    TRANSITION_REDIRECT_TEMPORARY,
    "Only one hop is resolved, as in frecency"
  );
  Assert.equal(
    only(link).resolved_type,
    TRANSITION_LINK,
    "A non-redirect keeps its own type"
  );

  await PlacesUtils.history.clear();
});

add_task(async function test_fetchVisitRatesByGuid_eligible_visits() {
  const { fetchVisitRatesByGuid } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const {
    TRANSITION_DOWNLOAD,
    TRANSITION_FRAMED_LINK,
    TRANSITION_LINK,
    TRANSITION_REDIRECT_TEMPORARY,
    TRANSITION_RELOAD,
  } = PlacesUtils.history;
  const url = "https://rates.example.com/";
  const entry = "https://entry.example.com/";
  let visitDate = Date.now() * 1000 - 60_000_000;
  const visit = (nextURL, transition = TRANSITION_LINK, referrer) =>
    PlacesTestUtils.addVisits({
      url: nextURL,
      transition,
      referrer,
      visitDate: (visitDate += 1_000_000),
    });

  await PlacesUtils.history.clear();
  try {
    await visit(url);
    await visit("https://first.example.com/", TRANSITION_LINK, url);
    await visit("https://second.example.com/", TRANSITION_LINK, url);
    await visit(url);
    await visit(url);
    await visit(
      "https://redirect-target.example.com/",
      TRANSITION_REDIRECT_TEMPORARY,
      url
    );
    await visit(entry);
    await visit(url, TRANSITION_REDIRECT_TEMPORARY, entry);
    await visit(url, TRANSITION_DOWNLOAD);
    await visit(url, TRANSITION_FRAMED_LINK);
    await visit(url, TRANSITION_RELOAD);

    const { guid } = await PlacesUtils.history.fetch(url);
    const rates = await fetchVisitRatesByGuid([{ guid }]);
    Assert.equal(
      rates.follow_on_rate[guid],
      1 / 3,
      "Two follow-ons count once for their source visit"
    );
    Assert.equal(
      rates.redirect_dead_end_rate[guid],
      1 / 3,
      "A redirect arrival without a follow-on counts while the outgoing hop is excluded"
    );

    for (let i = 0; i < 9; i++) {
      await visit(url);
    }
    await visit("https://recent-follow.example.com/", TRANSITION_LINK, url);
    await visit(url);
    await visit(
      "https://recent-redirect.example.com/",
      TRANSITION_REDIRECT_TEMPORARY,
      url
    );
    const recentRates = await fetchVisitRatesByGuid([{ guid }]);
    Assert.equal(
      recentRates.follow_on_rate[guid],
      1 / 10,
      "The last 10 eligible visits include one with a follow-on"
    );
    Assert.equal(
      recentRates.redirect_dead_end_rate[guid],
      1 / 10,
      "Skipping the outgoing hop brings an older redirect arrival into the window"
    );
  } finally {
    await PlacesUtils.history.clear();
  }
});

add_task(async function test_rankTopSites_visit_rates_are_finite() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const { TRANSITION_LINK, TRANSITION_REDIRECT_TEMPORARY } =
    PlacesUtils.history;
  const sandbox = sinon.createSandbox();
  await PlacesUtils.history.clear();
  try {
    const hop = "https://redirect.example.com/";
    const landing = "https://landing.example.com/";
    const followed = "https://followed.example.com/";
    await PlacesTestUtils.addVisits([hop, followed]);
    await PlacesTestUtils.addVisits({
      url: landing,
      transition: TRANSITION_REDIRECT_TEMPORARY,
      referrer: hop,
    });
    await PlacesTestUtils.addVisits({
      url: "https://destination.example.com/",
      transition: TRANSITION_LINK,
      referrer: followed,
    });

    const hopPage = await PlacesUtils.history.fetch(hop);
    const landingPage = await PlacesUtils.history.fetch(landing);
    const followedPage = await PlacesUtils.history.fetch(followed);
    const missingPage = { guid: "missingGuid0" };
    const features = ["follow_on_rate", "redirect_dead_end_rate"];
    const provider = new Ranker.RankShortcutsProvider();
    attachLocalWorker(provider, Worker);
    sandbox.stub(provider.sc_obj, "get").resolves({});
    sandbox.stub(provider, "getLatestInteractions").resolves({});
    const rank = async pages => {
      let snapshot;
      const sites = await provider.rankTopSites(
        pages.map(({ guid }) => ({ guid, frecency: 1 })),
        {
          trainhopConfig: {
            smartShortcuts: {
              enabled: true,
              telem: true,
              training_features: features,
              ranking_features: features,
              reporting_features: [...features, "training", "ranking"],
              follow_on_rate_weight: 100,
              redirect_dead_end_rate_weight: 100,
            },
          },
        },
        { onRankedSnapshot: value => (snapshot = value) }
      );
      for (const feature of features) {
        Assert.ok(Number.isFinite(snapshot.norms[feature].mean), feature);
        Assert.ok(Number.isFinite(snapshot.norms[feature].var), feature);
      }
      for (const { guid, scores } of sites) {
        for (const feature of [...features, "training", "ranking"]) {
          Assert.ok(
            Number.isFinite(snapshot.score_map[guid][feature]),
            feature
          );
          Assert.ok(Number.isFinite(scores[feature]), `Reported ${feature}`);
        }
      }
      return snapshot.score_map;
    };

    const zeroScores = await rank([hopPage, missingPage]);
    for (const { guid } of [hopPage, missingPage]) {
      for (const feature of features) {
        Assert.equal(zeroScores[guid][feature], 0, `Zero for ${feature}`);
      }
    }

    const scores = await rank([
      hopPage,
      missingPage,
      landingPage,
      followedPage,
    ]);
    for (const feature of features) {
      Assert.less(scores[hopPage.guid][feature], 0, `Normalized ${feature}`);
      Assert.equal(
        scores[hopPage.guid][feature],
        scores[missingPage.guid][feature]
      );
    }
    Assert.greater(scores[followedPage.guid].follow_on_rate, 0);
    Assert.greater(scores[landingPage.guid].redirect_dead_end_rate, 0);

    sandbox
      .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
      .callThrough()
      .withArgs(sinon.match("eligible_visits"))
      .resolves([
        [hopPage.guid, NaN, Infinity],
        [missingPage.guid, -Infinity, null],
      ]);
    Assert.deepEqual(
      await rank([hopPage, missingPage]),
      zeroScores,
      "Non-finite query results score the same as missing results"
    );
  } finally {
    sandbox.restore();
    await PlacesUtils.history.clear();
  }
});

const DWELL_DAY_MS = 24 * 60 * 60 * 1000;

async function addDwellViews(url, views, now) {
  const placeId = await PlacesTestUtils.getDatabaseValue("moz_places", "id", {
    url,
  });
  await PlacesUtils.withConnectionWrapper("test", async db => {
    for (const { ageDays, viewTime } of views) {
      const created_at = now - ageDays * DWELL_DAY_MS;
      await db.execute(
        `INSERT INTO moz_places_metadata
           (place_id, created_at, updated_at, total_view_time)
         VALUES (:placeId, :created_at, :created_at, :viewTime)`,
        { placeId, created_at, viewTime }
      );
    }
  });
}

async function setupDwellHistory() {
  const urls = {
    wwwPage: "https://www.dwell.example.com/a",
    page: "https://dwell.example.com/b",
    other: "https://other.example.com/",
    noViews: "https://noviews.example.com/",
  };
  await PlacesUtils.history.clear();
  await PlacesTestUtils.addVisits(Object.values(urls));
  const now = Date.now();
  await addDwellViews(
    urls.wwwPage,
    [
      { ageDays: 1, viewTime: 1000 },
      { ageDays: 2, viewTime: 3000 },
      { ageDays: 200, viewTime: 100000 },
    ],
    now
  );
  await addDwellViews(urls.page, [{ ageDays: 3, viewTime: 5000 }], now);
  await addDwellViews(urls.other, [{ ageDays: 4, viewTime: 7000 }], now);
  const guids = {};
  for (const [key, url] of Object.entries(urls)) {
    guids[key] = (await PlacesUtils.history.fetch(url)).guid;
  }
  const urlOf = Object.fromEntries(
    Object.entries(guids).map(([key, guid]) => [guid, urls[key]])
  );
  return { guids, urlOf };
}

function assertNear(actual, expected, message) {
  Assert.less(Math.abs(actual - expected), 1e-6, message);
}

add_task(async function test_fetchDwellPerView() {
  const { fetchDomainDwellPerView, fetchUrlDwellByGuid } =
    ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
    );
  try {
    const { guids, urlOf } = await setupDwellHistory();
    const missing = "missingGuid0";
    const topsites = [guids.wwwPage, guids.page, guids.noViews, missing].map(
      guid => ({ guid, url: urlOf[guid] })
    );
    const { url_dwell_per_view, domains } = await fetchUrlDwellByGuid(topsites);
    Assert.equal(
      url_dwell_per_view[guids.wwwPage],
      2000,
      "Views older than the lookback are excluded"
    );
    Assert.equal(url_dwell_per_view[guids.page], 5000);
    Assert.equal(url_dwell_per_view[guids.noViews], 0, "No views is 0");
    Assert.equal(url_dwell_per_view[missing], 0, "Unknown GUIDs are 0");
    Assert.equal(domains[guids.wwwPage], "dwell.example.com", "www. dropped");
    Assert.equal(domains[guids.page], domains[guids.wwwPage]);
    Assert.equal(domains[guids.noViews], "noviews.example.com");
    Assert.equal(domains[missing], null);

    const keys = [
      "dwell.example.com",
      "other.example.com",
      "noviews.example.com",
    ];
    Assert.deepEqual(
      await fetchDomainDwellPerView(keys),
      {
        "dwell.example.com": 3000,
        "other.example.com": 7000,
        "noviews.example.com": 0,
      },
      "Domains pool views across URLs with and without www."
    );
    Assert.deepEqual(
      await fetchDomainDwellPerView(["dwell.example.com"], 0),
      { "dwell.example.com": 3000 },
      "A half-life of 0 does not decay"
    );

    // Views 1, 2 and 3 days old weigh 1/2, 1/4 and 1/8 with a 1 day half-life.
    assertNear(
      (await fetchUrlDwellByGuid(topsites, 1)).url_dwell_per_view[
        guids.wwwPage
      ],
      (1000 / 2 + 3000 / 4) / (1 / 2 + 1 / 4),
      "URL dwell weights views by age"
    );
    assertNear(
      (await fetchDomainDwellPerView(["dwell.example.com"], 1))[
        "dwell.example.com"
      ],
      (1000 / 2 + 3000 / 4 + 5000 / 8) / (1 / 2 + 1 / 4 + 1 / 8),
      "Domain dwell weights views by age"
    );

    const fragment = "https://www.dwell.example.com/a#inbox";
    await PlacesTestUtils.addVisits(fragment);
    await addDwellViews(
      fragment,
      [{ ageDays: 1, viewTime: 100000 }],
      Date.now()
    );
    const fragmentGuid = (await PlacesUtils.history.fetch(fragment)).guid;
    const withFragment = await fetchUrlDwellByGuid([
      { guid: fragmentGuid, url: fragment },
      { guid: guids.page },
    ]);
    Assert.equal(
      withFragment.url_dwell_per_view[fragmentGuid],
      2000,
      "Views are looked up on the URL without its fragment"
    );
    Assert.equal(withFragment.domains[fragmentGuid], "dwell.example.com");
    Assert.equal(
      withFragment.url_dwell_per_view[guids.page],
      0,
      "A site without a URL is 0"
    );

    const many = "https://many.example.com/";
    await PlacesTestUtils.addVisits(many);
    await addDwellViews(
      many,
      [
        ...Array.from({ length: 10 }, (_, i) => ({
          ageDays: i + 1,
          viewTime: 1000,
        })),
        { ageDays: 11, viewTime: 100000 },
        { ageDays: 12, viewTime: 100000 },
      ],
      Date.now()
    );
    const manyGuid = (await PlacesUtils.history.fetch(many)).guid;
    Assert.equal(
      (await fetchUrlDwellByGuid([{ guid: manyGuid, url: many }]))
        .url_dwell_per_view[manyGuid],
      1000,
      "Only the 10 most recent views count"
    );

    const busy = "https://www.busy.example.com/";
    await PlacesTestUtils.addVisits(busy);
    const busyId = await PlacesTestUtils.getDatabaseValue("moz_places", "id", {
      url: busy,
    });
    const busyNow = Date.now();
    await PlacesUtils.withConnectionWrapper("test", async db => {
      await db.execute(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
         INSERT INTO moz_places_metadata
           (place_id, created_at, updated_at, total_view_time)
         SELECT :busyId, :busyNow - i * 1000, :busyNow - i * 1000, 1000 FROM n`,
        { busyId, busyNow }
      );
    });
    await addDwellViews(busy, [{ ageDays: 1, viewTime: 100000 }], busyNow);
    Assert.deepEqual(
      await fetchDomainDwellPerView(["busy.example.com"]),
      { "busy.example.com": 1000 },
      "Only the 500 most recent domain views count"
    );

    Assert.deepEqual(
      await fetchUrlDwellByGuid([]),
      { url_dwell_per_view: {}, domains: {} },
      "Empty topsites"
    );
    Assert.deepEqual(await fetchDomainDwellPerView([]), {}, "Empty domains");
  } finally {
    await PlacesUtils.history.clear();
  }
});

const DWELL_FEATURES = ["url_dwell_per_view", "domain_dwell_per_view"];
const DWELL_CONFIG = {
  telem: true,
  reporting_features: [...DWELL_FEATURES, "training", "ranking"],
};

async function withDwellRanking(testFn) {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const sandbox = sinon.createSandbox();
  try {
    const { guids, urlOf } = await setupDwellHistory();
    const query = sandbox.spy(
      NewTabUtils.activityStreamProvider,
      "executePlacesQuery"
    );
    const dwellQueries = () =>
      query.getCalls().filter(c => c.args[0].includes("moz_places_metadata"));
    const domainQueries = () =>
      dwellQueries().filter(c => c.args[0].includes("json_each(:revHosts)"));
    const lastDomainsFetched = () =>
      JSON.parse(domainQueries().at(-1).args[1].params.revHosts)
        .map(revHost => [...revHost.slice(0, -1)].reverse().join(""))
        .sort();
    const provider = new Ranker.RankShortcutsProvider();
    attachLocalWorker(provider, Worker);
    sandbox.stub(provider.sc_obj, "get").resolves({});
    sandbox.stub(provider, "getLatestInteractions").resolves({});
    const tiles = [guids.wwwPage, guids.page, guids.noViews];
    const rank = async (smartShortcuts, options = {}, guidList = tiles) => {
      let snapshot;
      const sites = await provider.rankTopSites(
        guidList.map(guid => ({ guid, url: urlOf[guid], frecency: 1 })),
        {
          trainhopConfig: {
            smartShortcuts: { enabled: true, ...smartShortcuts },
          },
        },
        {
          isStartup: false,
          onRankedSnapshot: value => (snapshot = value),
          ...options,
        }
      );
      return { sites, snapshot };
    };

    await testFn({
      guids,
      urlOf,
      tiles,
      provider,
      rank,
      dwellQueries,
      domainQueries,
      lastDomainsFetched,
    });
  } finally {
    sandbox.restore();
    await PlacesUtils.history.clear();
  }
}

add_task(async function test_rankTopSites_dwell_features() {
  await withDwellRanking(
    async ({
      guids,
      rank,
      dwellQueries,
      domainQueries,
      lastDomainsFetched,
    }) => {
      const defaults = await rank({});
      Assert.equal(dwellQueries().length, 0, "Not fetched by default");
      for (const feature of DWELL_FEATURES) {
        Assert.ok(
          !Object.hasOwn(defaults.snapshot.weights, feature),
          `${feature} has no weight by default`
        );
      }

      const config = DWELL_CONFIG;
      const before = Date.now();
      const { sites, snapshot } = await rank(config);
      Assert.equal(domainQueries().length, 1, "Domain dwell is fetched");
      Assert.deepEqual(lastDomainsFetched(), [
        "dwell.example.com",
        "noviews.example.com",
      ]);
      Assert.greaterOrEqual(snapshot.domain_dwell.timestamp, before);
      Assert.deepEqual(
        snapshot.domain_dwell,
        {
          dwell_per_view: {
            "dwell.example.com": 3000,
            "noviews.example.com": 0,
          },
          half_life_days: 0,
          timestamp: snapshot.domain_dwell.timestamp,
        },
        "Only the candidates' domains are cached"
      );
      for (const feature of DWELL_FEATURES) {
        Assert.ok(
          !Object.hasOwn(snapshot.weights, feature),
          `Reporting-only ${feature} gets no weight`
        );
        for (const { guid, scores } of sites) {
          Assert.ok(
            Number.isFinite(snapshot.score_map[guid][feature]),
            feature
          );
          Assert.ok(Number.isFinite(scores[feature]), `Reported ${feature}`);
        }
        Assert.greater(
          snapshot.score_map[guids.wwwPage][feature],
          snapshot.score_map[guids.noViews][feature],
          `${feature} scores views above no views`
        );
      }
      Assert.greater(
        snapshot.score_map[guids.page].url_dwell_per_view,
        snapshot.score_map[guids.wwwPage].url_dwell_per_view
      );
      Assert.equal(
        snapshot.score_map[guids.page].domain_dwell_per_view,
        snapshot.score_map[guids.wwwPage].domain_dwell_per_view,
        "Pages on the same domain share its dwell"
      );
    }
  );
});

add_task(async function test_rankTopSites_domain_dwell_cache() {
  await withDwellRanking(
    async ({
      guids,
      urlOf,
      tiles,
      provider,
      rank,
      dwellQueries,
      domainQueries,
      lastDomainsFetched,
    }) => {
      const config = DWELL_CONFIG;
      const before = Date.now();
      const { snapshot } = await rank(config);
      Assert.equal(domainQueries().length, 1, "Domain dwell is fetched");

      provider._acceptedCache = snapshot;
      const { snapshot: reused } = await rank(config);
      Assert.equal(domainQueries().length, 1, "Reused within a day");
      Assert.deepEqual(reused.domain_dwell, snapshot.domain_dwell);

      provider._acceptedCache = snapshot;
      const { snapshot: changed } = await rank(config, {}, [
        guids.wwwPage,
        guids.other,
      ]);
      Assert.equal(
        domainQueries().length,
        1,
        "A domain missing from a fresh cache is not fetched"
      );
      const { domain_dwell_per_view } = await provider.fetchDwellFeatures(
        [guids.wwwPage, guids.other].map(guid => ({ guid, url: urlOf[guid] })),
        new Set(["domain_dwell_per_view"]),
        structuredClone(snapshot),
        { isStartup: false },
        config
      );
      Assert.deepEqual(
        domain_dwell_per_view,
        { [guids.wwwPage]: 3000, [guids.other]: 0 },
        "A domain missing from a fresh cache scores 0"
      );
      Assert.equal(domainQueries().length, 1);
      Assert.deepEqual(
        changed.domain_dwell,
        snapshot.domain_dwell,
        "A fresh cache is kept as is"
      );

      provider._acceptedCache = {
        ...snapshot,
        domain_dwell: { ...snapshot.domain_dwell, timestamp: 0 },
      };
      const { snapshot: refreshed } = await rank(config);
      Assert.equal(domainQueries().length, 2, "Refetched once expired");
      Assert.deepEqual(lastDomainsFetched(), [
        "dwell.example.com",
        "noviews.example.com",
      ]);
      Assert.greaterOrEqual(refreshed.domain_dwell.timestamp, before);

      provider._acceptedCache = snapshot;
      const { snapshot: decayed } = await rank({
        ...config,
        dwell_half_life_days: 1,
      });
      Assert.equal(domainQueries().length, 3, "A new half-life refetches");
      Assert.equal(decayed.domain_dwell.half_life_days, 1);
      assertNear(
        decayed.domain_dwell.dwell_per_view["dwell.example.com"],
        (1000 / 2 + 3000 / 4 + 5000 / 8) / (1 / 2 + 1 / 4 + 1 / 8)
      );
      Assert.ok(
        dwellQueries()
          .slice(-2)
          .every(
            c => c.args[1].params.decay === Math.LN2 / (24 * 60 * 60 * 1000)
          ),
        "Both dwell queries use the half-life"
      );

      provider._acceptedCache = null;
      const { snapshot: startup } = await rank(config, { isStartup: true });
      Assert.equal(domainQueries().length, 3, "Not fetched at startup");
      Assert.equal(startup.domain_dwell, undefined);
      for (const guid of tiles) {
        Assert.equal(
          startup.score_map[guid].domain_dwell_per_view,
          0,
          "Missing domain dwell scores 0"
        );
      }
    }
  );
});

add_task(async function test_pruneShortcutInteractions() {
  const { pruneShortcutInteractions } = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  await PlacesUtils.history.clear();
  await PlacesTestUtils.addVisits("https://example.com/");
  const placeId = await PlacesTestUtils.getDatabaseValue("moz_places", "id", {
    url: "https://example.com/",
  });

  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = Date.now();
  await PlacesUtils.withConnectionWrapper("test", async db => {
    for (const age of [1, 60, 63]) {
      await db.execute(
        `INSERT INTO moz_newtab_shortcuts_interaction
           (place_id, event_type, timestamp_s, pinned, tile_position)
         VALUES (:placeId, 0, :timestamp_s, 0, 0)`,
        { placeId, timestamp_s: Math.round((now - age * DAY_MS) / 1000) }
      );
    }
  });

  await pruneShortcutInteractions(now);

  Assert.equal(
    await PlacesTestUtils.getDatabaseValue(
      "moz_newtab_shortcuts_interaction",
      "COUNT(*)"
    ),
    2,
    "Only interactions older than 62 days are removed"
  );

  await PlacesUtils.history.clear();
});

add_task(async function test_fetchShortcutInteractions_database() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  await PlacesUtils.history.clear();
  await PlacesTestUtils.addVisits([
    "https://counted.example.com/",
    "https://empty.example.com/",
  ]);
  const counted = await PlacesUtils.history.fetch(
    "https://counted.example.com/"
  );
  const empty = await PlacesUtils.history.fetch("https://empty.example.com/");
  const placeId = await PlacesTestUtils.getDatabaseValue("moz_places", "id", {
    guid: counted.guid,
  });

  const DAY_MS = 24 * 60 * 60 * 1000;
  const now = Date.now();
  await PlacesUtils.withConnectionWrapper("test", async db => {
    for (const [event_type, age] of [
      [1, 1],
      [0, 1],
      [0, 2],
      [1, 70],
      [0, 70],
    ]) {
      await db.execute(
        `INSERT INTO moz_newtab_shortcuts_interaction
           (place_id, event_type, timestamp_s, pinned, tile_position)
         VALUES (:placeId, :event_type, :timestamp_s, 0, 0)`,
        {
          placeId,
          event_type,
          timestamp_s: Math.round((now - age * DAY_MS) / 1000),
        }
      );
    }
  });

  const [clicks, impressions] = await Ranker.fetchShortcutInteractions(
    [{ guid: counted.guid }, { guid: empty.guid }, { guid: "missingGuid0" }],
    "moz_newtab_shortcuts_interaction",
    "moz_places"
  );

  Assert.deepEqual(clicks, [1, 0, 0], "Only clicks inside the window count");
  Assert.deepEqual(
    impressions,
    [2, 0, 0],
    "Only impressions inside the window count"
  );

  await PlacesUtils.history.clear();
});

add_task(function test_median() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const input = [3, 1, 2];
  Assert.equal(Ranker.median(input), 2, "Odd count returns the middle value");
  Assert.deepEqual(input, [3, 1, 2], "Input is not sorted in place");
  Assert.equal(
    Ranker.median([4, 1, 3, 2]),
    2.5,
    "Even count averages the two middle values"
  );
  Assert.equal(Ranker.median([7]), 7, "Single value");
  Assert.equal(Ranker.median([10, 9, 100]), 10, "Sorts numerically");
});

add_task(async function test_computeCtr2_default_priors() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const sandbox = sinon.createSandbox();
  const stub = sandbox
    .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
    .resolves([["g1", 2, 10]]);
  const topsites = [{ guid: "g1" }, { guid: "g2" }];

  const out = await Ranker.computeCtr2(topsites, "t", "p", {
    ctr2_positive_prior: 1,
    ctr2_negative_prior: 9,
  });
  Assert.less(Math.abs(out.g1 - 0.15), 1e-12, "(2+1)/(10+1+9)");
  Assert.less(Math.abs(out.g2 - 0.1), 1e-12, "No interactions gives prior");
  Assert.equal(stub.callCount, 1, "Only the ctr2 query runs");

  const fallback = await Ranker.computeCtr2(topsites, "t", "p");
  Assert.less(
    Math.abs(fallback.g2 - 1 / 1001),
    1e-12,
    "Missing config uses the default priors"
  );

  Assert.deepEqual(
    await Ranker.computeCtr2([], "t", "p"),
    {},
    "Empty topsites"
  );
  sandbox.restore();
});

add_task(async function test_computeCtr2_empirical_priors() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const sandbox = sinon.createSandbox();
  const stub = sandbox.stub(
    NewTabUtils.activityStreamProvider,
    "executePlacesQuery"
  );
  // Clicked candidates: median ctr of [0.25, 0.3, 0.25] is 0.25, median
  // imps 10, total clicks 9. g1 has no interactions so it scores the prior mean.
  const clicked = [
    ["a", 1, 4],
    ["b", 3, 10],
    ["c", 5, 20],
  ];
  const topsites = [
    { guid: "g1" },
    { guid: "a" },
    { guid: "b" },
    { guid: "c" },
  ];
  stub.resolves(clicked);
  const cfg = {
    ctr2_empirical_priors: true,
    ctr2_decay: 0.1,
    ctr2_positive_prior: 1,
    ctr2_negative_prior: 9,
    ctr2_prior_full_clicks: 9,
  };

  const out = await Ranker.computeCtr2(topsites, "t", "p", cfg);
  Assert.less(
    Math.abs(out.g1 - 0.25),
    1e-12,
    "At full_clicks the prior mean is the median ctr"
  );
  Assert.equal(stub.callCount, 1, "One query feeds priors and counts");
  Assert.equal(stub.firstCall.args[1].params.decay, 0.1, "Passes decay");

  stub.resolves([...clicked, ["g1", 0, 10]]);
  const half = await Ranker.computeCtr2(
    [...topsites, { guid: "g2" }],
    "t",
    "p",
    { ...cfg, ctr2_prior_full_clicks: 18 }
  );
  // w = 9 / 18: mean 0.5 * 0.25 + 0.5 * 0.1, strength 10
  Assert.less(
    Math.abs(half.g2 - 0.175),
    1e-12,
    "Blends the prior means equally at half of full_clicks"
  );
  Assert.less(
    Math.abs(half.g1 - 1.75 / (10 + 10)),
    1e-12,
    "Unclicked candidates don't count toward the prior"
  );

  stub.resolves([]);
  const empty = await Ranker.computeCtr2([{ guid: "g1" }], "t", "p", cfg);
  Assert.less(
    Math.abs(empty.g1 - 0.1),
    1e-12,
    "No clicked candidates keeps the configured priors"
  );
  sandbox.restore();
});

add_task(async function test_computeCtr2_cold_start_blend() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const sandbox = sinon.createSandbox();
  const stub = sandbox.stub(
    NewTabUtils.activityStreamProvider,
    "executePlacesQuery"
  );
  stub.resolves([["a", 1, 1]]);

  const { g1: unseen } = await Ranker.computeCtr2(
    [{ guid: "g1" }, { guid: "a" }],
    "t",
    "p",
    {
      ctr2_empirical_priors: true,
      ctr2_positive_prior: 1,
      ctr2_negative_prior: 999,
      ctr2_prior_full_clicks: 10,
    }
  );
  // One click on one impression: w = 0.1, mean 0.1 * 1 + 0.9 * 0.001
  Assert.less(
    Math.abs(unseen - 0.1009),
    1e-12,
    "A single click only moves the prior a little toward the empirical ctr"
  );
  sandbox.restore();
});

add_task(async function test_computeCtr2_floor_and_fallback() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const sandbox = sinon.createSandbox();
  const stub = sandbox.stub(
    NewTabUtils.activityStreamProvider,
    "executePlacesQuery"
  );
  const cfg = {
    ctr2_empirical_priors: true,
    ctr2_positive_prior: 1,
    ctr2_negative_prior: 9,
  };

  stub.resolves([
    ["a", 0, 0],
    ["b", 0, 0],
  ]);
  const { g1: underflow } = await Ranker.computeCtr2(
    [{ guid: "g1" }],
    "t",
    "p",
    cfg
  );
  Assert.less(
    Math.abs(underflow - 0.1),
    1e-12,
    "Underflowed counts fall back to configured priors"
  );

  stub.resolves([["a", 1, 0]]);
  const { g1: noImps } = await Ranker.computeCtr2(
    [{ guid: "g1" }],
    "t",
    "p",
    cfg
  );
  Assert.less(
    Math.abs(noImps - 0.1),
    1e-12,
    "Clicks without impressions fall back to configured priors"
  );

  stub.resolves([]);
  const floored = await Ranker.computeCtr2([{ guid: "g1" }], "t", "p", {
    ctr2_positive_prior: 0,
    ctr2_negative_prior: -5,
  });
  Assert.ok(Number.isFinite(floored.g1), "Floored priors stay finite");
  Assert.less(Math.abs(floored.g1 - 0.5), 1e-12, "Both priors are floored");
  sandbox.restore();
});

add_task(async function test_computeCtr2_decay_sql() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  await PlacesUtils.history.clear();
  await PlacesTestUtils.addVisits("https://decay.example.com/");
  const place = await PlacesUtils.history.fetch("https://decay.example.com/");

  const nowS = Math.floor(Date.now() / 1000);
  const day = 86400;
  await PlacesUtils.withConnectionWrapper("test_computeCtr2", async db => {
    for (const ts of [nowS, nowS - 14 * day, nowS - 70 * day]) {
      await db.execute(
        `INSERT INTO moz_newtab_shortcuts_interaction
           (place_id, event_type, timestamp_s, pinned, tile_position)
         SELECT id, 1, :ts, 0, 0 FROM moz_places WHERE guid = :guid`,
        { ts, guid: place.guid }
      );
    }
  });

  const run = decay =>
    Ranker.computeCtr2(
      [{ guid: place.guid }],
      "moz_newtab_shortcuts_interaction",
      "moz_places",
      { ctr2_decay: decay, ctr2_positive_prior: 0, ctr2_negative_prior: 1 }
    );
  // Floored alpha is 1e-3, no impressions: ctr2 = (clicks + 1e-3) / 1.001
  const ctrFor = clicks => (clicks + 1e-3) / 1.001;

  const { [place.guid]: decayed } = await run(0.05);
  Assert.less(
    Math.abs(decayed - ctrFor(1 + Math.exp(-0.7))),
    1e-4,
    "Clicks decay per day and events past the lookback are excluded"
  );

  const { [place.guid]: undecayed } = await run(0);
  Assert.less(
    Math.abs(undecayed - ctrFor(2)),
    1e-4,
    "Zero decay counts each recent click once"
  );

  await PlacesUtils.history.clear();
});

// ---------------------------------------------------------------------------
// Position features (pos_0 … pos_8, pos_gt8): training-only one-hot terms whose
// value comes from the interaction log, not from score_map.
// ---------------------------------------------------------------------------

const POS_FEATURES = [
  "pos_0",
  "pos_1",
  "pos_2",
  "pos_3",
  "pos_4",
  "pos_5",
  "pos_6",
  "pos_7",
  "pos_8",
  "pos_gt8",
];
// Setup (a) initial position weights, percent units.
const POS_WEIGHT_PREFS = {
  pos_0_weight: -235,
  pos_1_weight: -254,
  pos_2_weight: -263,
  pos_3_weight: -253,
  pos_4_weight: -277,
  pos_5_weight: -302,
  pos_6_weight: -329,
  pos_7_weight: -357,
  pos_8_weight: -385,
  pos_gt8_weight: -442,
};
const sigmoid = x => 1 / (1 + Math.exp(-x));
const assertAllFinite = (obj, what) => {
  for (const [k, v] of Object.entries(obj ?? {})) {
    Assert.ok(Number.isFinite(v), `${what}.${k} is finite (got ${v})`);
  }
};

add_task(function test_updateWeights_positions_match_totals_when_zero() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const scores = {
    g1: { training: 0.5, a: 1, b: -0.5 },
    g2: { training: -1, a: -0.2, b: 2 },
  };
  const data = {
    g1: {
      clicks: 2,
      impressions: 5,
      positions: {
        pos_0: { clicks: 2, impressions: 3 },
        pos_gt8: { clicks: 0, impressions: 2 },
      },
    },
    g2: {
      clicks: 0,
      impressions: 4,
      positions: { pos_3: { clicks: 0, impressions: 4 } },
    },
  };
  const base = { a: 0.3, b: -0.7 };
  const common = { data, scores, eta: 0.5, click_bonus: 2 };

  const totals = Worker.updateWeights(
    { ...common, features: ["a", "b"], weights: { ...base } },
    false
  );
  const zeros = Object.fromEntries(POS_FEATURES.map(k => [k, 0]));
  const withPos = Worker.updateWeights(
    {
      ...common,
      features: ["a", "b", ...POS_FEATURES],
      position_features: POS_FEATURES,
      weights: { ...base, ...zeros },
    },
    false
  );
  for (const f of ["a", "b"]) {
    Assert.less(
      Math.abs(withPos[f] - totals[f]),
      1e-12,
      `${f}: per-position rows with zero position weights match the totals path`
    );
  }
});

add_task(function test_updateWeights_position_onehot_gradient() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const eta = 0.1;
  const click_bonus = 2;
  const weights = { a: 0.5, pos_0: 0, pos_3: -2, pos_gt8: -4 };
  const updated = Worker.updateWeights(
    {
      data: {
        g: {
          clicks: 1,
          impressions: 2,
          positions: { pos_3: { clicks: 1, impressions: 2 } },
        },
      },
      scores: { g: { training: 1, a: 2 } },
      features: ["a", "pos_0", "pos_3", "pos_gt8"],
      position_features: ["pos_0", "pos_3", "pos_gt8"],
      weights: { ...weights },
      eta,
      click_bonus,
    },
    false
  );
  // z includes the bucket's weight; the bucket's feature value is 1.
  const p = sigmoid(1 + -2);
  // 1 click (weighted by click_bonus) and 2 impressions.
  const factor = click_bonus * (p - 1) + 2 * p;
  const scale = eta / (click_bonus + 2);
  Assert.less(
    Math.abs(updated.pos_3 - (-2 - scale * factor)),
    1e-12,
    "the event's bucket moves by -eta/total * factor"
  );
  Assert.less(
    Math.abs(updated.a - (0.5 - scale * factor * 2)),
    1e-12,
    "content features use the logit that includes the position term"
  );
  Assert.equal(updated.pos_0, 0, "buckets without events do not move");
  Assert.equal(updated.pos_gt8, -4, "buckets without events do not move");
});

add_task(function test_updateWeights_position_direction() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const run = counts =>
    Worker.updateWeights(
      {
        data: { g: { ...counts, positions: { pos_5: counts } } },
        scores: { g: { training: 0 } },
        features: ["pos_5"],
        position_features: ["pos_5"],
        weights: { pos_5: -3 },
        eta: 0.1,
        click_bonus: 2,
      },
      false
    );
  Assert.greater(
    run({ clicks: 1, impressions: 0 }).pos_5,
    -3,
    "a click raises its bucket's weight"
  );
  Assert.less(
    run({ clicks: 0, impressions: 1 }).pos_5,
    -3,
    "an impression without a click lowers its bucket's weight"
  );
});

add_task(function test_updateWeights_positions_never_produce_nan() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const run = ({ data, scores, weights, features, position_features }) =>
    Worker.updateWeights(
      {
        data,
        scores: scores ?? { g: { training: 0.2, a: 1 } },
        features: features ?? ["a", "pos_1"],
        position_features: position_features ?? ["pos_1"],
        weights,
        eta: 0.1,
        click_bonus: 2,
      },
      false
    );

  // Cases for a listed feature with no weight entry and a NaN cached training
  // score are tracked separately (SMART_SHORTCUTS_BUGS.md #1).
  let out = run({
    data: {
      g: {
        clicks: 0,
        impressions: 1,
        positions: { pos_7: { clicks: 0, impressions: 1 } },
      },
    },
    weights: { a: 0, pos_1: -2 },
  });
  assertAllFinite(out, "bucket not in position_features");
  Assert.ok(!Object.hasOwn(out, "pos_7"), "an unlisted bucket gets no weight");
  Assert.equal(out.pos_1, -2, "an unlisted bucket does not move other buckets");

  out = run({
    data: {
      g: {
        clicks: undefined,
        impressions: "3",
        positions: {
          pos_1: { clicks: null, impressions: "3" },
        },
      },
    },
    weights: { a: 0, pos_1: -2 },
  });
  assertAllFinite(out, "non-numeric counts");

  const weights = { a: 0.4, pos_1: -2 };
  for (const [scores, what] of [
    [{}, "guid without cached scores"],
    [{ g: { training: undefined, a: 1 } }, "missing cached training score"],
  ]) {
    out = run({
      data: {
        g: {
          clicks: 1,
          impressions: 1,
          positions: { pos_1: { clicks: 1, impressions: 1 } },
        },
      },
      scores,
      weights: { ...weights },
    });
    Assert.deepEqual(out, weights, `${what} is skipped, weights unchanged`);
  }

  out = run({
    data: { g: { clicks: 1, impressions: 1, positions: {} } },
    weights: { ...weights },
  });
  Assert.deepEqual(out, weights, "empty positions map is a no-op");
});

// updateWeights normally learns from one row per (guid, position bucket), taken
// from data[guid].positions. If position features are on but a guid has no
// `positions` map (the old { clicks, impressions } shape), it falls back to one
// row per guid built from the totals. That row has no position term: z is just
// the cached training score, content weights learn as before, and position
// weights get no gradient. getLatestInteractions always builds `positions`, so
// this path only serves callers (e.g. test stubs) that pass the old shape.
add_task(function test_updateWeights_positions_fall_back_to_totals() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const common = {
    data: { g: { clicks: 1, impressions: 3 } }, // old shape, no positions
    scores: { g: { training: 0.3, a: 1 } },
    eta: 0.2,
    click_bonus: 2,
  };
  const totals = Worker.updateWeights(
    { ...common, features: ["a"], weights: { a: 1 } },
    false
  );
  const withPos = Worker.updateWeights(
    {
      ...common,
      features: ["a", "pos_0"],
      position_features: ["pos_0"],
      weights: { a: 1, pos_0: -2 },
    },
    false
  );
  Assert.equal(withPos.a, totals.a, "data without positions uses the totals");
  Assert.equal(withPos.pos_0, -2, "no position data, no position update");
});

add_task(function test_updateWeights_joint_clamp_includes_positions() {
  const Worker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcutsWorkerClass.mjs"
  );
  const out = Worker.updateWeights({
    data: {},
    scores: {},
    features: ["a", "pos_0"],
    position_features: ["pos_0"],
    weights: { a: 80, pos_0: -80, ignored: 500 },
    eta: 0,
  });
  const scale = 100 / Math.hypot(80, 80);
  Assert.less(Math.abs(out.a - 80 * scale), 1e-9, "content weight is scaled");
  Assert.less(
    Math.abs(out.pos_0 + 80 * scale),
    1e-9,
    "position weight is scaled by the same factor"
  );
  Assert.equal(out.ignored, 500, "features outside the lists are untouched");
});

add_task(
  async function test_getLatestInteractions_buckets_positions_database() {
    const Ranker = ChromeUtils.importESModule(
      "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
    );
    await PlacesUtils.history.clear();
    await PlacesTestUtils.addVisits("https://positions.example.com/");
    const place = await PlacesUtils.history.fetch(
      "https://positions.example.com/"
    );
    const placeId = await PlacesTestUtils.getDatabaseValue("moz_places", "id", {
      guid: place.guid,
    });

    const now_s = Math.floor(Date.now() / 1000);
    await PlacesUtils.withConnectionWrapper("test", async db => {
      for (const [event_type, tile_position, age_s] of [
        [0, 0, 60],
        [1, 0, 60],
        [0, 3, 60],
        [0, 8, 60],
        [0, 9, 60],
        [1, 15, 60],
        [0, 15, 60],
        [0, 2, 3 * 24 * 60 * 60], // outside the 24h window
      ]) {
        await db.execute(
          `INSERT INTO moz_newtab_shortcuts_interaction
           (place_id, event_type, timestamp_s, pinned, tile_position)
         VALUES (:placeId, :event_type, :timestamp_s, 0, :tile_position)`,
          { placeId, event_type, tile_position, timestamp_s: now_s - age_s }
        );
      }
    });

    const provider = new Ranker.RankShortcutsProvider();
    const cache = { time_last_update: 0 };
    const out = await provider.getLatestInteractions(
      cache,
      "moz_newtab_shortcuts_interaction"
    );

    Assert.deepEqual(
      out[place.guid].positions,
      {
        pos_0: { clicks: 1, impressions: 1 },
        pos_3: { clicks: 0, impressions: 1 },
        pos_8: { clicks: 0, impressions: 1 },
        pos_gt8: { clicks: 1, impressions: 2 },
      },
      "positions 9 and 15 merge into pos_gt8; old events are excluded"
    );
    Assert.equal(out[place.guid].clicks, 2, "click total sums the buckets");
    Assert.equal(
      out[place.guid].impressions,
      5,
      "impression total sums buckets"
    );
    Assert.greaterOrEqual(
      cache.time_last_update,
      now_s,
      "update time advances"
    );

    await PlacesUtils.history.clear();
  }
);

add_task(async function test_getLatestInteractions_named_columns_sanitized() {
  const Ranker = ChromeUtils.importESModule(
    "resource://newtab/lib/SmartShortcutsRanker/RankShortcuts.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const sandbox = sinon.createSandbox();
  try {
    const stub = sandbox
      .stub(NewTabUtils.activityStreamProvider, "executePlacesQuery")
      .resolves([
        { guid: "g", position: null, clicks: "2", impressions: undefined },
        { guid: "g", position: "abc", clicks: NaN, impressions: 1 },
        { guid: null, position: 1, clicks: 5, impressions: 5 },
        { guid: "h", position: -1, clicks: 0, impressions: 1 },
      ]);
    const provider = new Ranker.RankShortcutsProvider();
    const out = await provider.getLatestInteractions(
      { time_last_update: 0 },
      "moz_newtab_shortcuts_interaction"
    );

    Assert.deepEqual(
      stub.firstCall.args[1]?.columns,
      ["guid", "position", "clicks", "impressions"],
      "rows are requested as objects keyed by column name"
    );
    Assert.deepEqual(Object.keys(out).sort(), ["g", "h"], "rows need a guid");
    for (const [guid, entry] of Object.entries(out)) {
      Assert.ok(Number.isFinite(entry.clicks), `${guid} clicks finite`);
      Assert.ok(Number.isFinite(entry.impressions), `${guid} imps finite`);
      for (const [pkey, bucket] of Object.entries(entry.positions)) {
        assertAllFinite(bucket, `${guid}.positions.${pkey}`);
      }
    }
    Assert.deepEqual(
      out.g,
      {
        clicks: 2,
        impressions: 1,
        positions: { pos_0: { clicks: 2, impressions: 1 } },
      },
      "missing or non-numeric values become 0; bad positions land in pos_0"
    );
    // Negative positions shouldn't occur; only check they are still counted.
    Assert.equal(out.h.impressions, 1, "a negative position is still counted");
  } finally {
    sandbox.restore();
  }
});

const positionConfig = (extra = {}) => ({
  telem: true,
  eta: 1000,
  training_features: ["rece", "freq", ...POS_FEATURES],
  ranking_features: ["rece", "freq"],
  reporting_features: ["rece", "freq", ...POS_FEATURES, "training", "ranking"],
  rece_weight: 100,
  freq_weight: 50,
  ...POS_WEIGHT_PREFS,
  ...extra,
});
const positionInteractions = {
  a: {
    clicks: 1,
    impressions: 2,
    positions: {
      pos_0: { clicks: 1, impressions: 1 },
      pos_gt8: { clicks: 0, impressions: 1 },
    },
  },
  b: {
    clicks: 0,
    impressions: 3,
    positions: { pos_1: { clicks: 0, impressions: 3 } },
  },
};
const positionScoreMap = {
  a: { training: 2, rece: 1, freq: 0 },
  b: { training: -1, rece: 0, freq: 1 },
};

add_task(async function test_rankTopSites_position_features_plumbing() {
  await withLocalRanking(
    {
      cache: { score_map: positionScoreMap },
      interactions: positionInteractions,
    },
    async ({ rank, workerInputs }) => {
      const { sites, snapshot } = await rank(positionConfig());

      Assert.deepEqual(
        workerInputs.updateWeights.position_features,
        POS_FEATURES,
        "every position feature reaches updateWeights"
      );
      Assert.deepEqual(
        workerInputs.weightedSampleTopSites.ranking_features,
        ["rece", "freq"],
        "position features stay out of ranking"
      );

      const w = snapshot.weights;
      assertAllFinite(w, "weights");
      Assert.greater(w.pos_0, -2.35, "clicked bucket moves up");
      Assert.less(w.pos_1, -2.54, "impression-only bucket moves down");
      Assert.less(w.pos_gt8, -4.42, "impression-only bucket moves down");
      Assert.equal(w.pos_2, -2.63, "bucket without events keeps its weight");

      for (const g of ["a", "b"]) {
        const s = snapshot.score_map[g];
        assertAllFinite(s, `score_map.${g}`);
        for (const k of POS_FEATURES) {
          Assert.strictEqual(s[k], 0, `${g}.${k} score is 0`);
        }
        Assert.equal(s.training, s.ranking, `${g}: no position in scores`);
      }

      for (const site of sites) {
        for (const k of POS_FEATURES) {
          Assert.strictEqual(site.scores[k], 0, `${site.guid} reports ${k}=0`);
        }
        Assert.lessOrEqual(
          JSON.stringify(site.scores).length,
          500,
          "smart_scores fits Glean's 500-byte extra limit"
        );
        Assert.lessOrEqual(
          JSON.stringify(site.weights).length,
          500,
          "smart_weights fits Glean's 500-byte extra limit"
        );
      }
    }
  );
});

add_task(async function test_rankTopSites_position_features_keep_fetches() {
  const capture = async config => {
    let captured;
    await withLocalRanking(
      { cache: { score_map: positionScoreMap } },
      async ({ rank, workerInputs, bookmarkQueries }) => {
        await rank({
          ...config,
          training_features: [...config.training_features, "bmark"],
        });
        const input = workerInputs.weightedSampleTopSites;
        captured = {
          inputKeys: Object.keys(input).sort(),
          features: input.features
            .filter(f => !POS_FEATURES.includes(f))
            .sort(),
          bookmarkQueries: bookmarkQueries(),
        };
      }
    );
    return captured;
  };
  const withPos = await capture(positionConfig());
  const withoutPos = await capture(
    positionConfig({
      training_features: ["rece", "freq"],
      reporting_features: ["rece", "freq", "training", "ranking"],
    })
  );
  Assert.deepEqual(
    withPos,
    withoutPos,
    "adding position features neither adds nor removes feature fetches"
  );
});

add_task(async function test_rankTopSites_position_in_ranking_is_inert() {
  const ranked = async config => {
    let out;
    await withLocalRanking(
      { cache: { score_map: positionScoreMap } },
      async ({ rank }) => {
        const { sites, snapshot } = await rank(config);
        out = {
          order: sites.map(s => s.guid),
          ranking: Object.fromEntries(
            Object.entries(snapshot.score_map).map(([g, s]) => [g, s.ranking])
          ),
        };
      }
    );
    return out;
  };
  Assert.deepEqual(
    await ranked(
      positionConfig({ ranking_features: ["rece", "freq", ...POS_FEATURES] })
    ),
    await ranked(positionConfig()),
    "position features listed for ranking by mistake do not change ranking"
  );
});

add_task(async function test_rankTopSites_position_weights_migration() {
  const learned = { rece: 3, freq: 1.5 };
  const init = { rece: 1, freq: 0.5 };
  const posInit = Object.fromEntries(
    POS_FEATURES.map(k => [k, POS_WEIGHT_PREFS[`${k}_weight`] / 100])
  );

  // Adding position features keeps learned weights and adds the new keys.
  await withLocalRanking(
    { cache: { weights: learned, init_weights: init } },
    async ({ rank, workerInputs }) => {
      // pos_3_weight left out on purpose: a missing weight defaults to 0.
      const config = positionConfig();
      delete config.pos_3_weight;
      const { snapshot } = await rank(config);
      Assert.deepEqual(
        workerInputs.updateWeights.weights,
        { ...learned, ...posInit, pos_3: 0 },
        "learned weights are kept; position weights start at config values, missing ones at 0"
      );
      Assert.deepEqual(
        snapshot.init_weights,
        { ...init, ...posInit, pos_3: 0 },
        "position initial weights are recorded"
      );
    }
  );

  // Changing one position initial weight resets every weight (accepted).
  await withLocalRanking(
    {
      cache: {
        weights: { ...learned, ...posInit },
        init_weights: { ...init, ...posInit },
      },
    },
    async ({ rank, workerInputs }) => {
      await rank(positionConfig({ pos_0_weight: -200 }));
      Assert.deepEqual(
        workerInputs.updateWeights.weights,
        { ...init, ...posInit, pos_0: -2 },
        "a changed position initial weight resets all weights"
      );
    }
  );

  // Removing position features keeps them cached but unused, no reset.
  await withLocalRanking(
    {
      cache: {
        weights: { ...learned, ...posInit },
        init_weights: { ...init, ...posInit },
      },
    },
    async ({ rank, workerInputs }) => {
      await rank(
        positionConfig({
          training_features: ["rece", "freq"],
          reporting_features: ["rece", "freq", "training", "ranking"],
        })
      );
      Assert.deepEqual(
        workerInputs.updateWeights.weights,
        { ...learned, ...posInit },
        "removing position features does not reset learned weights"
      );
      Assert.deepEqual(
        workerInputs.updateWeights.features,
        ["rece", "freq"],
        "removed position features are not trained"
      );
    }
  );

  // A cached position weight of null (NaN after a JSON round trip) resets.
  await withLocalRanking(
    {
      cache: {
        weights: { ...learned, ...posInit, pos_4: null },
        init_weights: { ...init, ...posInit },
      },
    },
    async ({ rank, workerInputs }) => {
      await rank(positionConfig());
      Assert.deepEqual(
        workerInputs.updateWeights.weights,
        { ...init, ...posInit },
        "a non-finite cached position weight resets all weights"
      );
    }
  );
});

add_task(async function test_rankTopSites_low_engagement_freezes_positions() {
  await withLocalRanking(
    {
      cache: { score_map: positionScoreMap },
      interactions: positionInteractions,
    },
    async ({ rank, workerInputs }) => {
      const { snapshot } = await rank(
        positionConfig({ min_exp_clicks: 10, min_exp_impressions: 1000 })
      );
      Assert.equal(workerInputs.updateWeights.eta, 0, "gating zeroes eta");
      for (const k of POS_FEATURES) {
        Assert.equal(
          snapshot.weights[k],
          POS_WEIGHT_PREFS[`${k}_weight`] / 100,
          `${k} is frozen at its initial weight`
        );
      }
    }
  );
});
