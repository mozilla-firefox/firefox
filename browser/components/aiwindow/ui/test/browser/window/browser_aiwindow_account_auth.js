/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SpecialMessageActions } = ChromeUtils.importESModule(
  "resource://messaging-system/lib/SpecialMessageActions.sys.mjs"
);

const { FxAccounts } = ChromeUtils.importESModule(
  "resource://gre/modules/FxAccounts.sys.mjs"
);

const { FxaAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/FxaAuthProviderImpl.sys.mjs"
);

const { GuestAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/GuestAuthProviderImpl.sys.mjs"
);

const PREF_CONSENT_TIME = "browser.smartwindow.tos.consentTime";
const CONSENT_TIME = 1735689600;

describe("AuthProvider.runSignInFlow", () => {
  let sb;

  beforeEach(() => {
    Services.fog.testResetFOG();
    sb = sinon.createSandbox();
  });

  afterEach(() => {
    sb?.restore();
    sb = null;
  });

  describe("before first run is completed", () => {
    usePrefs([["browser.smartwindow.firstrun.hasCompleted", false]]);

    it("keeps the sign-in page open when it finishes", async () => {
      const fxaSignInFlow = stubSignInFlow(sb);

      await AuthProvider.runSignInFlow(gBrowser.selectedBrowser, {
        reason: "signed_out",
      });

      Assert.ok(
        fxaSignInFlow.calledOnce,
        "fxaSignInFlow should be called once"
      );
      Assert.equal(
        fxaSignInFlow.getCall(0).args[0].autoClose,
        false,
        "autoClose is false when firstrun hasCompleted is false"
      );
    });
  });

  describe("after first run is completed", () => {
    usePrefs([["browser.smartwindow.firstrun.hasCompleted", true]]);

    it("closes the sign-in page when it finishes", async () => {
      const fxaSignInFlow = stubSignInFlow(sb);

      await AuthProvider.runSignInFlow(gBrowser.selectedBrowser, {
        reason: "signed_out",
      });

      Assert.ok(
        fxaSignInFlow.calledOnce,
        "fxaSignInFlow should be called once"
      );
      Assert.equal(
        fxaSignInFlow.getCall(0).args[0].autoClose,
        true,
        "autoClose is true when firstrun hasCompleted is true"
      );
    });
  });

  it("records the reason it is given on signin_flow_started", async () => {
    stubSignInFlow(sb);

    await AuthProvider.runSignInFlow(gBrowser.selectedBrowser, {
      reason: "both",
    });

    Assert.equal(
      singleEventExtra(
        Glean.smartWindow.signinFlowStarted,
        "signin_flow_started"
      ).reason,
      "both",
      "reason is the one passed to runSignInFlow"
    );
  });

  it("records the fxa provider", async () => {
    stubSignInFlow(sb);

    await AuthProvider.runSignInFlow(gBrowser.selectedBrowser, {
      reason: "signed_out",
    });

    assertProviderRecorded("fxa");
  });

  describe("with the guest provider", () => {
    beforeEach(() => {
      sb.stub(GuestAuthProviderImpl.prototype, "signIn").resolves(true);
      AuthProvider.setImpl(new GuestAuthProviderImpl());
    });

    afterEach(() => {
      AuthProvider.setImpl(new FxaAuthProviderImpl());
    });

    it("records the guest provider", async () => {
      stubSignInFlow(sb);

      await AuthProvider.runSignInFlow(gBrowser.selectedBrowser, {
        reason: "signed_out",
      });

      assertProviderRecorded("guest");
    });
  });

  it("resolves true and records completed when the user signs in", async () => {
    stubSignInFlow(sb, { flow: true });

    const didSignIn = await AuthProvider.runSignInFlow(
      gBrowser.selectedBrowser,
      { reason: "signed_out" }
    );

    Assert.equal(didSignIn, true, "runSignInFlow resolves true");
    assertOutcomeRecorded("completed");
  });

  it("resolves false and records abandoned when the user leaves", async () => {
    stubSignInFlow(sb, { flow: false });

    const didSignIn = await AuthProvider.runSignInFlow(
      gBrowser.selectedBrowser,
      { reason: "signed_out" }
    );

    Assert.equal(didSignIn, false, "runSignInFlow resolves false");
    assertOutcomeRecorded("abandoned");
  });

  it("shows no sign-in page and records blocked when accounts can't connect", async () => {
    const fxaSignInFlow = stubSignInFlow(sb, { canConnect: false });

    const didSignIn = await AuthProvider.runSignInFlow(
      gBrowser.selectedBrowser,
      { reason: "signed_out" }
    );

    Assert.equal(didSignIn, false, "runSignInFlow resolves false");
    Assert.ok(fxaSignInFlow.notCalled, "No sign-in page is shown");
    assertOutcomeRecorded("blocked");
  });

  it("rethrows a sign-in error and records error", async () => {
    const error = new Error("sign-in failed");
    stubSignInFlow(sb, { flow: error });

    await Assert.rejects(
      AuthProvider.runSignInFlow(gBrowser.selectedBrowser, {
        reason: "signed_out",
      }),
      e => e === error,
      "runSignInFlow rethrows"
    );

    assertOutcomeRecorded("error");
  });
});

