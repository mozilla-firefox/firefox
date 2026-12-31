/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AccessService } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs"
);
const { GuestAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/GuestAuthProviderImpl.sys.mjs"
);
const { FxaAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/FxaAuthProviderImpl.sys.mjs"
);
const { FxaSignedInWatcher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/FxaSignedInWatcher.sys.mjs"
);
const { AccessSpotlight } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AccessSpotlight.sys.mjs"
);
const { SpecialMessageActions } = ChromeUtils.importESModule(
  "resource://messaging-system/lib/SpecialMessageActions.sys.mjs"
);
const { Spotlight } = ChromeUtils.importESModule(
  "resource:///modules/asrouter/Spotlight.sys.mjs"
);

const PREF_TOKEN = "browser.smartwindow.auth.guest.token";
const PREF_MODE = "browser.smartwindow.auth.guest.mode";
const PREF_AUTH_IMPL = "browser.smartwindow.auth.impl";
const PREF_FIRSTRUN_COMPLETED = "browser.smartwindow.firstrun.hasCompleted";
const PREF_TOU_CONSENT_TIME = "browser.smartwindow.tos.consentTime";
const PREF_REFUSAL = "browser.smartwindow.auth.guest.refusal";
const SUCCESS_PATH = "/verify/v1/guest/success";
const REFRESH_PATH = "/verify/v1/guest/refresh";
const PREF_FORCE_CHALLENGE = "browser.smartwindow.auth.guest.forceChallenge";
const PREF_FORCE_CHALLENGE_COUNT =
  "browser.smartwindow.auth.guest.forceChallengeCount";

/**
 * Runs a task against a mock MLPA server set as the Smart Window endpoint.
 *
 * @param {string} mode Value of the guest sign-in mode pref.
 * @param {Function|object} handlers Either the verify handler, or an object
 *   with verify and refresh handlers. The verify handler is called with the
 *   state, origin and request of each /verify/v1/guest request and returns the URL to
 *   redirect to, an object to serve as JSON, an HTTP error status, an
 *   { httpStatus, body } error with a JSON body, an { httpStatus, html }
 *   error with an HTML body, or null to serve a plain
 *   page. The refresh handler is called with the Authorization
 *   header of each /verify/v1/guest/refresh request and returns the same kinds
 *   of results, except for URLs and null. It defaults to a 401.
 * @param {Function} task Called with the origin of the mock server.
 */
async function withMockMLPA(mode, handlers, task) {
  const { verify: onVerify = () => null, refresh: onRefresh = () => 401 } =
    typeof handlers === "function" ? { verify: handlers } : handlers;
  const server = new HttpServer();
  const writeResult = (request, response, result) => {
    if (typeof result === "number") {
      response.setStatusLine(request.httpVersion, result, "Error");
      return true;
    }
    if (result?.httpStatus && result.html) {
      response.setStatusLine(request.httpVersion, result.httpStatus, "Error");
      response.setHeader("Content-Type", "text/html", false);
      response.write(result.html);
      return true;
    }
    if (result?.httpStatus) {
      response.setStatusLine(request.httpVersion, result.httpStatus, "Error");
      response.setHeader("Content-Type", "application/json", false);
      response.write(JSON.stringify(result.body));
      return true;
    }
    if (result && typeof result === "object") {
      response.setHeader("Content-Type", "application/json", false);
      response.write(JSON.stringify(result));
      return true;
    }
    return false;
  };
  server.registerPathHandler("/verify/v1/guest", (request, response) => {
    const state = new URLSearchParams(request.queryString).get("state");
    const location = onVerify(state, origin, request);
    if (writeResult(request, response, location)) {
      return;
    }
    if (location) {
      response.setStatusLine(request.httpVersion, 302, "Found");
      response.setHeader("Location", location, false);
      return;
    }
    response.setHeader("Content-Type", "text/html", false);
    response.write("<!doctype html><title>verify</title>");
  });
  server.registerPathHandler(REFRESH_PATH, (request, response) => {
    if (request.method !== "POST") {
      response.setStatusLine(request.httpVersion, 405, "Method Not Allowed");
      return;
    }
    const authorization = request.hasHeader("Authorization")
      ? request.getHeader("Authorization")
      : null;
    if (!writeResult(request, response, onRefresh(authorization))) {
      response.setStatusLine(request.httpVersion, 500, "Error");
    }
  });
  server.registerPathHandler(SUCCESS_PATH, (_request, response) => {
    response.setHeader("Content-Type", "text/html", false);
    response.write("<!doctype html><title>success</title>");
  });
  server.start(-1);

  // eslint-disable-next-line sdl/no-insecure-url
  const origin = `http://localhost:${server.identity.primaryPort}`;
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.endpoint", `${origin}/v1`],
      [PREF_MODE, mode],
    ],
  });

  try {
    await task(origin);
  } finally {
    Services.prefs.clearUserPref(PREF_TOKEN);
    await SpecialPowers.popPrefEnv();
    await new Promise(resolve => server.stop(resolve));
  }
}

function assertSwitched(from, to, reason) {
  const events = Glean.smartWindow.authImplSwitched.testGetValue();
  Assert.equal(events?.length, 1, "One auth_impl_switched was recorded");
  Assert.deepEqual(
    events[0].extra,
    { from, to, reason },
    `auth_impl_switched records ${from} -> ${to} (${reason})`
  );
  Assert.equal(
    Glean.smartWindow.authImpl.testGetValue(),
    to,
    `auth_impl is ${to}`
  );
}

function successURL(origin, params) {
  return `${origin}${SUCCESS_PATH}#${new URLSearchParams(params)}`;
}

function waitForSuccessTab(origin) {
  return BrowserTestUtils.waitForNewTab(
    gBrowser,
    url => url.startsWith(`${origin}${SUCCESS_PATH}`),
    true
  );
}

function isPageLoad(request) {
  return !request.getHeader("Accept").startsWith("application/json");
}

/**
 * Waits for the guest verification modal to open.
 *
 * @param {string} origin The mock server origin.
 * @returns {Promise<object>} The modal document and its embedded browser,
 *   once the browser has loaded a page from origin.
 */
