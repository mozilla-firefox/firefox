/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AccessService, AccessStates } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs"
);
const { AuthProvider } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

const ENABLED_PREF = "browser.smartwindow.enabled";
const LAST_STATE_PREF = "browser.smartwindow.access.lastState";
const TOU_PREF = "browser.smartwindow.tos.consentTime";

const GUESTS_DISABLED_ERROR = { status: 401, error: 15 };
const GUEST_POOL_HOURLY_BUDGET_ERROR = { status: 429, error: 11 };
const DAILY_CHAT_BUDGET_ERROR = { status: 429, error: 1 };
const RATE_LIMIT_ERROR = { status: 429, error: 2 };

let signedIn = true;
let providerName = "guest";
const sandbox = sinon.createSandbox();
sandbox.stub(AuthProvider, "signedIn").get(() => signedIn);
sandbox.stub(AuthProvider, "currentProviderName").get(() => providerName);
registerCleanupFunction(() => {
  sandbox.restore();
  Services.prefs.clearUserPref(TOU_PREF);
  Services.prefs.clearUserPref(ENABLED_PREF);
  Services.prefs.clearUserPref(LAST_STATE_PREF);
});

/**
 * @returns {?{state: ?string, error: ?string}} The saved state and limit
 */
function getSaved() {
  return JSON.parse(Services.prefs.getStringPref(LAST_STATE_PREF, "null"));
}

/**
 * Restarts AccessService.
 *
 * @param {?string} backend The provider name AuthProvider has chosen at init
 * @param {string} [saved] The value of the saved state pref while stopped
 */
function restart(backend, saved) {
  AccessService.uninit();
  if (saved !== undefined) {
    Services.prefs.setStringPref(LAST_STATE_PREF, saved);
  }
  providerName = backend;
  AccessService.init();
}

function recordStateChanges() {
  const events = [];
  const listener = ({ detail: { state, prevState, reason } }) =>
    events.push({ state, prevState, reason });
  AccessService.addEventListener("AccessService:StateChanged", listener);
  registerCleanupFunction(() =>
    AccessService.removeEventListener("AccessService:StateChanged", listener)
  );
  return events;
}

add_setup(function () {
  Services.prefs.setIntPref(TOU_PREF, 1735689600);
  Services.prefs.setBoolPref(ENABLED_PREF, true);
  AccessService.init();
});

add_task(function test_getErrorReason() {
  const cases = [
    // Refusals of guest access are not limits.
    [GUESTS_DISABLED_ERROR, null],
    [{ status: 403, error: 4 }, "max_signed_in_users"],
    [{ status: 403, error: 12 }, null],
    [GUEST_POOL_HOURLY_BUDGET_ERROR, "guest_pool_hourly_budget"],
    [DAILY_CHAT_BUDGET_ERROR, "daily_chat_budget"],
    [RATE_LIMIT_ERROR, "rate_limit"],
    // Streamed errors arrive as an SSE event with no status.
    [{ error: 11 }, "guest_pool_hourly_budget"],
    [{ metadata: { errorMessage: 2 } }, "rate_limit"],
    [{ status: 400, error: 8 }, null],
    [{ status: 401 }, null],
    [null, null],
  ];
  for (const [error, expected] of cases) {
    Assert.equal(
      AccessService.getErrorReason(error),
      expected,
      `${JSON.stringify(error)} is ${expected}`
    );
  }
});

add_task(function test_unauthenticated_comes_before_a_limit() {
  AccessService.reportError(RATE_LIMIT_ERROR);
  Assert.equal(AccessService.state, AccessStates.UNAVAILABLE);
  Assert.equal(AccessService.reason, "rate_limit");

  signedIn = false;
  AccessService.recomputeState();
  Assert.equal(AccessService.state, AccessStates.UNAUTHENTICATED);
  Assert.equal(AccessService.reason, null);

  signedIn = true;
  AccessService.recomputeState();
  Assert.equal(
    AccessService.state,
    AccessStates.UNAVAILABLE,
    "The limit is back once the user is signed in"
  );
  AccessService.reportSuccess();
});