describe("AuthProvider.maybeSignIn", () => {
  let sb;

  beforeEach(() => {
    Services.fog.testResetFOG();
    sb = sinon.createSandbox();
  });

  afterEach(() => {
    sb?.restore();
    sb = null;
  });

  describe("without Terms of Use consent", () => {
    usePrefs([[PREF_CONSENT_TIME, 0]]);

    it("asks a signed-out user to sign in for reason both", async () => {
      const runSignInFlow = stubAuthProvider(sb, {
        signedIn: false,
        didSignIn: false,
      });

      await AuthProvider.maybeSignIn(gBrowser.selectedBrowser);

      Assert.equal(
        runSignInFlow.getCall(0).args[1].reason,
        "both",
        "reason is both with consentTime 0 and signedIn false"
      );
    });

    it("asks a signed-in user to sign in for reason no_consent", async () => {
      const runSignInFlow = stubAuthProvider(sb, {
        signedIn: true,
        didSignIn: false,
      });

      await AuthProvider.maybeSignIn(gBrowser.selectedBrowser);

      Assert.equal(
        runSignInFlow.getCall(0).args[1].reason,
        "no_consent",
        "reason is no_consent with consentTime 0 and signedIn true"
      );
    });

    it("grants access and records consent after the user signs in", async () => {
      const runSignInFlow = stubAuthProvider(sb, { signedIn: true });

      const hasAccess = await AuthProvider.maybeSignIn(
        gBrowser.selectedBrowser
      );

      Assert.ok(hasAccess, "Access is granted after signing in");
      Assert.ok(
        runSignInFlow.calledOnce,
        "runSignInFlow should be called once"
      );
      Assert.equal(
        runSignInFlow.getCall(0).args[1].reason,
        "no_consent",
        "runSignInFlow is given the denial reason"
      );
      Assert.ok(
        AuthProvider.hasToUConsent,
        "ToU consent is recorded after signing in"
      );
    });

    it("denies access when the user doesn't sign in", async () => {
      stubAuthProvider(sb, { didSignIn: false });

      const hasAccess = await AuthProvider.maybeSignIn(
        gBrowser.selectedBrowser
      );

      Assert.ok(!hasAccess, "Access is denied");
      Assert.ok(!AuthProvider.hasToUConsent, "ToU consent is not recorded");
    });
  });

  describe("with Terms of Use consent", () => {
    usePrefs([[PREF_CONSENT_TIME, CONSENT_TIME]]);

    it("asks a signed-out user to sign in for reason signed_out", async () => {
      const runSignInFlow = stubAuthProvider(sb, {
        signedIn: false,
        didSignIn: false,
      });

      await AuthProvider.maybeSignIn(gBrowser.selectedBrowser);

      Assert.equal(
        runSignInFlow.getCall(0).args[1].reason,
        "signed_out",
        `reason is signed_out with consentTime ${CONSENT_TIME} and signedIn false`
      );
    });

    it("allows a signed-in user without starting a sign-in flow", async () => {
      const runSignInFlow = stubAuthProvider(sb, { signedIn: true });

      const hasAccess = await AuthProvider.maybeSignIn(
        gBrowser.selectedBrowser
      );

      Assert.ok(hasAccess, "Access is allowed");
      Assert.ok(runSignInFlow.notCalled, "No sign-in flow is started");
      Assert.equal(
        Glean.smartWindow.signinFlowStarted.testGetValue(),
        null,
        "No signin_flow_started is recorded"
      );
    });
  });
});