async function waitForVerifyModal(origin) {
  const { detail } = await BrowserTestUtils.waitForEvent(window, "dialogopen");
  const doc = detail.dialog.frameContentWindow.document;
  const embedded = await TestUtils.waitForCondition(
    () => doc.querySelector(".embedded-browser-container browser"),
    "The modal shows an embedded browser"
  );
  await TestUtils.waitForCondition(
    () => embedded.currentURI?.prePath === origin,
    "The modal loads the verify page"
  );
  return { doc, embedded };
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [[PREF_TOU_CONSENT_TIME, 1735689600]],
  });
  registerCleanupFunction(() => GuestAuthProviderImpl.clearRefusal());
});

add_task(async function test_signIn_fetch_stores_token() {
  await withMockMLPA(
    "fetch",
    () => ({ access_token: "guest-token", token_type: "Bearer" }),
    async () => {
      const impl = new GuestAuthProviderImpl();
      const tabCount = gBrowser.tabs.length;
      Services.prefs.setStringPref(PREF_REFUSAL, "max_guests");

      Assert.ok(await impl.signIn(gBrowser.selectedBrowser), "signIn");
      Assert.equal(await impl.getToken(), "guest-token", "getToken");
      Assert.ok(await impl.isSignedIn(), "Signed in after signIn");
      Assert.equal(gBrowser.tabs.length, tabCount, "No tab is opened");
      Assert.equal(
        AuthProvider.guestRefusal,
        null,
        "A new guest token clears the refusal"
      );
    }
  );
});

add_task(async function test_signIn_fetch_invalid_response() {
  await withMockMLPA(
    "fetch",
    () => ({ token_type: "Bearer" }),
    async () => {
      const sb = sinon.createSandbox();
      const showAccessError = sb
        .stub(AccessSpotlight, "showAccessError")
        .resolves(true);
      try {
        const impl = new GuestAuthProviderImpl();
        await Assert.rejects(
          impl.signIn(gBrowser.selectedBrowser),
          /Invalid guest token response/,
          "signIn rejects without an access token"
        );
        Assert.equal(await impl.getToken(), null, "No token is cached");
        Assert.ok(
          showAccessError.calledOnceWith(gBrowser.selectedBrowser, null),
          "The Spotlight for a failure that is not a limit is shown"
        );
      } finally {
        sb.restore();
      }
    }
  );
});

add_task(async function test_signIn_fetch_http_error() {
  await withMockMLPA(
    "fetch",
    () => 500,
    async () => {
      const sb = sinon.createSandbox();
      const showAccessError = sb
        .stub(AccessSpotlight, "showAccessError")
        .resolves(true);
      try {
        const impl = new GuestAuthProviderImpl();
        await Assert.rejects(
          impl.signIn(gBrowser.selectedBrowser),
          /Guest token request failed: 500/,
          "signIn rejects on an HTTP error"
        );
        Assert.equal(await impl.getToken(), null, "No token is cached");
        Assert.ok(
          showAccessError.calledOnceWith(gBrowser.selectedBrowser, null),
          "The Spotlight for a failure that is not a limit is shown"
        );
      } finally {
        sb.restore();
      }
    }
  );
});

add_task(async function test_signIn_fetch_guests_disabled() {
  for (const body of [{ detail: { error: 15 } }, { error: 15 }]) {
    await withMockMLPA(
      "fetch",
      () => ({ httpStatus: 404, body }),
      async () => {
        const sb = sinon.createSandbox();
        const showAccessError = sb
          .stub(AccessSpotlight, "showAccessError")
          .resolves(true);
        const reportError = sb.spy(AccessService, "reportError");
        try {
          const impl = new GuestAuthProviderImpl();
          let fallbacks = 0;
          impl.addEventListener(
            "AuthProviderImpl:FallbackNeeded",
            () => fallbacks++
          );
          await Assert.rejects(
            impl.signIn(gBrowser.selectedBrowser),
            /Guest token request failed: 404/,
            "signIn rejects when guests are disabled"
          );
          Assert.equal(fallbacks, 1, "A fallback is requested");
          Assert.ok(
            showAccessError.calledOnceWith(
              gBrowser.selectedBrowser,
              "guests_disabled"
            ),
            "The refusal is passed to the Spotlight"
          );
          Assert.ok(reportError.calledOnce, "The error is reported");
          Assert.equal(
            AuthProvider.guestRefusal,
            "guests_disabled",
            "The refusal is recorded"
          );
        } finally {
          sb.restore();
          GuestAuthProviderImpl.clearRefusal();
        }
      }
    );
  }
});

add_task(async function test_signIn_fetch_guest_cap() {
  await withMockMLPA(
    "fetch",
    () => ({ httpStatus: 403, body: { error: 12 } }),
    async () => {
      const sb = sinon.createSandbox();
      const showAccessError = sb
        .stub(AccessSpotlight, "showAccessError")
        .resolves(true);
      try {
        const impl = new GuestAuthProviderImpl();
        let fallbacks = 0;
        impl.addEventListener(
          "AuthProviderImpl:FallbackNeeded",
          () => fallbacks++
        );
        await Assert.rejects(
          impl.signIn(gBrowser.selectedBrowser),
          /Guest token request failed: 403/,
          "signIn rejects when the guest cap is reached"
        );
        Assert.equal(fallbacks, 0, "No fallback is requested");
        Assert.ok(
          showAccessError.calledOnceWith(
            gBrowser.selectedBrowser,
            "max_guests"
          ),
          "The guest cap Spotlight is shown"
        );
      } finally {
        sb.restore();
        GuestAuthProviderImpl.clearRefusal();
      }
    }
  );
});

add_task(async function test_signIn_fetch_404_without_code() {
  await withMockMLPA(
    "fetch",
    () => 404,
    async () => {
      const sb = sinon.createSandbox();
      sb.stub(AccessSpotlight, "showAccessError").resolves(true);
      try {
        const impl = new GuestAuthProviderImpl();
        let fallbacks = 0;
        impl.addEventListener(
          "AuthProviderImpl:FallbackNeeded",
          () => fallbacks++
        );
        await Assert.rejects(
          impl.signIn(gBrowser.selectedBrowser),
          /Guest token request failed: 404/,
          "signIn rejects on a 404"
        );
        Assert.equal(fallbacks, 0, "No fallback is requested");
      } finally {
        sb.restore();
      }
    }
  );
});

