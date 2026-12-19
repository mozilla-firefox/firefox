/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { MLPAErrors } from "moz-src:///browser/components/aiwindow/models/MLPAErrors.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  SERVICE_TYPES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  featureEnabled: {
    pref: "browser.smartwindow.enabled",
    onUpdate: (_pref, _oldVal, featureEnabled) => {
      if (featureEnabled) {
        AccessService.init();
      } else {
        AccessService.uninit();
      }
    },
  },
});

// Keeps the last known state and the last limit across restarts, as JSON
// { state, error }, so the state is known before the auth backend has been
// chosen and a limit is not forgotten before the next request.
const LAST_STATE_PREF = "browser.smartwindow.access.lastState";

/**
 * @typedef {object} AccessStates
 *  List of the possible states of Smart Window's access to MLPA. See
 *  AccessService.reason for why the state is UNAVAILABLE.
 * @property {string} UNINITIALIZED
 *  The service has not been initialized, Smart Window is disabled, or no auth
 *  backend has been chosen yet and no state was saved.
 * @property {string} UNAUTHENTICATED
 *  The user has not signed in or has not accepted the Terms of Use.
 * @property {string} UNAVAILABLE
 *  MLPA refused a request because of a limit. Lasts until a request succeeds.
 * @property {string} READY
 *  MLPA accepts requests.
 */
export const AccessStates = Object.freeze({
  UNINITIALIZED: "uninitialized",
  UNAUTHENTICATED: "unauthenticated",
  UNAVAILABLE: "unavailable",
  READY: "ready",
});

// Refusals of guest access are handled by GuestAuthProviderImpl.
const MLPA_LIMITS = new Map([
  [MLPAErrors.DAILY_BUDGET_EXCEEDED, "daily_chat_budget"],
  [MLPAErrors.RATE_LIMITED, "rate_limit"],
  [MLPAErrors.MAX_USERS_REACHED, "max_signed_in_users"],
  [MLPAErrors.GUEST_POOL_BUDGET_EXCEEDED, "guest_pool_hourly_budget"],
]);

/**
 * Tracks whether Smart Window can use MLPA right now, from the auth state and
 * the responses to the requests Smart Window makes, so features can react to
 * a limit instead of sending requests MLPA would refuse.
 *
 * Callers report what MLPA answered with reportError and reportSuccess. A
 * limit lasts until a request succeeds. The auth code calls recomputeState
 * when the sign-in state, the Terms of Use consent or the auth backend changes.
 *
 * @fires AccessServiceSingleton#"AccessService:StateChanged"
 *  When the state or the reason changes.
 *  detail: { state, prevState, reason }
 */
class AccessServiceSingleton extends EventTarget {
  #state = AccessStates.UNINITIALIZED;
  #reason = null;
  #initialized = false;

  /**
   * The limit MLPA last refused a request for, see reason.
   *
   * @type {?string}
   */
  #lastError = null;

  /**
   * The last state other than UNINITIALIZED, from AccessStates.
   *
   * @type {?string}
   */
  #lastState = null;

  /**
   * The auth backend in use when the state was last recomputed.
   *
   * @type {?string}
   */
  #providerName = null;

  /**
   * @returns {string} The current state from AccessStates.
   */
  get state() {
    return this.#state;
  }

  /**
   * @returns {?string} The limit MLPA refused a request for when the state is
   *   UNAVAILABLE, otherwise null:
   *   - "max_signed_in_users": MLPA has as many signed-in users as it allows.
   *     Only blocks new users.
   *   - "guest_pool_hourly_budget": Guests used up the hourly budget they
   *     share.
   *   - "daily_chat_budget": The user used up their daily chat budget.
   *   - "rate_limit": Too many requests in a short time.
   */
  get reason() {
    return this.#reason;
  }

  /**
   * Sets up the service if Smart Window is enabled.
   */
  init() {
    if (this.#initialized || !lazy.featureEnabled) {
      return;
    }
    this.#initialized = true;
    this.#readSaved();
    this.#providerName = lazy.AuthProvider.currentProviderName;
    this.recomputeState();
  }

  /**
   * Stops tracking the state.
   */
  uninit() {
    if (!this.#initialized) {
      return;
    }
    this.#initialized = false;
    this.recomputeState();
  }