add_task(function test_state_changes() {
  AccessService.reportSuccess();
  const events = recordStateChanges();

  AccessService.reportError(RATE_LIMIT_ERROR);
  AccessService.reportError(RATE_LIMIT_ERROR);
  Assert.deepEqual(
    events,
    [{ state: "unavailable", prevState: "ready", reason: "rate_limit" }],
    "Repeating the same limit is not a change"
  );

  AccessService.reportError(GUEST_POOL_HOURLY_BUDGET_ERROR);
  Assert.deepEqual(
    events.at(-1),
    {
      state: "unavailable",
      prevState: "unavailable",
      reason: "guest_pool_hourly_budget",
    },
    "Another limit changes the reason"
  );

  AccessService.reportError({ status: 500 });
  Assert.equal(events.length, 2, "An error that is not a limit is ignored");

  AccessService.reportSuccess("memories");
  Assert.deepEqual(
    events.at(-1),
    { state: "ready", prevState: "unavailable", reason: null },
    "Any success ends the guest pool"
  );

  AccessService.reportSuccess();
  Assert.equal(events.length, 3, "A success when ready is not a change");
});

add_task(function test_daily_budget_is_chat_only() {
  AccessService.reportSuccess();

  AccessService.reportError(DAILY_CHAT_BUDGET_ERROR, "memories");
  Assert.equal(
    AccessService.state,
    AccessStates.READY,
    "Another service type's daily budget does not block chat"
  );

  AccessService.reportError(DAILY_CHAT_BUDGET_ERROR, "ai");
  Assert.equal(AccessService.reason, "daily_chat_budget");
  AccessService.reportSuccess("memories");
  Assert.equal(
    AccessService.reason,
    "daily_chat_budget",
    "Another service type's success does not end chat's daily budget"
  );
  AccessService.reportSuccess("ai");
  Assert.equal(AccessService.state, AccessStates.READY);
});

add_task(function test_auth_impl_switch_resets() {
  AccessService.reportError(RATE_LIMIT_ERROR);
  providerName = "fxa";
  AccessService.recomputeState();
  Assert.equal(
    AccessService.state,
    AccessStates.READY,
    "Another identity starts without the limit"
  );

  AccessService.reportError(RATE_LIMIT_ERROR);
  AccessService.recomputeState();
  Assert.equal(
    AccessService.reason,
    "rate_limit",
    "Recomputing on the same backend keeps the limit"
  );
  AccessService.reportSuccess();
  providerName = "guest";
  AccessService.recomputeState();
});

add_task(function test_saved_state_until_backend_chosen() {
  try {
    restart("guest");
    Assert.deepEqual(getSaved(), { state: "ready", error: null });

    restart(null);
    Assert.equal(
      AccessService.state,
      AccessStates.READY,
      "The saved state is used until a backend is chosen"
    );
    signedIn = false;
    AccessService.recomputeState();
    Assert.equal(
      AccessService.state,
      AccessStates.READY,
      "Auth changes before a backend is chosen keep the saved state"
    );

    providerName = "fxa";
    AccessService.recomputeState();
    Assert.equal(
      AccessService.state,
      AccessStates.UNAUTHENTICATED,
      "The state is computed once a backend is chosen"
    );
    Assert.deepEqual(
      getSaved(),
      { state: "unauthenticated", error: null },
      "The computed state is saved"
    );

    signedIn = true;
    AccessService.recomputeState();
    AccessService.reportError(RATE_LIMIT_ERROR);
    restart(null);
    Assert.equal(AccessService.state, AccessStates.UNAVAILABLE);
    Assert.equal(
      AccessService.reason,
      "rate_limit",
      "A saved UNAVAILABLE state comes with its limit"
    );

    restart(null, JSON.stringify({ state: "unavailable", error: null }));
    Assert.equal(
      AccessService.state,
      AccessStates.UNINITIALIZED,
      "A saved UNAVAILABLE state without a limit is not used"
    );

    for (const value of ["", "not json", '{"state":"unknown"}']) {
      restart(null, value);
      Assert.equal(
        AccessService.state,
        AccessStates.UNINITIALIZED,
        `${JSON.stringify(value)} is not a saved state`
      );
    }
  } finally {
    signedIn = true;
    restart("guest");
    AccessService.reportSuccess();
  }
});