add_task(async function test_signIn_fetch_unavailable_rejects() {
  await withMockMLPA(
    "fetch",
    () => 500,
    async () => {
      const sb = sinon.createSandbox();
      const showAccessError = sb
        .stub(AccessSpotlight, "showAccessError")
        .rejects(new Error("Spotlight failure"));
      try {
        const impl = new GuestAuthProviderImpl();
        await Assert.rejects(
          impl.signIn(gBrowser.selectedBrowser),
          /Guest token request failed: 500/,
          "signIn rejects with the original error"
        );
        Assert.ok(
          showAccessError.calledOnce,
          "The access error Spotlight is attempted"
        );
      } finally {
        sb.restore();
      }
    }
  );
});

add_task(async function test_signIn_fetch_success_no_unavailable() {
  const sb = sinon.createSandbox();
  const showAccessError = sb.stub(AccessSpotlight, "showAccessError");
  try {
    await withMockMLPA(
      "fetch",
      () => ({ access_token: "guest-token", token_type: "Bearer" }),
      async () => {
        const impl = new GuestAuthProviderImpl();
        Assert.ok(await impl.signIn(gBrowser.selectedBrowser), "signIn");
        Assert.ok(
          showAccessError.notCalled,
          "No access error Spotlight is shown"
        );
      }
    );
  } finally {
    sb.restore();
  }
});

add_task(async function test_signIn_stores_token_and_closes_tab() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF_FIRSTRUN_COMPLETED, true]] });

  await withMockMLPA(
    "tab",
    (state, origin) =>
      successURL(origin, { state, access_token: "guest-token" }),
    async () => {
      const impl = new GuestAuthProviderImpl();
      const tabCount = gBrowser.tabs.length;

      Assert.ok(!(await impl.isSignedIn()), "Not signed in before signIn");

      const didSignIn = await impl.signIn(gBrowser.selectedBrowser);

      Assert.ok(didSignIn, "signIn resolves to true");
      Assert.equal(
        Services.prefs.getStringPref(PREF_TOKEN, ""),
        "guest-token",
        "The access token is cached in the pref"
      );
      Assert.equal(await impl.getToken(), "guest-token", "getToken");
      Assert.ok(await impl.isSignedIn(), "Signed in after signIn");
      Assert.equal(gBrowser.tabs.length, tabCount, "The guest tab is closed");
    }
  );

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_signIn_keeps_tab_during_firstrun() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF_FIRSTRUN_COMPLETED, false]] });

  await withMockMLPA(
    "tab",
    (state, origin) =>
      successURL(origin, { state, access_token: "guest-token" }),
    async origin => {
      const impl = new GuestAuthProviderImpl();
      const tabPromise = waitForSuccessTab(origin);

      const didSignIn = await impl.signIn(gBrowser.selectedBrowser);
      const tab = await tabPromise;

      Assert.ok(didSignIn, "signIn resolves to true");
      Assert.ok(tab.isConnected, "The guest tab stays open during first run");
      BrowserTestUtils.removeTab(tab);
    }
  );

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_signIn_ignores_mismatched_state() {
  await withMockMLPA(
    "tab",
    (_state, origin) =>
      successURL(origin, { state: "not-our-state", access_token: "evil" }),
    async origin => {
      const impl = new GuestAuthProviderImpl();
      const tabPromise = waitForSuccessTab(origin);

      const signInPromise = impl.signIn(gBrowser.selectedBrowser);
      const tab = await tabPromise;
      BrowserTestUtils.removeTab(tab);

      Assert.ok(!(await signInPromise), "signIn resolves to false");
      Assert.equal(await impl.getToken(), null, "No token is cached");
    }
  );
});

add_task(async function test_signIn_ignores_other_origins() {
  let verifyState = null;

  await withMockMLPA(
    "tab",
    state => {
      verifyState = state;
      return null;
    },
    async origin => {
      const impl = new GuestAuthProviderImpl();
      const tabPromise = BrowserTestUtils.waitForNewTab(
        gBrowser,
        url => url.startsWith(origin),
        true
      );

      const signInPromise = impl.signIn(gBrowser.selectedBrowser);
      const tab = await tabPromise;
      Assert.ok(verifyState, "The verify page received a state");

      const otherURL = successURL("https://example.com", {
        state: verifyState,
        access_token: "evil",
      });
      const loaded = BrowserTestUtils.browserLoaded(
        tab.linkedBrowser,
        false,
        otherURL
      );
      BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, otherURL);
      await loaded;
      BrowserTestUtils.removeTab(tab);

      Assert.ok(!(await signInPromise), "signIn resolves to false");
      Assert.equal(await impl.getToken(), null, "No token is cached");
    }
  );
});

add_task(async function test_signIn_tab_closed() {
  await withMockMLPA(
    "tab",
    () => null,
    async origin => {
      const impl = new GuestAuthProviderImpl();
      const tabPromise = BrowserTestUtils.waitForNewTab(
        gBrowser,
        url => url.startsWith(origin),
        true
      );

      const signInPromise = impl.signIn(gBrowser.selectedBrowser);
      BrowserTestUtils.removeTab(await tabPromise);

      Assert.ok(!(await signInPromise), "signIn resolves to false");
      Assert.ok(!(await impl.isSignedIn()), "Not signed in");
    }
  );
});

add_task(async function test_signIn_modal_direct_token() {
  const sb = sinon.createSandbox();
  const showGuestVerification = sb.spy(
    AccessSpotlight,
    "showGuestVerification"
  );
  try {
    await withMockMLPA(
      "modal",
      () => ({ access_token: "guest-token", token_type: "Bearer" }),
      async () => {
        const impl = new GuestAuthProviderImpl();

        Assert.ok(await impl.signIn(gBrowser.selectedBrowser), "signIn");
        Assert.equal(await impl.getToken(), "guest-token", "getToken");
        Assert.ok(
          showGuestVerification.notCalled,
          "No modal is shown without a challenge"
        );
      }
    );
  } finally {
    sb.restore();
  }
});

add_task(async function test_signIn_modal_challenge_passed() {
  await withMockMLPA(
    "modal",
    (state, origin, request) =>
      isPageLoad(request)
        ? successURL(origin, { state, access_token: "guest-token" })
        : null,
    async origin => {
      const impl = new GuestAuthProviderImpl();
      const modalPromise = waitForVerifyModal(origin);

      const didSignIn = await impl.signIn(gBrowser.selectedBrowser);
      await modalPromise;

      Assert.ok(didSignIn, "signIn resolves to true");
      Assert.equal(await impl.getToken(), "guest-token", "getToken");
    }
  );
});

