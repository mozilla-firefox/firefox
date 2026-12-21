/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthProviderImpl } from "moz-src:///browser/components/aiwindow/models/auth/AuthProviderImpl.sys.mjs";
import {
  GuestRefusals,
  MLPAErrors,
} from "moz-src:///browser/components/aiwindow/models/MLPAErrors.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const PREF_TOKEN = "browser.smartwindow.auth.guest.token";
const PREF_MODE = "browser.smartwindow.auth.guest.mode";
const PREF_REFUSAL = "browser.smartwindow.auth.guest.refusal";
const VERIFY_PATH = "/verify/v1/guest";
const SUCCESS_PATH = "/verify/v1/guest/success";
const REFRESH_PATH = "/verify/v1/guest/refresh";

const REFRESH_REFRESHED = "refreshed";
const REFRESH_REJECTED = "rejected";
const REFRESH_TRANSIENT = "transient";

const REFUSAL_CODES = new Map([
  [MLPAErrors.GUESTS_DISABLED, GuestRefusals.GUESTS_DISABLED],
  [MLPAErrors.GUEST_CAP_REACHED, GuestRefusals.MAX_GUESTS],
]);

const lazy = XPCOMUtils.declareLazy({
  AccessService:
    "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  openAIEngine:
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs",
  AccessSpotlight:
    "moz-src:///browser/components/aiwindow/ui/modules/AccessSpotlight.sys.mjs",
  token: {
    pref: PREF_TOKEN,
    onUpdate: () => lazy.AccessService.recomputeState(),
  },
  mode: {
    pref: PREF_MODE,
  },
});

/**
 * The mock guest routes answer with JSON only, so tab sign-in, which waits for
 * a redirect, never uses them.
 *
 * @param {"refresh"|"issue"} target The kind of MLPA request
 * @returns {string} The path prefix of the MLPA mock routes when the mock
 *   error pref sets a code for target, otherwise an empty string
 */
function mockPathPrefix(target) {
  return lazy.openAIEngine.mlpaMockError[target] ? "/mock" : "";
}

/**
 * AuthProviderImpl that obtains a guest token from MLPA, without an account.
 */
export class GuestAuthProviderImpl extends AuthProviderImpl {
  /** @type {Promise<boolean>|null} */
  #refreshPromise = null;

  static cleanup() {
    Services.prefs.clearUserPref(PREF_TOKEN);
  }

  static clearRefusal() {
    Services.prefs.clearUserPref(PREF_REFUSAL);
  }