  /**
   * Recomputes the state from the auth state and the last refusal.
   *
   * Switching to another auth backend ends a limit, since the new identity has
   * its own.
   */
  recomputeState() {
    if (!this.#initialized || !lazy.featureEnabled) {
      this.#setState(AccessStates.UNINITIALIZED);
      return;
    }
    const { currentProviderName, signedIn, hasToUConsent } = lazy.AuthProvider;
    // Until an auth backend is chosen, signedIn is false even for signed-in
    // users, so use the saved state instead of reporting UNAUTHENTICATED.
    if (!currentProviderName) {
      this.#setState(...this.#savedState());
      return;
    }

    if (this.#providerName && currentProviderName !== this.#providerName) {
      this.#lastError = null;
    }
    this.#providerName = currentProviderName;

    let state = AccessStates.READY;
    let reason = null;
    if (!signedIn || !hasToUConsent) {
      state = AccessStates.UNAUTHENTICATED;
    } else if (this.#lastError) {
      state = AccessStates.UNAVAILABLE;
      reason = this.#lastError;
    }
    this.#setState(state, reason);
  }

  /**
   * Maps an MLPA error to the limit it reports, from the numeric `error` code
   * of the response body. Streamed errors arrive as an SSE event with the same
   * code and no status.
   *
   * @param {{status?: number, error?: number, metadata?: {errorMessage?: number}}} error
   * @returns {?string} A limit, see reason, or null
   */
  getErrorReason(error) {
    const code = error?.error ?? error?.metadata?.errorMessage;
    return MLPA_LIMITS.get(code) ?? null;
  }

  /**
   * Records a request MLPA refused because of a limit.
   *
   * @param {object} error
   * @param {string} [serviceType] The MLPA service type of the request
   */
  reportError(error, serviceType = lazy.SERVICE_TYPES.AI) {
    const reason = this.getErrorReason(error);
    if (reason && AccessServiceSingleton.#blocksChat(reason, serviceType)) {
      this.#lastError = reason;
      this.recomputeState();
    }
  }

  /**
   * Records a request MLPA accepted. A daily budget only ends when a request
   * on chat's budget succeeds.
   *
   * @param {string} [serviceType] The MLPA service type of the request
   */
  reportSuccess(serviceType = lazy.SERVICE_TYPES.AI) {
    if (
      this.#lastError &&
      AccessServiceSingleton.#blocksChat(this.#lastError, serviceType)
    ) {
      this.#lastError = null;
      this.recomputeState();
    }
  }

  /**
   * MLPA keeps a daily budget per service type, and chat uses the ai one, so
   * only that budget running out blocks the user. Other limits apply to every
   * service type.
   *
   * @param {string} reason A limit, see reason
   * @param {string} serviceType The MLPA service type of the request
   * @returns {boolean}
   */
  static #blocksChat(reason, serviceType) {
    return (
      reason !== MLPA_LIMITS.get(MLPAErrors.DAILY_BUDGET_EXCEEDED) ||
      serviceType === lazy.SERVICE_TYPES.AI
    );
  }

  /**
   * Applies the state and its reason if either changed, and saves them unless
   * the state is UNINITIALIZED.
   *
   * @param {string} state A state from AccessStates
   * @param {?string} [reason] The limit when the state is UNAVAILABLE
   */
  #setState(state, reason = null) {
    if (state === this.#state && reason === this.#reason) {
      return;
    }
    const prevState = this.#state;
    this.#state = state;
    this.#reason = reason;
    if (state !== AccessStates.UNINITIALIZED) {
      this.#lastState = state;
      this.#save();
    }
    this.dispatchEvent(
      new CustomEvent("AccessService:StateChanged", {
        detail: { state, prevState, reason },
      })
    );
  }

  /**
   * @returns {[string, ?string]} The saved state and its limit, or
   *   UNINITIALIZED if none was saved or an UNAVAILABLE state has no limit
   */
  #savedState() {
    if (this.#lastState === AccessStates.UNAVAILABLE && this.#lastError) {
      return [AccessStates.UNAVAILABLE, this.#lastError];
    }
    if (
      this.#lastState === AccessStates.READY ||
      this.#lastState === AccessStates.UNAUTHENTICATED
    ) {
      return [this.#lastState, null];
    }
    return [AccessStates.UNINITIALIZED, null];
  }

  /**
   * Reads the last state and limit saved by #save, ignoring unknown values.
   */
  #readSaved() {
    let saved = null;
    try {
      saved = JSON.parse(Services.prefs.getStringPref(LAST_STATE_PREF, ""));
    } catch {}
    this.#lastState = Object.values(AccessStates).includes(saved?.state)
      ? saved.state
      : null;
    this.#lastError = [...MLPA_LIMITS.values()].includes(saved?.error)
      ? saved.error
      : null;
  }

  #save() {
    const value = JSON.stringify({
      state: this.#lastState,
      error: this.#lastError,
    });
    if (value !== Services.prefs.getStringPref(LAST_STATE_PREF, "")) {
      Services.prefs.setStringPref(LAST_STATE_PREF, value);
    }
  }
}

export const AccessService = new AccessServiceSingleton();