add_task(async function test_signIn_modal_closed() {
  await withMockMLPA(
    "modal",
    () => null,
    async origin => {
      const impl = new GuestAuthProviderImpl();
      Services.prefs.setStringPref(PREF_TOKEN, "old-token");

      const signInPromise = impl.signIn(gBrowser.selectedBrowser);
      const { doc } = await waitForVerifyModal(origin);
      doc.querySelector(".dismiss-button").click();

      Assert.ok(!(await signInPromise), "signIn resolves to false");
      Assert.ok(
        !Services.prefs.prefHasUserValue(PREF_TOKEN),
        "Closing the modal clears the token"
      );
    }
  );
});

add_task(async function test_signIn_modal_ignores_mismatched_state() {
  await withMockMLPA(
    "modal",
    (_state, origin, request) =>
      isPageLoad(request)
        ? successURL(origin, { state: "not-our-state", access_token: "evil" })
        : null,
    async origin => {
      const impl = new GuestAuthProviderImpl();

      const signInPromise = impl.signIn(gBrowser.selectedBrowser);
      const { doc, embedded } = await waitForVerifyModal(origin);
      await TestUtils.waitForCondition(
        () => embedded.currentURI.filePath === SUCCESS_PATH,
        "The modal reaches the success page"
      );
      doc.querySelector(".dismiss-button").click();

      Assert.ok(!(await signInPromise), "signIn resolves to false");
      Assert.equal(await impl.getToken(), null, "No token is cached");
    }
  );
});

add_task(async function test_signIn_modal_html_error() {
  const sb = sinon.createSandbox();
  const showGuestVerification = sb.spy(
    AccessSpotlight,
    "showGuestVerification"
  );
  const showAccessError = sb
    .stub(AccessSpotlight, "showAccessError")
    .resolves(true);
  try {
    await withMockMLPA(
      "modal",
      () => ({ httpStatus: 503, html: "<!doctype html><title>Error</title>" }),
      async () => {
        const impl = new GuestAuthProviderImpl();

        await Assert.rejects(
          impl.signIn(gBrowser.selectedBrowser),
          /Guest token request failed: 503/,
          "signIn rejects on an HTML error page"
        );
        Assert.ok(
          showGuestVerification.notCalled,
          "An HTML error page is not treated as a challenge"
        );
        Assert.ok(
          showAccessError.calledOnceWith(gBrowser.selectedBrowser, null),
          "The Spotlight for a failure that is not a limit is shown"
        );
      }
    );
  } finally {
    sb.restore();
  }
});

add_task(async function test_signIn_modal_force_challenge() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [PREF_FORCE_CHALLENGE, "interactive"],
      [PREF_FORCE_CHALLENGE_COUNT, 1],
    ],
  });
  const requests = [];

  await withMockMLPA(
    "modal",
    (state, origin, request) => {
      const pageLoad = isPageLoad(request);
      const forced = request.hasHeader("x-force-challenge-interactive");
      requests.push({ pageLoad, forced });
      return pageLoad && !forced
        ? successURL(origin, { state, access_token: "guest-token" })
        : null;
    },
    async origin => {
      const impl = new GuestAuthProviderImpl();

      const signInPromise = impl.signIn(gBrowser.selectedBrowser);
      const { embedded } = await waitForVerifyModal(origin);
      // Loads the verify page again, like passing a challenge does.
      BrowserTestUtils.startLoadingURIString(
        embedded,
        embedded.currentURI.spec
      );

      Assert.ok(await signInPromise, "signIn resolves to true");
      await fetch(`${origin}/verify/v1/guest`, {
        headers: { Accept: "application/json" },
      });
      Assert.deepEqual(
        requests,
        [
          { pageLoad: false, forced: true },
          { pageLoad: true, forced: true },
          { pageLoad: true, forced: false },
          { pageLoad: false, forced: false },
        ],
        "Only the direct request and the first page load are forced, and " +
          "nothing is after signIn"
      );
    }
  );

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_handleTokenRejection() {
  await withMockMLPA("fetch", {}, async () => {
    const impl = new GuestAuthProviderImpl();
    let fallbacks = 0;
    impl.addEventListener("AuthProviderImpl:FallbackNeeded", () => fallbacks++);
    Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

    Assert.ok(
      await impl.handleTokenRejection("other-token", {
        isRetry: false,
        status: 401,
      }),
      "A different token asks for a retry with the cached one"
    );
    Assert.equal(
      await impl.getToken(),
      "guest-token",
      "A different token does not clear the cached one"
    );
    Assert.equal(fallbacks, 0, "A different token does not need a fallback");

    Assert.ok(
      !(await impl.handleTokenRejection("guest-token", {
        isRetry: false,
        status: 401,
      })),
      "No retry after a failed refresh"
    );
    Assert.equal(await impl.getToken(), null, "The cached token is cleared");
    Assert.ok(!(await impl.isSignedIn()), "Not signed in after the rejection");
    Assert.equal(fallbacks, 1, "A fallback is requested");

    await impl.handleTokenRejection("guest-token", {
      isRetry: false,
      status: 401,
    });
    Assert.equal(fallbacks, 1, "The fallback is requested only once");
  });
});

add_task(async function test_handleTokenRejection_refreshes_token() {
  const authorizations = [];
  await withMockMLPA(
    "fetch",
    {
      refresh: authorization => {
        authorizations.push(authorization);
        return { access_token: "refreshed-token", token_type: "Bearer" };
      },
    },
    async () => {
      const impl = new GuestAuthProviderImpl();
      let fallbacks = 0;
      impl.addEventListener(
        "AuthProviderImpl:FallbackNeeded",
        () => fallbacks++
      );
      Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

      const retries = await Promise.all([
        impl.handleTokenRejection("guest-token", {
          isRetry: false,
          status: 401,
        }),
        impl.handleTokenRejection("guest-token", {
          isRetry: false,
          status: 401,
        }),
      ]);

      Assert.deepEqual(retries, [true, true], "Both requests are retried");
      Assert.deepEqual(
        authorizations,
        ["Bearer guest-token"],
        "One refresh request is sent with the rejected token"
      );
      Assert.equal(
        await impl.getToken(),
        "refreshed-token",
        "The refreshed token is cached"
      );
      Assert.ok(await impl.isSignedIn(), "Still signed in after the refresh");
      Assert.equal(fallbacks, 0, "No fallback is requested");
    }
  );
});

