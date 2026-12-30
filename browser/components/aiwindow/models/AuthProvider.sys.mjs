/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthImplSelector } from "moz-src:///browser/components/aiwindow/models/auth/AuthImplSelector.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

// "tos" is legacy naming: the consent is for the Firefox Terms of Use (ToU).
const PREF_TOU_CONSENT_TIME = "browser.smartwindow.tos.consentTime";
const PREF_TOU_CONSENT_SOURCE = "browser.smartwindow.tos.consentSource";
// Written by GuestAuthProviderImpl.
const PREF_GUEST_REFUSAL = "browser.smartwindow.auth.guest.refusal";

const lazy = XPCOMUtils.declareLazy({
  AccessService:
    "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs",
  bypassFirefoxToU: { pref: "termsofuse.bypassNotification" },
  FxaAuthProviderImpl:
    "moz-src:///browser/components/aiwindow/models/auth/FxaAuthProviderImpl.sys.mjs",
  guestRefusal: {
    pref: PREF_GUEST_REFUSAL,
  },
  hasAIWindowToUConsent: {
    pref: PREF_TOU_CONSENT_TIME,
    onUpdate: () => lazy.AccessService.recomputeState(),
  },
  log: () =>
    console.createInstance({
      logModule: "AuthProvider",
      maxLogLevelPref: "browser.smartwindow.auth.logLevel",
    }),
  TelemetryReportingPolicy:
    "resource://gre/modules/TelemetryReportingPolicy.sys.mjs",
});

/**
 * Handles authentication and Terms of Use consent for Smart Window.
 * Account-specific operations are delegated to an AuthProviderImpl.
 *
 * @fires AuthProviderSingleton#"AuthProvider:Logout"
 *  When the user signs out of their account.
 * @fires AuthProviderSingleton#"AuthProvider:ImplChanged"
 *  When an impl is set. detail: { providerName }
 * @fires AuthProviderSingleton#"AuthProvider:ImplSwitched"
 *  When the impl in use is replaced by one of another type.
 *  detail: { from, to, reason }
 * @fires AuthProviderSingleton#"AuthProvider:SignInFlowStarted"
 *  When the sign-in flow starts. detail: { reason }
 * @fires AuthProviderSingleton#"AuthProvider:SignInFlowCompleted"
 *  When the sign-in flow ends. detail: { outcome }
 */
class AuthProviderSingleton extends EventTarget {
  /** @type {AuthImplSelector} */
  #selector;

