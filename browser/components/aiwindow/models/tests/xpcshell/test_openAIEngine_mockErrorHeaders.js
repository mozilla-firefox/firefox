/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { MODEL_FEATURES, openAIEngine, PURPOSES, SERVICE_TYPES } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
  );

const { GuestAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/GuestAuthProviderImpl.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

const PREF_MOCK_ERROR = "browser.smartwindow.mlpa.mockError";
const PREF_FASTLY_KEY = "browser.smartwindow.mlpa.fastlyKey";
const PREF_TOKEN = "browser.smartwindow.auth.guest.token";

registerCleanupFunction(() => {
  Services.prefs.clearUserPref(PREF_MOCK_ERROR);
  Services.prefs.clearUserPref(PREF_FASTLY_KEY);
  Services.prefs.clearUserPref(PREF_TOKEN);
});

add_task(function test_no_pref() {
  Services.prefs.clearUserPref(PREF_MOCK_ERROR);
  Assert.deepEqual(openAIEngine.mockErrorHeaders("chat"), {});
});

add_task(function test_invalid_json() {
  Services.prefs.setStringPref(PREF_MOCK_ERROR, "chat:12");
  Assert.deepEqual(openAIEngine.mockErrorHeaders("chat"), {});
});

add_task(function test_codes_per_target() {
  // Stores the string '{"chat":12,"refresh":"upstream-501"}'.
  Services.prefs.setStringPref(
    PREF_MOCK_ERROR,
    JSON.stringify({ chat: 12, refresh: "upstream-501" })
  );
  Assert.deepEqual(openAIEngine.mockErrorHeaders("chat"), {
    "x-mlpa-mock-error": "12",
  });
  Assert.deepEqual(openAIEngine.mockErrorHeaders("refresh"), {
    "x-mlpa-mock-error": "upstream-501",
  });
  Assert.deepEqual(openAIEngine.mockErrorHeaders("issue"), {});
});

add_task(function test_fastly_key() {
  Services.prefs.setStringPref(PREF_FASTLY_KEY, "secret");
  try {
    Services.prefs.setStringPref(PREF_MOCK_ERROR, JSON.stringify({ chat: 12 }));
    Assert.deepEqual(
      openAIEngine.mockErrorHeaders("chat"),
      { "x-mlpa-mock-error": "12", "x-fastly-request": "secret" },
      "The Fastly key is sent with the mock error"
    );
    Assert.deepEqual(
      openAIEngine.mockErrorHeaders("refresh"),
      { "x-fastly-request": "secret" },
      "The Fastly key is sent without a mock error"
    );
  } finally {
    Services.prefs.clearUserPref(PREF_FASTLY_KEY);
  }
});

add_task(async function test_chat_requests_send_mock_error() {
  Services.prefs.setStringPref(PREF_MOCK_ERROR, JSON.stringify({ chat: 12 }));
  const sb = sinon.createSandbox();
  const fakeEngine = {
    run: sb.stub().resolves({ finalOutput: "ok" }),
    runWithGenerator: sb.stub().callsFake(async function* () {
      yield { text: "ok" };
    }),
  };
  sb.stub(openAIEngine, "_createEngine").resolves(fakeEngine);
  try {
    const engine = await openAIEngine.build({
      model: "fake-model",
      serviceType: SERVICE_TYPES.AI,
      purpose: PURPOSES.CHAT,
      flowId: null,
      feature: MODEL_FEATURES.CHAT,
    });

    await engine.run({});
    Assert.deepEqual(fakeEngine.run.firstCall.args[0].requestHeaders, {
      "x-mlpa-mock-error": "12",
    });

    await engine.runWithGenerator({ streamOptions: { enabled: true } }).next();
    Assert.deepEqual(
      fakeEngine.runWithGenerator.firstCall.args[0].requestHeaders,
      { "x-mlpa-mock-error": "12" },
      "A streamed request names the scenario too"
    );
  } finally {
    sb.restore();
  }
});

add_task(async function test_guest_refresh_uses_mock_path() {
  Services.prefs.setStringPref(
    PREF_MOCK_ERROR,
    JSON.stringify({ refresh: "upstream-501" })
  );
  Services.prefs.setStringPref(PREF_TOKEN, "guest-token");
  const fetchStub = sinon
    .stub(Cu.getGlobalForObject(GuestAuthProviderImpl), "fetch")
    .resolves(
      new Response(
        JSON.stringify({ access_token: "new-token", token_type: "Bearer" })
      )
    );

  try {
    await new GuestAuthProviderImpl().handleTokenRejection("guest-token", {
      isRetry: false,
      status: 401,
    });
    const [url, { headers }] = fetchStub.firstCall.args;
    Assert.equal(
      new URL(url).pathname,
      "/mock/verify/v1/guest/refresh",
      "The refresh request uses the mock route"
    );
    Assert.equal(headers["x-mlpa-mock-error"], "upstream-501");
  } finally {
    fetchStub.restore();
  }
});

add_task(async function test_guest_refresh_skips_mock_path_for_chat_only() {
  Services.prefs.setStringPref(PREF_MOCK_ERROR, JSON.stringify({ chat: 12 }));
  Services.prefs.setStringPref(PREF_TOKEN, "guest-token");
  const fetchStub = sinon
    .stub(Cu.getGlobalForObject(GuestAuthProviderImpl), "fetch")
    .resolves(
      new Response(
        JSON.stringify({ access_token: "new-token", token_type: "Bearer" })
      )
    );

  try {
    await new GuestAuthProviderImpl().handleTokenRejection("guest-token", {
      isRetry: false,
      status: 401,
    });
    const [url, { headers }] = fetchStub.firstCall.args;
    Assert.equal(
      new URL(url).pathname,
      "/verify/v1/guest/refresh",
      "A pref without a refresh code keeps the real refresh route"
    );
    Assert.ok(!("x-mlpa-mock-error" in headers));
  } finally {
    fetchStub.restore();
  }
});