add_task(async function test_handleTokenRejection_retry_skips_refresh() {
  let refreshRequests = 0;
  await withMockMLPA(
    "fetch",
    {
      refresh: () => {
        refreshRequests++;
        return { access_token: "refreshed-token", token_type: "Bearer" };
      },
    },
    async () => {
      const impl = new GuestAuthProviderImpl();
      let fallbacks = 0;
      impl.addEventListener(
        "AuthProviderImpl:FallbackNeeded",
        () => fallbacks++
      );
      Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

      Assert.ok(
        !(await impl.handleTokenRejection("guest-token", {
          isRetry: true,
          status: 401,
        })),
        "No retry after a rejected retry"
      );

      Assert.equal(refreshRequests, 0, "No refresh request is sent");
      Assert.equal(await impl.getToken(), null, "The cached token is cleared");
      Assert.equal(fallbacks, 1, "A fallback is requested");
    }
  );
});

add_task(async function test_handleTokenRejection_refresh_rejected() {
  for (const result of [
    401,
    { httpStatus: 401, body: { error: 16 } },
    { httpStatus: 403, body: { error: 12 } },
    { httpStatus: 404, body: { error: 15 } },
  ]) {
    await withMockMLPA("fetch", { refresh: () => result }, async () => {
      const impl = new GuestAuthProviderImpl();
      let fallbacks = 0;
      impl.addEventListener(
        "AuthProviderImpl:FallbackNeeded",
        () => fallbacks++
      );
      Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

      Assert.ok(
        !(await impl.handleTokenRejection("guest-token", {
          isRetry: false,
          status: 401,
        })),
        `No retry after a rejected refresh: ${JSON.stringify(result)}`
      );
      Assert.equal(await impl.getToken(), null, "The cached token is cleared");
      Assert.equal(fallbacks, 1, "A fallback is requested");
      Assert.equal(
        AuthProvider.guestRefusal,
        { 12: "max_guests", 15: "guests_disabled" }[result.body?.error] ?? null,
        "Only a refusal of guest access is recorded"
      );
      GuestAuthProviderImpl.clearRefusal();
    });
  }
});

add_task(async function test_handleTokenRejection_refresh_transient_failure() {
  for (const result of [
    { token_type: "Bearer" },
    500,
    503,
    403,
    404,
    { httpStatus: 404, body: { error: 8 } },
  ]) {
    await withMockMLPA("fetch", { refresh: () => result }, async () => {
      const impl = new GuestAuthProviderImpl();
      let fallbacks = 0;
      impl.addEventListener(
        "AuthProviderImpl:FallbackNeeded",
        () => fallbacks++
      );
      Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

      Assert.ok(
        !(await impl.handleTokenRejection("guest-token", {
          isRetry: false,
          status: 401,
        })),
        `No retry after a failed refresh: ${JSON.stringify(result)}`
      );
      Assert.equal(
        await impl.getToken(),
        "guest-token",
        "The cached token is kept"
      );
      Assert.equal(fallbacks, 0, "No fallback is requested");
    });
  }
});

add_task(async function test_handleTokenRejection_refresh_network_error() {
  await withMockMLPA("fetch", {}, async () => {
    await SpecialPowers.pushPrefEnv({
      // eslint-disable-next-line sdl/no-insecure-url
      set: [["browser.smartwindow.endpoint", "http://localhost:1/v1"]],
    });
    const impl = new GuestAuthProviderImpl();
    let fallbacks = 0;
    impl.addEventListener("AuthProviderImpl:FallbackNeeded", () => fallbacks++);
    Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

    Assert.ok(
      !(await impl.handleTokenRejection("guest-token", {
        isRetry: false,
        status: 401,
      })),
      "No retry after a network error"
    );
    Assert.equal(await impl.getToken(), "guest-token", "The token is kept");
    Assert.equal(fallbacks, 0, "No fallback is requested");
    await SpecialPowers.popPrefEnv();
  });
});

add_task(async function test_handleTokenRejection_falls_back_without_refresh() {
  for (const { status, error } of [
    { status: 401, error: 15 },
    { status: 404, error: 15 },
    { status: 403, error: 12 },
  ]) {
    let refreshRequests = 0;
    await withMockMLPA(
      "fetch",
      {
        refresh: () => {
          refreshRequests++;
          return { access_token: "refreshed-token", token_type: "Bearer" };
        },
      },
      async () => {
        const impl = new GuestAuthProviderImpl();
        let fallbacks = 0;
        impl.addEventListener(
          "AuthProviderImpl:FallbackNeeded",
          () => fallbacks++
        );
        Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

        Assert.ok(
          !(await impl.handleTokenRejection("guest-token", {
            isRetry: false,
            status,
            error,
          })),
          `${status} ${error} is not retried`
        );
        Assert.equal(refreshRequests, 0, "No refresh request is sent");
        Assert.equal(await impl.getToken(), null, "The token is cleared");
        Assert.equal(fallbacks, 1, "A fallback is requested");
        Assert.equal(
          AuthProvider.guestRefusal,
          error === 12 ? "max_guests" : "guests_disabled",
          "The refusal is recorded"
        );
        GuestAuthProviderImpl.clearRefusal();
      }
    );
  }
});

add_task(async function test_handleTokenRejection_keeps_token() {
  for (const { status, error } of [
    { status: 403, error: 4 },
    { status: 403, error: undefined },
  ]) {
    await withMockMLPA("fetch", {}, async () => {
      const impl = new GuestAuthProviderImpl();
      let fallbacks = 0;
      impl.addEventListener(
        "AuthProviderImpl:FallbackNeeded",
        () => fallbacks++
      );
      Services.prefs.setStringPref(PREF_TOKEN, "guest-token");

      Assert.ok(
        !(await impl.handleTokenRejection("guest-token", {
          isRetry: false,
          status,
          error,
        })),
        `${status} ${error} is not retried`
      );
      Assert.equal(await impl.getToken(), "guest-token", "The token is kept");
      Assert.equal(fallbacks, 0, "No fallback is requested");
    });
  }
});