  constructor() {
    super();
    this.#selector = new AuthImplSelector();
    this.#selector.addEventListener("AuthImplSelector:Logout", () => {
      this.dispatchEvent(new Event("AuthProvider:Logout"));
      lazy.AccessService.recomputeState();
    });
    this.#selector.addEventListener("AuthImplSelector:ImplChanged", event => {
      this.#dispatch("ImplChanged", event.detail);
      lazy.AccessService.recomputeState();
    });
    this.#selector.addEventListener("AuthImplSelector:ImplSwitched", event =>
      this.#dispatch("ImplSwitched", event.detail)
    );
  }

  /**
   * @param {string} type Event type, without the AuthProvider: prefix
   * @param {object} detail
   */
  #dispatch(type, detail) {
    this.dispatchEvent(new CustomEvent(`AuthProvider:${type}`, { detail }));
  }

  /**
   * @returns {string|null} The provider name of the active backend, or null
   *   if none has been chosen yet. Unlike getProviderName, does not trigger
   *   the selection.
   */
  get currentProviderName() {
    return this.#selector.providerName;
  }

  /**
   * Sets the backend used for account-specific operations.
   *
   * @param {AuthProviderImpl} impl
   */
  setImpl(impl) {
    this.#selector.setImpl(impl);
  }

  get hasToUConsent() {
    return !!lazy.hasAIWindowToUConsent;
  }

  /**
   * Whether the user accepted the Firefox Terms of Use, or doesn't have to.
   *
   * @returns {boolean}
   */
  get hasFirefoxToUConsent() {
    return (
      lazy.bypassFirefoxToU ||
      lazy.TelemetryReportingPolicy.userHasAcceptedTOU()
    );
  }

  /**
   * @param {string} [source] - The surface where the user accepted the Terms
   *   of Use. Left unchanged when omitted.
   */
  recordToUConsent(source) {
    Services.prefs.setIntPref(
      PREF_TOU_CONSENT_TIME,
      Math.floor(Date.now() / 1000)
    );
    if (source) {
      Services.prefs.setStringPref(PREF_TOU_CONSENT_SOURCE, source);
    }
  }

  clearToUConsent() {
    Services.prefs.clearUserPref(PREF_TOU_CONSENT_TIME);
    Services.prefs.clearUserPref(PREF_TOU_CONSENT_SOURCE);
  }

  /**
   * Retrieves the account token
   *
   * @returns {Promise<string|null>}   The account token (string) or null
   */
  async getToken() {
    const impl = await this.#selector.getImpl();
    return impl.getToken();
  }

  /**
   * Lets the active backend react to the server rejecting a token, e.g. by
   * dropping or refreshing it, or by requesting a fallback to another backend.
   *
   * @param {string|null} token
   * @param {object} options
   * @param {boolean} options.isRetry Whether the token was obtained after an
   *   earlier rejection for the same request, and was rejected too.
   * @param {number} options.status HTTP status of the rejection.
   * @param {number|string} [options.error] Error code of the response body.
   * @returns {Promise<boolean>} Whether the request should be retried with the
   *   token returned by the next getToken call
   */
  async handleTokenRejection(token, { isRetry, status, error }) {
    const impl = await this.#selector.getImpl();
    return impl.handleTokenRejection(token, { isRetry, status, error });
  }

  /**
   * @returns {Promise<string>} The provider name of the active backend
   */
  async getProviderName() {
    const impl = await this.#selector.getImpl();
    return impl.providerName;
  }

  /**
   * Whether the user is signed in to their account.
   *
   * @returns {Promise<boolean>}
   */
  async isSignedIn() {
    const impl = await this.#selector.getImpl();
    return impl.isSignedIn();
  }

  /**
   * Whether the user is signed in, from state known without waiting. False
   * until a backend has been chosen.
   *
   * @returns {boolean}
   */
  get signedIn() {
    return !!this.#selector.currentImpl?.signedIn;
  }

  /**
   * Why MLPA last refused guest access, so the UI can explain the
   * unauthenticated state. It is recorded before the switch to a Mozilla
   * account that follows the refusal, and kept until a guest token is issued
   * again.
   *
   * @returns {?string} A value from GuestRefusals, or null
   */
  get guestRefusal() {
    return lazy.guestRefusal || null;
  }

  /**
   * Runs the sign-in flow, recording a signin_flow_started /
   * signin_flow_completed pair around it.
   *
   * @param {Browser} browser
   * @param {object} options
   * @param {string} options.reason Why access was denied, recorded on
   *   signin_flow_started
   * @param {AuthProviderImpl} [options.authProvider] The provider to sign in
   *   with, instead of the current one
   * @returns {Promise<boolean>} Whether the user signed in successfully
   */
  async runSignInFlow(browser, { reason, authProvider }) {
    this.#dispatch("SignInFlowStarted", { reason });

    let outcome = "abandoned";
    try {
      // Checked here as well as inside the sign-in flow so that a blocked
      // flow, where the sign-in page is never shown, is distinguishable from
      // one the user abandoned. Both make signIn return false.
      authProvider ??= await this.#selector.getImpl();
      if (!(await authProvider.canSignIn())) {
        outcome = "blocked";
        return false;
      }

      const didSignIn = await authProvider.signIn(browser);
      if (didSignIn) {
        outcome = "completed";
      }
      return didSignIn;
    } catch (error) {
      outcome = "error";
      lazy.log.error("Error prompting sign-in:", error);
      throw error;
    } finally {
      this.#dispatch("SignInFlowCompleted", { outcome });
    }
  }

  /**
   * Runs the Mozilla account sign-in flow, even for a guest, so a guest can get
   * past limits that only apply to guests.
   *
   * @param {Browser} browser
   * @returns {Promise<boolean>} Whether the user signed in successfully
   */
  async promptMozillaAccountSignIn(browser) {
    const authProvider = new lazy.FxaAuthProviderImpl();
    try {
      return await this.runSignInFlow(browser, {
        reason: "signed_out",
        authProvider,
      });
    } finally {
      authProvider.uninit();
    }
  }

  /**
   * Describes why Smart Window access was denied, which is what makes the
   * sign-in flow necessary. Recorded as the reason key on signin_flow_started.
   *
   * @param {boolean} signedIn Whether the user is signed in to their account
   * @returns {string} One of signed_out, no_consent, both, or none
   */
  #denialReason(signedIn) {
    if (this.hasToUConsent) {
      return signedIn ? "none" : "signed_out";
    }
    return signedIn ? "no_consent" : "both";
  }

  /**
   * Whether the user can use Smart Window without going through the sign-in
   * flow: they have consented to the Terms of Use and are signed in.
   *
   * @returns {Promise<boolean>}
   */
  async hasAccess() {
    return this.hasToUConsent && (await this.isSignedIn());
  }

  /**
   * Runs the sign-in flow unless the user already has access.
   *
   * @param {Browser} browser
   * @returns {Promise<boolean>} Whether the user has access afterwards
   */
  async maybeSignIn(browser) {
    if (await this.hasAccess()) {
      return true;
    }
    return this.promptSignIn(browser);
  }

  /**
   * Runs the sign-in flow regardless of the current sign-in state, and records
   * Terms of Use consent once the user signs in.
   *
   * @param {Browser} browser
   * @returns {Promise<boolean>} Whether the user signed in successfully
   */
  async promptSignIn(browser) {
    const signedIn = await this.isSignedIn();

    const didSignIn = await this.runSignInFlow(browser, {
      reason: this.#denialReason(signedIn),
    });
    if (!didSignIn) {
      lazy.log.error("User did not sign in successfully.");
      return false;
    }
    this.recordToUConsent();
    return true;
  }
}

export const AuthProvider = new AuthProviderSingleton();