  /**
   * Records the refusal an MLPA error code reports, if it is one.
   *
   * @param {number|string|undefined} errorCode
   */
  #recordRefusal(errorCode) {
    const refusal = REFUSAL_CODES.get(errorCode);
    if (refusal) {
      Services.prefs.setStringPref(PREF_REFUSAL, refusal);
    }
  }

  /**
   * Reports an error response from MLPA's guest endpoints to AccessService,
   * and records the refusal of guest access it reports, if any.
   *
   * @param {Response} response
   * @returns {Promise<number|string|undefined>} The MLPA error code
   */
  async #reportErrorResponse(response) {
    const errorCode = await GuestAuthProviderImpl.#parseErrorCode(response);
    lazy.AccessService.reportError({
      status: response.status,
      error: errorCode,
    });
    this.#recordRefusal(errorCode);
    return errorCode;
  }

  /**
   * Stores a new guest token, which means guest access works again.
   *
   * @param {string} token
   */
  #setToken(token) {
    GuestAuthProviderImpl.clearRefusal();
    Services.prefs.setStringPref(PREF_TOKEN, token);
  }

  get providerName() {
    return "guest";
  }

  async getToken() {
    return lazy.token || null;
  }

  async handleTokenRejection(token, { isRetry, status, error }) {
    // Stale token, already refreshed by a concurrent request: just retry once.
    if (token !== lazy.token) {
      return !isRetry;
    }

    if (
      ((status === 401 || status === 404) &&
        error === MLPAErrors.GUESTS_DISABLED) ||
      (status === 403 && error === MLPAErrors.GUEST_CAP_REACHED)
    ) {
      this.#recordRefusal(error);
      this.#fallBack("token_rejected");
      return false;
    }

    if (status !== 401) {
      return false;
    }

    if (!isRetry) {
      this.#refreshPromise ??= this.#refreshToken(token).finally(() => {
        this.#refreshPromise = null;
      });
      const result = await this.#refreshPromise;
      if (result === REFRESH_REFRESHED) {
        return true;
      }
      if (result === REFRESH_TRANSIENT) {
        return false;
      }
    }

    if (token === lazy.token) {
      this.#fallBack("token_rejected");
    }
    return false;
  }

  /**
   * Drops the token and asks AuthProvider to switch to another backend.
   *
   * @param {string} reason See AuthProviderImpl:FallbackNeeded
   */
  #fallBack(reason) {
    Services.prefs.clearUserPref(PREF_TOKEN);
    this.dispatchEvent(
      new CustomEvent("AuthProviderImpl:FallbackNeeded", {
        detail: { reason },
      })
    );
  }

  /**
   * Exchanges a rejected token for a new one.
   *
   * @param {string} token
   * @returns {Promise<string>} REFRESH_REFRESHED if a new token was stored,
   *   REFRESH_REJECTED if MLPA refused the refresh, REFRESH_TRANSIENT if it
   *   failed for a reason that may not happen again
   */
  async #refreshToken(token) {
    let response;
    try {
      const origin = new URL(lazy.openAIEngine.endpoint).origin;
      response = await fetch(
        `${origin}${mockPathPrefix("refresh")}${REFRESH_PATH}`,
        {
          method: "POST",
          credentials: "omit",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
            ...lazy.openAIEngine.mockErrorHeaders("refresh"),
          },
        }
      );
    } catch (error) {
      console.error("Error refreshing the guest token:", error);
      return REFRESH_TRANSIENT;
    }

    if (!response.ok) {
      console.error(`Guest token refresh failed: ${response.status}`);
      const errorCode = await this.#reportErrorResponse(response);
      if (
        response.status === 401 ||
        (response.status === 403 &&
          errorCode === MLPAErrors.GUEST_CAP_REACHED) ||
        (response.status === 404 && errorCode === MLPAErrors.GUESTS_DISABLED)
      ) {
        return REFRESH_REJECTED;
      }
      return REFRESH_TRANSIENT;
    }

    let newToken;
    try {
      newToken = GuestAuthProviderImpl.#parseTokenResponse(
        await response.json()
      );
    } catch (error) {
      console.error("Invalid guest token refresh response:", error);
      return REFRESH_TRANSIENT;
    }

    if (token !== lazy.token) {
      return REFRESH_TRANSIENT;
    }
    this.#setToken(newToken);
    return REFRESH_REFRESHED;
  }

  /**
   * @param {Response} response
   * @returns {Promise<number|string|undefined>} The MLPA error code of an
   *   error response, either top-level or nested in detail
   */
  static async #parseErrorCode(response) {
    try {
      const body = await response.json();
      return body?.error ?? body?.detail?.error;
    } catch {
      return undefined;
    }
  }

  static #parseTokenResponse({ access_token: token, token_type: tokenType }) {
    if (typeof token !== "string" || !token || tokenType !== "Bearer") {
      throw new Error("Invalid guest token response");
    }
    return token;
  }

  async isSignedIn() {
    return this.signedIn;
  }

  get signedIn() {
    return !!lazy.token;
  }

  async canSignIn() {
    return true;
  }

  async signIn(browser) {
    if (
      !(
        lazy.AuthProvider.hasToUConsent &&
        lazy.AuthProvider.hasFirefoxToUConsent
      ) &&
      !(await lazy.AccessSpotlight.showTermsOfUse(browser))
    ) {
      return false;
    }

    const origin = new URL(lazy.openAIEngine.endpoint).origin;
    const state = crypto.randomUUID();
    const query = `?state=${encodeURIComponent(state)}`;

    if (lazy.mode === "tab") {
      return this.#signInWithTab(
        browser,
        `${origin}${VERIFY_PATH}${query}`,
        origin,
        state
      );
    }
    try {
      return await this.#signInWithFetch(
        `${origin}${mockPathPrefix("issue")}${VERIFY_PATH}${query}`
      );
    } catch (error) {
      await lazy.AccessSpotlight.showAccessError(
        browser,
        error.refusal ?? null
      ).catch(e => console.error("Error showing access error modal:", e));
      throw error;
    }
  }

  async #signInWithFetch(url) {
    const response = await fetch(url, {
      credentials: "omit",
      headers: {
        Accept: "application/json",
        ...lazy.openAIEngine.mockErrorHeaders("issue"),
      },
    });
    if (!response.ok) {
      const errorCode = await this.#reportErrorResponse(response);
      if (response.status === 404 && errorCode === MLPAErrors.GUESTS_DISABLED) {
        this.#fallBack("other");
      }
      throw Object.assign(
        new Error(`Guest token request failed: ${response.status}`),
        { refusal: REFUSAL_CODES.get(errorCode) ?? null }
      );
    }

    const token = GuestAuthProviderImpl.#parseTokenResponse(
      await response.json()
    );
    this.#setToken(token);
    return true;
  }

  async #signInWithTab(browser, url, origin, state) {
    const guestBrowser = await new Promise(resolve => {
      browser.documentGlobal.openLinkIn(url, "tab", {
        private: false,
        triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal(
          {}
        ),
        resolveOnContentBrowserCreated: resolve,
        forceForeground: true,
      });
    });

    const gBrowser = guestBrowser.getTabBrowser();
    const guestTab = gBrowser.getTabForBrowser(guestBrowser);

    const token = await new Promise(resolve => {
      const controller = new AbortController();
      const { signal } = controller;
      const finish = value => {
        controller.abort();
        resolve(value);
      };

      const progressListener = {
        QueryInterface: ChromeUtils.generateQI([
          Ci.nsIWebProgressListener,
          Ci.nsISupportsWeakReference,
        ]),

        onLocationChange(webProgress, _request, location) {
          if (
            !webProgress.isTopLevel ||
            location.prePath !== origin ||
            location.filePath !== SUCCESS_PATH
          ) {
            return;
          }
          const params = new URLSearchParams(location.ref);
          if (params.get("state") !== state) {
            return;
          }
          finish(params.get("access_token"));
        },
      };

      guestTab.addEventListener("TabClose", () => finish(null), {
        once: true,
        signal,
      });
      guestTab.documentGlobal.addEventListener("unload", () => finish(null), {
        once: true,
        signal,
      });

      guestBrowser.addProgressListener(
        progressListener,
        Ci.nsIWebProgress.NOTIFY_LOCATION
      );
      signal.addEventListener(
        "abort",
        () => guestBrowser.removeProgressListener(progressListener),
        { once: true }
      );
    });

    if (!token) {
      return false;
    }

    this.#setToken(token);

    if (
      Services.prefs.getBoolPref(
        "browser.smartwindow.firstrun.hasCompleted",
        false
      )
    ) {
      gBrowser.removeTab(guestTab);
    }

    return true;
  }
}