add_task(async function test_auth_impl_set_on_setImpl() {
  Services.fog.testResetFOG();
  try {
    AuthProvider.setImpl(new GuestAuthProviderImpl());
    Assert.equal(
      Glean.smartWindow.authImpl.testGetValue(),
      "guest",
      "auth_impl is guest"
    );
    AuthProvider.setImpl(new FxaAuthProviderImpl());
    Assert.equal(
      Glean.smartWindow.authImpl.testGetValue(),
      "fxa",
      "auth_impl is fxa"
    );
  } finally {
    AuthProvider.setImpl(new FxaAuthProviderImpl());
  }
});

add_task(async function test_auth_impl_pref_change_switches_to_fxa() {
  const sb = sinon.createSandbox();
  sb.stub(FxaAuthProviderImpl.prototype, "getToken").resolves("fxa-token");
  Services.prefs.setStringPref(PREF_TOKEN, "guest-token");
  AuthProvider.setImpl(new GuestAuthProviderImpl());
  Services.fog.testResetFOG();

  try {
    await SpecialPowers.pushPrefEnv({ set: [[PREF_AUTH_IMPL, "guest"]] });
    Assert.equal(
      await AuthProvider.getToken(),
      "guest-token",
      "Setting the pref to guest keeps the guest impl"
    );

    await SpecialPowers.pushPrefEnv({ set: [[PREF_AUTH_IMPL, "fxa"]] });
    Assert.equal(
      await AuthProvider.getToken(),
      "fxa-token",
      "Setting the pref to fxa switches to the FxA impl"
    );
    assertSwitched("guest", "fxa", "other");

    await SpecialPowers.popPrefEnv();
    await SpecialPowers.popPrefEnv();
  } finally {
    sb.restore();
    Services.prefs.clearUserPref(PREF_TOKEN);
  }
});

add_task(async function test_rejected_token_switches_to_fxa() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF_AUTH_IMPL, "guest"]] });
  AuthProvider.setImpl(new GuestAuthProviderImpl());
  const sb = sinon.createSandbox();
  const fxaGetToken = sb
    .stub(FxaAuthProviderImpl.prototype, "getToken")
    .resolves("fxa-token");
  Services.prefs.setStringPref(PREF_TOKEN, "guest-token");
  Services.fog.testResetFOG();

  try {
    Assert.equal(await AuthProvider.getToken(), "guest-token", "Guest token");

    await withMockMLPA("fetch", {}, () =>
      AuthProvider.handleTokenRejection("guest-token", {
        isRetry: false,
        status: 401,
      })
    );

    Assert.equal(
      Services.prefs.getStringPref(PREF_AUTH_IMPL),
      "fxa",
      "The auth impl pref is switched to FxA"
    );
    assertSwitched("guest", "fxa", "token_rejected");
    Assert.equal(
      await AuthProvider.getToken(),
      "fxa-token",
      "AuthProvider uses FxA after the guest token is rejected"
    );
    Assert.ok(fxaGetToken.calledOnce, "The FxA impl provides the token");
  } finally {
    sb.restore();
    Services.prefs.clearUserPref(PREF_TOKEN);
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_fxa_sign_in_switches_to_fxa() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF_AUTH_IMPL, ""]] });
  AuthProvider.setImpl(new GuestAuthProviderImpl());
  Services.fog.testResetFOG();
  const sb = sinon.createSandbox();
  sb.stub(FxaSignedInWatcher, "signedIn").get(() => true);

  try {
    FxaSignedInWatcher.dispatchEvent(
      new Event("FxaSignedInWatcher:StateChanged")
    );

    Assert.equal(
      Services.prefs.getStringPref(PREF_AUTH_IMPL),
      "fxa",
      "The auth impl pref is set to FxA"
    );
    Assert.equal(
      await AuthProvider.getProviderName(),
      "fxa",
      "AuthProvider uses FxA after the account signs in"
    );
    assertSwitched("guest", "fxa", "fxa_signed_in");
  } finally {
    sb.restore();
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_rejected_token_with_guest_disabled() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF_AUTH_IMPL, "fxa"]] });
  const sb = sinon.createSandbox();
  const fxaGetToken = sb
    .stub(FxaAuthProviderImpl.prototype, "getToken")
    .resolves("fxa-token");
  Services.prefs.setStringPref(PREF_TOKEN, "guest-token");
  AuthProvider.setImpl(new GuestAuthProviderImpl());

  try {
    await withMockMLPA("fetch", {}, () =>
      AuthProvider.handleTokenRejection("guest-token", {
        isRetry: false,
        status: 401,
      })
    );

    Assert.equal(
      await AuthProvider.getToken(),
      null,
      "AuthProvider keeps the guest impl when the pref is out of sync"
    );
    Assert.ok(fxaGetToken.notCalled, "The FxA impl is not used");
  } finally {
    sb.restore();
    Services.prefs.clearUserPref(PREF_TOKEN);
    AuthProvider.setImpl(new FxaAuthProviderImpl());
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_signIn_declined_tou() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [PREF_TOU_CONSENT_TIME, 0],
      [PREF_AUTH_IMPL, "guest"],
    ],
  });
  AuthProvider.setImpl(new GuestAuthProviderImpl());
  const sb = sinon.createSandbox();
  const show = sb.stub(AccessSpotlight, "showTermsOfUse").resolves(false);
  let verifyRequests = 0;

  try {
    await withMockMLPA(
      "fetch",
      () => {
        verifyRequests++;
        return { access_token: "guest-token", token_type: "Bearer" };
      },
      async () => {
        Assert.ok(
          !(await AuthProvider.maybeSignIn(gBrowser.selectedBrowser)),
          "maybeSignIn resolves to false"
        );
        Assert.ok(show.calledOnce, "The ToU Spotlight is shown");
        Assert.equal(verifyRequests, 0, "MLPA is not contacted");
        Assert.equal(await AuthProvider.getToken(), null, "No token is cached");
        Assert.equal(
          Services.prefs.getIntPref(PREF_TOU_CONSENT_TIME),
          0,
          "No consent is recorded"
        );
      }
    );
  } finally {
    sb.restore();
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_signIn_accepted_tou() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [PREF_TOU_CONSENT_TIME, 0],
      [PREF_AUTH_IMPL, "guest"],
    ],
  });
  AuthProvider.setImpl(new GuestAuthProviderImpl());
  const sb = sinon.createSandbox();
  const show = sb.stub(AccessSpotlight, "showTermsOfUse").resolves(true);

  try {
    await withMockMLPA(
      "fetch",
      () => ({ access_token: "guest-token", token_type: "Bearer" }),
      async () => {
        Assert.ok(
          await AuthProvider.maybeSignIn(gBrowser.selectedBrowser),
          "maybeSignIn"
        );
        Assert.ok(show.calledOnce, "The ToU Spotlight is shown");
        Assert.greater(
          Services.prefs.getIntPref(PREF_TOU_CONSENT_TIME),
          0,
          "AuthProvider records the consent"
        );
        Assert.equal(await AuthProvider.getToken(), "guest-token", "getToken");
      }
    );
  } finally {
    sb.restore();
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_signIn_skips_tou_with_consent() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF_AUTH_IMPL, "guest"]] });
  AuthProvider.setImpl(new GuestAuthProviderImpl());
  const sb = sinon.createSandbox();
  const show = sb.stub(AccessSpotlight, "showTermsOfUse").resolves(false);

  try {
    await withMockMLPA(
      "fetch",
      () => ({ access_token: "guest-token", token_type: "Bearer" }),
      async () => {
        Assert.ok(
          await AuthProvider.maybeSignIn(gBrowser.selectedBrowser),
          "maybeSignIn"
        );
        Assert.ok(show.notCalled, "The ToU Spotlight is not shown");
        Assert.equal(await AuthProvider.getToken(), "guest-token", "getToken");
      }
    );
  } finally {
    sb.restore();
    await SpecialPowers.popPrefEnv();
  }
});

