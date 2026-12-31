/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { FxAccounts } = ChromeUtils.importESModule(
  "resource://gre/modules/FxAccounts.sys.mjs"
);

const { FxaAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/FxaAuthProviderImpl.sys.mjs"
);

const { GuestAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/GuestAuthProviderImpl.sys.mjs"
);

const { AccessSpotlight } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AccessSpotlight.sys.mjs"
);

const PREF_CONSENT_TIME = "browser.smartwindow.tos.consentTime";
const PREF_CONSENT_SOURCE = "browser.smartwindow.tos.consentSource";
const CONSENT_TIME = 1735689600;

describe("AuthProvider.runSignInFlow", () => {
  useTelemetry();
  const sb = useSandbox();

  describe("before first run is completed", () => {
    usePrefs([["browser.smartwindow.firstrun.hasCompleted", false]]);

    it("closes the sign-in page when it finishes", async () => {
      const fxaSignInFlow = stubSignInFlow(sb);

      await AuthProvider.runSignInFlow(gBrowser.selectedBrowser, {
        reason: "signed_out",
      });

      Assert.ok(
        fxaSignInFlow.calledOnce,
        "fxaSignInFlow should be called once"
      );
      Assert.notStrictEqual(
        fxaSignInFlow.getCall(0).args[0].autoClose,
        false,
        "autoClose is not disabled, so first run opens in its own tab"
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
  useTelemetry();
  const sb = useSandbox();

  describe("without Terms of Use consent", () => {
    usePrefs([[PREF_CONSENT_TIME, 0]]);

    it("asks a signed-out user to sign in for reason both", async () => {
      const { runSignInFlow } = stubAuthProvider(sb, {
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

    it("shows the ToU Spotlight to a signed-in user instead of signing in", async () => {
      const { runSignInFlow, showToU } = stubAuthProvider(sb, {
        signedIn: true,
      });

      const hasAccess = await AuthProvider.maybeSignIn(
        gBrowser.selectedBrowser
      );

      Assert.ok(hasAccess, "Access is granted after accepting the ToU");
      Assert.ok(showToU.calledOnce, "The ToU Spotlight is shown");
      Assert.ok(runSignInFlow.notCalled, "No sign-in flow is started");
      Assert.ok(AuthProvider.hasToUConsent, "ToU consent is recorded");
    });

    it("denies access when a signed-in user declines the ToU", async () => {
      const { runSignInFlow, showToU } = stubAuthProvider(sb, {
        signedIn: true,
        acceptToU: false,
      });

      const hasAccess = await AuthProvider.maybeSignIn(
        gBrowser.selectedBrowser
      );

      Assert.ok(!hasAccess, "Access is denied");
      Assert.ok(showToU.calledOnce, "The ToU Spotlight is shown");
      Assert.ok(runSignInFlow.notCalled, "No sign-in flow is started");
      Assert.ok(!AuthProvider.hasToUConsent, "ToU consent is not recorded");
    });

    it("lets the account sign-in flow ask a signed-out user for the ToU", async () => {
      const { runSignInFlow, showToU } = stubAuthProvider(sb);

      const hasAccess = await AuthProvider.maybeSignIn(
        gBrowser.selectedBrowser
      );

      Assert.ok(hasAccess, "Access is granted after signing in");
      Assert.ok(showToU.notCalled, "The ToU Spotlight is not shown");
      Assert.ok(
        runSignInFlow.calledOnce,
        "runSignInFlow should be called once"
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

    describe("with the guest provider", () => {
      beforeEach(() => {
        AuthProvider.setImpl(new GuestAuthProviderImpl());
      });

      afterEach(() => {
        AuthProvider.setImpl(new FxaAuthProviderImpl());
      });

      it("shows the ToU Spotlight to a signed-in user instead of signing in", async () => {
        const { runSignInFlow, showToU } = stubAuthProvider(sb, {
          signedIn: true,
        });

        const hasAccess = await AuthProvider.maybeSignIn(
          gBrowser.selectedBrowser
        );

        Assert.ok(hasAccess, "Access is granted after accepting the ToU");
        Assert.ok(showToU.calledOnce, "The ToU Spotlight is shown");
        Assert.ok(runSignInFlow.notCalled, "No sign-in flow is started");
        Assert.ok(AuthProvider.hasToUConsent, "ToU consent is recorded");
      });

      it("shows the ToU Spotlight before the sign-in flow", async () => {
        const { runSignInFlow, showToU } = stubAuthProvider(sb);

        const hasAccess = await AuthProvider.maybeSignIn(
          gBrowser.selectedBrowser
        );

        Assert.ok(hasAccess, "Access is granted");
        Assert.ok(showToU.calledOnce, "The ToU Spotlight is shown");
        Assert.ok(
          showToU.calledBefore(runSignInFlow),
          "The ToU Spotlight is shown before the sign-in flow"
        );
        Assert.ok(AuthProvider.hasToUConsent, "ToU consent is recorded");
      });

      it("starts no sign-in flow when a signed-out user declines the ToU", async () => {
        const { runSignInFlow, showToU } = stubAuthProvider(sb, {
          acceptToU: false,
        });

        const hasAccess = await AuthProvider.maybeSignIn(
          gBrowser.selectedBrowser
        );

        Assert.ok(!hasAccess, "Access is denied");
        Assert.ok(showToU.calledOnce, "The ToU Spotlight is shown");
        Assert.ok(runSignInFlow.notCalled, "No sign-in flow is started");
        Assert.ok(!AuthProvider.hasToUConsent, "ToU consent is not recorded");
      });
    });
  });

  describe("with Terms of Use consent", () => {
    usePrefs([[PREF_CONSENT_TIME, CONSENT_TIME]]);

    it("asks a signed-out user to sign in for reason signed_out", async () => {
      const { runSignInFlow } = stubAuthProvider(sb, {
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
      const { runSignInFlow, showToU } = stubAuthProvider(sb, {
        signedIn: true,
      });

      const hasAccess = await AuthProvider.maybeSignIn(
        gBrowser.selectedBrowser
      );

      Assert.ok(hasAccess, "Access is allowed");
      Assert.ok(runSignInFlow.notCalled, "No sign-in flow is started");
      Assert.ok(showToU.notCalled, "The ToU Spotlight is not shown");
      Assert.equal(
        Services.prefs.getIntPref(PREF_CONSENT_TIME),
        CONSENT_TIME,
        "The ToU consent time is not rewritten"
      );
      Assert.equal(
        Glean.smartWindow.signinFlowStarted.testGetValue(),
        null,
        "No signin_flow_started is recorded"
      );
    });
  });
});

describe("AIWindow.launchWindow with touAccepted", () => {
  usePrefs([
    ["browser.smartwindow.enabled", true],
    [PREF_CONSENT_TIME, 0],
    [PREF_CONSENT_SOURCE, ""],
  ]);
  const sb = useSandbox();

  it("records consent before attempting sign-in", async () => {
    let consentAtSignIn;
    sb.stub(AuthProvider, "maybeSignIn").callsFake(async () => {
      consentAtSignIn = AuthProvider.hasToUConsent;
      return false;
    });

    Assert.ok(!AuthProvider.hasToUConsent, "No consent before launching");
    await AIWindow.launchWindow(gBrowser.selectedBrowser, false, "callout", {
      touAccepted: true,
    });

    Assert.ok(
      consentAtSignIn,
      "Consent is recorded before sign-in is attempted"
    );
    Assert.ok(AuthProvider.hasToUConsent, "Consent is still recorded");
    Assert.equal(
      Services.prefs.getStringPref(PREF_CONSENT_SOURCE, ""),
      "callout",
      "The surface that accepted the Terms of Use is saved"
    );
  });

  for (const [label, options] of [
    ["omitted", undefined],
    ["false", { touAccepted: false }],
  ]) {
    it(`records no consent when touAccepted is ${label}`, async () => {
      let consentAtSignIn;
      sb.stub(AuthProvider, "maybeSignIn").callsFake(async () => {
        consentAtSignIn = AuthProvider.hasToUConsent;
        return false;
      });

      await AIWindow.launchWindow(
        gBrowser.selectedBrowser,
        false,
        "callout",
        options
      );

      Assert.ok(!consentAtSignIn, `No consent when touAccepted is ${label}`);
      Assert.ok(!AuthProvider.hasToUConsent, "No consent is recorded");
      Assert.equal(
        Services.prefs.getStringPref(PREF_CONSENT_SOURCE, ""),
        "",
        "No consent source is saved"
      );
    });
  }

  it("records no consent when Smart Window is blocked", async () => {
    sb.stub(AIWindow, "isBlocked").get(() => true);
    const maybeSignIn = sb.stub(AuthProvider, "maybeSignIn").resolves(true);

    Assert.ok(
      !(await AIWindow.launchWindow(
        gBrowser.selectedBrowser,
        false,
        "callout",
        {
          touAccepted: true,
        }
      )),
      "launchWindow resolves to false"
    );
    Assert.ok(maybeSignIn.notCalled, "Sign-in is not attempted");
    Assert.ok(!AuthProvider.hasToUConsent, "No consent is recorded");
  });

  it("keeps the accepted consent after a sign-in error", async () => {
    sb.stub(AuthProvider, "maybeSignIn").rejects(new Error("sign-in failed"));

    Assert.ok(
      !(await AIWindow.launchWindow(
        gBrowser.selectedBrowser,
        false,
        "callout",
        {
          touAccepted: true,
        }
      )),
      "launchWindow resolves to false when sign-in throws"
    );
    Assert.ok(
      AuthProvider.hasToUConsent,
      "The accepted consent is kept after a sign-in failure"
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
 * @param {boolean} [options.acceptToU] What AccessSpotlight.showTermsOfUse
 *   resolves to
 * @returns {object} The runSignInFlow and AccessSpotlight.showTermsOfUse stubs
 */
function stubAuthProvider(
  sb,
  { signedIn = false, didSignIn = true, acceptToU = true } = {}
) {
  sb.stub(AuthProvider, "isSignedIn").resolves(signedIn);
  return {
    runSignInFlow: sb.stub(AuthProvider, "runSignInFlow").resolves(didSignIn),
    showToU: sb.stub(AccessSpotlight, "showTermsOfUse").resolves(acceptToU),
  };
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