describe("AuthProvider.promptSignIn", () => {
  let sb;

  usePrefs([[PREF_CONSENT_TIME, CONSENT_TIME]]);

  beforeEach(() => {
    sb = sinon.createSandbox();
  });

  afterEach(() => {
    sb?.restore();
    sb = null;
  });

  it("runs the sign-in flow for reason none when the user has access", async () => {
    const runSignInFlow = stubAuthProvider(sb, { signedIn: true });

    const didSignIn = await AuthProvider.promptSignIn(gBrowser.selectedBrowser);

    Assert.ok(didSignIn, "Sign-in succeeds");
    Assert.ok(runSignInFlow.calledOnce, "runSignInFlow should be called once");
    Assert.equal(
      runSignInFlow.getCall(0).args[1].reason,
      "none",
      "reason is none when the user already has access"
    );
  });
});

/**
 * Sets up the sign-in flow so AuthProvider.runSignInFlow can be driven to any
 * of its outcomes.
 *
 * @param {object} sb - Sinon sandbox, restored by the caller
 * @param {object} [options]
 * @param {boolean} [options.canConnect] What canConnectAccount resolves to
 * @param {boolean|Error} [options.flow] What fxaSignInFlow resolves to, or an
 *   Error for it to reject with
 * @returns {object} The fxaSignInFlow stub
 */
function stubSignInFlow(sb, { canConnect = true, flow = true } = {}) {
  sb.stub(FxAccounts, "canConnectAccount").resolves(canConnect);
  const fxaSignInFlow = sb.stub(SpecialMessageActions, "fxaSignInFlow");
  if (flow instanceof Error) {
    fxaSignInFlow.rejects(flow);
  } else {
    fxaSignInFlow.resolves(flow);
  }
  return fxaSignInFlow;
}

/**
 * Stubs AuthProvider so maybeSignIn can be driven without running a
 * sign-in flow.
 *
 * @param {object} sb - Sinon sandbox, restored by the caller
 * @param {object} [options]
 * @param {boolean} [options.signedIn] What isSignedIn resolves to
 * @param {boolean} [options.didSignIn] What runSignInFlow resolves to
 * @returns {object} The runSignInFlow stub
 */
function stubAuthProvider(sb, { signedIn = false, didSignIn = true } = {}) {
  sb.stub(AuthProvider, "isSignedIn").resolves(signedIn);
  return sb.stub(AuthProvider, "runSignInFlow").resolves(didSignIn);
}

/**
 * Asserts that exactly one event of a metric was recorded and returns its
 * extra keys.
 *
 * @param {object} metric - Glean event metric
 * @param {string} name - Event name for the assertion message
 * @returns {object}
 */
function singleEventExtra(metric, name) {
  const events = metric.testGetValue();
  Assert.equal(events?.length, 1, `One ${name} was recorded`);
  return events[0].extra;
}

/**
 * Asserts that both sign-in flow events recorded the given auth provider.
 *
 * @param {string} provider
 */
function assertProviderRecorded(provider) {
  Assert.equal(
    singleEventExtra(Glean.smartWindow.signinFlowStarted, "signin_flow_started")
      .auth_provider,
    provider,
    `signin_flow_started provider is ${provider}`
  );
  Assert.equal(
    singleEventExtra(
      Glean.smartWindow.signinFlowCompleted,
      "signin_flow_completed"
    ).auth_provider,
    provider,
    `signin_flow_completed provider is ${provider}`
  );
}

/**
 * Asserts the outcome recorded on signin_flow_completed.
 *
 * @param {string} outcome
 */
function assertOutcomeRecorded(outcome) {
  Assert.equal(
    singleEventExtra(
      Glean.smartWindow.signinFlowCompleted,
      "signin_flow_completed"
    ).outcome,
    outcome,
    `outcome is ${outcome}`
  );
}