/**
 * Runs AccessSpotlight.showTermsOfUse with the Spotlight dialog stubbed out.
 *
 * @param {boolean} accept Whether the stubbed dialog accepts the ToU.
 * @returns {Promise<object>} The result of show and the Spotlight stub.
 */
async function runTermsOfUseSpotlight(accept) {
  const sb = sinon.createSandbox();
  const showSpotlightDialog = sb
    .stub(Spotlight, "showSpotlightDialog")
    .callsFake(async (browser, message) => {
      if (accept) {
        await SpecialMessageActions.handleAction(
          message.content.screens[0].content.additional_button.action,
          browser
        );
      }
      return true;
    });

  try {
    const accepted = await AccessSpotlight.showTermsOfUse(
      gBrowser.selectedBrowser
    );
    return { accepted, showSpotlightDialog };
  } finally {
    sb.restore();
  }
}

add_task(async function test_tou_spotlight_accepted() {
  const { accepted, showSpotlightDialog } = await runTermsOfUseSpotlight(true);
  Assert.ok(accepted, "show resolves to true");
  Assert.ok(showSpotlightDialog.calledOnce, "The Spotlight is shown");
  const message = showSpotlightDialog.firstCall.args[1];
  Assert.equal(
    message.id,
    "AI_WINDOW_TOU_GUEST_MODAL",
    "The guest ToU message is shown"
  );
  const screen = message.content.screens[0].content;
  Assert.equal(
    screen.logo.imageURL,
    "chrome://browser/content/aiwindow/assets/kit-walk-screen.svg",
    "The modal shows the Kit illustration"
  );
  Assert.equal(screen.title.string_id, "smartwindow-tou-title");
  Assert.equal(screen.subtitle.string_id, "smartwindow-tou-intro");
  Assert.deepEqual(
    screen.above_button_content.map(item => item.text.string_id),
    ["smartwindow-tou-terms-smartwindow"],
    "Only the Smart Window terms are asked for"
  );
  Assert.deepEqual(
    screen.above_button_content[0].link_keys,
    ["terms_of_use", "privacy_notice"],
    "The body links to the Terms of Use and the Privacy Notice"
  );
  Assert.equal(
    screen.additional_button.label.string_id,
    "smartwindow-tou-continue"
  );
  Assert.equal(
    screen.additional_button.action.type,
    "ACCEPT_SMARTWINDOW_TOU",
    "Continue accepts the Terms of Use"
  );
  Assert.equal(screen.primary_button.label.string_id, "smartwindow-tou-cancel");
  Assert.ok(screen.primary_button.action.dismiss, "Cancel dismisses");
  Assert.ok(screen.dismiss_button.action.dismiss, "The close button dismisses");
  Assert.ok(
    !message.content.requireAction && !message.content.disableEscClose,
    "The modal can be closed without choosing"
  );
});

add_task(async function test_tou_spotlight_declined() {
  const { accepted, showSpotlightDialog } = await runTermsOfUseSpotlight(false);
  Assert.ok(!accepted, "show resolves to false");
  Assert.ok(showSpotlightDialog.calledOnce, "The Spotlight is shown");
});

/**
 * Pushes prefs for a user who hasn't accepted the Firefox Terms of Use.
 *
 * @param {object} options
 * @param {boolean} options.smartWindowConsent Whether the Smart Window Terms of
 *   Use were accepted.
 */
async function pushNoFirefoxToUPrefs({ smartWindowConsent }) {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["termsofuse.bypassNotification", false],
      ["termsofuse.acceptedVersion", 0],
      ["termsofuse.acceptedDate", "0"],
      [PREF_TOU_CONSENT_TIME, smartWindowConsent ? 1735689600 : 0],
    ],
  });
}

add_task(async function test_firefox_tou_spotlight_asks_for_both_terms() {
  await pushNoFirefoxToUPrefs({ smartWindowConsent: false });
  try {
    const { accepted, showSpotlightDialog } =
      await runTermsOfUseSpotlight(true);
    Assert.ok(accepted, "show resolves to true");
    const message = showSpotlightDialog.firstCall.args[1];
    Assert.equal(message.id, "AI_WINDOW_FIREFOX_TOU_MODAL");
    const screen = message.content.screens[0].content;
    Assert.equal(screen.title.string_id, "smartwindow-tou-title");
    Assert.deepEqual(
      screen.above_button_content.map(item => item.text.string_id),
      [
        "smartwindow-tou-terms-both-intro",
        "smartwindow-tou-terms-firefox-links",
        "smartwindow-tou-terms-smartwindow-links",
      ],
      "Both terms are asked for"
    );
    Assert.deepEqual(
      screen.above_button_content.map(item => item.link_keys),
      [
        [],
        ["firefox_terms_of_use", "firefox_privacy_notice"],
        ["terms_of_use", "privacy_notice"],
      ],
      "The Firefox and Smart Window documents are linked"
    );
    Assert.deepEqual(
      screen.additional_button.action.data.actions.map(a => a.type),
      ["SET_PREF", "SET_PREF", "ACCEPT_SMARTWINDOW_TOU"],
      "Accepting records both terms"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_firefox_tou_spotlight_firefox_terms_only() {
  await pushNoFirefoxToUPrefs({ smartWindowConsent: true });
  try {
    const declined = await runTermsOfUseSpotlight(false);
    Assert.ok(
      !declined.accepted,
      "show resolves to false when the user declines"
    );
    const screen =
      declined.showSpotlightDialog.firstCall.args[1].content.screens[0].content;
    Assert.deepEqual(
      screen.above_button_content.map(item => item.text.string_id),
      ["smartwindow-tou-terms-firefox"],
      "Only the Firefox terms are asked for"
    );
    Assert.deepEqual(screen.above_button_content[0].link_keys, [
      "firefox_terms_of_use",
      "firefox_privacy_notice",
    ]);
    Assert.ok(!screen.terms_of_use, "The Smart Window terms are not linked");
    Assert.ok(
      screen.additional_button.action.data.actions.every(
        a => a.type === "SET_PREF"
      ),
      "Accepting doesn't accept the Smart Window terms again"
    );

    Assert.ok(
      (await runTermsOfUseSpotlight(true)).accepted,
      "show resolves to true when the user accepts"
    );
    Assert.equal(
      Services.prefs.getIntPref("termsofuse.acceptedVersion"),
      Services.prefs.getIntPref("termsofuse.currentVersion"),
      "The current Firefox Terms of Use version is recorded"
    );
    Assert.notEqual(
      Services.prefs.getStringPref("termsofuse.acceptedDate"),
      "0",
      "The Firefox Terms of Use acceptance date is recorded"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_signIn_shows_tou_for_firefox_terms() {
  await pushNoFirefoxToUPrefs({ smartWindowConsent: true });
  await SpecialPowers.pushPrefEnv({ set: [[PREF_AUTH_IMPL, "guest"]] });
  AuthProvider.setImpl(new GuestAuthProviderImpl());
  const sb = sinon.createSandbox();
  const show = sb.stub(AccessSpotlight, "showTermsOfUse").resolves(false);
  try {
    Assert.ok(
      !(await AuthProvider.maybeSignIn(gBrowser.selectedBrowser)),
      "maybeSignIn resolves to false when the user declines"
    );
    Assert.ok(
      show.calledOnce,
      "The ToU Spotlight is shown although the Smart Window ToU were accepted"
    );
  } finally {
    sb.restore();
    await SpecialPowers.popPrefEnv();
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_unavailable_spotlight() {
  const sb = sinon.createSandbox();
  const showSpotlightDialog = sb
    .stub(Spotlight, "showSpotlightDialog")
    .resolves(true);

  try {
    Assert.ok(
      await AccessSpotlight.showAccessError(gBrowser.selectedBrowser, null),
      "showAccessError resolves to true"
    );
    Assert.ok(showSpotlightDialog.calledOnce, "The Spotlight is shown");
    Assert.equal(
      showSpotlightDialog.firstCall.args[1].id,
      "AI_WINDOW_GUEST_UNAVAILABLE_MODAL",
      "The unavailable message is shown"
    );
    const screen =
      showSpotlightDialog.firstCall.args[1].content.screens[0].content;
    Assert.equal(
      screen.logo.imageURL,
      "chrome://browser/content/aiwindow/assets/kit-sleep-inactive.svg",
      "The modal shows the sleeping illustration"
    );
    const { orderedExecution, actions } = screen.additional_button.action.data;
    Assert.ok(orderedExecution, "The sign in actions run in order");
    Assert.deepEqual(
      actions.map(a => a.type),
      ["FXA_SIGNIN_FLOW", "FXA_AIWINDOW_SIGNIN_FLOW"],
      "Sign in signs in to FxA, then launches Smart Window"
    );
    Assert.ok(
      actions[1].requiresPrevious,
      "Smart Window is only launched after a successful FxA sign-in"
    );
    Assert.ok(screen.additional_button.action.dismiss, "Sign in dismisses");
    Assert.ok(screen.primary_button.action.dismiss, "Not now dismisses");
  } finally {
    sb.restore();
  }
});

/**
 * Runs AccessSpotlight.showAccessError with the Spotlight dialog stubbed out.
 *
 * @param {?string} refusal
 * @returns {Promise<object>} The Spotlight message that was shown.
 */
async function showAccessErrorFor(refusal) {
  const sb = sinon.createSandbox();
  const showSpotlightDialog = sb
    .stub(Spotlight, "showSpotlightDialog")
    .resolves(true);
  try {
    Assert.ok(
      await AccessSpotlight.showAccessError(gBrowser.selectedBrowser, refusal),
      "showAccessError resolves to true"
    );
    Assert.ok(showSpotlightDialog.calledOnce, "The Spotlight is shown");
    return showSpotlightDialog.firstCall.args[1];
  } finally {
    sb.restore();
  }
}

add_task(async function test_guest_cap_spotlight() {
  const message = await showAccessErrorFor("max_guests");
  Assert.equal(message.id, "AI_WINDOW_GUEST_CAP_MODAL");
  const screen = message.content.screens[0].content;
  Assert.deepEqual(
    screen.additional_button.action.data.actions.map(a => a.type),
    ["FXA_SIGNIN_FLOW", "FXA_AIWINDOW_SIGNIN_FLOW"],
    "Sign in signs in to FxA, then launches Smart Window"
  );
  Assert.ok(screen.primary_button.action.dismiss, "Not now dismisses");
});

add_task(async function test_access_error_spotlight_unavailable() {
  for (const refusal of [null, "guests_disabled"]) {
    const message = await showAccessErrorFor(refusal);
    Assert.equal(
      message.id,
      "AI_WINDOW_GUEST_UNAVAILABLE_MODAL",
      `${refusal} shows the unavailable modal`
    );
  }
});
